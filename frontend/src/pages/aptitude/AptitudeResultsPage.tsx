import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Lightbulb,
  RotateCcw,
  Target,
  Trophy,
  XCircle,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { StatCard } from '@/components/common/StatCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { APTITUDE_CATEGORIES, getAptitudeTestById } from '@/data/aptitudeData';
import { CORE_SUBJECTS } from '@/data/coreSubjectsData';
import { isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { platformService } from '@/services/platformService';
import { useAppStore } from '@/store/appStore';
import type { TestAttemptResult } from '@/types';
import { cn } from '@/utils/cn';
import { formatDateShort, formatDuration } from '@/utils/format';

export default function AptitudeResultsPage() {
  const { attemptId = '' } = useParams<{ attemptId: string }>();
  const theme = useAppStore((s) => s.theme);
  const isDark = theme === 'dark';
  const cachedAttempt = useAppStore((s) => s.testAttempts.find((a) => a.id === attemptId));

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attemptId);
  const shouldFetchBackend =
    isBackendApiEnabled() &&
    Boolean(tokenStorage.get()) &&
    isUuid &&
    (!cachedAttempt || !cachedAttempt.gradedReview || cachedAttempt.gradedReview.length === 0);

  const { data: backendResult, isLoading } = useQuery({
    queryKey: ['aptitude-attempt-result', attemptId],
    queryFn: () => platformService.getAptitudeAttemptResult(attemptId),
    enabled: shouldFetchBackend,
  });

  if (isLoading && !cachedAttempt) {
    return <PageSkeleton />;
  }

  const attempt: TestAttemptResult | undefined = backendResult
    ? {
        id: backendResult.attemptId,
        testId: backendResult.testId,
        testTitle: backendResult.testTitle,
        module: backendResult.testId.startsWith('core-') ? 'Core Subjects' : 'Aptitude',
        completedAt: backendResult.completedAt || new Date().toISOString(),
        totalQuestions: backendResult.totalQuestions,
        attempted: backendResult.attempted,
        correct: backendResult.correct,
        incorrect: backendResult.incorrect,
        unanswered: backendResult.unanswered,
        score: Number(backendResult.score),
        maxScore: Number(backendResult.maxScore),
        accuracy: backendResult.accuracyPercent,
        timeTakenSeconds: backendResult.timeTakenSeconds,
        answers: Object.fromEntries(
          (backendResult.review ?? [])
            .filter((r) => r.selectedIndex !== null && r.selectedIndex !== undefined)
            .map((r) => [r.id, r.selectedIndex as number])
        ),
        markedForReview: (backendResult.review ?? [])
          .filter((r) => r.markedForReview)
          .map((r) => r.id),
        topicBreakdown: backendResult.topicBreakdown ?? [],
        gradedReview: backendResult.review ?? [],
      }
    : cachedAttempt;

  if (!attempt) {
    return (
      <ErrorState
        title="Result not found"
        description="We could not locate this attempt. Check your My Activity history to review completed tests."
      />
    );
  }

  const aptTest = getAptitudeTestById(attempt.testId);
  const coreMock = CORE_SUBJECTS.flatMap((s) => s.mockTests).find((m) => m.id === attempt.testId);
  const sourceTest = aptTest ?? coreMock ?? null;
  const category = aptTest ? APTITUDE_CATEGORIES.find((c) => c.id === aptTest.categoryId) : null;

  const breadcrumbs = aptTest
    ? [
        { label: 'Dashboard', href: '/dashboard' },
        { label: 'Aptitude', href: '/aptitude' },
        { label: category?.name ?? 'Category', href: `/aptitude/${aptTest.categoryId}/topics` },
        {
          label: aptTest.topicName,
          href: `/aptitude/${aptTest.categoryId}/topics/${aptTest.topicId}/tests`,
        },
        { label: `Test #${String(aptTest.testNumber).padStart(2, '0')}`, href: `/aptitude/test/${aptTest.id}` },
        { label: 'Result' },
      ]
    : [
        { label: 'Dashboard', href: '/dashboard' },
        { label: 'Core Subjects', href: '/core-subjects' },
        { label: 'Result' },
      ];

  const weakTopics = attempt.topicBreakdown.filter((t) => t.accuracy < 75);
  const recommendations =
    weakTopics.length > 0
      ? weakTopics.map(
          (w) =>
            `Revisit ${w.topic} (${w.correct}/${w.total} correct) — practice 10 untimed shortcut drills before re-attempting.`
        )
      : [
          'Strong accuracy across every topic tested! Challenge yourself with a Hard Pro timed mock next.',
          'Focus on cutting average time per question by 10–15% to build extra buffer for review.',
        ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assessment Performance Report"
        description={`${attempt.testTitle} · Completed ${formatDateShort(attempt.completedAt)}`}
        breadcrumbs={breadcrumbs}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link to={`/aptitude/test/${attempt.testId}/instructions`}>
                <RotateCcw className="h-4 w-4" />
                Retake Test
              </Link>
            </Button>
            <Button asChild variant="gradient">
              <Link to="/aptitude">
                More Tests
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        }
      />

      {/* Top Score KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Score"
          value={`${attempt.score} / ${attempt.maxScore}`}
          helper={`${Math.round((attempt.score / Math.max(1, attempt.maxScore)) * 100)}% of max marks`}
          icon={<Trophy className="h-5 w-5" />}
          accentClass="bg-primary/15 text-[#A78BFA]"
        />
        <StatCard
          label="Accuracy"
          value={`${attempt.accuracy}%`}
          helper={`${attempt.attempted} of ${attempt.totalQuestions} attempted`}
          icon={<Target className="h-5 w-5" />}
          accentClass="bg-[#22D3EE]/15 text-[#67E8F9]"
        />
        <StatCard
          label="Correct / Incorrect"
          value={`${attempt.correct} / ${attempt.incorrect}`}
          helper={`${attempt.unanswered} unanswered`}
          icon={<CheckCircle2 className="h-5 w-5" />}
          accentClass="bg-emerald-500/15 text-emerald-400"
        />
        <StatCard
          label="Time Taken"
          value={formatDuration(attempt.timeTakenSeconds)}
          helper={`~${Math.round(attempt.timeTakenSeconds / Math.max(1, attempt.totalQuestions))}s per question`}
          icon={<Clock className="h-5 w-5" />}
          accentClass="bg-[#4F8CFF]/15 text-[#93B8FF]"
        />
      </div>

      {/* Topic-wise Chart & Recommendations */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Topic-wise Accuracy Breakdown</CardTitle>
            <CardDescription>Identify high-leverage topics to boost your next score.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={attempt.topicBreakdown}
                  margin={{ top: 8, right: 16, left: -12, bottom: 8 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={isDark ? '#27334B' : '#E2E8F0'}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="topic"
                    tick={{ fill: isDark ? '#94A3B8' : '#475569', fontSize: 11 }}
                    axisLine={{ stroke: isDark ? '#27334B' : '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fill: isDark ? '#94A3B8' : '#475569', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    unit="%"
                  />
                  <RechartsTooltip
                    contentStyle={
                      isDark
                        ? {
                            backgroundColor: '#131C31',
                            borderColor: '#27334B',
                            borderRadius: '10px',
                            color: '#F8FAFC',
                          }
                        : {
                            backgroundColor: '#FFFFFF',
                            borderColor: '#CBD5E1',
                            borderRadius: '10px',
                            color: '#0F172A',
                          }
                    }
                  />
                  <Bar dataKey="accuracy" fill="#7657F6" radius={[6, 6, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-amber-400" />
              Recommended Improvements
            </CardTitle>
            <CardDescription>Actionable next steps generated from your attempt.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {recommendations.map((tip, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-border/80 bg-muted/35 p-3.5 text-sm leading-relaxed text-muted-foreground"
              >
                <span className="mr-2 font-mono text-xs font-bold text-primary dark:text-[#22D3EE]">0{idx + 1}</span>
                {tip}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Question-wise Solutions (Authoritative Server Review first, fallback to catalog metadata) */}
      {(attempt.gradedReview && attempt.gradedReview.length > 0 ? attempt.gradedReview : sourceTest?.questions ?? []).length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Question-wise Solutions & Shortcuts</CardTitle>
            <CardDescription>
              Compare your selected response against the server-verified solution and exam shortcut.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {(attempt.gradedReview && attempt.gradedReview.length > 0
              ? attempt.gradedReview
              : (sourceTest?.questions ?? []).map((q) => ({
                  id: q.id,
                  topicName: q.topicName,
                  question: q.question,
                  options: q.options,
                  selectedIndex: attempt.answers[q.id] ?? null,
                  correctIndex: q.correctIndex,
                  correct: attempt.answers[q.id] === q.correctIndex,
                  markedForReview: attempt.markedForReview.includes(q.id),
                  explanation: q.explanation,
                  shortcutTip: q.shortcutTip ?? null,
                }))
            ).map((q, idx) => {
              const userChoice = q.selectedIndex !== null && q.selectedIndex !== undefined ? q.selectedIndex : undefined;
              const isCorrect = userChoice === q.correctIndex;
              const isUnanswered = userChoice === undefined;

              return (
                <div
                  key={q.id}
                  className="rounded-xl border border-border/80 bg-muted/35 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">Q{idx + 1}</Badge>
                      <Badge variant="secondary">{q.topicName}</Badge>
                    </div>
                    {isUnanswered ? (
                      <Badge variant="muted">Unanswered</Badge>
                    ) : isCorrect ? (
                      <Badge variant="success">
                        <CheckCircle2 className="h-3 w-3" />
                        Correct
                      </Badge>
                    ) : (
                      <Badge variant="destructive">
                        <XCircle className="h-3 w-3" />
                        Incorrect
                      </Badge>
                    )}
                  </div>

                  <p className="text-sm font-medium leading-relaxed text-foreground">{q.question}</p>

                  <div className="grid gap-2 sm:grid-cols-2">
                    {q.options.map((opt, optIdx) => {
                      const isAnswer = optIdx === q.correctIndex;
                      const isUserWrong = userChoice === optIdx && !isAnswer;
                      return (
                        <div
                          key={optIdx}
                          className={cn(
                            'rounded-lg border px-3 py-2 text-xs',
                            isAnswer
                              ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300 font-medium'
                              : isUserWrong
                                ? 'border-rose-500/40 bg-rose-500/12 text-rose-300'
                                : 'border-border/60 bg-card/40 text-muted-foreground'
                          )}
                        >
                          <span className="mr-2 font-mono font-bold">
                            {String.fromCharCode(65 + optIdx)}.
                          </span>
                          {opt}
                        </div>
                      );
                    })}
                  </div>

                  <div className="rounded-lg border border-border/80 bg-card/60 p-3 text-xs leading-relaxed text-muted-foreground">
                    <p>
                      <strong className="text-foreground">Explanation:</strong> {q.explanation}
                    </p>
                    {q.shortcutTip && (
                      <p className="mt-1.5 text-[#67E8F9]">
                        <strong>Shortcut:</strong> {q.shortcutTip}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
