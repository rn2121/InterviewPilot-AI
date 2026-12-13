import { useEffect, useState } from 'react';
import {
  Award,
  Bookmark,
  CheckCircle2,
  ClipboardCheck,
  History,
  Send,
  Wrench,
  XCircle,
} from 'lucide-react';
import { Breadcrumbs } from '@/components/common/Breadcrumbs';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { MermaidDiagram } from '@/components/lld/MermaidDiagram';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SystemDesignSubmissionPanel } from '@/features/system-design/SystemDesignSubmissionPanel';
import {
  lldService,
  type LldDesignExampleSummary,
  type LldPracticeExercise,
  type LldPracticeHistoryItem,
  type LldPracticeSubmitResult,
} from '@/services/lldService';
import { useToast } from '@/store/toastStore';
import type { Difficulty } from '@/types';
import { cn } from '@/utils/cn';
import { formatDateShort } from '@/utils/format';

const EXERCISE_TYPES = [
  { key: 'ALL', label: 'All Types' },
  { key: 'MCQ', label: 'Topic MCQs' },
  { key: 'UML_IDENTIFICATION', label: 'UML Identification' },
  { key: 'PATTERN_SELECTION', label: 'Pattern Selection' },
  { key: 'SCENARIO', label: 'Scenarios' },
  { key: 'CONCEPTUAL', label: 'Conceptual' },
  { key: 'CLASS_DESIGN', label: 'Class Design' },
  { key: 'DESIGN_ASSIGNMENT', label: 'Assignments' },
] as const;

