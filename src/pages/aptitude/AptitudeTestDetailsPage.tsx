import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  FileQuestion,
  Lock,
  MinusCircle,
  Play,
  ShieldCheck,
  Tag,
  Trophy,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BookmarkButton } from '@/components/common/BookmarkButton';
import { PageHeader } from '@/components/common/PageHeader';
import { PurchaseModal, type CheckoutItem } from '@/components/common/PurchaseModal';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { AccessBadge, DifficultyBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { APTITUDE_CATEGORIES, getAptitudeTopicById } from '@/data/aptitudeData';
import { INDIVIDUAL_TEST_PRICING } from '@/data/testPricingConfig';
import { useContentAccess } from '@/hooks/useContentAccess';
import { platformService } from '@/services/platformService';
import { useAppStore } from '@/store/appStore';
import { formatCurrencyINR, formatDateShort, formatDuration } from '@/utils/format';

export default function AptitudeTestDetailsPage() {
  const { testId = '' } = useParams<{ testId: string }>();
  const navigate = useNavigate();
  const [checkoutItem, setCheckoutItem] = useState<CheckoutItem | null>(null);

  const { canAccessTest, getTestAccessStatus, getContentPrice } = useContentAccess();
  const testAttempts = useAppStore((s) => s.testAttempts);

  const { data: test, isLoading } = useQuery({
    queryKey: ['aptitude-test', testId],
    queryFn: () => platformService.getAptitudeTestById(testId),
  });

  if (isLoading) return <PageSkeleton />;
  if (!test) {
    return (
      <ErrorState
        title="Test not found"
        description="The requested aptitude test could not be found in the catalog."
      />
    );
  }

  const category = APTITUDE_CATEGORIES.find((c) => c.id === test.categoryId);
  const topic = getAptitudeTopicById(test.topicId);
  const hasAccess = canAccessTest(test);
  const accessStatus = getTestAccessStatus(test);
  const configuredPrice = getContentPrice(test.id, test.priceInr);
  const myAttempts = testAttempts.filter((a) => a.testId === test.id);
  const tierMeta = INDIVIDUAL_TEST_PRICING[test.pricingTier];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title={test.title}
        description={test.description}
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Aptitude', href: '/aptitude' },
          {
            label: category?.name ?? 'Category',
            href: `/aptitude/${test.categoryId}/topics`,
          },
          {
            label: topic?.name ?? test.topicName,
            href: `/aptitude/${test.categoryId}/topics/${test.topicId}/tests`,
          },
          { label: `Test #${String(test.testNumber).padStart(2, '0')}` },
        ]}
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <DifficultyBadge difficulty={test.difficulty} />
            <AccessBadge
              isFree={test.isFree}
              isUnlocked={hasAccess}
              priceInr={configuredPrice}
              accessStatus={accessStatus}
            />
          </div>
        }
        actions={
          <BookmarkButton
            size="sm"
            item={{
              id: `apt-test-${test.id}`,
              title: test.title,
              module: 'Aptitude',
              subtitle: `${test.questionCount} Qs · ${test.durationMinutes} min · ${test.difficulty}`,
              href: `/aptitude/test/${test.id}`,
            }}
          />
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Main Specification Column */}
        <div className="space-y-5 lg:col-span-8">
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <FileQuestion className="h-4 w-4 text-[#A78BFA]" /> Questions
              </div>
              <p className="mt-1.5 font-mono text-2xl font-bold text-foreground">
                {test.questionCount}
              </p>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Clock className="h-4 w-4 text-[#22D3EE]" /> Duration
              </div>
              <p className="mt-1.5 font-mono text-2xl font-bold text-foreground">
                {test.durationMinutes} min
              </p>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Award className="h-4 w-4 text-emerald-400" /> Total Marks
              </div>
              <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-400">
                {test.totalMarks}
              </p>
            </Card>
            <Card className="p-4">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <MinusCircle className="h-4 w-4 text-rose-400" /> Negative
              </div>
              <p className="mt-1.5 font-mono text-2xl font-bold text-rose-400">
                {test.negativeMarking > 0 ? `−${test.negativeMarking}` : 'None'}
              </p>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4 text-[#22D3EE]" />
                Assessment Scope & Guidelines
              </CardTitle>
              <CardDescription>
                Marking: +{test.marksPerQuestion} per correct answer
                {test.negativeMarking > 0
                  ? `, −${test.negativeMarking} per wrong answer`
                  : ', no negative penalty'}
                .
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {test.tags.map((tag) => (
                  <Badge key={tag} variant="secondary">
                    {tag}
                  </Badge>
                ))}
                {topic?.focusSkills.map((sk) => (
                  <Badge key={sk} variant="outline">
                    {sk}
                  </Badge>
                ))}
              </div>

              <ul className="space-y-2 text-sm text-muted-foreground">
                {test.instructions.map((rule, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-[11px] font-semibold text-[#C4B5FD]">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{rule}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          {/* Past Attempts on This Test */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Trophy className="h-4 w-4 text-amber-400" />
                Your Attempts on This Test ({myAttempts.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {myAttempts.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  You haven’t attempted this test yet. Complete it to see your score, accuracy, and
                  detailed question-wise explanations.
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {myAttempts.map((att) => (
                    <div
                      key={att.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          Score: {att.score}/{att.maxScore} ({att.accuracy}% accuracy)
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDateShort(att.completedAt)} · Time:{' '}
                          {formatDuration(att.timeTakenSeconds)}
                        </p>
                      </div>
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/aptitude/results/${att.id}`}>View Solutions</Link>
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Action & Pricing Panel */}
        <div className="lg:col-span-4">
          <Card className="sticky top-20 p-5 space-y-5 border-primary/35">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Access & Pricing
              </p>
              <div className="flex items-baseline justify-between">
                <span className="text-3xl font-extrabold text-foreground">
                  {test.isFree ? 'FREE' : formatCurrencyINR(test.priceInr)}
                </span>
                <Badge variant="outline">{test.isFree ? 'Starter Free' : tierMeta.label}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {test.isFree
                  ? 'Tests 1 & 2 of every aptitude topic are freely accessible.'
                  : hasAccess
                    ? 'Unlocked in your account — unlimited retakes & full solution review.'
                    : 'One-time simulated purchase unlocks this specific test permanently. Coupons supported at checkout.'}
              </p>
            </div>

            {hasAccess ? (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/8 px-3 py-2 text-xs font-medium text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Ready to launch
                </div>
                <Button asChild variant="gradient" size="lg" className="w-full">
                  <Link to={`/aptitude/test/${test.id}/instructions`}>
                    <Play className="h-4 w-4" />
                    Open Test
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2 rounded-lg border border-primary/25 bg-primary/8 px-3 py-2 text-xs text-[#C4B5FD]">
                  <Tag className="h-3.5 w-3.5 shrink-0" />
                  Apply coupon codes during checkout for instant discount calculation.
                </div>
                <Button
                  variant="gradient"
                  size="lg"
                  className="w-full"
                  onClick={() =>
                    setCheckoutItem({
                      itemId: test.id,
                      itemTitle: test.title,
                      itemType: 'Aptitude Test',
                      contentType: 'aptitude_test',
                      amountInr: configuredPrice,
                      description: `Individual unlock for ${test.title} (${tierMeta.label}). Only this test will be unlocked.`,
                      onStartActionLabel: 'Open Test',
                      onStartAction: () => navigate(`/aptitude/test/${test.id}/instructions`),
                    })
                  }
                >
                  <Lock className="h-4 w-4" />
                  Unlock &amp; Pay {formatCurrencyINR(configuredPrice)}
                </Button>
              </div>
            )}

            <Button asChild variant="outline" size="sm" className="w-full">
              <Link to={`/aptitude/${test.categoryId}/topics/${test.topicId}/tests`}>
                View All 20 {test.topicName} Tests
              </Link>
            </Button>
          </Card>
        </div>
      </div>

      <PurchaseModal
        item={checkoutItem}
        open={Boolean(checkoutItem)}
        onOpenChange={(open) => !open && setCheckoutItem(null)}
      />
    </div>
  );
}
