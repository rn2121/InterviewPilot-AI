import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  CheckCheck,
  CreditCard,
  Flame,
  LogOut,
  Menu,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  UserCircle2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { calculateActiveStreak } from '@/data/userData';
import { GlobalSearchModal } from '@/layouts/GlobalSearchModal';
import { isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { platformService } from '@/services/platformService';
import { useAppStore } from '@/store/appStore';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/toastStore';
import { formatRelativeTime, getInitials } from '@/utils/format';

interface TopbarProps {
  onOpenMobileMenu: () => void;
}

export function Topbar({ onOpenMobileMenu }: TopbarProps) {
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);

  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const activities = useAppStore((s) => s.activities);
  const localNotifications = useAppStore((s) => s.notifications);
  const markNotificationRead = useAppStore((s) => s.markNotificationRead);
  const markAllNotificationsRead = useAppStore((s) => s.markAllNotificationsRead);
  const isProSubscriber = useAppStore((s) => s.isProSubscriber);
  const { toast } = useToast();
  const [remoteNotifications, setRemoteNotifications] = useState<
    Array<{
      id: string;
      category: string;
      title: string;
      message: string;
      href?: string | null;
      read: boolean;
      createdAt: string;
    }>
  >([]);
  const pushedNotifIdsRef = useRef<Set<string>>(new Set());

  const hasLiveBackend = isBackendApiEnabled() && Boolean(tokenStorage.get());

  useEffect(() => {
    if (!hasLiveBackend || !user) return;
    let cancelled = false;
    const syncInbox = async () => {
      try {
        const inbox = await platformService.listNotifications();
        if (cancelled) return;
        const items = inbox?.items ?? [];
        setRemoteNotifications(items);

        // Optional browser push notification for unread CONTEST reminders when user enabled browser push & granted permission
        if (typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted') {
          const prefs = await platformService.getContestNotificationPreferences().catch(() => null);
          if (prefs?.browserPushEnabled) {
            for (const n of items) {
              if (!n.read && n.category === 'CONTEST' && !pushedNotifIdsRef.current.has(n.id)) {
                pushedNotifIdsRef.current.add(n.id);
                try {
                  new window.Notification(n.title, { body: n.message });
                } catch {
                  // Ignore browser notification restrictions
                }
              }
            }
          }
        }
      } catch {
        // Keep local notifications gracefully
      }
    };
    void syncInbox();
    const timer = window.setInterval(() => void syncInbox(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [hasLiveBackend, user]);

  const notifications = useMemo(() => {
    const merged = [
      ...remoteNotifications.map((r) => ({
        id: r.id,
        title: r.title,
        message: r.message,
        href: r.href ?? undefined,
        read: r.read,
        createdAt: r.createdAt,
        remote: true,
      })),
      ...localNotifications.map((l) => ({
        id: l.id,
        title: l.title,
        message: l.message,
        href: l.href,
        read: l.read,
        createdAt: l.createdAt,
        remote: false,
      })),
    ];
    const seen = new Set<string>();
    return merged.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [remoteNotifications, localNotifications]);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const activeStreak = useMemo(() => calculateActiveStreak(activities), [activities]);

  const handleMarkRead = (id: string, isRemote: boolean) => {
    if (isRemote) {
      setRemoteNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      void platformService.markNotificationReadRemote(id).catch(() => {});
    } else {
      markNotificationRead(id);
    }
  };

  const handleMarkAllRead = () => {
    markAllNotificationsRead();
    if (hasLiveBackend && remoteNotifications.some((n) => !n.read)) {
      setRemoteNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      void platformService.markAllNotificationsReadRemote().catch(() => {});
    }
  };

  const handleSignOut = () => {
    void logout().finally(() => {
      toast({ title: 'Signed out', description: 'See you in your next practice session.' });
      navigate('/login', { replace: true });
    });
  };

  return (
    <>
      <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-white/92 px-4 backdrop-blur-md transition-colors dark:bg-[#0B1020]/92 sm:px-6">
        {/* Left: Mobile Menu + Global Search Trigger */}
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Button
            variant="ghost"
            size="icon-sm"
            className="lg:hidden"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </Button>

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex h-10 w-full max-w-md items-center justify-between gap-2 rounded-xl border border-border bg-card/85 px-3.5 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
          >
            <span className="flex items-center gap-2.5 truncate">
              <Search className="h-4 w-4 shrink-0" />
              <span className="truncate">Search tests, topics, DSA, system design...</span>
            </span>
            <kbd className="hidden rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-block">
              ⌘K
            </kbd>
          </button>
        </div>

        {/* Right: Streak, Designation, Theme Toggle, Notifications, Profile */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          {/* Streak Pill (Warm Peach Highlight) */}
          <button
            type="button"
            onClick={() => navigate('/activity')}
            title="Active learning streak"
            className="hidden items-center gap-1.5 rounded-full border border-orange-400/35 bg-orange-500/10 px-3 py-1.5 text-xs font-semibold text-orange-700 transition-colors hover:bg-orange-500/15 dark:text-orange-300 sm:inline-flex"
          >
            <Flame className="h-3.5 w-3.5 text-orange-500 dark:text-orange-400" />
            <span>{activeStreak}d streak</span>
          </button>

          {/* Experience / Designation Indicator */}
          <button
            type="button"
            onClick={() => navigate('/onboarding')}
            className="hidden items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs transition-colors hover:border-primary/40 xl:inline-flex"
          >
            <span className="h-2 w-2 rounded-full bg-accent" />
            <span className="font-medium text-foreground">{user?.designation ?? 'Engineer'}</span>
            <span className="text-muted-foreground">· {user?.experienceBand ?? '2–4 years'}</span>
          </button>

          {/* Global Theme Toggle */}
          <ThemeToggle />

          {/* Notifications Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="relative rounded-xl"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-80 p-0">
              <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
                <span className="text-xs font-semibold text-foreground">
                  Notifications ({unreadCount} unread)
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A78BFA] hover:underline"
                  >
                    <CheckCheck className="h-3 w-3" />
                    Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-72 overflow-y-auto p-1.5">
                {notifications.length === 0 ? (
                  <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                    No notifications yet. Weekly contest reminders, tests, and mock interviews will appear here.
                  </p>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        handleMarkRead(n.id, n.remote);
                        if (n.href) navigate(n.href);
                      }}
                      className="flex w-full flex-col gap-0.5 rounded-lg px-3 py-2 text-left transition-colors hover:bg-muted/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                          {!n.read && <span className="h-1.5 w-1.5 rounded-full bg-[#22D3EE]" />}
                          {n.title}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {formatRelativeTime(n.createdAt)}
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-muted-foreground">{n.message}</p>
                    </button>
                  ))
                )}
              </div>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Profile Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Open profile menu"
                className="flex items-center gap-2.5 rounded-xl border border-border bg-card py-1 pl-1.5 pr-2.5 transition-colors hover:border-primary/40 focus:outline-none focus:ring-2 focus:ring-ring"
              >
                {user?.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.fullName}
                    referrerPolicy="no-referrer"
                    className="h-7 w-7 rounded-lg object-cover"
                  />
                ) : (
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#7657F6] to-[#4F8CFF] text-xs font-bold text-white">
                    {getInitials(user?.fullName ?? 'Aarav Mehta')}
                  </div>
                )}
                <div className="hidden text-left sm:block">
                  <p className="max-w-[110px] truncate text-xs font-semibold leading-tight text-foreground">
                    {user?.fullName ?? 'Aarav Mehta'}
                  </p>
                  <p className="text-[10px] leading-tight text-muted-foreground">
                    {isProSubscriber ? 'Pro Member' : user?.profileType ?? 'Standard'}
                  </p>
                </div>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-foreground">{user?.fullName}</span>
                  {isProSubscriber && <Badge variant="accent">PRO</Badge>}
                </div>
                <p className="truncate text-xs font-normal text-muted-foreground">{user?.email}</p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigate('/settings')}>
                <UserCircle2 className="h-4 w-4 text-muted-foreground" />
                Profile & Preferences
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate('/onboarding')}>
                <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
                Switch Career Stage
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate('/reports')}>
                <BarChart3 className="h-4 w-4 text-muted-foreground" />
                Performance Reports
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate('/pricing')}>
                {isProSubscriber ? (
                  <CreditCard className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <Sparkles className="h-4 w-4 text-[#22D3EE]" />
                )}
                {isProSubscriber ? 'Billing & Entitlements' : 'Upgrade to Pro'}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate('/settings')}>
                <Settings className="h-4 w-4 text-muted-foreground" />
                Settings
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleSignOut} className="text-rose-400 focus:text-rose-300">
                <LogOut className="h-4 w-4" />
                Sign Out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <GlobalSearchModal open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  );
}
