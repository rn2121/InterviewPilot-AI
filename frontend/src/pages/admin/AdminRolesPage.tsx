import { useEffect, useState } from 'react';
import { KeyRound, Save } from 'lucide-react';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  enterpriseAdminService,
  type PermissionView,
  type RoleWithPermissionsView,
} from '@/services/enterpriseAdminService';
import { useToast } from '@/store/toastStore';

export default function AdminRolesPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [roles, setRoles] = useState<RoleWithPermissionsView[]>([]);
  const [permissions, setPermissions] = useState<PermissionView[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const [savingRoleId, setSavingRoleId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [r, p] = await Promise.all([
        enterpriseAdminService.listRoles(),
        enterpriseAdminService.listPermissions(),
      ]);
      setRoles(r);
      setPermissions(p);
      const map: Record<string, string[]> = {};
      r.forEach((role) => {
        map[role.id] = role.permissions;
      });
      setDrafts(map);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load roles and permissions.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const togglePerm = (roleId: string, permId: string) => {
    setDrafts((prev) => {
      const cur = prev[roleId] ?? [];
      return {
        ...prev,
        [roleId]: cur.includes(permId) ? cur.filter((x) => x !== permId) : [...cur, permId],
      };
    });
  };

  const handleSave = async (role: RoleWithPermissionsView) => {
    const nextPerms = drafts[role.id] ?? [];
    if (nextPerms.length === 0) {
      toast({ tone: 'warning', title: 'Select at least one permission' });
      return;
    }
    if (!window.confirm(`Update permissions for role ${role.name}? Every change is audit-logged.`)) return;
    setSavingRoleId(role.id);
    try {
      await enterpriseAdminService.updateRolePermissions(role.id, nextPerms);
      toast({ tone: 'success', title: `${role.name} permissions updated` });
      await load();
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Permission update blocked',
        description: err instanceof Error ? err.message : 'Unable to save permissions.',
      });
    } finally {
      setSavingRoleId(null);
    }
  };

  if (loading) return <PageSkeleton />;
  if (error) return <ErrorState title="Access Restricted" description={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
          Roles &amp; Permissions Matrix
        </h1>
        <p className="text-xs text-muted-foreground">
          Backend-enforced RBAC authorities resolved live from PostgreSQL on every API call.
        </p>
      </div>

      <div className="space-y-4">
        {roles.map((role) => {
          const current = drafts[role.id] ?? [];
          const isUserRole = role.name === 'USER';
          return (
            <Card key={role.id} className="p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-primary" />
                    <h2 className="text-base font-bold text-foreground">{role.name}</h2>
                    <Badge variant="secondary">{role.assignedUsersCount} user(s)</Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{role.description}</p>
                </div>
                {!isUserRole && (
                  <Button
                    size="sm"
                    variant="gradient"
                    loading={savingRoleId === role.id}
                    onClick={() => void handleSave(role)}
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save {role.name} Permissions
                  </Button>
                )}
              </div>

              {isUserRole ? (
                <p className="text-xs text-muted-foreground">
                  Standard learners hold zero administrative authorities and are blocked from all `/api/v1/admin/**` endpoints with HTTP 403.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {permissions.map((perm) => {
                    const checked = current.includes(perm.id);
                    return (
                      <label
                        key={perm.id}
                        className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition-colors ${
                          checked
                            ? 'border-primary/40 bg-[#F3E8FF]/55 dark:bg-[#192442]'
                            : 'border-border/70 bg-card hover:bg-muted/35'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePerm(role.id, perm.id)}
                          className="mt-0.5"
                        />
                        <div className="min-w-0">
                          <p className="font-mono text-[11px] font-bold text-foreground">{perm.name}</p>
                          <p className="text-[11px] text-muted-foreground">{perm.description}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
