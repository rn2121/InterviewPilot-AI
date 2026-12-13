import { useEffect, useState } from 'react';
import { Activity, BarChart3, Download, TrendingUp, Users } from 'lucide-react';
import { StatCard } from '@/components/common/StatCard';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  enterpriseAdminService,
  type AdminAnalyticsReportView,
  type ProductEngagementResponse,
  type UserGrowthResponse,
} from '@/services/enterpriseAdminService';
import { useToast } from '@/store/toastStore';

export default function AdminAnalyticsPage() {
  const { toast } = useToast();
  const [range, setRange] = useState('30d');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [growth, setGrowth] = useState<UserGrowthResponse | null>(null);
  const [engagement, setEngagement] = useState<ProductEngagementResponse | null>(null);
  const [report, setReport] = useState<AdminAnalyticsReportView | null>(null);

  const load = async (r = range) => {
    setLoading(true);
    setError(null);
    try {
      const [g, e, rep] = await Promise.all([
        enterpriseAdminService.getFounderUserGrowth({ range: r }),
        enterpriseAdminService.getFounderEngagement({ range: r }),
        enterpriseAdminService.getAnalyticsReport({ range: r }),
      ]);
      setGrowth(g);
      setEngagement(e);
      setReport(rep);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(range);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range]);

  const handleExportCsv = async () => {
    try {
      await enterpriseAdminService.downloadAnalyticsCsv(range);
      toast({ tone: 'success', title: 'CSV analytics report downloaded' });
    } catch {
      toast({ tone: 'error', title: 'CSV export failed' });
    }
  };

  const handleExportUsersCsv = async () => {
    try {
      await enterpriseAdminService.downloadUsersCsv();
      toast({ tone: 'success', title: 'Authorized users CSV exported' });
    } catch {
      toast({ tone: 'error', title: 'Users CSV export failed (requires USER_READ & REPORT_READ)' });
    }
  };

  if (loading && !growth) return <PageSkeleton />;
  if (error || !growth || !engagement || !report) {
    return (
      <ErrorState
        title="Unable to load Analytics"
        description={error ?? undefined}
        onRetry={() => void load(range)}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
            User Growth, Retention &amp; Product Usage Analytics
          </h1>
          <p className="text-xs text-muted-foreground">
            Real PostgreSQL aggregations for registrations, retention, registration sources, feature usage, and server-side platform events.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(['today', '7d', '30d', '90d'] as const).map((r) => (
            <Button
              key={r}
              size="sm"
              variant={range === r ? 'gradient' : 'outline'}
              onClick={() => setRange(r)}
            >
              {r.toUpperCase()}
            </Button>
          ))}
          <Button size="sm" variant="outline" onClick={() => void handleExportUsersCsv()}>
            <Download className="h-3.5 w-3.5" /> Users CSV
          </Button>
          <Button size="sm" variant="success" onClick={() => void handleExportCsv()}>
            <Download className="h-3.5 w-3.5" /> Analytics CSV
          </Button>
        </div>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active vs. Inactive Accounts"
          value={`${growth.activeAccounts} / ${growth.inactiveOrSuspendedAccounts}`}
          helper={`Active last 30d: ${growth.activeLast30Days} · Dormant: ${growth.dormantUsers}`}
          icon={<Users className="h-5 w-5" />}
        />
        <StatCard
          label="7-Day Retention"
          value={`${growth.retention7dPct}%`}
          helper="Users >=7d old active in last 7 days"
          icon={<TrendingUp className="h-5 w-5" />}
          accentClass="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-[#34D399]"
        />
        <StatCard
          label="30-Day Retention"
          value={`${growth.retention30dPct}%`}
          helper="Users >=30d old active in last 30 days"
          icon={<Activity className="h-5 w-5" />}
          accentClass="bg-sky-50 text-sky-600 dark:bg-cyan-500/15 dark:text-[#22D3EE]"
        />
        <StatCard
          label="Paid vs. Free Split"
          value={`${growth.paidCustomers} / ${growth.freeCustomers}`}
          helper={`Sources: ${growth.registrationSources.map((s) => `${s.name} (${s.count})`).join(', ') || 'None'}`}
          icon={<BarChart3 className="h-5 w-5" />}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <BarChart3 className="h-4 w-4 text-primary" /> Daily Registrations ({growth.dailyRegistrations.length} days)
          </h2>
          {growth.dailyRegistrations.length === 0 ? (
            <p className="text-xs text-muted-foreground">No registrations recorded in the selected window.</p>
          ) : (
            <div className="max-h-60 space-y-1.5 overflow-y-auto text-xs">
              {growth.dailyRegistrations.map((b) => (
                <div key={b.label} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-1.5">
                  <span className="font-mono text-muted-foreground">{b.label}</span>
                  <Badge variant="secondary">+{b.count} users</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-bold text-foreground">Verified Revenue Trend</h2>
          {report.revenueTrend.length === 0 ? (
            <p className="text-xs text-muted-foreground">No completed payments in selected period.</p>
          ) : (
            <div className="max-h-60 space-y-1.5 overflow-y-auto text-xs">
              {report.revenueTrend.map((b) => (
                <div key={b.label} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-1.5">
                  <span className="font-mono text-muted-foreground">{b.label}</span>
                  <span className="font-bold text-emerald-600 dark:text-[#34D399]">
                    ₹{b.amountInr.toLocaleString('en-IN')} ({b.count} txns)
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-bold text-foreground">Most-Used Platform Features</h2>
          <div className="space-y-2 text-xs">
            {engagement.mostUsedFeatures.map((f) => (
              <div key={f.name} className="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2">
                <span className="font-medium text-foreground">{f.name}</span>
                <Badge variant="outline" className="font-mono">{f.count}</Badge>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-bold text-foreground">Authoritative Backend Platform Events (Range)</h2>
          {engagement.platformEventCounts.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No server-side platform_events recorded yet in this window. Events populate automatically on registrations, logins, payments, and learning actions.
            </p>
          ) : (
            <div className="max-h-64 space-y-1.5 overflow-y-auto text-xs">
              {engagement.platformEventCounts.map((ev) => (
                <div key={ev.name} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2">
                  <span className="font-mono font-semibold text-foreground">{ev.name}</span>
                  <div className="flex items-center gap-2">
                    {ev.amountInr > 0 && (
                      <span className="text-emerald-600 dark:text-[#34D399]">
                        ₹{ev.amountInr.toLocaleString('en-IN')}
                      </span>
                    )}
                    <Badge variant="secondary">{ev.count}</Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
