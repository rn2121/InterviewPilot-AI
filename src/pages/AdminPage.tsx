import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Database,
  FileUp,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ApiClientError, isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { platformService } from '@/services/platformService';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/toastStore';
import { formatDateShort } from '@/utils/format';

interface BulkImportResult {
  jobId: string;
  domain: string;
  status: string;
  itemsProcessed: number;
  itemsImported: number;
  itemsSkipped: number;
  itemsFailed: number;
  summary: string;
  errors: Array<{ rowIndex: number; id: string; error: string }>;
}

export default function AdminPage() {
  const user = useAuthStore((s) => s.user);
  const { toast } = useToast();
  const hasLiveBackend = isBackendApiEnabled() && Boolean(tokenStorage.get());
  const roles = user?.roles ?? [];
  const isAdmin = roles.includes('ADMIN') || roles.includes('CONTENT_MANAGER');

  const [loading, setLoading] = useState(false);
  const [overview, setOverview] = useState<Record<string, number>>({});
  const [users, setUsers] = useState<
    Array<{
      id: string;
      email: string;
      fullName: string;
      status: string;
      emailVerified: boolean;
      interviewCredits: number;
      roles: string[];
      lastLoginAt?: string | null;
      createdAt: string;
    }>
  >([]);
  const [payments, setPayments] = useState<Array<Record<string, unknown>>>([]);
  const [subscriptions, setSubscriptions] = useState<Array<Record<string, unknown>>>([]);
  const [auditLogs, setAuditLogs] = useState<
    Array<{
      id: string;
      actorUserId?: string | null;
      action: string;
      targetType: string;
      targetId: string;
      ipAddress?: string | null;
      correlationId?: string | null;
      createdAt: string;
    }>
  >([]);
  const [importJobs, setImportJobs] = useState<Array<Record<string, unknown>>>([]);

  // Bulk import form state
  const [importDomain, setImportDomain] = useState('APTITUDE');
  const [importJson, setImportJson] = useState(
    JSON.stringify(
      [
        {
          id: 'apt-q-bulk-demo',
          topicId: 'quant-percentage',
          testId: 'apt-quant-percentage-test-01',
          topicName: 'Percentages',
          questionText: 'What is 15% of 200?',
          difficulty: 'Easy',
          correctIndex: 1,
          explanation: '0.15 * 200 = 30.',
          options: ['25', '30', '35', '40'],
        },
      ],
      null,
      2
    )
  );
  const [importing, setImporting] = useState(false);
  const [lastImportResult, setLastImportResult] = useState<BulkImportResult | null>(null);

  const loadAll = async () => {
    if (!hasLiveBackend || !isAdmin) return;
    setLoading(true);
    try {
      const [ov, usr, pay, sub, logs, jobs] = await Promise.all([
        platformService.adminGetOverview().catch(() => ({})),
        platformService.adminListUsers(0, 50).catch(() => ({ items: [], totalElements: 0 })),
        platformService.adminListPayments(50).catch(() => []),
        platformService.adminListSubscriptions(50).catch(() => []),
        platformService.adminListAuditLogs(50).catch(() => []),
        platformService.adminListImportJobs(25).catch(() => []),
      ]);
      setOverview(ov);
      setUsers(usr.items ?? []);
      setPayments(Array.isArray(pay) ? pay : []);
      setSubscriptions(Array.isArray(sub) ? sub : []);
      setAuditLogs(Array.isArray(logs) ? logs : []);
      setImportJobs(Array.isArray(jobs) ? jobs : []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [hasLiveBackend, isAdmin]);

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-2xl py-16">
        <Card className="p-8 text-center space-y-3">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-400" />
          <h2 className="text-lg font-bold text-foreground">Administrator Access Required</h2>
          <p className="text-sm text-muted-foreground">
            Your account does not hold the ADMIN or CONTENT_MANAGER role. All administrative APIs
            are strictly enforced by Spring Security RBAC on the backend.
          </p>
        </Card>
      </div>
    );
  }

  const handleToggleUserStatus = async (userId: string, currentStatus: string) => {
    const nextStatus = currentStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      await platformService.adminUpdateUserStatus(userId, nextStatus);
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, status: nextStatus } : u)));
      toast({ tone: 'success', title: `User status updated to ${nextStatus}` });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Status update failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to update user status.',
      });
    }
  };

  const handleBulkJsonImport = async (e: React.FormEvent) => {
    e.preventDefault();
    let parsed: unknown;
    try {
      parsed = JSON.parse(importJson);
      if (!Array.isArray(parsed)) {
        throw new Error('JSON must be an array of objects.');
      }
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Invalid JSON payload',
        description: err instanceof Error ? err.message : 'Provide a valid JSON array.',
      });
      return;
    }

    setImporting(true);
    try {
      const res = await platformService.adminBulkImport(
        importDomain,
        parsed as Array<Record<string, unknown>>
      );
      setLastImportResult(res);
      toast({
        tone: res.itemsFailed > 0 ? 'warning' : 'success',
        title: `Bulk Import ${res.status}`,
        description: res.summary,
      });
      void loadAll();
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Bulk import failed',
        description: err instanceof ApiClientError ? err.message : 'Server rejected bulk import.',
      });
    } finally {
      setImporting(false);
    }
  };

  const handleBulkFileImport = async (file: File | undefined) => {
    if (!file) return;
    setImporting(true);
    try {
      const res = await platformService.adminBulkImportFile(importDomain, file);
      setLastImportResult(res);
      toast({
        tone: res.itemsFailed > 0 ? 'warning' : 'success',
        title: `File Import ${res.status}`,
        description: res.summary,
      });
      void loadAll();
    } catch (err) {
      toast({
        tone: 'error',
        title: 'File import failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to parse or persist file.',
      });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin Operations Console"
        description="Manage platform users, real database bulk content imports (JSON/CSV), payments, subscriptions, and security audit logs."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Admin Console' }]}
        badge={
          <Badge variant="success">
            <ShieldCheck className="h-3.5 w-3.5" />
            RBAC Verified ({roles.join(', ')})
          </Badge>
        }
        actions={
          <Button size="sm" variant="outline" disabled={loading} onClick={() => void loadAll()}>
            <RefreshCw className="h-3.5 w-3.5" />
            {loading ? 'Refreshing...' : 'Refresh Data'}
          </Button>
        }
      />

      {/* Platform Overview Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: 'Total Users', value: overview.totalUsers ?? users.length },
          { label: 'Active Subscriptions', value: overview.activeSubscriptions ?? subscriptions.length },
          { label: 'Total Payments', value: overview.totalPayments ?? payments.length },
          { label: 'Aptitude Attempts', value: overview.totalAptitudeAttempts ?? 0 },
          { label: 'AI Interviews', value: overview.totalInterviews ?? 0 },
        ].map((metric) => (
          <Card key={metric.label} className="p-4">
            <p className="text-xs text-muted-foreground">{metric.label}</p>
            <p className="mt-1 font-mono text-2xl font-bold text-foreground">{metric.value}</p>
          </Card>
        ))}
      </div>

      <Tabs defaultValue="users">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="users">
            <Users className="h-3.5 w-3.5" /> Users ({users.length})
          </TabsTrigger>
          <TabsTrigger value="bulk-import">
            <FileUp className="h-3.5 w-3.5" /> Content Bulk Import
          </TabsTrigger>
          <TabsTrigger value="billing">
            <CreditCard className="h-3.5 w-3.5" /> Payments &amp; Subscriptions
          </TabsTrigger>
          <TabsTrigger value="audit">
            <Activity className="h-3.5 w-3.5" /> Audit Logs ({auditLogs.length})
          </TabsTrigger>
        </TabsList>

        {/* USERS */}
        <TabsContent value="users">
          <Card className="overflow-hidden">
            <CardHeader>
              <CardTitle className="text-base">Registered Platform Users</CardTitle>
              <CardDescription>Toggle user status or inspect assigned security roles.</CardDescription>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-border bg-muted/50 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Roles</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Credits</th>
                    <th className="px-4 py-3">Joined</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-foreground">{u.fullName}</p>
                        <p className="text-muted-foreground">{u.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {(u.roles ?? ['USER']).map((r) => (
                            <Badge key={r} variant="secondary">
                              {r}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={u.status === 'ACTIVE' ? 'success' : 'destructive'}>
                          {u.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono">{u.interviewCredits}</td>
                      <td className="px-4 py-3 text-muted-foreground">{formatDateShort(u.createdAt)}</td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleToggleUserStatus(u.id, u.status)}
                        >
                          {u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* REAL BULK IMPORT */}
        <TabsContent value="bulk-import" className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Database className="h-4 w-4 text-[#22D3EE]" />
                Real Transactional Content Bulk Import
              </CardTitle>
              <CardDescription>
                Validates each record, skips duplicate IDs safely, persists valid rows to PostgreSQL,
                evicts catalog caches, and reports exact per-row errors.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Target Content Domain</Label>
                  <Select value={importDomain} onValueChange={setImportDomain}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="APTITUDE">APTITUDE (Questions + Options)</SelectItem>
                      <SelectItem value="SUBJECTS">SUBJECTS (Core Subject Topics)</SelectItem>
                      <SelectItem value="DSA">DSA (Coding Problems)</SelectItem>
                      <SelectItem value="SYSTEM_DESIGN">SYSTEM_DESIGN (LLD/HLD Problems)</SelectItem>
                      <SelectItem value="LEARNING">LEARNING (Lessons)</SelectItem>
                      <SelectItem value="COLLEGE">COLLEGE (Curriculum Units)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Or Upload JSON / CSV File (max 2 MB)</Label>
                  <Input
                    type="file"
                    accept=".json,.csv,application/json,text/csv"
                    disabled={importing}
                    onChange={(e) => {
                      void handleBulkFileImport(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>

              <form onSubmit={handleBulkJsonImport} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="bulk-json-input">JSON Array Payload</Label>
                  <textarea
                    id="bulk-json-input"
                    rows={8}
                    value={importJson}
                    onChange={(e) => setImportJson(e.target.value)}
                    className="w-full rounded-xl border border-border bg-[#0A0F1E] p-3 font-mono text-xs text-foreground focus:border-primary focus:outline-none"
                  />
                </div>
                <Button type="submit" variant="gradient" disabled={importing}>
                  <FileUp className="h-4 w-4" />
                  {importing ? 'Processing Import...' : 'Run Bulk Import'}
                </Button>
              </form>

              {lastImportResult && (
                <div className="rounded-xl border border-border bg-[#0F172A]/80 p-4 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-foreground">
                      {lastImportResult.itemsFailed === 0 ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-amber-400" />
                      )}
                      Import Job {lastImportResult.status}
                    </div>
                    <Badge variant="outline">{lastImportResult.domain}</Badge>
                  </div>
                  <p className="text-muted-foreground">{lastImportResult.summary}</p>
                  <div className="flex flex-wrap gap-3 font-mono text-[11px]">
                    <span className="text-emerald-400">Imported: {lastImportResult.itemsImported}</span>
                    <span className="text-sky-400">Skipped: {lastImportResult.itemsSkipped}</span>
                    <span className="text-rose-400">Failed: {lastImportResult.itemsFailed}</span>
                  </div>
                  {lastImportResult.errors.length > 0 && (
                    <div className="space-y-1 border-t border-border pt-2">
                      {lastImportResult.errors.map((err, i) => (
                        <p key={i} className="font-mono text-rose-300">
                          Row #{err.rowIndex} ({err.id}): {err.error}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {importJobs.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Recent Bulk Import Jobs</CardTitle>
              </CardHeader>
              <CardContent className="divide-y divide-border text-xs">
                {importJobs.map((job, idx) => (
                  <div key={String(job.id ?? idx)} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <span className="font-semibold text-foreground">{String(job.domain ?? '')}</span>
                      <p className="text-muted-foreground">{String(job.summary ?? '')}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">{String(job.status ?? '')}</Badge>
                      <span className="font-mono text-muted-foreground">
                        +{String(job.itemsImported ?? 0)} / skip {String(job.itemsSkipped ?? 0)} / err{' '}
                        {String(job.itemsFailed ?? 0)}
                      </span>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* PAYMENTS & SUBSCRIPTIONS */}
        <TabsContent value="billing" className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recent Payments ({payments.length})</CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-border text-xs">
              {payments.length === 0 ? (
                <p className="text-muted-foreground">No payments recorded yet.</p>
              ) : (
                payments.slice(0, 20).map((p, idx) => (
                  <div key={String(p.id ?? idx)} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">{String(p.itemTitle ?? p.itemId ?? '')}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {String(p.invoiceNumber ?? p.gatewayOrderId ?? '')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={p.status === 'CAPTURED' ? 'success' : 'outline'}>
                        {String(p.status ?? '')}
                      </Badge>
                      <span className="font-mono font-semibold">₹{String(p.finalAmountInr ?? 0)}</span>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Subscriptions ({subscriptions.length})</CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-border text-xs">
              {subscriptions.length === 0 ? (
                <p className="text-muted-foreground">No subscriptions recorded yet.</p>
              ) : (
                subscriptions.slice(0, 20).map((s, idx) => (
                  <div key={String(s.id ?? idx)} className="flex items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-semibold text-foreground">{String(s.planId ?? '')}</p>
                      <p className="text-[11px] text-muted-foreground">
                        User: {String(s.userId ?? '').slice(0, 8)}…
                      </p>
                    </div>
                    <Badge variant={s.status === 'ACTIVE' ? 'success' : 'outline'}>
                      {String(s.status ?? '')}
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* AUDIT LOGS */}
        <TabsContent value="audit">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Security &amp; Operations Audit Trail</CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-border text-xs">
              {auditLogs.length === 0 ? (
                <p className="text-muted-foreground">No audit events recorded yet.</p>
              ) : (
                auditLogs.map((log) => (
                  <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <span className="font-mono font-semibold text-foreground">{log.action}</span>
                      <p className="text-muted-foreground">
                        {log.targetType} · {log.targetId} {log.ipAddress ? `· ${log.ipAddress}` : ''}
                      </p>
                    </div>
                    <span className="text-muted-foreground">{formatDateShort(log.createdAt)}</span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
