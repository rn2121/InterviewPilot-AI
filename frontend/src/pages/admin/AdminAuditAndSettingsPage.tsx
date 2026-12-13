import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  FileClock,
  KeyRound,
  RefreshCw,
  Save,
  Settings,
  ShieldCheck,
  ShieldOff,
  Smartphone,
} from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  enterpriseAdminService,
  type AdminAuditLogItem,
  type PlatformSettingView,
} from '@/services/enterpriseAdminService';
import { useToast } from '@/store/toastStore';

export default function AdminAuditAndSettingsPage() {
  const location = useLocation();
  const { toast } = useToast();
  const isSettings = location.pathname.includes('/settings');

  const [loading, setLoading] = useState(true);
  const [logs, setLogs] = useState<AdminAuditLogItem[]>([]);
  const [actionFilter, setActionFilter] = useState('');
  const [settings, setSettings] = useState<PlatformSettingView[]>([]);
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);

  // Administrator TOTP MFA management state
  const [mfaStatus, setMfaStatus] = useState<{
    enabled: boolean;
    policyRequired: boolean;
    enrolledAt: string | null;
    remainingRecoveryCodes: number;
  } | null>(null);
  const [mfaSetup, setMfaSetup] = useState<{
    secret: string;
    otpauthUri: string;
    issuer: string;
    accountName: string;
  } | null>(null);
  const [mfaCodeInput, setMfaCodeInput] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);
  const [freshRecoveryCodes, setFreshRecoveryCodes] = useState<string[] | null>(null);
  const [copiedMfa, setCopiedMfa] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      if (isSettings) {
        const [list, mfa] = await Promise.all([
          enterpriseAdminService.listSettings(),
          enterpriseAdminService.getMfaStatus().catch(() => null),
        ]);
        setSettings(list);
        setMfaStatus(mfa);
        const map: Record<string, string> = {};
        list.forEach((s) => {
          map[s.key] = s.value;
        });
        setDraftValues(map);
      } else {
        setLogs(await enterpriseAdminService.searchAuditLogs({ action: actionFilter, limit: 100 }));
      }
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Access or load error',
        description: err instanceof Error ? err.message : 'Unable to load records.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSettings]);

  const handleBeginMfaEnroll = async () => {
    setMfaBusy(true);
    try {
      const setup = await enterpriseAdminService.beginMfaEnrollment();
      setMfaSetup(setup);
      setMfaCodeInput('');
      setFreshRecoveryCodes(null);
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Unable to start MFA enrollment',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setMfaBusy(false);
    }
  };

  const handleConfirmMfaEnroll = async () => {
    setMfaBusy(true);
    try {
      const res = await enterpriseAdminService.confirmMfaEnrollment(mfaCodeInput);
      setFreshRecoveryCodes(res.recoveryCodes);
      setMfaSetup(null);
      setMfaCodeInput('');
      toast({
        tone: 'success',
        title: 'Two-factor authentication enabled',
        description: 'Save your one-time recovery codes in a secure password manager.',
      });
      setMfaStatus(await enterpriseAdminService.getMfaStatus());
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Invalid verification code',
        description: err instanceof Error ? err.message : 'Check the 6-digit code and retry.',
      });
    } finally {
      setMfaBusy(false);
    }
  };

  const handleRegenerateCodes = async () => {
    setMfaBusy(true);
    try {
      const res = await enterpriseAdminService.regenerateMfaRecoveryCodes(mfaCodeInput);
      setFreshRecoveryCodes(res.recoveryCodes);
      setMfaCodeInput('');
      toast({ tone: 'success', title: 'Recovery codes regenerated' });
      setMfaStatus(await enterpriseAdminService.getMfaStatus());
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Unable to regenerate codes',
        description: err instanceof Error ? err.message : 'Enter your current 6-digit TOTP code.',
      });
    } finally {
      setMfaBusy(false);
    }
  };

  const handleDisableMfa = async () => {
    setMfaBusy(true);
    try {
      await enterpriseAdminService.disableMfa({ code: mfaCodeInput });
      setMfaCodeInput('');
      setFreshRecoveryCodes(null);
      toast({ tone: 'success', title: 'Two-factor authentication disabled' });
      setMfaStatus(await enterpriseAdminService.getMfaStatus());
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Unable to disable MFA',
        description: err instanceof Error ? err.message : 'Verify your 6-digit code and policy.',
      });
    } finally {
      setMfaBusy(false);
    }
  };

  if (loading) return <PageSkeleton />;

  if (isSettings) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-foreground">
            <Settings className="h-6 w-6 text-primary" /> Platform Configuration &amp; Security
          </h1>
          <p className="text-xs text-muted-foreground">
            Manage operational switches and administrator MFA. Secrets (JWT, API keys, payment secrets) are strictly read from environment variables and never exposed here.
          </p>
        </div>

        {/* Administrator TOTP MFA Enrollment & Recovery Card */}
        {mfaStatus && (
          <Card className="p-5 space-y-4 border-primary/25">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-primary" />
                  <h2 className="text-sm font-bold text-foreground">
                    Administrator Two-Factor Authentication (TOTP MFA)
                  </h2>
                  <Badge variant={mfaStatus.enabled ? 'success' : 'secondary'} className="text-[10px]">
                    {mfaStatus.enabled ? 'ENABLED' : 'NOT ENROLLED'}
                  </Badge>
                  {mfaStatus.policyRequired && (
                    <Badge variant="default" className="text-[10px]">
                      POLICY REQUIRED
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Protect your Admin Portal login (`/admin/login`) with RFC 6238 6-digit authenticator codes and SHA-256 hashed single-use recovery codes.
                  {mfaStatus.enabled && (
                    <> · Remaining recovery codes: <strong className="text-foreground">{mfaStatus.remainingRecoveryCodes}</strong></>
                  )}
                </p>
              </div>

              {!mfaStatus.enabled && !mfaSetup && (
                <Button size="sm" variant="gradient" loading={mfaBusy} onClick={() => void handleBeginMfaEnroll()}>
                  <KeyRound className="h-3.5 w-3.5" /> Enroll Authenticator App
                </Button>
              )}
            </div>

            {mfaSetup && (
              <div className="space-y-3 rounded-xl border border-border bg-muted/35 p-4 text-xs">
                <p className="font-semibold text-foreground">
                  Add this setup key to Google Authenticator, Authy, or 1Password, then enter the 6-digit code below:
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2">
                  <code className="font-mono text-xs font-bold tracking-wider text-primary dark:text-[#C4B5FD]">
                    {mfaSetup.secret}
                  </code>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 text-[11px]"
                    onClick={async () => {
                      await navigator.clipboard.writeText(mfaSetup.secret).catch(() => {});
                      setCopiedMfa(true);
                      window.setTimeout(() => setCopiedMfa(false), 1800);
                    }}
                  >
                    {copiedMfa ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedMfa ? 'Copied' : 'Copy Key'}
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={mfaCodeInput}
                    onChange={(e) => setMfaCodeInput(e.target.value)}
                    placeholder="6-digit TOTP code"
                    inputMode="numeric"
                    maxLength={7}
                    className="h-9 w-48 font-mono text-xs tracking-widest"
                  />
                  <Button size="sm" variant="gradient" loading={mfaBusy} onClick={() => void handleConfirmMfaEnroll()}>
                    Verify &amp; Activate MFA
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setMfaSetup(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            {mfaStatus.enabled && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Input
                  value={mfaCodeInput}
                  onChange={(e) => setMfaCodeInput(e.target.value)}
                  placeholder="Enter current 6-digit TOTP code"
                  inputMode="numeric"
                  maxLength={7}
                  className="h-9 w-56 font-mono text-xs"
                />
                <Button size="sm" variant="outline" loading={mfaBusy} onClick={() => void handleRegenerateCodes()}>
                  <RefreshCw className="h-3.5 w-3.5" /> Regenerate Recovery Codes
                </Button>
                {!mfaStatus.policyRequired && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-rose-600 hover:text-rose-700 dark:text-rose-400"
                    loading={mfaBusy}
                    onClick={() => void handleDisableMfa()}
                  >
                    <ShieldOff className="h-3.5 w-3.5" /> Disable MFA
                  </Button>
                )}
              </div>
            )}

            {freshRecoveryCodes && freshRecoveryCodes.length > 0 && (
              <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  One-Time Recovery Codes (copy and store safely — shown only once):
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {freshRecoveryCodes.map((c) => (
                    <code
                      key={c}
                      className="rounded-lg border border-border bg-background px-2 py-1.5 text-center font-mono text-xs font-semibold text-foreground"
                    >
                      {c}
                    </code>
                  ))}
                </div>
              </div>
            )}
          </Card>
        )}

        <div className="space-y-3">
          {settings.map((s) => {
            const locked = s.key === 'admin.bootstrap.completed';
            return (
              <Card key={s.key} className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-foreground">{s.key}</span>
                    <Badge variant="outline" className="text-[10px]">{s.category}</Badge>
                    {locked && <Badge variant="success" className="text-[10px]">IMMUTABLE LOCK</Badge>}
                  </div>
                  {s.description && <p className="mt-1 text-xs text-muted-foreground">{s.description}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Input
                    value={draftValues[s.key] ?? ''}
                    disabled={locked}
                    onChange={(e) => setDraftValues((prev) => ({ ...prev, [s.key]: e.target.value }))}
                    className="h-9 w-44 font-mono text-xs"
                  />
                  {!locked && (
                    <Button
                      size="sm"
                      variant="gradient"
                      loading={savingKey === s.key}
                      onClick={async () => {
                        setSavingKey(s.key);
                        try {
                          await enterpriseAdminService.updateSetting(s.key, draftValues[s.key] ?? '');
                          toast({ tone: 'success', title: `Updated ${s.key}` });
                          await load();
                        } finally {
                          setSavingKey(null);
                        }
                      }}
                    >
                      <Save className="h-3.5 w-3.5" /> Save
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>

        <Card className="p-5 space-y-2 border-primary/25 bg-[#F3E8FF]/40 dark:bg-[#192442]">
          <p className="flex items-center gap-1.5 text-xs font-bold text-primary">
            <ShieldCheck className="h-4 w-4" /> First-Admin Environment Provisioning Checklist
          </p>
          <p className="text-xs text-muted-foreground">
            Provision the initial administrator strictly via environment variables (`ADMIN_BOOTSTRAP_ENABLED=true`, `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_SECRET` &gt;= 16 chars, and `ADMIN_BOOTSTRAP_PASSWORD` &gt;= 12 chars for new accounts). Once provisioned, `admin.bootstrap.completed` locks permanently.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-foreground">
            <FileClock className="h-6 w-6 text-primary" /> Immutable Audit Logs
          </h1>
          <p className="text-xs text-muted-foreground">
            Read-only compliance log of privileged actions with actor identity, target, correlation ID, and timestamp.
          </p>
        </div>
        <div className="flex gap-2">
          <Input
            placeholder="Filter by action (e.g. ROLE, STATUS)..."
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="h-9 w-64 text-xs"
          />
          <Button size="sm" variant="outline" onClick={() => void load()}>
            Filter
          </Button>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Correlation ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 font-medium text-foreground">{log.actorEmail ?? 'system'}</td>
                  <td className="px-4 py-3">
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      {log.action}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                    {log.targetType}: {log.targetId ?? '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-[10px] text-muted-foreground">
                    {log.correlationId ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