export default function LLDPracticePage({ embedded = false }: { embedded?: boolean }) {
  const { toast } = useToast();

  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [difficulty, setDifficulty] = useState<string>('ALL');
  const [exercises, setExercises] = useState<LldPracticeExercise[]>([]);
  const [history, setHistory] = useState<LldPracticeHistoryItem[]>([]);
  const [designExamples, setDesignExamples] = useState<LldDesignExampleSummary[]>([]);
  const [selectedProblemId, setSelectedProblemId] = useState<string>('lld-prob-parking-lot');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Per-exercise interactive answer state
  const [selectedOptions, setSelectedOptions] = useState<Record<string, number>>({});
  const [textAnswers, setTextAnswers] = useState<Record<string, string>>({});
  const [submitResults, setSubmitResults] = useState<Record<string, LldPracticeSubmitResult>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const loadExercises = () => {
    setLoading(true);
    setLoadError(null);
    Promise.all([
      lldService.listPracticeExercises({ type: typeFilter, difficulty, page: 0, size: 50 }),
      lldService.listPracticeHistory().catch(() => []),
      lldService.listDesignExamples().catch(() => []),
    ])
      .then(([exPage, hist, exList]) => {
        setExercises(Array.isArray(exPage?.items) ? exPage.items : []);
        setHistory(Array.isArray(hist) ? hist : []);
        const safeExamples = Array.isArray(exList) ? exList : [];
        setDesignExamples(safeExamples);
        if (safeExamples.length && !safeExamples.some((e) => e.problemId === selectedProblemId)) {
          setSelectedProblemId(safeExamples[0].problemId);
        }
      })
      .catch((err) => {
        setExercises([]);
        setLoadError(err instanceof Error ? err.message : 'Unable to load LLD practice exercises.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadExercises();
  }, [typeFilter, difficulty]);

  const handleSubmit = async (ex: LldPracticeExercise) => {
    const isOptionBased = ex.options && ex.options.length > 0;
    if (isOptionBased && selectedOptions[ex.id] === undefined) {
      toast({ tone: 'warning', title: 'Select an option', description: 'Pick an answer before submitting.' });
      return;
    }
    if (!isOptionBased && (textAnswers[ex.id] || '').trim().length < 25) {
      toast({
        tone: 'warning',
        title: 'Add more design detail',
        description: 'Please write at least 25 characters explaining your classes, patterns, or reasoning.',
      });
      return;
    }

    setSubmittingId(ex.id);
    try {
      const res = await lldService.submitPractice(
        ex.id,
        isOptionBased
          ? { selectedOptionIndex: selectedOptions[ex.id] }
          : { submittedText: textAnswers[ex.id].trim() }
      );
      setSubmitResults((prev) => ({ ...prev, [ex.id]: res }));
      setExercises((prev) =>
        prev.map((item) =>
          item.id === ex.id
            ? {
                ...item,
                attemptsCount: item.attemptsCount + 1,
                bestScore: Math.max(item.bestScore ?? 0, res.score),
                solved: item.solved || res.correct,
              }
            : item
        )
      );
      const updatedHist = await lldService.listPracticeHistory();
      setHistory(updatedHist || []);
      toast({
        tone: res.correct ? 'success' : 'warning',
        title: res.correct ? `Correct! Score: ${res.score}/100` : `Submitted — Score: ${res.score}/100`,
        description: 'Attempt persisted to PostgreSQL.',
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Submission failed',
        description: err instanceof Error ? err.message : 'Unable to grade exercise.',
      });
    } finally {
      setSubmittingId(null);
    }
  };

  const handleToggleBookmark = async (ex: LldPracticeExercise) => {
    try {
      const res = await lldService.toggleBookmark({
        itemKey: `lld-practice:${ex.id}`,
        title: ex.title,
        subtitle: `LLD Practice · ${ex.exerciseType}`,
        href: '/system-design/lld/practice',
      });
      setExercises((prev) => prev.map((i) => (i.id === ex.id ? { ...i, bookmarked: res.bookmarked } : i)));
      toast({
        tone: res.bookmarked ? 'success' : 'default',
        title: res.bookmarked ? 'Exercise bookmarked' : 'Bookmark removed',
      });
    } catch {
      toast({ tone: 'error', title: 'Unable to toggle bookmark' });
    }
  };

  const solvedCount = exercises.filter((e) => e.solved).length;
  const avgScore =
    history.length > 0 ? Math.round(history.reduce((s, h) => s + h.score, 0) / history.length) : 0;

  return (
    <div className="space-y-6">
      {!embedded && (
        <>
          <Breadcrumbs
            items={[
              { label: 'Low-Level Design', href: '/system-design/lld' },
              { label: 'Practice & Assessment' },
            ]}
          />

          <div className="rounded-2xl border border-border bg-card p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <Badge variant="default">LLD Practice Studio</Badge>
                <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground">
                  LLD Practice &amp; Assessment
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Test your mastery with server-graded MCQs, UML identification, Pattern Selection, Scenario drills, Class
                  Design exercises, and Real-World LLD Assignments.
                </p>
              </div>
              <div className="flex gap-3">
                <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-center">
                  <p className="text-xs text-muted-foreground">Solved</p>
                  <p className="text-xl font-bold text-foreground">
                    {solvedCount}/{exercises.length}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-center">
                  <p className="text-xs text-muted-foreground">Avg Score</p>
                  <p className="text-xl font-bold text-primary">{avgScore}%</p>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      <Tabs defaultValue="exercises" className="space-y-5">
        <TabsList>
          <TabsTrigger value="exercises">
            <ClipboardCheck className="mr-1.5 h-4 w-4" /> Interactive Exercises ({exercises.length})
          </TabsTrigger>
          <TabsTrigger value="assignments">
            <Wrench className="mr-1.5 h-4 w-4" /> Real-World Design Submissions (14)
          </TabsTrigger>
          <TabsTrigger value="history">
            <History className="mr-1.5 h-4 w-4" /> Attempt History ({history.length})
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Interactive Practice Exercises */}
        <TabsContent value="exercises" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {EXERCISE_TYPES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTypeFilter(t.key)}
                  className={cn(
                    'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                    typeFilter === t.key
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border bg-card text-muted-foreground hover:text-foreground'
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5">
              {(['ALL', 'Easy', 'Medium', 'Hard'] as const).map((d) => (
                <Button key={d} size="sm" variant={difficulty === d ? 'default' : 'outline'} onClick={() => setDifficulty(d)}>
                  {d === 'ALL' ? 'All' : d}
                </Button>
              ))}
            </div>
          </div>

          {loading ? (
            <PageSkeleton />
          ) : loadError ? (
            <ErrorState
              title="Unable to load LLD Practice Exercises"
              description={loadError}
              onRetry={loadExercises}
            />
          ) : exercises.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck className="h-6 w-6" />}
              title="No exercises match these filters"
              description="Reset filters to view all LLD practice questions."
            />
          ) : (
            <div className="space-y-4">
              {exercises.map((ex, idx) => {
                const isOptionBased = ex.options && ex.options.length > 0;
                const res = submitResults[ex.id];
                return (
                  <Card key={ex.id}>
                    <CardHeader className="pb-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-muted-foreground">#{idx + 1}</span>
                            <Badge variant="outline">{ex.exerciseType.replace(/_/g, ' ')}</Badge>
                            <DifficultyBadge difficulty={ex.difficulty as Difficulty} />
                            {ex.solved && (
                              <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
                                <CheckCircle2 className="mr-1 h-3 w-3" /> Solved ({ex.bestScore}/100)
                              </Badge>
                            )}
                          </div>
                          <CardTitle className="text-base">{ex.title}</CardTitle>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          aria-label="Bookmark exercise"
                          onClick={() => void handleToggleBookmark(ex)}
                          className={cn(ex.bookmarked && 'border-primary/40 bg-primary/15 text-primary')}
                        >
                          <Bookmark className={cn('h-3.5 w-3.5', ex.bookmarked && 'fill-current')} />
                        </Button>
                      </div>
                      <CardDescription className="pt-1 text-sm leading-relaxed text-foreground/90">
                        {ex.prompt}
                      </CardDescription>
                    </CardHeader>

                    <CardContent className="space-y-4 pt-0">
                      {ex.diagramMermaid && (
                        <MermaidDiagram title="Analyze This Diagram" chart={ex.diagramMermaid} />
                      )}

                      {isOptionBased ? (
                        <div className="space-y-2">
                          {ex.options.map((opt, oi) => {
                            const picked = selectedOptions[ex.id] === oi;
                            const isCorrectOpt = res && res.correctOptionIndex === oi;
                            const isWrongPicked = res && picked && !res.correct;
                            return (
                              <button
                                key={oi}
                                type="button"
                                onClick={() => setSelectedOptions((prev) => ({ ...prev, [ex.id]: oi }))}
                                className={cn(
                                  'flex w-full items-start gap-3 rounded-xl border p-3 text-left text-sm transition-colors',
                                  isCorrectOpt
                                    ? 'border-emerald-500/60 bg-emerald-500/10 text-foreground'
                                    : isWrongPicked
                                      ? 'border-rose-500/60 bg-rose-500/10 text-foreground'
                                      : picked
                                        ? 'border-primary bg-primary/10 text-foreground'
                                        : 'border-border bg-muted/20 text-foreground/90 hover:border-primary/40'
                                )}
                              >
                                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-xs font-semibold">
                                  {String.fromCharCode(65 + oi)}
                                </span>
                                <span>{opt}</span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <textarea
                          value={textAnswers[ex.id] || ''}
                          onChange={(e) => setTextAnswers((prev) => ({ ...prev, [ex.id]: e.target.value }))}
                          rows={4}
                          placeholder="Write your classes, interfaces, relationships, design patterns, and concurrency approach..."
                          className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                        />
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground">
                          {ex.attemptsCount > 0 ? `${ex.attemptsCount} prior attempt(s)` : 'Not attempted yet'}
                        </span>
                        <Button
                          size="sm"
                          disabled={submittingId === ex.id}
                          onClick={() => void handleSubmit(ex)}
                        >
                          <Send className="h-3.5 w-3.5" />
                          {submittingId === ex.id ? 'Grading...' : 'Submit Answer'}
                        </Button>
                      </div>

                      {/* Graded Result Panel */}
                      {res && (
                        <div
                          className={cn(
                            'space-y-3 rounded-xl border p-4 text-sm',
                            res.correct
                              ? 'border-emerald-500/35 bg-emerald-500/5'
                              : 'border-amber-500/35 bg-amber-500/5'
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 font-semibold">
                              {res.correct ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                              ) : (
                                <XCircle className="h-4 w-4 text-amber-400" />
                              )}
                              <span>{res.correct ? 'Passed / Correct' : 'Review Recommended'}</span>
                            </div>
                            <Badge variant="outline">Score: {res.score} / {res.maxScore}</Badge>
                          </div>

                          <div>
                            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                              Reference Model Answer
                            </p>
                            <p className="mt-1 text-foreground">{res.modelAnswer}</p>
                          </div>

                          <div>
                            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Detailed Explanation
                            </p>
                            <p className="mt-1 text-foreground/90">{res.detailedExplanation}</p>
                          </div>

                          {res.feedback.matchedConcepts && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {res.feedback.matchedConcepts.map((c) => (
                                <Badge
                                  key={c}
                                  variant="outline"
                                  className="border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                                >
                                  ✓ {c}
                                </Badge>
                              ))}
                              {(res.feedback.suggestedConceptsToAdd || []).map((c) => (
                                <Badge key={c} variant="outline" className="border-amber-500/40 text-amber-400">
                                  + Consider: {c}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* Tab 2: Full Real-World LLD Submission Workspace (Reuses existing PostgreSQL SystemDesignSubmissionPanel) */}
        <TabsContent value="assignments" className="space-y-4">
          <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Select LLD System ({designExamples.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {designExamples.map((ex) => (
                  <button
                    key={ex.problemId}
                    type="button"
                    onClick={() => setSelectedProblemId(ex.problemId)}
                    className={cn(
                      'flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors',
                      selectedProblemId === ex.problemId
                        ? 'border-primary bg-primary/15 font-semibold text-primary'
                        : 'border-border bg-card text-foreground hover:bg-muted/40'
                    )}
                  >
                    <span className="truncate">{ex.title}</span>
                    {ex.submissionCount > 0 && <Badge variant="outline">{ex.submissionCount}</Badge>}
                  </button>
                ))}
              </CardContent>
            </Card>

            <div className="min-w-0">
              <SystemDesignSubmissionPanel problemId={selectedProblemId} trackLabel="LLD" />
            </div>
          </div>
        </TabsContent>

        {/* Tab 3: Attempt History */}
        <TabsContent value="history">
          {history.length === 0 ? (
            <EmptyState
              icon={<Award className="h-6 w-6" />}
              title="No practice attempts yet"
              description="Submit an answer in the Interactive Exercises tab to build your persisted attempt history."
            />
          ) : (
            <Card>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      <th className="px-4 py-3 font-semibold">Exercise</th>
                      <th className="px-4 py-3 font-semibold">Type</th>
                      <th className="px-4 py-3 font-semibold">Result</th>
                      <th className="px-4 py-3 font-semibold">Score</th>
                      <th className="px-4 py-3 font-semibold">Attempted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.attemptId} className="border-b border-border/60">
                        <td className="px-4 py-3 font-medium text-foreground">{h.exerciseTitle}</td>
                        <td className="px-4 py-3 text-muted-foreground">{h.exerciseType.replace(/_/g, ' ')}</td>
                        <td className="px-4 py-3">
                          {h.correct ? (
                            <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
                              Correct
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="border-amber-500/40 text-amber-400">
                              Needs Review
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 font-semibold">
                          {h.score}/{h.maxScore}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{formatDateShort(h.attemptedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
