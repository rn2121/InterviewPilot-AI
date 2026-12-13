import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Plus,
  Search,
  ShieldAlert,
  UserPlus,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState, PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  enterpriseAdminService,
  type AdminUserRow,
} from '@/services/enterpriseAdminService';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/toastStore';

export default function AdminUsersPage() {
  const { toast } = useToast();
  const userRoles = useAuthStore((s) => s.user?.roles ?? s.roles);
  const isFullAdmin = userRoles.includes('ADMIN');

  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [subFilter, setSubFilter] = useState('ALL');
  const [page, setPage] = useState(0);

  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Create Staff Modal (ADMIN only)
  const [staffOpen, setStaffOpen] = useState(false);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState('CONTENT_MANAGER');
  const [creatingStaff, setCreatingStaff] = useState(false);

  const loadUsers = async (p = page) => {
    setLoading(true);
    try {
      const res = await enterpriseAdminService.searchUsers({
        q,
        role: roleFilter,
        userType: typeFilter,
        status: statusFilter,
        subscription: subFilter,
        page: p,
        size: 15,
      });
      setUsers(res.items);
      setTotalElements(res.totalElements);
      setTotalPages(res.totalPages);
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Failed to load users',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers(0);
    setPage(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roleFilter, typeFilter, statusFilter, subFilter]);

  const handleToggleSuspend = async (u: AdminUserRow) => {
    const nextStatus = u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    const ok = window.confirm(
      nextStatus === 'SUSPENDED'
        ? `Suspend ${u.email}? All active sessions will be revoked immediately.`
        : `Reactivate ${u.email}?`
    );
    if (!ok) return;
    try {
      await enterpriseAdminService.updateUserStatus(u.id, nextStatus);
      toast({
        tone: 'success',
        title: `Account ${nextStatus === 'SUSPENDED' ? 'suspended' : 'reactivated'}`,
        description: u.email,
      });
      await loadUsers(page);
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Status update failed',
        description: err instanceof Error ? err.message : 'Unable to update status.',
      });
    }
  };

  const handleCreateStaff = async () => {
    if (!staffName.trim() || !staffEmail.trim() || staffPassword.length < 12) {
      toast({
        tone: 'warning',
        title: 'Invalid staff account fields',
        description: 'Provide full name, valid email, and a strong password (min 12 characters).',
      });
      return;
    }
    setCreatingStaff(true);
    try {
      await enterpriseAdminService.createStaffUser({
        fullName: staffName.trim(),
        email: staffEmail.trim(),
        password: staffPassword,
        roles: [staffRole, 'USER'],
      });
      toast({
        tone: 'success',
        title: 'Staff account provisioned',
        description: `${staffEmail} created with ${staffRole} access.`,
      });
      setStaffOpen(false);
      setStaffName('');
      setStaffEmail('');
      setStaffPassword('');
      await loadUsers(0);
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Staff creation failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setCreatingStaff(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">User Management</h1>
          <p className="text-xs text-muted-foreground">
            Search, filter, audit, suspend, reactivate, and manage platform accounts ({totalElements} matching).
          </p>
        </div>
        {isFullAdmin && (
          <Button variant="gradient" size="sm" onClick={() => setStaffOpen(true)}>
            <UserPlus className="h-4 w-4" />
            Create Staff Account
          </Button>
        )}
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadUsers(0);
              }}
              placeholder="Search by name or email..."
              className="pl-9"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground md:col-span-2"
          >
            <option value="ALL">All Roles</option>
            <option value="USER">USER</option>
            <option value="ADMIN">ADMIN</option>
            <option value="CONTENT_MANAGER">CONTENT_MANAGER</option>
            <option value="SUPPORT">SUPPORT</option>
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground md:col-span-2"
          >
            <option value="all">All User Types</option>
            <option value="student">College Student</option>
            <option value="professional">Working Pro</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground md:col-span-2"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="SUSPENDED">SUSPENDED</option>
            <option value="LOCKED">LOCKED</option>
            <option value="DELETED">DELETED</option>
          </select>
          <div className="flex gap-2 md:col-span-2">
            <select
              value={subFilter}
              onChange={(e) => setSubFilter(e.target.value)}
              className="w-full rounded-xl border border-input bg-background px-2.5 py-2 text-xs text-foreground"
            >
              <option value="ALL">All Plans</option>
              <option value="PRO">Pro</option>
              <option value="FREE">Free</option>
            </select>
            <Button size="sm" variant="outline" onClick={() => void loadUsers(0)}>
              Go
            </Button>
          </div>
        </div>
      </Card>

      {/* Users Table */}
      {loading ? (
        <PageSkeleton />
      ) : users.length === 0 ? (
        <EmptyState
          title="No users match your filters"
          description="Adjust your search keyword or role/status filters to see registered accounts."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Roles</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Subscription</th>
                  <th className="px-4 py-3">Registered</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3">
                      <p className="font-bold text-foreground">{u.fullName}</p>
                      <p className="text-[11px] text-muted-foreground">{u.email}</p>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{u.userType}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {u.roles.map((r) => (
                          <Badge key={r} variant={r === 'ADMIN' ? 'default' : 'outline'} className="text-[10px]">
                            {r}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          u.status === 'ACTIVE'
                            ? 'success'
                            : u.status === 'SUSPENDED' || u.status === 'LOCKED'
                              ? 'destructive'
                              : 'secondary'
                        }
                      >
                        {u.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={u.subscriptionStatus === 'PRO' ? 'accent' : 'secondary'}>
                        {u.activePlanName}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {new Date(u.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button asChild size="sm" variant="outline">
                          <Link to={`/admin/users/${u.id}`}>
                            <Eye className="h-3.5 w-3.5" />
                            Inspect
                          </Link>
                        </Button>
                        {u.status !== 'DELETED' && (
                          <Button
                            size="sm"
                            variant={u.status === 'ACTIVE' ? 'ghost' : 'success'}
                            onClick={() => void handleToggleSuspend(u)}
                          >
                            {u.status === 'ACTIVE' ? (
                              <>
                                <ShieldAlert className="h-3.5 w-3.5 text-rose-500" />
                                Suspend
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Reactivate
                              </>
                            )}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
            <span>
              Page {page + 1} of {totalPages} ({totalElements} total)
            </span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page === 0}
                onClick={() => {
                  const next = page - 1;
                  setPage(next);
                  void loadUsers(next);
                }}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={page + 1 >= totalPages}
                onClick={() => {
                  const next = page + 1;
                  setPage(next);
                  void loadUsers(next);
                }}
              >
                Next
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Create Staff Modal */}
      {staffOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-foreground">Provision Privileged Account</h3>
              <Button size="icon-sm" variant="ghost" onClick={() => setStaffOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-foreground">Full Name</label>
                <Input value={staffName} onChange={(e) => setStaffName(e.target.value)} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-semibold text-foreground">Work Email</label>
                <Input type="email" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-semibold text-foreground">Initial Password (min 12 chars)</label>
                <Input type="password" value={staffPassword} onChange={(e) => setStaffPassword(e.target.value)} className="mt-1" />
              </div>
              <div>
                <label className="text-xs font-semibold text-foreground">Primary Staff Role</label>
                <select
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground"
                >
                  <option value="CONTENT_MANAGER">CONTENT_MANAGER</option>
                  <option value="SUPPORT">SUPPORT</option>
                  <option value="ADMIN">ADMIN</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={() => setStaffOpen(false)}>Cancel</Button>
              <Button variant="gradient" size="sm" loading={creatingStaff} onClick={() => void handleCreateStaff()}>
                <Plus className="h-3.5 w-3.5" />
                Provision Account
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
