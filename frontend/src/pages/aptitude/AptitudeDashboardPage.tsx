import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Award,
  BookOpenText,
  Calculator,
  CheckCircle2,
  Clock,
  FileQuestion,
  GitBranch,
  Lock,
  Play,
  Puzzle,
  Search,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { PaidLockTooltip } from '@/components/common/LockedContentGate';
import { PageHeader } from '@/components/common/PageHeader';
import { PurchaseModal, type CheckoutItem } from '@/components/common/PurchaseModal';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/States';
import { AccessBadge, DifficultyBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { INDIVIDUAL_TEST_PRICING } from '@/data/testPricingConfig';
import { useContentAccess } from '@/hooks/useContentAccess';
import { isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { platformService } from '@/services/platformService';
import { workspaceService } from '@/services/workspaceService';
import { useAppStore } from '@/store/appStore';
import { formatCurrencyINR, formatDateShort, formatDuration } from '@/utils/format';

const ICON_MAP = {
  Calculator,
  GitBranch,
  BookOpenText,
  Puzzle,
};

export default function AptitudeDashboardPage() {
  const navigate = useNavigate();
  const hasLiveBackend = isBackendApiEnabled() && Boolean(tokenStorage.get());
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['aptitude-overview'],
    queryFn: platformService.getAptitudeOverview,
  });
  const { data: aptModuleProgress } = useQuery({
    queryKey: ['workspace-module-progress', 'APTITUDE'],
    queryFn: () => workspaceService.getModuleProgress('APTITUDE'),
    enabled: hasLiveBackend,
    staleTime: 30_000,
  });

  const testAttempts = useAppStore((s) => s.testAttempts);
  const { canAccessTest, getTestAccessStatus, getContentPrice } = useContentAccess();
  const [checkoutItem, setCheckoutItem] = useState<CheckoutItem | null>(null);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogCategory, setCatalogCategory] = useState<string>('all');
  const [catalogDifficulty, setCatalogDifficulty] = useState<string>('All');
  const [visibleLimit, setVisibleLimit] = useState(24);

  const bestScoreByTest = useMemo(() => {
    const map = new Map<string, { score: number; maxScore: number; accuracy: number; attemptId: string }>();
    for (const att of testAttempts) {
      const prev = map.get(att.testId);
      if (!prev || att.score > prev.score) {
        map.set(att.testId, {
          score: att.score,
          maxScore: att.maxScore,
          accuracy: att.accuracy,
          attemptId: att.id,
        });
      }
    }
    return map;
  }, [testAttempts]);

  const filteredCatalogTests = useMemo(() => {
    if (!data) return [];
    const q = catalogSearch.trim().toLowerCase();
    return data.tests.filter((t) => {
      if (catalogCategory !== 'all' && t.categoryId !== catalogCategory) return false;
      if (catalogDifficulty !== 'All' && t.difficulty !== catalogDifficulty) return false;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !t.topicName.toLowerCase().includes(q) &&
        !t.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data, catalogSearch, catalogCategory, catalogDifficulty]);

  if (isLoading) return <PageSkeleton />;
  if (isError || !data) {
    return (
      <ErrorState
        title="Unable to load Aptitude catalog"
        description="We could not load the aptitude categories and tests right now. Please try again."
        onRetry={() => void refetch()}
      />
    );
  }

  const totalTests = data.tests.length;
  const freeTestsTotal = data.tests.filter((t) => t.isFree).length;
  const paidTestsTotal = totalTests - freeTestsTotal;
  const aptitudeAttempts = testAttempts.filter((a) => a.module === 'Aptitude');
  const completedTestIds = new Set(aptitudeAttempts.map((a) => a.testId));

  return (
    <div className="space-y-6">
      <PageHeader
        tone="emerald"
        title="Aptitude Preparation"
        description={`Explore ${data.topics.length} topics and ${totalTests} distinct tests across Quantitative Aptitude, Logical Reasoning, Verbal Ability, Puzzles, and Data Interpretation.`}
        motivation="Consistency beats speed. Improve your accuracy one question at a time."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Aptitude' }]}
        badge={
          <Badge variant="accent">
            {freeTestsTotal} Free · {paidTestsTotal} Paid ({totalTests} Total)
          </Badge>
        }
        actions={
          <Button asChild variant="emerald" size="default">
            <Link to="/pricing">
              <Sparkles className="h-4 w-4" />
              Pricing &amp; Coupons
            </Link>
          </Button>
        }
      />

      {/* Dedicated Backend-Persisted Aptitude Module Progress Dashboard */}
      {aptModuleProgress?.aptitude && (
        <Card className="border-border bg-card/80" data-testid="aptitude-module-progress">
          <CardContent className="p-5 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-xl border border-border/80 bg-muted/35 p-3.5">
                <p className="text-[11px] font-medium text-muted-foreground">Topics Progress</p>
                <p className="mt-1 font-mono text-lg font-extrabold text-primary dark:text-[#A78BFA]">
                  {aptModuleProgress.aptitude.completedTopics} / {aptModuleProgress.aptitude.totalTopics}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {aptModuleProgress.aptitude.remainingTopics} remaining
                </p>
              </div>
              <div className="rounded-xl border border-border/80 bg-muted/35 p-3.5">
                <p className="text-[11px] font-medium text-muted-foreground">Tests Attempted</p>
                <p className="mt-1 font-mono text-lg font-extrabold text-emerald-600 dark:text-[#34D399]">
                  {aptModuleProgress.aptitude.testsAttempted} / {aptModuleProgress.aptitude.totalTests}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {aptModuleProgress.aptitude.testsRemaining} remaining
                </p>
              </div>
              <div className="rounded-xl border border-border/80 bg-muted/35 p-3.5">
                <p className="text-[11px] font-medium text-muted-foreground">Accuracy</p>
                <p className="mt-1 font-mono text-lg font-extrabold text-foreground">
                  {aptModuleProgress.aptitude.accuracyPercent !== null
                    ? `${aptModuleProgress.aptitude.accuracyPercent}%`
                    : 'Not Tested'}
                </p>
                <p className="text-[11px] text-muted-foreground">From submitted tests</p>
              </div>
              <div className="rounded-xl border border-border/80 bg-muted/35 p-3.5 lg:col-span-2 flex flex-col justify-between gap-2">
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {aptModuleProgress.aptitude.strongTopics.length > 0 ? (
                    aptModuleProgress.aptitude.strongTopics.slice(0, 2).map((t) => (
                      <Badge key={t} variant="success">
                        Strong: {t}
                      </Badge>
                    ))
                  ) : null}
                  {aptModuleProgress.aptitude.weakTopics.length > 0 ? (
                    aptModuleProgress.aptitude.weakTopics.slice(0, 2).map((t) => (
                      <Badge key={t} variant="warning">
                        Needs Focus: {t}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-muted-foreground">
                      Complete a free starter drill to surface strong &amp; weak aptitude areas.
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Button asChild variant="success" size="sm">
                    <Link to="/aptitude/quantitative/topics">
                      Continue Preparation
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Transparent Pricing & Free Access Info Strip */}
      <Card className="studio-card p-4 bg-[#F3E8FF]/45 dark:bg-[#141D35]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent">Complete {totalTests}-Test Catalogue Restored</Badge>
            <span className="text-muted-foreground">
              <strong className="text-foreground">Free starter tests</strong> per topic ·{' '}
              Standard <strong className="text-foreground">₹{INDIVIDUAL_TEST_PRICING.standard.priceInr}</strong> ·{' '}
              Intermediate <strong className="text-foreground">₹{INDIVIDUAL_TEST_PRICING.intermediate.priceInr}</strong> ·{' '}
              Advanced <strong className="text-foreground">₹{INDIVIDUAL_TEST_PRICING.advanced.priceInr}</strong>
            </span>
          </div>
          <span className="font-mono text-muted-foreground">
            Your progress: <strong className="text-foreground">{completedTestIds.size}</strong> / {totalTests} completed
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
            <Card key={cat.id} className="studio-card flex flex-col justify-between hover:border-primary/45">
              <CardHeader className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div
                    className="studio-icon flex h-12 w-12 items-center justify-center rounded-2xl border border-border/70 bg-[#F3E8FF]/70 dark:bg-[#192442]"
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

      {/* Complete Searchable Aptitude Test Cards (Free + Locked with Unlock & Pay) */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-bold text-foreground">
              All Aptitude Tests ({filteredCatalogTests.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              Free tests launch immediately. Locked tests require server-verified Razorpay payment via Unlock &amp; Pay.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={catalogSearch}
                onChange={(e) => {
                  setCatalogSearch(e.target.value);
                  setVisibleLimit(24);
                }}
                placeholder="Search any test or topic..."
                className="h-9 pl-9 text-xs"
              />
            </div>
            {(['All', 'Easy', 'Medium', 'Hard'] as const).map((diff) => (
              <Button
                key={diff}
                size="sm"
                variant={catalogDifficulty === diff ? 'default' : 'outline'}
                onClick={() => {
                  setCatalogDifficulty(diff);
                  setVisibleLimit(24);
                }}
              >
                {diff}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <Button
            size="sm"
            variant={catalogCategory === 'all' ? 'secondary' : 'ghost'}
            onClick={() => setCatalogCategory('all')}
          >
            All Categories ({data.tests.length})
          </Button>
          {data.categories.map((cat) => (
            <Button
              key={cat.id}
              size="sm"
              variant={catalogCategory === cat.id ? 'secondary' : 'ghost'}
              onClick={() => {
                setCatalogCategory(cat.id);
                setVisibleLimit(24);
              }}
            >
              {cat.shortName}
            </Button>
          ))}
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredCatalogTests.slice(0, visibleLimit).map((test) => {
            const unlocked = canAccessTest(test);
            const accessStatus = getTestAccessStatus(test);
            const price = getContentPrice(test.id, test.priceInr);
            const best = bestScoreByTest.get(test.id);
            const openUnlock = () =>
              setCheckoutItem({
                itemId: test.id,
                itemTitle: test.title,
                itemType: 'Aptitude Test',
                contentType: 'aptitude_test',
                amountInr: price,
                description: test.description,
                onStartActionLabel: 'Start Unlocked Test',
                onStartAction: () => navigate(`/aptitude/test/${test.id}/instructions`),
              });

            return (
              <PaidLockTooltip key={test.id} locked={!unlocked} priceInr={price}>
                <div className="studio-card flex h-full flex-col justify-between rounded-2xl border border-border bg-card p-4 space-y-3 hover:border-primary/45">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <DifficultyBadge difficulty={test.difficulty} />
                        <Badge variant="outline" className="text-[10px]">
                          {test.topicName}
                        </Badge>
                      </div>
                      <AccessBadge
                        isFree={test.isFree}
                        isUnlocked={unlocked}
                        priceInr={price}
                        accessStatus={accessStatus}
                      />
                    </div>
                    <h3 className="text-sm font-bold text-foreground line-clamp-2">{test.title}</h3>
                    <p className="text-xs text-muted-foreground line-clamp-2">{test.description}</p>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <FileQuestion className="h-3.5 w-3.5 text-primary" /> {test.questionCount} Qs
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-sky-600 dark:text-[#22D3EE]" /> {test.durationMinutes} min
                      </span>
                      {best && (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-[#34D399] font-semibold">
                          <Award className="h-3.5 w-3.5" /> Best: {best.accuracy}%
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-border/60">
                    {unlocked ? (
                      <Button asChild size="sm" variant="gradient" className="w-full">
                        <Link to={`/aptitude/test/${test.id}/instructions`}>
                          <Play className="h-3.5 w-3.5" />
                          {best ? 'Retake Test' : 'Start Free Test'}
                        </Link>
                      </Button>
                    ) : (
                      <Button size="sm" variant="default" className="w-full" onClick={openUnlock}>
                        <Lock className="h-3.5 w-3.5" />
                        Unlock &amp; Pay · {formatCurrencyINR(price)}
                      </Button>
                    )}
                  </div>
                </div>
              </PaidLockTooltip>
            );
          })}
        </div>

        {filteredCatalogTests.length > visibleLimit && (
          <div className="flex justify-center pt-2">
            <Button variant="outline" onClick={() => setVisibleLimit((n) => n + 24)}>
              Load More Tests ({filteredCatalogTests.length - visibleLimit} remaining)
            </Button>
          </div>
        )}
      </Card>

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
      <PurchaseModal
        item={checkoutItem}
        open={Boolean(checkoutItem)}
        onOpenChange={(open) => !open && setCheckoutItem(null)}
      />
    </div>
  );
}
