import { Suspense, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  BookOpen,
  Code2,
  CreditCard,
  FileClock,
  FileText,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Receipt,
  Server,
  Settings,
  ShieldCheck,
  Tag,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandLogo';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import { PageSkeleton } from '@/components/common/States';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  enterpriseAdminService,
  type AdminNotificationView,
} from '@/services/enterpriseAdminService';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/utils/cn';

interface AdminNavGroup {
  group: string;
  items: Array<{
    label: string;
    href: string;
    icon: typeof LayoutDashboard;
    allowedRoles: string[];
  }>;
}

const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    group: 'Overview',
    items: [
      { label: 'Dashboard', href: '/admin', icon: LayoutDashboard, allowedRoles: ['ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER', 'SUPPORT'] },
      { label: 'Reports & Analytics', href: '/admin/analytics', icon: BarChart3, allowedRoles: ['ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER', 'SUPPORT'] },
    ],
  },
  {
    group: 'Access & Users',
    items: [
      { label: 'User Management', href: '/admin/users', icon: Users, allowedRoles: ['ADMIN', 'SUPER_ADMIN', 'SUPPORT'] },
      { label: 'Roles & Permissions', href: '/admin/roles', icon: KeyRound, allowedRoles: ['ADMIN', 'SUPER_ADMIN'] },
    ],
  },
  {
    group: 'Content & Contests',
    items: [
      { label: 'Learning Content', href: '/admin/content', icon: BookOpen, allowedRoles: ['ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER'] },
      { label: 'DSA Problems', href: '/admin/content/dsa', icon: Code2, allowedRoles: ['ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER'] },
      { label: 'Resume Templates', href: '/admin/content/resume-templates', icon: FileText, allowedRoles: ['ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER'] },
      { label: 'Weekly Contests', href: '/admin/contests', icon: Trophy, allowedRoles: ['ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER'] },
    ],
  },
  {
    group: 'Billing & Revenue',
    items: [
      { label: 'Payments', href: '/admin/payments', icon: CreditCard, allowedRoles: ['ADMIN', 'SUPER_ADMIN'] },
      { label: 'Subscriptions', href: '/admin/subscriptions', icon: Receipt, allowedRoles: ['ADMIN', 'SUPER_ADMIN'] },
      { label: 'Coupons & Plans', href: '/admin/coupons', icon: Tag, allowedRoles: ['ADMIN', 'SUPER_ADMIN'] },
    ],
  },
  {
    group: 'Operations & Security',
    items: [
      { label: 'Support Desk', href: '/admin/support', icon: LifeBuoy, allowedRoles: ['ADMIN', 'SUPER_ADMIN', 'SUPPORT'] },
      { label: 'Audit Logs', href: '/admin/audit-logs', icon: FileClock, allowedRoles: ['ADMIN', 'SUPER_ADMIN'] },
      { label: 'System Health', href: '/admin/system-health', icon: Server, allowedRoles: ['ADMIN', 'SUPER_ADMIN'] },
      { label: 'Security & Settings', href: '/admin/settings', icon: Settings, allowedRoles: ['ADMIN', 'SUPER_ADMIN'] },
    ],
  },
];

