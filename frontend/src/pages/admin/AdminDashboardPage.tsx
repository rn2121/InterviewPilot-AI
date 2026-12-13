import { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Code2,
  CreditCard,
  FileSearch,
  Percent,
  RefreshCw,
  Server,
  ShieldCheck,
  TrendingUp,
  Trophy,
  UserCheck,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatCard } from '@/components/common/StatCard';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  enterpriseAdminService,
  type AdminDashboardResponse,
  type FounderOverviewResponse,
  type ProductEngagementResponse,
} from '@/services/enterpriseAdminService';

const RANGES = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: '90d', label: 'Last 90 days' },
  { id: 'custom', label: 'Custom' },
];

export default function AdminDashboardPage() {
  const [range, setRange] = useState('30d');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<FounderOverviewResponse | null>(null);
  const [engagement, setEngagement] = useState<ProductEngagementResponse | null>(null);
  const [legacyDash, setLegacyDash] = useState<AdminDashboardResponse | null>(null);

  const load = async (r = range, f = fromDate, t = toDate) => {
    setLoading(true);
    setError(null);
    const params = {
      range: r,
      from: r === 'custom' && f ? f : undefined,
      to: r === 'custom' && t ? t : undefined,
    };
    try {
      const [ov, eng, dash] = await Promise.all([
        enterpriseAdminService.getFounderOverview(params),
        enterpriseAdminService.getFounderEngagement(params),
        enterpriseAdminService.getDashboard(params),
      ]);
      setOverview(ov);
      setEngagement(eng);
      setLegacyDash(dash);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Founder Control Center.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (range !== 'custom') {
      void load(range);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range]);

  if (loading && !overview) return <PageSkeleton />;
  if (error || !overview || !engagement || !legacyDash) {
    return (
      <ErrorState
        title="Unable to load Founder Control Center"
        description={error ?? undefined}
        onRetry={() => void load()}
      />
    );
  }

  const health = legacyDash.platformHealth;

  return (
    <div className="space-y-6">
      {/* Header + Date Filter Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
            Founder Control Center — Overview
          </h1>
          <p className="text-xs text-muted-foreground">
            Authoritative PostgreSQL telemetry across user acquisition, active sessions, verified Razorpay revenue, subscriptions, and product engagement ({overview.displayTimezone}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-border bg-card p-1">
            {RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRange(r.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  range === r.id
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          {range === 'custom' && (
            <div className="flex items-center gap-1.5">
              <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-9 w-36 text-xs" />
              <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-9 w-36 text-xs" />
              <Button size="sm" variant="gradient" onClick={() => void load('custom', fromDate, toDate)}>
                Apply
              </Button>
            </div>
          )}
          <Button size="sm" variant="outline" onClick={() => void load()} loading={loading}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* 1. USER ACQUISITION & ACTIVITY */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
            Users, Active Engagement &amp; Conversion
          </h2>
          <Button asChild size="sm" variant="ghost">
            <Link to="/admin/users">Manage Users →</Link>
          </Button>
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Total Registered Users"
            value={overview.totalRegisteredUsers}
            helper={`Today: +${overview.newUsersToday} · Week: +${overview.newUsersThisWeek} · Month: +${overview.newUsersThisMonth}`}
            icon={<Users className="h-5 w-5" />}
          />
          <StatCard
            label="DAU / WAU / MAU"
            value={`${overview.dau} / ${overview.wau} / ${overview.mau}`}
            helper={`Currently active (${overview.activeWindowMinutes}m window): ${overview.currentlyActiveUsers}`}
            icon={<UserCheck className="h-5 w-5" />}
            accentClass="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-[#34D399]"
          />
          <StatCard
            label="Paid vs. Free Customers"
            value={`${overview.totalPaidCustomers} paid / ${overview.totalFreeCustomers} free`}
            helper={`Students: ${legacyDash.platformOverview.collegeStudents} · Pros: ${legacyDash.platformOverview.workingProfessionals}`}
            icon={<TrendingUp className="h-5 w-5" />}
            accentClass="bg-sky-50 text-sky-600 dark:bg-cyan-500/15 dark:text-[#22D3EE]"
          />
          <StatCard
            label="Paid Conversion Rate"
            value={`${overview.conversionRatePct}%`}
            helper={`${overview.totalPaidCustomers} of ${overview.totalRegisteredUsers} registered users`}
            icon={<Percent className="h-5 w-5" />}
            accentClass="bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-[#C4B5FD]"
          />
        </div>
      </section>

      {/* 2. VERIFIED REVENUE, PAYMENTS & SUBSCRIPTIONS */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
            Verified Revenue, Payments &amp; Subscriptions
          </h2>
          <Button asChild size="sm" variant="ghost">
            <Link to="/admin/payments">Payment &amp; Revenue Console →</Link>
          </Button>
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Gross Revenue"
            value={`₹${overview.grossRevenueInr.toLocaleString('en-IN')}`}
            helper={`Net: ₹${overview.netRevenueInr.toLocaleString('en-IN')} (after ₹${overview.refundedAmountInr.toLocaleString('en-IN')} refunds)`}
            icon={<CreditCard className="h-5 w-5" />}
            accentClass="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-[#34D399]"
          />
          <StatCard
            label="Payment Outcomes"
            value={`${overview.successfulPayments} ok · ${overview.failedPayments} failed`}
            helper={`Pending: ${overview.pendingPayments} · Refunded: ${overview.refundedPayments}`}
            icon={<Activity className="h-5 w-5" />}
          />
          <StatCard
            label="Subscriptions"
            value={`${overview.activeSubscriptions} active`}
            helper={`Expired: ${overview.expiredSubscriptions} · Cancelled: ${overview.cancelledSubscriptions}`}
            icon={<ShieldCheck className="h-5 w-5" />}
            accentClass="bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300"
          />
          <StatCard
            label="Refunds Total"
            value={`₹${overview.refundedAmountInr.toLocaleString('en-IN')}`}
            helper={`${overview.refundedPayments} refunded order(s)`}
            icon={<AlertCircle className="h-5 w-5" />}
            accentClass="bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-[#FBBF24]"
          />
        </div>
        <p className="text-[11px] text-muted-foreground">{overview.netRevenueDefinition}</p>
      </section>

      {/* 3. PRODUCT USAGE & PLATFORM HEALTH */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="p-5 space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-foreground">Product Usage Across Modules</h2>
            <Button asChild size="sm" variant="outline">
              <Link to="/admin/analytics">Full Analytics &amp; CSV</Link>
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border/80 bg-muted/35 p-3.5">
              <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                <Code2 className="h-3.5 w-3.5 text-primary" /> DSA Practice
              </p>
              <p className="mt-1 text-xl font-extrabold text-foreground">{engagement.dsaSubmissionsTotal}</p>
              <p className="text-[11px] text-emerald-600 dark:text-[#34D399]">
                {engagement.dsaSubmissionsAccepted} accepted · {engagement.dsaProblemsAttempted} attempted
              </p>
            </div>
            <div className="rounded-xl border border-border/80 bg-muted/35 p-3.5">
              <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                <FileSearch className="h-3.5 w-3.5 text-primary" /> Interviews &amp; Resume
              </p>
              <p className="mt-1 text-xl font-extrabold text-foreground">{engagement.mockInterviewsCompleted}</p>
              <p className="text-[11px] text-muted-foreground">
                {engagement.mockInterviewsStarted} started · {engagement.resumeAnalysesCompleted} resumes analyzed
              </p>
            </div>
            <div className="rounded-xl border border-border/80 bg-muted/35 p-3.5">
              <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                <Trophy className="h-3.5 w-3.5 text-amber-600 dark:text-[#FBBF24]" /> Aptitude &amp; Contests
              </p>
              <p className="mt-1 text-xl font-extrabold text-foreground">{engagement.aptitudeCompleted}</p>
              <p className="text-[11px] text-muted-foreground">
                {engagement.aptitudeStarted} started · {engagement.contestRegistrations} contest reg.
              </p>
            </div>
            <div className="rounded-xl border border-border/80 bg-muted/35 p-3.5">
              <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5 text-primary" /> Core Subjects &amp; Roadmaps
              </p>
              <p className="mt-1 text-xl font-extrabold text-foreground">{engagement.coreSubjectProgressRecords}</p>
              <p className="text-[11px] text-muted-foreground">
                {engagement.roadmapProgressRecords} roadmap items · {engagement.systemDesignSubmissions} LLD/HLD
              </p>
            </div>
            <div className="rounded-xl border border-border/80 bg-muted/35 p-3.5 sm:col-span-2">
              <p className="text-[11px] font-semibold text-foreground">Top Used Features (Real DB Records)</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {engagement.mostUsedFeatures.slice(0, 5).map((f) => (
                  <Badge key={f.name} variant="secondary" className="text-[11px]">
                    {f.name}: {f.count}
                  </Badge>
                ))}
              </div>
            </div>
          </div>
        </Card>

        <Card className="p-5 space-y-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
              <Server className="h-4 w-4 text-primary" />
              Platform Health &amp; Security
            </h2>
            <Button asChild size="sm" variant="ghost">
              <Link to="/admin/system-health">System Health →</Link>
            </Button>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2">
              <span className="text-muted-foreground">PostgreSQL Database</span>
              <Badge variant={health.databaseConnected ? 'success' : 'destructive'}>
                {health.databaseConnected ? 'Connected' : 'Down'}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2">
              <span className="text-muted-foreground">AI Provider</span>
              <Badge variant={health.aiProviderConfigured ? 'success' : 'warning'}>
                {health.aiProviderConfigured ? `${health.aiActiveProvider} (${health.aiActiveModel})` : 'Deterministic / Unconfigured'}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2">
              <span className="text-muted-foreground">Storage / Payment</span>
              <span className="font-mono font-semibold text-foreground">
                {health.storageProvider} · {health.paymentProvider}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2">
              <span className="text-muted-foreground">Admin Bootstrap Lock</span>
              <Badge variant={health.adminBootstrapClosed ? 'success' : 'secondary'}>
                {health.adminBootstrapClosed ? 'Permanently Closed' : 'Idle (Disabled)'}
              </Badge>
            </div>
          </div>

          <div className="border-t border-border pt-3">
            <p className="text-xs font-bold text-foreground">Recent Security &amp; Audit Events</p>
            <div className="mt-2 space-y-1.5 max-h-40 overflow-y-auto text-[11px]">
              {health.recentSystemEvents.length === 0 ? (
                <p className="text-muted-foreground">No audit events recorded yet.</p>
              ) : (
                health.recentSystemEvents.map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5">
                    <span className="truncate font-semibold text-foreground">
                      <CheckCircle2 className="mr-1 inline h-3 w-3 text-primary" />
                      {ev.action}
                    </span>
                    <span className="shrink-0 text-muted-foreground">{ev.actor_email}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
