import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Ban,
  Check,
  CheckCircle2,
  CreditCard,
  History,
  Lock,
  Receipt,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { PaidLockTooltip } from '@/components/common/LockedContentGate';
import { PageHeader } from '@/components/common/PageHeader';
import { PurchaseModal, type CheckoutItem } from '@/components/common/PurchaseModal';
import { EmptyState } from '@/components/common/States';
import { AccessBadge } from '@/components/common/StatusBadges';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  APTITUDE_CATEGORIES,
  APTITUDE_TESTS,
  APTITUDE_TOPICS,
} from '@/data/aptitudeData';
import { CORE_SUBJECTS } from '@/data/coreSubjectsData';
import { SUBSCRIPTION_PLANS } from '@/data/pricingData';
import { INDIVIDUAL_TEST_PRICING } from '@/data/testPricingConfig';
import { useContentAccess } from '@/hooks/useContentAccess';
import { ApiClientError, isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { platformService } from '@/services/platformService';
import { useAppStore } from '@/store/appStore';
import { useToast } from '@/store/toastStore';
import { cn } from '@/utils/cn';
import { getPublicActiveCoupons } from '@/utils/couponEngine';
import { formatCurrencyINR, formatDateShort } from '@/utils/format';

export default function PricingPage() {
  const navigate = useNavigate();
  const [checkoutItem, setCheckoutItem] = useState<CheckoutItem | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<string>(APTITUDE_TOPICS[0].id);
  const [testSearch, setTestSearch] = useState('');
  const [cancellingSub, setCancellingSub] = useState(false);

  const payments = useAppStore((s) => s.payments);
  const syncFromBackend = useAppStore((s) => s.syncFromBackend);
  const { toast } = useToast();
  const hasLiveBackend = isBackendApiEnabled() && Boolean(tokenStorage.get());

  const { data: remotePlans } = useQuery({
    queryKey: ['subscription-plans'],
    queryFn: platformService.getSubscriptionPlans,
    enabled: hasLiveBackend,
  });

  const { data: subHistory = [], refetch: refetchSubHistory } = useQuery({
    queryKey: ['subscription-history'],
    queryFn: platformService.getSubscriptionHistory,
    enabled: hasLiveBackend,
  });

  const displayPlans = useMemo(() => {
    if (Array.isArray(remotePlans) && remotePlans.length > 0) {
      return remotePlans.map((p) => ({
        id: p.id,
        entitlementId: p.entitlementId,
        name: p.name,
        badge: p.badge ?? undefined,
        kind: (p.kind as 'plan' | 'test-bundle' | 'interview-pack') || 'plan',
        billingCycle: p.billingCycle,
        priceInr: Number(p.priceInr),
        description: p.description,
        features: Array.isArray(p.features) ? p.features : [],
        highlighted: Boolean(p.highlighted),
        ctaLabel: p.priceInr === 0 ? 'Current Free Plan' : `Choose ${p.name}`,
      }));
    }
    return SUBSCRIPTION_PLANS;
  }, [remotePlans]);

  const handleCancelSubscription = async (immediate: boolean) => {
    if (!hasLiveBackend) return;
    setCancellingSub(true);
    try {
      await platformService.cancelSubscription(immediate);
      await Promise.all([syncFromBackend(true), refetchSubHistory()]);
      toast({
        tone: 'success',
        title: immediate ? 'Subscription cancelled immediately' : 'Auto-renewal cancelled',
        description: immediate
          ? 'Your Pro entitlement has been revoked immediately.'
          : 'You will retain Pro access until the end of your current billing period.',
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Cancellation failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to cancel subscription right now.',
      });
    } finally {
      setCancellingSub(false);
    }
  };
  const {
    canAccessTest,
    getTestAccessStatus,
    canAccessContent,
    getContentPrice,
    entitlements,
    isProSubscriber,
    interviewCredits,
  } = useContentAccess();

  const activeCoupons = useMemo(() => getPublicActiveCoupons(), []);

  const allPaidTests = useMemo(
    () => [
      ...APTITUDE_TESTS.filter((t) => !t.isFree),
      ...CORE_SUBJECTS.flatMap((s) => s.mockTests).filter((m) => !m.isFree),
    ],
    []
  );

  const unlockedTests = useMemo(
    () => allPaidTests.filter((t) => canAccessTest(t)),
    [allPaidTests, canAccessTest, entitlements, isProSubscriber]
  );

  const filteredPaidTests = useMemo(() => {
    const q = testSearch.trim().toLowerCase();
    if (q) {
      return allPaidTests
        .filter((t) => t.title.toLowerCase().includes(q))
        .slice(0, 30);
    }
    if (selectedTopicId === 'core-mocks') {
      return CORE_SUBJECTS.flatMap((s) => s.mockTests).filter((m) => !m.isFree);
    }
    return APTITUDE_TESTS.filter((t) => !t.isFree && t.topicId === selectedTopicId);
  }, [allPaidTests, selectedTopicId, testSearch]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pricing, Plans & Coupons"
        description="Unlock individual Aptitude tests starting at ₹29, purchase focused packs, or upgrade to InterviewPilot Pro Monthly / Annual with backend-verified Razorpay checkout."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Pricing & Plans' }]}
        badge={
          <Badge variant={isProSubscriber ? 'success' : 'accent'}>
            {isProSubscriber ? 'Pro Subscription Active' : 'Starter Free Plan'}
          </Badge>
        }
      />

      {/* Individual Test Pricing Tier Strip + Active Coupons */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-7">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Individual Paid Test Pricing (Centralized Config)
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {(Object.entries(INDIVIDUAL_TEST_PRICING) as Array<
              [keyof typeof INDIVIDUAL_TEST_PRICING, (typeof INDIVIDUAL_TEST_PRICING)['standard']]
            >).map(([tierKey, info]) => (
              <div
                key={tierKey}
                className="rounded-xl border border-border bg-muted/45 p-3.5 space-y-1"
              >
                <p className="text-xs font-semibold text-foreground">{info.label}</p>
                <p className="font-mono text-2xl font-bold text-accent">
                  {formatCurrencyINR(info.priceInr)}
                </p>
                <p className="text-[11px] leading-snug text-muted-foreground">{info.description}</p>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5 lg:col-span-5">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Tag className="h-3.5 w-3.5 text-primary dark:text-[#A78BFA]" />
            Active Configured Coupon Codes
          </p>
          <div className="mt-3 space-y-2">
            {activeCoupons.map((coupon) => (
              <div
                key={coupon.code}
                className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/45 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-mono font-bold text-primary dark:text-[#C4B5FD]">
                    {coupon.code}
                  </span>
                  <p className="truncate text-[11px] text-muted-foreground">{coupon.description}</p>
                </div>
                <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                  Min ₹{coupon.minPurchaseAmount}
                </Badge>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Tabs defaultValue="plans">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="plans">
            <Sparkles className="h-3.5 w-3.5" />
            Plans & Packs
          </TabsTrigger>
          <TabsTrigger value="individual">
            <Lock className="h-3.5 w-3.5" />
            Individual Paid Tests ({allPaidTests.length})
          </TabsTrigger>
          <TabsTrigger value="entitlements">
            <ShieldCheck className="h-3.5 w-3.5" />
            My Entitlements ({unlockedTests.length})
          </TabsTrigger>
          <TabsTrigger value="history">
            <Receipt className="h-3.5 w-3.5" />
            Payment History ({payments.length})
          </TabsTrigger>
        </TabsList>

        {/* PLANS & PACKS */}
        <TabsContent value="plans" className="grid gap-5 md:grid-cols-2 xl:grid-cols-5">
          {displayPlans.map((plan) => {
            const isOwned =
              plan.entitlementId === 'free-base' ||
              (plan.kind !== 'interview-pack' &&
                canAccessContent({
                  contentId: plan.entitlementId,
                  contentType: plan.kind === 'plan' ? 'subscription' : 'test_bundle',
                  isFree: plan.priceInr === 0,
                  priceInr: plan.priceInr,
                }));

            return (
              <Card
                key={plan.id}
                className={cn(
                  'flex flex-col justify-between p-5',
                  plan.highlighted && 'border-primary shadow-glow'
                )}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-foreground">{plan.name}</h3>
                    {plan.badge && (
                      <Badge variant={plan.highlighted ? 'default' : 'accent'}>{plan.badge}</Badge>
                    )}
                  </div>

                  <div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-extrabold tracking-tight text-foreground">
                        {formatCurrencyINR(plan.priceInr)}
                      </span>
                      {plan.priceInr > 0 && (
                        <span className="text-xs text-muted-foreground">/ {plan.billingCycle}</span>
                      )}
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                      {plan.description}
                    </p>
                  </div>

                  <ul className="space-y-2 border-t border-border pt-4 text-xs text-muted-foreground">
                    {plan.features.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#22D3EE]" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-5">
                  {isOwned ? (
                    <Button variant="outline" className="w-full" disabled>
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      Active in Account
                    </Button>
                  ) : (
                    <Button
                      variant={plan.highlighted ? 'gradient' : 'default'}
                      className="w-full"
                      onClick={() =>
                        setCheckoutItem({
                          itemId: plan.entitlementId,
                          itemTitle: plan.name,
                          itemType:
                            plan.kind === 'plan'
                              ? 'Subscription'
                              : plan.kind === 'interview-pack'
                                ? 'Interview Pack'
                                : 'Test Bundle',
                          amountInr: plan.priceInr,
                          description: plan.description,
                        })
                      }
                    >
                      <CreditCard className="h-4 w-4" />
                      {plan.ctaLabel}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </TabsContent>

        {/* INDIVIDUAL PAID TESTS */}
        <TabsContent value="individual">
          <Card>
            <CardHeader className="space-y-4">
              <div>
                <CardTitle>Individual Paid Assessments</CardTitle>
                <CardDescription>
                  Unlock a single test permanently without purchasing a bundle. Select a topic or
                  search across all {allPaidTests.length} paid tests.
                </CardDescription>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={testSearch}
                    onChange={(e) => setTestSearch(e.target.value)}
                    placeholder="Search any paid test title..."
                    className="pl-9"
                  />
                </div>
                <Select value={selectedTopicId} onValueChange={setSelectedTopicId}>
                  <SelectTrigger aria-label="Select topic">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="core-mocks">Core Subject Advanced Mocks (7)</SelectItem>
                    {APTITUDE_CATEGORIES.flatMap((cat) =>
                      APTITUDE_TOPICS.filter((t) => t.categoryId === cat.id).map((topic) => (
                        <SelectItem key={topic.id} value={topic.id}>
                          {cat.shortName} · {topic.name} (Tests 3–20)
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>

            <CardContent className="divide-y divide-border">
              {filteredPaidTests.map((test) => {
                const unlocked = canAccessTest(test);
                const accessStatus = getTestAccessStatus(test);
                const configuredPrice = getContentPrice(test.id, test.priceInr);
                const isApt = test.id.startsWith('apt-');
                const openPurchaseFlow = () =>
                  setCheckoutItem({
                    itemId: test.id,
                    itemTitle: test.title,
                    itemType: isApt ? 'Aptitude Test' : 'Core Subject Mock',
                    contentType: isApt ? 'aptitude_test' : 'core_subject_mock',
                    amountInr: configuredPrice,
                    onStartActionLabel: 'Open Test',
                    onStartAction: () => navigate(`/aptitude/test/${test.id}/instructions`),
                  });

                return (
                  <PaidLockTooltip key={test.id} locked={!unlocked} priceInr={configuredPrice}>
                    <div
                      onClick={!unlocked ? openPurchaseFlow : undefined}
                      className={cn(
                        'flex flex-col gap-3 py-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between',
                        !unlocked && 'cursor-pointer rounded-lg px-2 -mx-2 hover:bg-muted/40'
                      )}
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-foreground">{test.title}</p>
                          <AccessBadge
                            isFree={test.isFree}
                            isUnlocked={unlocked}
                            priceInr={configuredPrice}
                            accessStatus={accessStatus}
                          />
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {test.questionCount} questions · {test.durationMinutes} min ·{' '}
                          {test.difficulty}
                        </p>
                      </div>
                      {unlocked ? (
                        <Button asChild size="sm" variant="gradient">
                          <Link to={`/aptitude/test/${test.id}/instructions`}>
                            Open Test
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant={accessStatus === 'payment_pending' ? 'outline' : 'default'}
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
                  </PaidLockTooltip>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ENTITLEMENTS */}
        <TabsContent value="entitlements" className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="p-4 space-y-2">
              <p className="text-xs text-muted-foreground">Active Subscription</p>
              <p className="text-lg font-bold text-foreground">
                {isProSubscriber ? 'InterviewPilot Pro' : 'Starter Free'}
              </p>
              {isProSubscriber && hasLiveBackend && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={cancellingSub}
                    onClick={() => void handleCancelSubscription(false)}
                  >
                    <Ban className="h-3.5 w-3.5" /> Cancel Renewal
                  </Button>
                </div>
              )}
            </Card>
            <Card className="p-4">
              <p className="text-xs text-muted-foreground">AI Mock Interview Credits</p>
              <p className="mt-1 text-lg font-bold text-[#22D3EE]">
                {isProSubscriber ? 'Unlimited' : interviewCredits}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-muted-foreground">Unlocked Paid Tests</p>
              <p className="mt-1 text-lg font-bold text-emerald-400">
                {unlockedTests.length} / {allPaidTests.length}
              </p>
            </Card>
          </div>

          {hasLiveBackend && subHistory.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <History className="h-4 w-4 text-[#A78BFA]" />
                  Subscription Lifecycle History
                </CardTitle>
              </CardHeader>
              <CardContent className="divide-y divide-border">
                {subHistory.map((ev) => (
                  <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                    <div>
                      <span className="font-semibold text-foreground">{ev.eventType}</span>
                      {ev.note && <p className="text-muted-foreground">{ev.note}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">{ev.newStatus}</Badge>
                      <span className="text-muted-foreground">{formatDateShort(ev.createdAt)}</span>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Your Unlocked Paid Tests</CardTitle>
            </CardHeader>
            <CardContent>
              {unlockedTests.length === 0 ? (
                <EmptyState
                  icon={<Lock className="h-5 w-5" />}
                  title="No paid tests unlocked yet"
                  description="Tests 1 & 2 of every aptitude topic are already free. Unlock any paid test individually from ₹29 and it will appear here."
                  action={
                    <Button asChild size="sm" variant="outline">
                      <Link to="/aptitude">Explore Aptitude Catalog</Link>
                    </Button>
                  }
                />
              ) : (
                <div className="divide-y divide-border">
                  {unlockedTests.slice(0, 25).map((t) => (
                    <div key={t.id} className="flex items-center justify-between py-3">
                      <div>
                        <p className="text-sm font-semibold text-foreground">{t.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {t.questionCount} Qs · {t.durationMinutes} min
                        </p>
                      </div>
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/aptitude/test/${t.id}/instructions`}>Launch</Link>
                      </Button>
                    </div>
                  ))}
                  {unlockedTests.length > 25 && (
                    <p className="pt-3 text-xs text-muted-foreground">
                      Showing 25 of {unlockedTests.length} unlocked tests.
                    </p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* PAYMENT HISTORY */}
        <TabsContent value="history">
          {payments.length === 0 ? (
            <EmptyState
              icon={<Receipt className="h-5 w-5" />}
              title="No purchases recorded yet"
              description="Simulated invoices for any unlocked test, pack, or subscription will appear here with coupon discounts itemized."
            />
          ) : (
            <Card className="overflow-hidden">
              <CardHeader>
                <CardTitle>Billing & Payment History</CardTitle>
                <CardDescription>
                  Server-verified payment records, invoices, and coupon discounts linked to your account.
                </CardDescription>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-y border-border bg-muted/60 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-5 py-3">Invoice</th>
                      <th className="px-5 py-3">Item</th>
                      <th className="px-5 py-3">Category</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Coupon</th>
                      <th className="px-5 py-3">Date</th>
                      <th className="px-5 py-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td className="px-5 py-3.5 font-mono text-xs text-muted-foreground">
                          {p.invoiceNumber}
                        </td>
                        <td className="px-5 py-3.5 font-medium text-foreground">{p.itemTitle}</td>
                        <td className="px-5 py-3.5">
                          <Badge variant="outline">{p.itemType}</Badge>
                        </td>
                        <td className="px-5 py-3.5">
                          <Badge
                            variant={
                              p.status === 'Completed'
                                ? 'success'
                                : p.status === 'Failed' || p.status === 'Cancelled' || p.status === 'Expired'
                                  ? 'destructive'
                                  : 'warning'
                            }
                          >
                            {p.status}
                          </Badge>
                        </td>
                        <td className="px-5 py-3.5 text-xs">
                          {p.couponCode ? (
                            <span className="font-mono text-emerald-400">
                              {p.couponCode} (−₹{p.discountInr})
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-muted-foreground">
                          {formatDateShort(p.paidAt)}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono font-semibold text-foreground">
                          {p.amountInr === 0 ? '₹0' : formatCurrencyINR(p.amountInr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      <PurchaseModal
        item={checkoutItem}
        open={Boolean(checkoutItem)}
        onOpenChange={(open) => !open && setCheckoutItem(null)}
      />
    </div>
  );
}
