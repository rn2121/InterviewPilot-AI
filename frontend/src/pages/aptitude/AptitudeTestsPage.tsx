import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Eye,
  FileQuestion,
  Lock,
  Play,
  Search,
} from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PaidLockTooltip } from '@/components/common/LockedContentGate';
import { PageHeader } from '@/components/common/PageHeader';
import { PurchaseModal, type CheckoutItem } from '@/components/common/PurchaseModal';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/States';
import { AccessBadge, DifficultyBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useContentAccess } from '@/hooks/useContentAccess';
import { platformService } from '@/services/platformService';
import { useAppStore } from '@/store/appStore';
import type { AptitudeCategoryId, Difficulty } from '@/types';
import { cn } from '@/utils/cn';
import { formatCurrencyINR } from '@/utils/format';

export default function AptitudeTestsPage() {
  const { categoryId = 'quantitative', topicId: paramTopicId } = useParams<{
    categoryId: AptitudeCategoryId;
    topicId?: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const effectiveTopicId = paramTopicId ?? searchParams.get('topic') ?? 'all';

  const [searchQuery, setSearchQuery] = useState('');
  const [accessFilter, setAccessFilter] = useState<'all' | 'free' | 'paid' | 'unlocked'>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<'All' | Difficulty>('All');
  const [checkoutItem, setCheckoutItem] = useState<CheckoutItem | null>(null);

  const {
    canAccessTest,
    getTestAccessStatus,
    getContentPrice,
    entitlements,
    isProSubscriber,
  } = useContentAccess();
  const testAttempts = useAppStore((s) => s.testAttempts);

  const { data, isLoading } = useQuery({
    queryKey: ['aptitude-category', categoryId],
    queryFn: () => platformService.getAptitudeCategoryBundle(categoryId as AptitudeCategoryId),
  });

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

  const activeTopic = useMemo(
    () => data?.topics.find((t) => t.id === effectiveTopicId) ?? null,
    [data, effectiveTopicId]
  );

  const filteredTests = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.tests.filter((test) => {
      if (effectiveTopicId !== 'all' && test.topicId !== effectiveTopicId) return false;
      const unlocked = canAccessTest(test);
      if (accessFilter === 'free' && !test.isFree) return false;
      if (accessFilter === 'paid' && test.isFree) return false;
      if (accessFilter === 'unlocked' && !unlocked) return false;
      if (difficultyFilter !== 'All' && test.difficulty !== difficultyFilter) return false;
      if (
        q &&
        !test.title.toLowerCase().includes(q) &&
        !test.description.toLowerCase().includes(q) &&
        !test.topicName.toLowerCase().includes(q) &&
        !test.tags.some((t) => t.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [
    data,
    effectiveTopicId,
    accessFilter,
    difficultyFilter,
    searchQuery,
    canAccessTest,
    entitlements,
    isProSubscriber,
  ]);

  if (isLoading) return <PageSkeleton />;
  if (!data?.category) {
    return <ErrorState title="Category not found" />;
  }

  const baseCount =
    effectiveTopicId === 'all'
      ? data.tests.length
      : data.tests.filter((t) => t.topicId === effectiveTopicId).length;
  const freeInScope = data.tests.filter(
    (t) => (effectiveTopicId === 'all' || t.topicId === effectiveTopicId) && t.isFree
  ).length;
  const paidInScope = baseCount - freeInScope;

  const breadcrumbs = activeTopic
    ? [
        { label: 'Dashboard', href: '/dashboard' },
        { label: 'Aptitude', href: '/aptitude' },
        { label: data.category.name, href: `/aptitude/${data.category.id}/topics` },
        { label: activeTopic.name },
      ]
    : [
        { label: 'Dashboard', href: '/dashboard' },
        { label: 'Aptitude', href: '/aptitude' },
        { label: data.category.name, href: `/aptitude/${data.category.id}/topics` },
        { label: 'All Tests' },
      ];

  const handleTopicSwitch = (nextTopicId: string) => {
    if (nextTopicId === 'all') {
      navigate(`/aptitude/${data.category!.id}/tests`);
    } else {
      navigate(`/aptitude/${data.category!.id}/topics/${nextTopicId}/tests`);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={activeTopic ? `${activeTopic.name} — Test Catalogue` : `${data.category.name} — All Tests`}
        description={
          activeTopic
            ? `${activeTopic.description} Tests 1 & 2 are FREE; Tests 3–20 can be unlocked individually.`
            : `Browse all ${data.tests.length} tests across ${data.topics.length} topics in ${data.category.name}.`
        }
        breadcrumbs={breadcrumbs}
        badge={
          <Badge variant="accent">
            {freeInScope} Free · {paidInScope} Paid
          </Badge>
        }
        actions={
          <Button asChild variant="outline">
            <Link to={`/aptitude/${data.category.id}/topics`}>Back to Topics</Link>
          </Button>
        }
      />

      {/* Search & Multi-Filter Control Panel */}
      <Card className="p-4 space-y-3.5">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tests by title, pattern, or tag..."
              className="pl-9"
            />
          </div>

          <div className="md:col-span-4">
            <Select value={effectiveTopicId} onValueChange={handleTopicSwitch}>
              <SelectTrigger aria-label="Filter by topic">
                <SelectValue placeholder="Filter by topic" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  All {data.category.shortName} Topics ({data.tests.length} tests)
                </SelectItem>
                {data.topics.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name} (20 tests)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-end gap-1.5 md:col-span-3">
            {(['All', 'Easy', 'Medium', 'Hard'] as const).map((lvl) => (
              <Button
                key={lvl}
                size="sm"
                variant={difficultyFilter === lvl ? 'default' : 'outline'}
                onClick={() => setDifficultyFilter(lvl)}
                className="flex-1 px-2"
              >
                {lvl}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${baseCount})` },
                { id: 'free', label: `Free (${freeInScope})` },
                { id: 'paid', label: `Paid (${paidInScope})` },
                { id: 'unlocked', label: 'Accessible to Me' },
              ] as const
            ).map((f) => (
              <Button
                key={f.id}
                size="sm"
                variant={accessFilter === f.id ? 'secondary' : 'ghost'}
                onClick={() => setAccessFilter(f.id)}
              >
                {f.label}
              </Button>
            ))}
          </div>

          <span className="text-xs text-muted-foreground">
            Showing <strong className="text-foreground">{filteredTests.length}</strong> tests
          </span>
        </div>
      </Card>

      {/* Tests Listing */}
      {filteredTests.length === 0 ? (
        <EmptyState
          title="No tests match your current filters"
          description="Try resetting your search query, difficulty level, or access filter."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchQuery('');
                setAccessFilter('all');
                setDifficultyFilter('All');
                if (searchParams.get('topic')) setSearchParams({});
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredTests.map((test) => {
            const hasAccess = canAccessTest(test);
            const accessStatus = getTestAccessStatus(test);
            const configuredPrice = getContentPrice(test.id, test.priceInr);
            const best = bestScoreByTest.get(test.id);

            const openPurchaseFlow = () =>
              setCheckoutItem({
                itemId: test.id,
                itemTitle: test.title,
                itemType: 'Aptitude Test',
                contentType: 'aptitude_test',
                amountInr: configuredPrice,
                description: `Individual unlock for ${test.title} (${test.questionCount} questions, ${test.durationMinutes} min, ${test.difficulty}).`,
                onStartActionLabel: 'Open Test',
                onStartAction: () => navigate(`/aptitude/test/${test.id}/instructions`),
              });

            return (
              <PaidLockTooltip key={test.id} locked={!hasAccess} priceInr={configuredPrice}>
                <Card
                  onClick={!hasAccess ? openPurchaseFlow : undefined}
                  role={!hasAccess ? 'button' : undefined}
                  tabIndex={!hasAccess ? 0 : undefined}
                  onKeyDown={
                    !hasAccess
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openPurchaseFlow();
                          }
                        }
                      : undefined
                  }
                  aria-label={
                    !hasAccess
                      ? `${test.title} — Paid test (${formatCurrencyINR(configuredPrice)}). Click to unlock and purchase access.`
                      : undefined
                  }
                  className={cn(
                    'studio-card flex flex-col justify-between transition-all hover:border-primary/45',
                    !hasAccess && 'cursor-pointer border-dashed border-primary/30 hover:bg-muted/25'
                  )}
                >
                  <CardHeader className="space-y-3 pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="font-mono">
                          Test #{String(test.testNumber).padStart(2, '0')}
                        </Badge>
                        <AccessBadge
                          isFree={test.isFree}
                          isUnlocked={hasAccess}
                          priceInr={configuredPrice}
                          accessStatus={accessStatus}
                        />
                      </div>
                      <DifficultyBadge difficulty={test.difficulty} />
                    </div>

                    <div>
                      {hasAccess ? (
                        <Link
                          to={`/aptitude/test/${test.id}`}
                          className="transition-colors hover:text-[#C4B5FD]"
                        >
                          <CardTitle className="text-base">{test.title}</CardTitle>
                        </Link>
                      ) : (
                        <CardTitle className="flex items-center gap-1.5 text-base">
                          <Lock className="h-3.5 w-3.5 shrink-0 text-primary" />
                          <span>{test.title}</span>
                        </CardTitle>
                      )}
                      <CardDescription className="mt-1 text-xs">{test.description}</CardDescription>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-3 gap-2 rounded-xl border border-border/80 bg-muted/40 p-3 text-xs">
                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <FileQuestion className="h-3.5 w-3.5 text-primary dark:text-[#A78BFA]" />
                        <span className="font-semibold text-foreground">{test.questionCount} Qs</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <Clock className="h-3.5 w-3.5 text-sky-600 dark:text-[#22D3EE]" />
                        <span className="font-semibold text-foreground">{test.durationMinutes} min</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <Award className="h-3.5 w-3.5 text-[#4F8CFF]" />
                        <span className="font-medium text-foreground">{test.totalMarks} marks</span>
                      </div>
                    </div>

                    {best && (
                      <div className="flex items-center justify-between rounded-lg border border-emerald-500/25 bg-emerald-500/8 px-3 py-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Best Score: {best.score}/{best.maxScore} ({best.accuracy}%)
                        </span>
                        <Link
                          to={`/aptitude/results/${best.attemptId}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-semibold text-[#67E8F9] hover:underline"
                        >
                          View Result
                        </Link>
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      {hasAccess ? (
                        <>
                          <Button asChild variant="outline" size="sm" className="shrink-0">
                            <Link to={`/aptitude/test/${test.id}`}>
                              <Eye className="h-3.5 w-3.5" />
                              Details
                            </Link>
                          </Button>
                          <Button asChild variant="gradient" size="sm" className="flex-1">
                            <Link to={`/aptitude/test/${test.id}/instructions`}>
                              <Play className="h-3.5 w-3.5" />
                              {best ? 'Retake Test' : 'Open Test'}
                              <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          variant="gradient"
                          size="sm"
                          className="w-full"
                          onClick={(e) => {
                            e.stopPropagation();
                            openPurchaseFlow();
                          }}
                        >
                          <Lock className="h-3.5 w-3.5" />
                          {accessStatus === 'payment_pending'
                            ? 'Payment Pending — View Status'
                            : accessStatus === 'payment_failed'
                              ? `Retry Payment · ${formatCurrencyINR(configuredPrice)}`
                              : `Unlock & Pay ${formatCurrencyINR(configuredPrice)}`}
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </PaidLockTooltip>
            );
          })}
        </div>
      )}

      <PurchaseModal
        item={checkoutItem}
        open={Boolean(checkoutItem)}
        onOpenChange={(open) => !open && setCheckoutItem(null)}
      />
    </div>
  );
}
