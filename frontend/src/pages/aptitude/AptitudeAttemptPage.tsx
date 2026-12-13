import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  Flag,
  Loader2,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { LockedContentGate } from '@/components/common/LockedContentGate';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CORE_SUBJECTS } from '@/data/coreSubjectsData';
import { useContentAccess } from '@/hooks/useContentAccess';
import { ApiClientError } from '@/services/apiClient';
import { buildContentDescriptorForAssessment } from '@/services/contentAccessService';
import { platformService } from '@/services/platformService';
import { useAppStore } from '@/store/appStore';
import { useToast } from '@/store/toastStore';
import type { Difficulty, TestAttemptResult } from '@/types';
import { cn } from '@/utils/cn';
import { formatDuration } from '@/utils/format';

interface ServerAttemptQuestion {
  id: string;
  topicName: string;
  question: string;
  options: string[];
  difficulty: Difficulty;
}

function normalizeDifficulty(raw: string): Difficulty {
  if (raw === 'Easy' || raw === 'Medium' || raw === 'Hard') return raw;
  return 'Medium';
}

export default function AptitudeAttemptPage() {
  const { testId = '' } = useParams<{ testId: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();

  const { canAccessTest } = useContentAccess();
  const recordTestAttempt = useAppStore((s) => s.recordTestAttempt);
  const syncFromBackend = useAppStore((s) => s.syncFromBackend);

  const { data: aptTest, isLoading: metaLoading } = useQuery({
    queryKey: ['aptitude-test', testId],
    queryFn: () => platformService.getAptitudeTestById(testId),
  });

  const coreMock = CORE_SUBJECTS.flatMap((s) => s.mockTests).find((m) => m.id === testId);
  const test = aptTest ?? coreMock ?? null;

  // Authoritative server-backed attempt state (no correctIndex or explanation ever received before submit)
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [serverTitle, setServerTitle] = useState<string>('');
  const [questions, setQuestions] = useState<ServerAttemptQuestion[]>([]);
  const [expiresAtMs, setExpiresAtMs] = useState<number | null>(null);
  const [sessionLoading, setSessionLoading] = useState<boolean>(true);
  const [serverLocked, setServerLocked] = useState<boolean>(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number | undefined>>({});
  const [markedIds, setMarkedIds] = useState<string[]>([]);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(900);
  const [submitOpen, setSubmitOpen] = useState(false);

  const submittedRef = useRef(false);
  const answersRef = useRef(answers);
  const markedIdsRef = useRef(markedIds);
  answersRef.current = answers;
  markedIdsRef.current = markedIds;

  const clientAllowed = test ? canAccessTest(test) : true;

  // Start or resume authoritative server attempt
  useEffect(() => {
    if (!testId || metaLoading) return;
    if (test && !clientAllowed) {
      setSessionLoading(false);
      return;
    }

    let cancelled = false;
    setSessionLoading(true);
    setSessionError(null);
    setServerLocked(false);

    platformService
      .startAptitudeAttempt(testId)
      .then((session) => {
        if (cancelled) return;
        setAttemptId(session.attemptId);
        setServerTitle(session.testTitle || test?.title || 'Assessment');
        setQuestions(
          session.questions.map((q) => ({
            id: q.id,
            topicName: q.topicName || 'General',
            question: q.question,
            options: q.options,
            difficulty: normalizeDifficulty(q.difficulty),
          }))
        );

        const restoredAnswers: Record<string, number | undefined> = {};
        const restoredMarked: string[] = [];
        for (const q of session.questions) {
          if (q.selectedIndex !== null && q.selectedIndex !== undefined) {
            restoredAnswers[q.id] = q.selectedIndex;
          }
          if (q.markedForReview) {
            restoredMarked.push(q.id);
          }
        }
        setAnswers(restoredAnswers);
        setMarkedIds(restoredMarked);

        const parsedExpiry = Date.parse(session.expiresAt);
        const computedRem = Number.isFinite(parsedExpiry)
          ? Math.max(0, Math.floor((parsedExpiry - Date.now()) / 1000))
          : Math.max(0, session.remainingSeconds);
        setExpiresAtMs(
          Number.isFinite(parsedExpiry) ? parsedExpiry : Date.now() + computedRem * 1000
        );
        setRemainingSeconds(computedRem);
        setSessionLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 402) {
          setServerLocked(true);
          setSessionLoading(false);
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to start server-backed assessment session. Please ensure you are signed in and the test is published on the backend.';
        setSessionError(message);
        setSessionLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [testId, metaLoading, clientAllowed, test]);

  const persistAnswerToBackend = useCallback(
    (questionId: string, selectedIndex: number | null, markedForReview: boolean) => {
      if (!attemptId) return;
      void platformService
        .saveAptitudeAnswer(attemptId, {
          questionId,
          selectedIndex,
          markedForReview,
        })
        .catch(() => {
          toast({
            tone: 'error',
            title: 'Autosave delayed',
            description:
              'Could not sync that answer immediately — your full answer sheet will still be sent on submit.',
          });
        });
    },
    [attemptId, toast]
  );

  const finalizeAndSubmit = useCallback(
    async (autoSubmitted = false) => {
      if (!attemptId || submittedRef.current) return;
      submittedRef.current = true;
      setSubmitting(true);

      const cleanAnswers: Record<string, number> = {};
      for (const [qId, optIdx] of Object.entries(answersRef.current)) {
        if (typeof optIdx === 'number') {
          cleanAnswers[qId] = optIdx;
        }
      }

      try {
        const graded = await platformService.submitAptitudeAttempt(attemptId, {
          answers: cleanAnswers,
          markedForReview: markedIdsRef.current,
        });

        const reviewedAnswers: Record<string, number | undefined> = {};
        for (const item of graded.review ?? []) {
          if (item.selectedIndex !== null && item.selectedIndex !== undefined) {
            reviewedAnswers[item.id] = item.selectedIndex;
          }
        }

        const result: TestAttemptResult = {
          id: graded.attemptId,
          testId: graded.testId,
          testTitle: graded.testTitle,
          topicId: aptTest?.topicId,
          categoryId: aptTest?.categoryId,
          module: graded.testId.startsWith('core-') ? 'Core Subjects' : 'Aptitude',
          completedAt: graded.completedAt || new Date().toISOString(),
          totalQuestions: graded.totalQuestions,
          attempted: graded.attempted,
          correct: graded.correct,
          incorrect: graded.incorrect,
          unanswered: graded.unanswered,
          score: Number(graded.score),
          maxScore: Number(graded.maxScore),
          accuracy: graded.accuracyPercent,
          timeTakenSeconds: graded.timeTakenSeconds,
          answers: Object.keys(reviewedAnswers).length > 0 ? reviewedAnswers : cleanAnswers,
          markedForReview: markedIdsRef.current,
          topicBreakdown: graded.topicBreakdown ?? [],
          gradedReview: graded.review ?? [],
        };

        recordTestAttempt(result);
        void syncFromBackend();

        toast({
          tone: 'success',
          title: autoSubmitted
            ? 'Time elapsed — Test auto-submitted'
            : 'Test graded by server',
          description: `Score: ${result.score}/${result.maxScore} · Accuracy: ${result.accuracy}%`,
        });
        navigate(`/aptitude/results/${graded.attemptId}`, { replace: true });
      } catch (err) {
        submittedRef.current = false;
        setSubmitting(false);
        toast({
          tone: 'error',
          title: 'Submission failed',
          description:
            err instanceof Error
              ? err.message
              : 'Could not reach grading server. Please retry submitting.',
        });
      }
    },
    [attemptId, aptTest?.categoryId, aptTest?.topicId, navigate, recordTestAttempt, syncFromBackend, toast]
  );

  // Authoritative countdown anchored to server expiresAt timestamp
  useEffect(() => {
    if (!attemptId || !expiresAtMs || submittedRef.current) return;
    const interval = window.setInterval(() => {
      const nextRem = Math.max(0, Math.floor((expiresAtMs - Date.now()) / 1000));
      setRemainingSeconds(nextRem);
      if (nextRem <= 0) {
        window.clearInterval(interval);
        void finalizeAndSubmit(true);
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [attemptId, expiresAtMs, finalizeAndSubmit]);

  if (metaLoading || sessionLoading) return <PageSkeleton />;

  if ((test && !clientAllowed) || serverLocked) {
    return (
      <LockedContentGate
        forceLocked={serverLocked}
        onUnlockedSuccess={() => {
          setServerLocked(false);
          window.location.reload();
        }}
        content={
          test
            ? buildContentDescriptorForAssessment(test)
            : {
                contentId: testId,
                contentType: 'aptitude_test',
                title: serverTitle || 'Protected Assessment',
                isFree: false,
                priceInr: 29,
              }
        }
        title={test?.title ?? (serverTitle || 'Protected Assessment')}
        description="Direct access to protected test questions is blocked by the server until you unlock this assessment. Complete checkout below to begin immediately."
        backHref={
          aptTest
            ? `/aptitude/${aptTest.categoryId}/topics/${aptTest.topicId}/tests`
            : '/aptitude'
        }
        backLabel={aptTest ? `Back to ${aptTest.topicName} Tests` : 'Back to Aptitude'}
      >
        <div />
      </LockedContentGate>
    );
  }

  if (sessionError) {
    return (
      <ErrorState
        title="Unable to load server-graded assessment"
        description={sessionError}
      />
    );
  }

  if (!attemptId || questions.length === 0) {
    return <ErrorState title="Assessment not found" />;
  }

  const currentQuestion = questions[Math.min(currentIdx, questions.length - 1)];
  const selectedOption = answers[currentQuestion.id];
  const isMarked = markedIds.includes(currentQuestion.id);
  const answeredCount = questions.filter((q) => answers[q.id] !== undefined).length;
  const unansweredCount = questions.length - answeredCount;
  const lowTime = remainingSeconds <= 120;

  const handleSelectOption = (optionIdx: number) => {
    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: optionIdx }));
    persistAnswerToBackend(currentQuestion.id, optionIdx, isMarked);
  };

  const handleClear = () => {
    setAnswers((prev) => {
      const next = { ...prev };
      delete next[currentQuestion.id];
      return next;
    });
    persistAnswerToBackend(currentQuestion.id, null, isMarked);
  };

  const toggleReview = () => {
    const nextMarked = !isMarked;
    setMarkedIds((prev) =>
      nextMarked
        ? [...prev, currentQuestion.id]
        : prev.filter((id) => id !== currentQuestion.id)
    );
    persistAnswerToBackend(
      currentQuestion.id,
      selectedOption !== undefined ? selectedOption : null,
      nextMarked
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Exam Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card px-5 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-bold text-foreground">
              {serverTitle || test?.title}
            </p>
            <Badge variant="outline" className="hidden sm:inline-flex text-[10px]">
              <ShieldCheck className="h-3 w-3 text-emerald-400" />
              Server-Graded
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Question {currentIdx + 1} of {questions.length}
            {test ? ` · +${test.marksPerQuestion} / −${test.negativeMarking}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div
            className={cn(
              'flex items-center gap-2 rounded-xl border px-3.5 py-2 font-mono text-sm font-bold',
              lowTime
                ? 'border-rose-500/40 bg-rose-500/15 text-rose-400'
                : 'border-primary/35 bg-primary/10 text-[#22D3EE]'
            )}
          >
            <Clock className="h-4 w-4" />
            <span>{formatDuration(remainingSeconds)}</span>
          </div>

          <Button
            variant="gradient"
            size="sm"
            disabled={submitting}
            onClick={() => setSubmitOpen(true)}
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            Submit Test
          </Button>
        </div>
      </div>

      {/* Main Split Exam Interface */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Question Card */}
        <Card className="flex flex-col justify-between lg:col-span-8">
          <CardHeader className="space-y-3 border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge variant="secondary">Q{currentIdx + 1}</Badge>
                <Badge variant="outline">{currentQuestion.topicName}</Badge>
                <DifficultyBadge difficulty={currentQuestion.difficulty} />
              </div>
              {isMarked && (
                <Badge variant="warning">
                  <Flag className="h-3 w-3" />
                  Marked for Review
                </Badge>
              )}
            </div>
            <CardTitle className="text-base font-medium leading-relaxed text-foreground sm:text-lg">
              {currentQuestion.question}
            </CardTitle>
          </CardHeader>

          <CardContent className="space-y-3 pt-5">
            {currentQuestion.options.map((opt, idx) => {
              const isSelected = selectedOption === idx;
              const letter = String.fromCharCode(65 + idx);
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectOption(idx)}
                  className={cn(
                    'flex w-full items-center gap-3.5 rounded-xl border p-4 text-left text-sm transition-all',
                    isSelected
                      ? 'border-primary bg-[#F3E8FF]/70 dark:bg-primary/15 text-foreground shadow-sm'
                      : 'border-border bg-card text-foreground/90 hover:border-primary/40 hover:bg-muted/45'
                  )}
                >
                  <span
                    className={cn(
                      'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-bold',
                      isSelected
                        ? 'border-primary bg-primary text-white'
                        : 'border-border bg-card text-muted-foreground'
                    )}
                  >
                    {letter}
                  </span>
                  <span className="leading-relaxed">{opt}</span>
                </button>
              );
            })}

            {/* Action Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-5">
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={toggleReview}>
                  <Flag className={cn('h-3.5 w-3.5', isMarked && 'fill-amber-400 text-amber-400')} />
                  {isMarked ? 'Unmark Review' : 'Mark for Review'}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClear}
                  disabled={selectedOption === undefined}
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Clear Response
                </Button>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Button>
                {currentIdx < questions.length - 1 ? (
                  <Button
                    variant="default"
                    size="sm"
                    onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button
                    variant="gradient"
                    size="sm"
                    disabled={submitting}
                    onClick={() => setSubmitOpen(true)}
                  >
                    Finish & Submit
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Right Question Navigation Palette */}
        <Card className="lg:col-span-4">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Question Palette</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, idx) => {
                const answered = answers[q.id] !== undefined;
                const marked = markedIds.includes(q.id);
                const active = idx === currentIdx;

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    aria-label={`Jump to question ${idx + 1}`}
                    className={cn(
                      'relative flex h-10 items-center justify-center rounded-lg border font-mono text-xs font-bold transition-all',
                      active && 'ring-2 ring-[#22D3EE] ring-offset-2 ring-offset-card',
                      marked && answered
                        ? 'border-amber-400/60 bg-amber-500/20 text-amber-800 dark:text-amber-200'
                        : marked
                          ? 'border-amber-500/50 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                          : answered
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {idx + 1}
                    {marked && (
                      <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-400" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 border-t border-border pt-4 text-xs text-muted-foreground">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded bg-emerald-500/40 border border-emerald-500/60" />
                  Answered
                </span>
                <span className="font-mono font-semibold text-foreground">{answeredCount}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded bg-amber-500/35 border border-amber-500/60" />
                  Marked for Review
                </span>
                <span className="font-mono font-semibold text-foreground">{markedIds.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded bg-muted/60 border border-border" />
                  Unanswered
                </span>
                <span className="font-mono font-semibold text-foreground">{unansweredCount}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={submitOpen}
        onOpenChange={setSubmitOpen}
        title="Submit Assessment?"
        description={`You have answered ${answeredCount} of ${questions.length} questions (${markedIds.length} marked for review, ${unansweredCount} unanswered). Once submitted, the server will grade your attempt and unlock solutions immediately.`}
        confirmLabel="Submit & View Results"
        onConfirm={() => void finalizeAndSubmit(false)}
      />
    </div>
  );
}