export function AdminLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const storeRoles = useAuthStore((s) => s.roles);
  const logout = useAuthStore((s) => s.logout);
  const userRoles = user?.roles ?? storeRoles;

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<AdminNotificationView[]>([]);

  useEffect(() => {
    void enterpriseAdminService
      .listNotifications(15)
      .then(setNotifications)
      .catch(() => {});
  }, [location.pathname]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const isRouteActive = (href: string) => {
    if (href === '/admin') return location.pathname === '/admin';
    if (href === '/admin/content') {
      return (
        location.pathname === '/admin/content' ||
        (location.pathname.startsWith('/admin/content/') &&
          !location.pathname.startsWith('/admin/content/resume-templates') &&
          !location.pathname.startsWith('/admin/content/dsa'))
      );
    }
    return location.pathname === href || location.pathname.startsWith(`${href}/`);
  };

  const renderSidebar = () => (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-sidebar-border px-4">
        <Link to="/admin" className="flex items-center gap-2" onClick={() => setMobileOpen(false)}>
          <BrandLogo />
        </Link>
        <Badge variant="default" className="text-[10px]">
          <ShieldCheck className="h-3 w-3" />
          ADMIN
        </Badge>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {ADMIN_NAV_GROUPS.map((grp) => {
          const visibleItems = grp.items.filter((i) =>
            i.allowedRoles.some((r) => userRoles.includes(r))
          );
          if (visibleItems.length === 0) return null;
          return (
            <div key={grp.group} className="space-y-1">
              <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/75">
                {grp.group}
              </p>
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(item.href);
                return (
                  <Link
                    key={item.href}
                    to={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      'relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all',
                      active
                        ? 'bg-[#F3E8FF] text-[#6D28D9] font-semibold ring-1 ring-[#DDD6FE] dark:bg-[#192442] dark:text-[#F8FAFC] dark:ring-violet-500/30'
                        : 'text-muted-foreground hover:bg-[#F3E8FF]/55 hover:text-foreground dark:hover:bg-[#141D35]'
                    )}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#6D28D9] dark:bg-[#8B5CF6]"
                      />
                    )}
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0',
                        active ? 'text-[#6D28D9] dark:text-[#A78BFA]' : 'text-muted-foreground'
                      )}
                    />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          );
        })}
      </div>

      <div className="shrink-0 space-y-2 border-t border-sidebar-border p-3">
        <Button asChild variant="outline" size="sm" className="w-full justify-start">
          <Link to="/portal-select">
            <ArrowLeftRight className="h-3.5 w-3.5 text-primary" />
            Switch Portal
          </Link>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start text-rose-600 hover:text-rose-700 dark:text-rose-400"
          onClick={() => {
            void logout().finally(() => navigate('/admin/login', { replace: true }));
          }}
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen studio-canvas-bg text-foreground">
      {/* Desktop Admin Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] border-r border-sidebar-border lg:block">
        {renderSidebar()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-[274px] border-r border-sidebar-border shadow-2xl">
            <div className="absolute right-3 top-3.5 z-10">
              <Button size="icon-sm" variant="ghost" onClick={() => setMobileOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            {renderSidebar()}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-h-screen flex-col lg:pl-[264px]">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-border bg-background/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon-sm"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open admin menu"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-primary">
                InterviewPilot Administration
              </p>
              <p className="text-[11px] text-muted-foreground hidden sm:block">
                Signed in as {user?.email} · Roles: {userRoles.join(', ')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Admin Alerts Dropdown */}
            <div className="relative">
              <Button
                size="icon-sm"
                variant="outline"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Admin notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </Button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-border bg-card p-3 shadow-xl">
                  <div className="flex items-center justify-between border-b border-border pb-2">
                    <span className="text-xs font-bold text-foreground">Admin Alerts</span>
                    <button
                      type="button"
                      className="text-[11px] text-muted-foreground hover:text-foreground"
                      onClick={() => setNotifOpen(false)}
                    >
                      Close
                    </button>
                  </div>
                  <div className="mt-2 max-h-72 space-y-2 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="py-4 text-center text-xs text-muted-foreground">
                        No recent administrative alerts.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={async () => {
                            await enterpriseAdminService.markNotificationRead(n.id).catch(() => {});
                            setNotifications((prev) =>
                              prev.map((x) => (x.id === n.id ? { ...x, read: true } : x))
                            );
                          }}
                          className={cn(
                            'w-full rounded-xl border p-2.5 text-left text-xs transition-colors',
                            n.read
                              ? 'border-border/60 bg-background text-muted-foreground'
                              : 'border-primary/30 bg-[#F3E8FF]/50 text-foreground dark:bg-[#192442]'
                          )}
                        >
                          <p className="font-semibold">{n.title}</p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground line-clamp-2">
                            {n.message}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <ThemeToggle />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 pb-16 sm:px-6 lg:px-8">
          <RouteErrorBoundary sectionLabel="Admin Console">
            <Suspense fallback={<PageSkeleton />}>
              <div key={location.pathname} className="animate-page-enter">
                <Outlet />
              </div>
            </Suspense>
          </RouteErrorBoundary>
        </main>
      </div>
    </div>
  );
}
