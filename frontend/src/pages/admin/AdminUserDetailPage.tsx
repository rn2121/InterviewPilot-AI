import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  enterpriseAdminService,
  type AdminUserDetailView,
} from '@/services/enterpriseAdminService';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/toastStore';

const ALL_ROLES = ['USER', 'CONTENT_MANAGER', 'SUPPORT', 'ADMIN'];

export default function AdminUserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const callerRoles = useAuthStore((s) => s.user?.roles ?? s.roles);
  const isFullAdmin = callerRoles.includes('ADMIN');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<AdminUserDetailView | null>(null);
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [savingRoles, setSavingRoles] = useState(false);

  const load = async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const detail = await enterpriseAdminService.getUserDetail(id);
      setUser(detail);
      setSelectedRoles(detail.roles);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load user profile.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleToggleRole = (role: string) => {
    setSelectedRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const handleSaveRoles = async () => {
    if (!user || selectedRoles.length === 0) return;
    const ok = window.confirm(
      `Confirm updating roles for ${user.email} to: ${selectedRoles.join(', ')}? This action is audit-logged.`
    );
    if (!ok) return;
    setSavingRoles(true);
    try {
      await enterpriseAdminService.updateUserRoles(user.id, selectedRoles);
      toast({ tone: 'success', title: 'Roles updated', description: selectedRoles.join(', ') });
      await load();
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Role change blocked',
        description: err instanceof Error ? err.message : 'Unable to update roles.',
      });
    } finally {
      setSavingRoles(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!user) return;
    const next = user.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    if (!window.confirm(`${next === 'SUSPENDED' ? 'Suspend' : 'Reactivate'} ${user.email}?`)) return;
    try {
      await enterpriseAdminService.updateUserStatus(user.id, next);
      toast({ tone: 'success', title: `Account marked ${next}` });
      await load();
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Status update failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleDeleteWorkflow = async () => {
    if (!user) return;
    const reason = window.prompt(`Enter authorized deletion reason for ${user.email}:`);
    if (!reason || !reason.trim()) return;
    try {
      await enterpriseAdminService.deleteUserWorkflow(user.id, {
        reason: reason.trim(),
        confirmed: true,
      });
      toast({ tone: 'success', title: 'Deletion workflow completed', description: user.email });
      navigate('/admin/users');
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Deletion blocked',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  if (loading) return <PageSkeleton />;
  if (error || !user) return <ErrorState title="User not found" description={error ?? undefined} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Button asChild variant="ghost" size="sm" className="-ml-2 mb-1 text-xs text-muted-foreground">
            <Link to="/admin/users">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to User Management
            </Link>
          </Button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-extrabold text-foreground">{user.fullName}</h1>
            <Badge variant={user.status === 'ACTIVE' ? 'success' : 'destructive'}>{user.status}</Badge>
            <Badge variant="secondary">{user.userType}</Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {user.email} · Auth: {user.authProvider} · ID: <span className="font-mono">{user.id}</span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {user.status !== 'DELETED' && (
            <Button
              size="sm"
              variant={user.status === 'ACTIVE' ? 'outline' : 'success'}
              onClick={() => void handleToggleStatus()}
            >
              {user.status === 'ACTIVE' ? (
                <>
                  <ShieldAlert className="h-3.5 w-3.5 text-rose-500" /> Suspend Account
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" /> Reactivate Account
                </>
              )}
            </Button>
          )}
          {isFullAdmin && user.status !== 'DELETED' && (
            <Button size="sm" variant="destructive" onClick={() => void handleDeleteWorkflow()}>
              <Trash2 className="h-3.5 w-3.5" /> Authorized Deletion
            </Button>
          )}
        </div>
      </div>

      {/* Activity Summary Cards */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">DSA Progress</p>
          <p className="mt-1 text-xl font-extrabold text-foreground">{user.dsaSolved} solved</p>
          <p className="text-[11px] text-muted-foreground">{user.dsaAttempts} total submissions</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Aptitude Attempts</p>
          <p className="mt-1 text-xl font-extrabold text-foreground">{user.aptitudeAttempts}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Resume Studio</p>
          <p className="mt-1 text-xl font-extrabold text-foreground">{user.resumeDocumentsCount} versions</p>
          <p className="text-[11px] text-muted-foreground">
            Latest ATS: {user.latestResumeAtsScore ?? 'Unscored'}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">AI Interviews</p>
          <p className="mt-1 text-xl font-extrabold text-foreground">{user.mockInterviewsCount}</p>
          <p className="text-[11px] text-muted-foreground">Credits: {user.interviewCredits}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Contests Joined</p>
          <p className="mt-1 text-xl font-extrabold text-foreground">{user.contestParticipationsCount}</p>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Profile & Subscription */}
        <Card className="p-5 space-y-4 lg:col-span-6">
          <h2 className="text-sm font-bold text-foreground">Profile &amp; Subscription</h2>
          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <div className="rounded-xl border border-border/70 p-3">
              <p className="text-muted-foreground">Education / Organization</p>
              <p className="mt-0.5 font-semibold text-foreground">{user.collegeOrCompany || user.education || 'Not provided'}</p>
            </div>
            <div className="rounded-xl border border-border/70 p-3">
              <p className="text-muted-foreground">Target Role &amp; Stack</p>
              <p className="mt-0.5 font-semibold text-foreground">
                {user.targetRole || '—'} · {user.preferredLanguage || '—'}
              </p>
            </div>
            <div className="rounded-xl border border-border/70 p-3">
              <p className="text-muted-foreground">Subscription Plan</p>
              <p className="mt-0.5 font-semibold text-foreground">
                {user.activePlanName} ({user.subscriptionStatus})
              </p>
            </div>
            <div className="rounded-xl border border-border/70 p-3">
              <p className="text-muted-foreground">Last Login</p>
              <p className="mt-0.5 font-semibold text-foreground">
                {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : 'Never'}
              </p>
            </div>
          </div>

          <div className="pt-2">
            <p className="text-xs font-bold text-foreground">Active Entitlements ({user.entitlements.length})</p>
            {user.entitlements.length === 0 ? (
              <p className="mt-1 text-xs text-muted-foreground">No direct entitlements granted.</p>
            ) : (
              <div className="mt-2 space-y-1.5">
                {user.entitlements.map((e, i) => (
                  <div key={i} className="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2 text-xs">
                    <span className="font-mono font-semibold text-foreground">{String(e.content_id)}</span>
                    <Badge variant={e.status === 'ACTIVE' ? 'success' : 'secondary'}>{String(e.status)}</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* Role & Permission Assignment */}
        <Card className="p-5 space-y-4 lg:col-span-6">
          <div>
            <h2 className="text-sm font-bold text-foreground">Assigned Roles &amp; Effective Permissions</h2>
            <p className="text-xs text-muted-foreground">
              Self-demotion and removing the last platform ADMIN are strictly blocked server-side.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {ALL_ROLES.map((role) => {
              const checked = selectedRoles.includes(role);
              return (
                <button
                  key={role}
                  type="button"
                  disabled={!isFullAdmin}
                  onClick={() => handleToggleRole(role)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                    checked
                      ? 'border-primary bg-[#F3E8FF] text-[#6D28D9] dark:bg-violet-500/20 dark:text-[#C4B5FD]'
                      : 'border-border bg-card text-muted-foreground'
                  } ${!isFullAdmin ? 'opacity-60 cursor-not-allowed' : ''}`}
                >
                  {role}
                </button>
              );
            })}
          </div>

          {isFullAdmin && (
            <Button size="sm" variant="gradient" loading={savingRoles} onClick={() => void handleSaveRoles()}>
              Save Role Assignment
            </Button>
          )}

          <div className="border-t border-border pt-3">
            <p className="text-xs font-bold text-foreground">
              Effective Backend Permissions ({user.permissions.length})
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {user.permissions.length === 0 ? (
                <span className="text-xs text-muted-foreground">Standard USER permissions only (no admin authorities).</span>
              ) : (
                user.permissions.map((perm) => (
                  <Badge key={perm} variant="outline" className="font-mono text-[10px]">
                    {perm}
                  </Badge>
                ))
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
