import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpenText,
  Calculator,
  CheckCircle2,
  GitBranch,
  Lock,
  Puzzle,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { APTITUDE_CATALOG_SUMMARY } from '@/data/aptitudeData';
import { INDIVIDUAL_TEST_PRICING } from '@/data/testPricingConfig';
import { useContentAccess } from '@/hooks/useContentAccess';
import { platformService } from '@/services/platformService';
import { useAppStore } from '@/store/appStore';
import { formatDateShort, formatDuration } from '@/utils/format';

const ICON_MAP = {
  Calculator,
  GitBranch,
  BookOpenText,
  Puzzle,
};

export default function AptitudeDashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['aptitude-overview'],
    queryFn: platformService.getAptitudeOverview,
  });

  const testAttempts = useAppStore((s) => s.testAttempts);
  const { canAccessTest } = useContentAccess();

  if (isLoading || !data) return <PageSkeleton />;

  const aptitudeAttempts = testAttempts.filter((a) => a.module === 'Aptitude');
  const completedTestIds = new Set(aptitudeAttempts.map((a) => a.testId));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Aptitude Preparation"
        description={`Explore ${APTITUDE_CATALOG_SUMMARY.totalTopics} topics and ${APTITUDE_CATALOG_SUMMARY.totalTests} distinct tests across Quantitative Aptitude, Logical Reasoning, Verbal Ability, and Puzzles. Tests 1 & 2 of every topic are FREE.`}
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Aptitude' }]}
        badge={
          <Badge variant="accent">
            {APTITUDE_CATALOG_SUMMARY.freeTests} Free · {APTITUDE_CATALOG_SUMMARY.paidTests} Paid
          </Badge>
        }
        actions={
          <Button asChild variant="outline">
            <Link to="/pricing">
              <Sparkles className="h-4 w-4 text-[#22D3EE]" />
              Pricing & Coupons
            </Link>
          </Button>
        }
      />

      {/* Transparent Pricing & Free Access Info Strip */}
      <Card className="p-4 bg-[#11192E]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent">Every Topic: 20 Tests</Badge>
            <span className="text-muted-foreground">
              <strong className="text-foreground">Tests 1–2 FREE</strong> per topic ·{' '}
              Standard <strong className="text-foreground">₹{INDIVIDUAL_TEST_PRICING.standard.priceInr}</strong> ·{' '}
              Intermediate <strong className="text-foreground">₹{INDIVIDUAL_TEST_PRICING.intermediate.priceInr}</strong> ·{' '}
              Advanced <strong className="text-foreground">₹{INDIVIDUAL_TEST_PRICING.advanced.priceInr}</strong>
            </span>
          </div>
          <span className="font-mono text-muted-foreground">
            Your progress: <strong className="text-foreground">{completedTestIds.size}</strong> / {APTITUDE_CATALOG_SUMMARY.totalTests} completed
          </span>
        </div>
      </Card>

      {/* Category Cards */}
      <div className="grid gap-5 md:grid-cols-2">
        {data.categories.map((cat) => {
          const Icon = ICON_MAP[cat.icon as keyof typeof ICON_MAP] ?? Calculator;
          const catTopics = data.topics.filter((t) => t.categoryId === cat.id);
          const catTests = data.tests.filter((t) => t.categoryId === cat.id);
          const freeCount = catTests.filter((t) => t.isFree).length;
          const paidCount = catTests.length - freeCount;
          const unlockedPaidCount = catTests.filter((t) => !t.isFree && canAccessTest(t)).length;
          const completedInCat = catTests.filter((t) => completedTestIds.has(t.id)).length;
          const progressPct = Math.round((completedInCat / Math.max(1, catTests.length)) * 100);

          return (
            <Card key={cat.id} className="flex flex-col justify-between hover:border-primary/40">
              <CardHeader className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-[#0F172A]"
                    style={{ color: cat.accentColor }}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <Badge variant="accent">{freeCount} FREE</Badge>
                    <Badge variant="default">
                      <Lock className="h-3 w-3" />
                      {paidCount} PAID
                      {unlockedPaidCount > 0 ? ` (${unlockedPaidCount} unlocked)` : ''}
                    </Badge>
                  </div>
                </div>
                <div>
                  <CardTitle className="text-lg">{cat.name}</CardTitle>
                  <CardDescription className="mt-1">{cat.description}</CardDescription>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">
                      {catTopics.length} Topics · {catTests.length} Timed Tests
                    </span>
                    <span className="font-mono font-semibold text-foreground">
                      {completedInCat}/{catTests.length} done ({progressPct}%)
                    </span>
                  </div>
                  <Progress value={progressPct} className="h-1.5" />
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <Button asChild variant="gradient" size="sm" className="flex-1">
                    <Link to={`/aptitude/${cat.id}/topics`}>
                      Select Topic ({catTopics.length})
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm" className="flex-1">
                    <Link to={`/aptitude/${cat.id}/tests`}>Browse All {catTests.length} Tests</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Recent Aptitude Attempts */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-400" />
              Your Aptitude Test History
            </CardTitle>
            <CardDescription>
              Completed attempts, accuracy, and question-wise solutions appear here automatically.
            </CardDescription>
          </div>
          {aptitudeAttempts.length > 0 && (
            <Button asChild variant="ghost" size="sm">
              <Link to="/activity">All Activity</Link>
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {aptitudeAttempts.length === 0 ? (
            <EmptyState
              icon={<Trophy className="h-5 w-5" />}
              title="No aptitude tests completed yet"
              description="Pick any category above and start Test #1 or Test #2 for free. Your scores, timing, and accuracy trends will appear right here."
              action={
                <Button asChild variant="gradient" size="sm">
                  <Link to="/aptitude/quantitative/topics">
                    Start with Quantitative Aptitude
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-border">
              {aptitudeAttempts.slice(0, 6).map((attempt) => (
                <div
                  key={attempt.id}
                  className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {attempt.testTitle}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatDateShort(attempt.completedAt)} · {attempt.correct}/
                      {attempt.totalQuestions} correct · Time: {formatDuration(attempt.timeTakenSeconds)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge variant="success">
                      <CheckCircle2 className="h-3 w-3" />
                      {attempt.accuracy}% Accuracy
                    </Badge>
                    <span className="font-mono text-sm font-bold text-[#22D3EE]">
                      {attempt.score}/{attempt.maxScore}
                    </span>
                    <Button asChild variant="outline" size="sm">
                      <Link to={`/aptitude/results/${attempt.id}`}>View Result</Link>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
