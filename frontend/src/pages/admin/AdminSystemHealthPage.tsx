import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Clock,
  Database,
  RefreshCw,
  Server,
  ShieldAlert,
  Webhook,
} from 'lucide-react';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { StatCard } from '@/components/common/StatCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  enterpriseAdminService,
  type SystemHealthResponse,
} from '@/services/enterpriseAdminService';

function formatUptime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export default function AdminSystemHealthPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setHealth(await enterpriseAdminService.getSystemHealth());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load system health telemetry.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (loading && !health) return <PageSkeleton />;
  if (error || !health) {
    return (
      <ErrorState
        title="Unable to load System Health"
        description={error ?? undefined}
        onRetry={() => void load()}
      />
    );
  }

  const { database: db, httpTelemetry: http } = health;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-foreground">
            <Server className="h-6 w-6 text-primary" />
            System Health &amp; Operational Telemetry
          </h1>
          <p className="text-xs text-muted-foreground">
            Live backend runtime metrics, PostgreSQL connection pool health, HTTP error rates, latency, and security failure counts.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={health.applicationStatus === 'UP' ? 'success' : 'destructive'}>
            {health.applicationStatus}
          </Badge>
          <Button size="sm" variant="outline" loading={loading} onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
        </div>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Backend Uptime"
          value={formatUptime(http.uptimeSeconds)}
          helper={`Status: ${health.applicationStatus}`}
          icon={<Clock className="h-5 w-5" />}
          accentClass="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-[#34D399]"
        />
        <StatCard
          label="HTTP Error Rate"
          value={`${http.errorRatePct}%`}
          helper={`4xx: ${http.status4xxCount} · 5xx: ${http.status5xxCount} (of ${http.totalRequests})`}
          icon={<Activity className="h-5 w-5" />}
          accentClass={
            http.status5xxCount > 0
              ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400'
              : 'bg-sky-50 text-sky-600 dark:bg-cyan-500/15 dark:text-[#22D3EE]'
          }
        />
        <StatCard
          label="API Latency (Avg / P95)"
          value={`${http.avgLatencyMs}ms / ${http.p95LatencyMs}ms`}
          helper="Rolling recent API window"
          icon={<Server className="h-5 w-5" />}
        />
        <StatCard
          label="Failed Auth (24h / 7d)"
          value={`${health.failedAuthLast24h} / ${health.failedAuthLast7d}`}
          helper={`Webhook failures (7d): ${health.paymentWebhookFailuresLast7d}`}
          icon={<ShieldAlert className="h-5 w-5" />}
          accentClass="bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-[#FBBF24]"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Database className="h-4 w-4 text-primary" />
            Database &amp; HikariCP Pool
          </h2>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2">
              <span className="text-muted-foreground">Connectivity</span>
              <Badge variant={db.connected ? 'success' : 'destructive'}>
                {db.connected ? 'Connected' : 'Unreachable'}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2">
              <span className="text-muted-foreground">Engine</span>
              <span className="font-mono font-semibold text-foreground">{db.databaseProduct}</span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2">
              <span className="text-muted-foreground">Pool (Active / Idle / Total / Max)</span>
              <span className="font-mono font-semibold text-foreground">
                {db.activeConnections} / {db.idleConnections} / {db.totalConnections} / {db.maxPoolSize}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2">
              <span className="text-muted-foreground">Threads Awaiting Connection</span>
              <span className="font-mono font-semibold text-foreground">{db.threadsAwaitingConnection}</span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2">
              <span className="text-muted-foreground">Integrations (AI / Storage / Payment)</span>
              <span className="font-mono text-foreground">
                {health.aiActiveProvider} · {health.storageProvider} · {health.paymentProvider}
              </span>
            </div>
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Webhook className="h-4 w-4 text-primary" />
            Scheduled Tasks &amp; External Monitoring
          </h2>
          <div className="space-y-2 text-xs">
            {health.scheduledJobs.map((job, idx) => (
              <div key={idx} className="rounded-xl border border-border/70 px-3 py-2.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-foreground">{String(job.jobName ?? 'job')}</span>
                  <Badge variant="secondary" className="text-[10px]">
                    {String(job.status ?? 'SCHEDULED')}
                  </Badge>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Schedule: {String(job.schedule ?? '—')}
                  {job.retentionDays ? ` · Retention: ${String(job.retentionDays)} days` : ''}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-bold">
                  External Monitoring: {health.externalMonitoringConfigured ? 'Connected' : 'Not Connected'}
                </p>
                <p className="text-[11px] opacity-90">{health.externalMonitoringNote}</p>
              </div>
            </div>
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-bold text-foreground">Slowest API Endpoints (Normalized)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Endpoint</th>
                <th className="px-4 py-3">Requests</th>
                <th className="px-4 py-3">Errors (4xx/5xx)</th>
                <th className="px-4 py-3">Avg Latency</th>
                <th className="px-4 py-3">Max Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {http.slowestEndpoints.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                    No API requests recorded yet since startup.
                  </td>
                </tr>
              ) : (
                http.slowestEndpoints.map((ep) => (
                  <tr key={ep.endpoint} className="hover:bg-muted/30">
                    <td className="px-4 py-2.5 font-mono font-semibold text-foreground">{ep.endpoint}</td>
                    <td className="px-4 py-2.5">{ep.requestCount}</td>
                    <td className="px-4 py-2.5">{ep.errorCount}</td>
                    <td className="px-4 py-2.5 font-mono">{ep.avgLatencyMs} ms</td>
                    <td className="px-4 py-2.5 font-mono">{ep.maxLatencyMs} ms</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
