import { useEffect, useState } from 'react';
import { CreditCard, Plus, Receipt, ShieldCheck, Tag, Webhook } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { StatCard } from '@/components/common/StatCard';
import { PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  enterpriseAdminService,
  type PaymentSummaryResponse,
  type RevenueAnalyticsResponse,
} from '@/services/enterpriseAdminService';
import { useToast } from '@/store/toastStore';

export default function AdminBillingPage() {
  const location = useLocation();
  const { toast } = useToast();

  const tab = location.pathname.includes('/subscriptions')
    ? 'subscriptions'
    : location.pathname.includes('/coupons')
      ? 'coupons'
      : 'payments';

  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<PaymentSummaryResponse | null>(null);
  const [revenue, setRevenue] = useState<RevenueAnalyticsResponse | null>(null);
  const [subscriptions, setSubscriptions] = useState<Array<Record<string, unknown>>>([]);
  const [plans, setPlans] = useState<Array<Record<string, unknown>>>([]);
  const [coupons, setCoupons] = useState<Array<Record<string, unknown>>>([]);

  // Quick coupon creation state
  const [code, setCode] = useState('');
  const [desc, setDesc] = useState('');
  const [discountType, setDiscountType] = useState<'PERCENTAGE' | 'FIXED'>('PERCENTAGE');
  const [discountValue, setDiscountValue] = useState('20');
  const [savingCoupon, setSavingCoupon] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [sum, rev, s, pl, c] = await Promise.all([
        enterpriseAdminService.getFounderPaymentSummary(60),
        enterpriseAdminService.getFounderRevenue({ range: '30d' }),
        enterpriseAdminService.listSubscriptions(60),
        enterpriseAdminService.listPlans(),
        enterpriseAdminService.listCoupons(),
      ]);
      setSummary(sum);
      setRevenue(rev);
      setSubscriptions(s);
      setPlans(pl);
      setCoupons(c);
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Unable to load billing data',
        description: err instanceof Error ? err.message : 'Check ADMIN billing permissions.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveCoupon = async () => {
    if (!code.trim() || !desc.trim()) return;
    setSavingCoupon(true);
    try {
      await enterpriseAdminService.upsertCoupon({
        code: code.trim().toUpperCase(),
        description: desc.trim(),
        discountType,
        discountValue: Math.max(1, Number(discountValue) || 10),
        minPurchaseAmount: 0,
        expiresAt: new Date(Date.now() + 90 * 86400_000).toISOString(),
        active: true,
      });
      toast({ tone: 'success', title: `Coupon ${code.toUpperCase()} saved` });
      setCode('');
      setDesc('');
      await load();
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Coupon save failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSavingCoupon(false);
    }
  };

  const payments = summary?.recentTransactions ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
          Payments, Revenue &amp; Subscriptions
        </h1>
        <p className="text-xs text-muted-foreground">
          Server-verified Razorpay transactions, idempotent webhook reconciliation, subscription lifecycles, and coupon usage. No card details are ever stored.
        </p>
      </div>

      {summary && revenue && (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Gross / Net Revenue"
            value={`₹${summary.grossRevenueInr.toLocaleString('en-IN')}`}
            helper={`Net: ₹${summary.netRevenueInr.toLocaleString('en-IN')} · Refunds: ₹${summary.refundedAmountInr.toLocaleString('en-IN')}`}
            icon={<CreditCard className="h-5 w-5" />}
            accentClass="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-[#34D399]"
          />
          <StatCard
            label="Subscription vs. One-Time"
            value={`₹${revenue.subscriptionRevenueInr.toLocaleString('en-IN')} / ₹${revenue.oneTimeRevenueInr.toLocaleString('en-IN')}`}
            helper="Verified SUCCESS payments"
            icon={<Receipt className="h-5 w-5" />}
          />
          <StatCard
            label="Transaction Statuses"
            value={`${summary.successfulPayments} ok · ${summary.failedPayments} failed`}
            helper={`Pending: ${summary.pendingPayments} · Refunded: ${summary.refundedPayments}`}
            icon={<ShieldCheck className="h-5 w-5" />}
          />
          <StatCard
            label="Webhook Reconciliation"
            value={`${summary.processedWebhookEvents} / ${summary.totalWebhookEvents}`}
            helper={`Invalid/Failed webhooks: ${summary.invalidOrFailedWebhookEvents}`}
            icon={<Webhook className="h-5 w-5" />}
            accentClass={
              summary.invalidOrFailedWebhookEvents > 0
                ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400'
                : 'bg-sky-50 text-sky-600 dark:bg-cyan-500/15 dark:text-[#22D3EE]'
            }
          />
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm" variant={tab === 'payments' ? 'gradient' : 'outline'}>
          <Link to="/admin/payments">
            <CreditCard className="h-3.5 w-3.5" /> Payments ({payments.length})
          </Link>
        </Button>
        <Button asChild size="sm" variant={tab === 'subscriptions' ? 'gradient' : 'outline'}>
          <Link to="/admin/subscriptions">
            <Receipt className="h-3.5 w-3.5" /> Subscriptions ({subscriptions.length})
          </Link>
        </Button>
        <Button asChild size="sm" variant={tab === 'coupons' ? 'gradient' : 'outline'}>
          <Link to="/admin/coupons">
            <Tag className="h-3.5 w-3.5" /> Coupons &amp; Plans ({coupons.length})
          </Link>
        </Button>
      </div>

      {loading ? (
        <PageSkeleton />
      ) : tab === 'payments' ? (
        <div className="space-y-4">
          {summary && summary.paymentMethodDistribution.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-muted-foreground">Payment Methods:</span>
              {summary.paymentMethodDistribution.map((m) => (
                <Badge key={m.name} variant="secondary">
                  {m.name.toUpperCase()}: {m.count} (₹{m.amountInr.toLocaleString('en-IN')})
                </Badge>
              ))}
            </div>
          )}
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Order / Ref</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Item</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Method / Gateway</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                        No payment transactions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    payments.map((p, idx) => (
                      <tr key={String(p.id ?? idx)} className="hover:bg-muted/30">
                        <td className="px-4 py-3 font-mono text-[11px]">
                          {String(p.order_reference ?? p.id ?? '')}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {String(p.user_email ?? '—')}
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-medium text-foreground">
                            {String(p.item_title ?? p.content_id ?? '—')}
                          </span>
                          {Boolean(p.coupon_code) && (
                            <Badge variant="outline" className="ml-2 text-[10px]">
                              {String(p.coupon_code)}
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 font-bold">
                          ₹{Number(p.final_amount_inr ?? p.amount_inr ?? 0).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                          {String(p.payment_method ?? '—')} · {String(p.gateway_provider ?? 'razorpay')}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              p.status === 'SUCCESS'
                                ? 'success'
                                : p.status === 'FAILED'
                                  ? 'destructive'
                                  : 'secondary'
                            }
                          >
                            {String(p.status ?? 'PENDING')}
                          </Badge>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : tab === 'subscriptions' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Subscription ID</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Renewal / Period End</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {subscriptions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                      No subscriptions recorded yet.
                    </td>
                  </tr>
                ) : (
                  subscriptions.map((s, idx) => (
                    <tr key={String(s.id ?? idx)}>
                      <td className="px-4 py-3 font-mono text-[11px]">{String(s.id ?? '')}</td>
                      <td className="px-4 py-3">{String(s.email ?? '—')}</td>
                      <td className="px-4 py-3 font-semibold">{String(s.plan_id ?? '')}</td>
                      <td className="px-4 py-3">
                        <Badge variant={s.status === 'ACTIVE' ? 'success' : 'secondary'}>
                          {String(s.status ?? '')}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {String(s.current_period_end ?? '—')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <div className="space-y-6">
          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-bold text-foreground">Create / Update Coupon</h2>
            <div className="grid gap-3 md:grid-cols-4">
              <Input placeholder="Code (e.g. LAUNCH25)" value={code} onChange={(e) => setCode(e.target.value)} />
              <Input placeholder="Description" value={desc} onChange={(e) => setDesc(e.target.value)} />
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as 'PERCENTAGE' | 'FIXED')}
                className="rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground"
              >
                <option value="PERCENTAGE">PERCENTAGE (%)</option>
                <option value="FIXED">FIXED (₹)</option>
              </select>
              <Input type="number" placeholder="Value" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} />
            </div>
            <Button size="sm" variant="gradient" loading={savingCoupon} onClick={() => void handleSaveCoupon()}>
              <Plus className="h-3.5 w-3.5" /> Save Coupon
            </Button>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card className="p-5 space-y-3">
              <h3 className="text-sm font-bold text-foreground">Active &amp; Historical Coupons ({coupons.length})</h3>
              <div className="space-y-2 text-xs">
                {coupons.map((c) => {
                  const id = String(c.id);
                  const active = Boolean(c.active);
                  return (
                    <div key={id} className="flex items-center justify-between rounded-xl border border-border/80 p-3">
                      <div>
                        <p className="font-mono font-bold text-foreground">{String(c.code)}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {String(c.discount_type)} {String(c.discount_value)} · Redeemed {String(c.current_redemptions ?? c.redeemed_count ?? 0)}x
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant={active ? 'outline' : 'success'}
                        onClick={async () => {
                          await enterpriseAdminService.toggleCoupon(id, !active);
                          await load();
                        }}
                      >
                        {active ? 'Disable' : 'Enable'}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card className="p-5 space-y-3">
              <h3 className="text-sm font-bold text-foreground">Subscription Plans ({plans.length})</h3>
              <div className="space-y-2 text-xs">
                {plans.map((pl) => (
                  <div key={String(pl.id)} className="flex items-center justify-between rounded-xl border border-border/80 p-3">
                    <div>
                      <p className="font-bold text-foreground">{String(pl.name)}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {String(pl.billing_cycle)} · Entitlement: {String(pl.entitlement_id)}
                      </p>
                    </div>
                    <Badge variant="default">₹{String(pl.price_inr)}</Badge>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
