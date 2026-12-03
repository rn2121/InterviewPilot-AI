import { useState } from 'react';
import {
  Activity,
  BarChart3,
  Bookmark,
  BookOpen,
  Bot,
  BrainCircuit,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  Layers,
  Library,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAppStore } from '@/store/appStore';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/utils/cn';

interface NavItem {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  badge?: string;
  children?: Array<{ label: string; href: string }>;
}

const PRIMARY_NAV: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  {
    label: 'Aptitude',
    href: '/aptitude',
    icon: BrainCircuit,
    children: [
      { label: 'Overview', href: '/aptitude' },
      { label: 'Quantitative', href: '/aptitude/quantitative/topics' },
      { label: 'Logical Reasoning', href: '/aptitude/logical/topics' },
      { label: 'Verbal Ability', href: '/aptitude/verbal/topics' },
      { label: 'Puzzles', href: '/aptitude/puzzles/topics' },
    ],
  },
  {
    label: 'Core Subjects',
    href: '/core-subjects',
    icon: Library,
    children: [
      { label: 'All Subjects', href: '/core-subjects' },
      { label: 'DBMS', href: '/core-subjects/dbms' },
      { label: 'Operating Systems', href: '/core-subjects/os' },
      { label: 'Computer Networks', href: '/core-subjects/cn' },
      { label: 'Java & Spring Boot', href: '/core-subjects/java' },
    ],
  },
  { label: 'Learning Hub', href: '/learning-hub', icon: BookOpen },
  { label: 'College Preparation', href: '/college-prep', icon: GraduationCap },
  { label: 'DSA Practice', href: '/dsa', icon: Code2 },
  {
    label: 'System Design',
    href: '/system-design',
    icon: Layers,
    children: [
      { label: 'Low Level Design (LLD)', href: '/system-design/lld' },
      { label: 'High Level Design (HLD)', href: '/system-design/hld' },
    ],
  },
  { label: 'AI Mock Interview', href: '/mock-interview', icon: Bot, badge: 'AI' },
];

const SECONDARY_NAV: NavItem[] = [
  { label: 'My Activity', href: '/activity', icon: Activity },
  { label: 'My Reports', href: '/reports', icon: BarChart3 },
  { label: 'Bookmarks', href: '/bookmarks', icon: Bookmark },
  { label: 'Pricing & Plans', href: '/pricing', icon: CreditCard },
  { label: 'Settings', href: '/settings', icon: Settings },
];

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  const location = useLocation();
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const isProSubscriber = useAppStore((s) => s.isProSubscriber);
  const userRoles = useAuthStore((s) => s.user?.roles ?? []);
  const canAccessAdmin = userRoles.includes('ADMIN') || userRoles.includes('CONTENT_MANAGER');
  const workspaceNav: NavItem[] = canAccessAdmin
    ? [...SECONDARY_NAV, { label: 'Admin Console', href: '/admin', icon: ShieldCheck, badge: 'ADMIN' }]
    : SECONDARY_NAV;
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    'System Design': true,
  });

  const toggleGroup = (label: string) => {
    setExpandedGroups((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  const ensureGroupExpanded = (label: string) => {
    setExpandedGroups((prev) => (prev[label] ? prev : { ...prev, [label]: true }));
  };

  const isRouteActive = (href: string) => {
    if (href === '/dashboard') return location.pathname === '/dashboard';
    return location.pathname === href || location.pathname.startsWith(`${href}/`);
  };

  const renderNavSection = (items: NavItem[], isMobile = false) => {
    const isCollapsed = collapsed && !isMobile;
    return items.map((item) => {
      const Icon = item.icon;
      const active = isRouteActive(item.href);
      const hasChildren = Boolean(item.children && item.children.length > 0);
      const expanded = Boolean(expandedGroups[item.label]);

      const linkInner = (
        <div
          className={cn(
            'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
            active
              ? 'bg-primary/15 text-foreground'
              : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground',
            isCollapsed && 'justify-center px-2'
          )}
        >
          {active && (
            <span
              aria-hidden="true"
              className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-primary"
            />
          )}
          <Icon
            className={cn(
              'h-[18px] w-[18px] shrink-0 transition-colors',
              active ? 'text-[#A78BFA]' : 'text-muted-foreground group-hover:text-foreground'
            )}
          />
          {!isCollapsed && (
            <>
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.badge && (
                <span className="rounded-md bg-gradient-to-r from-[#7657F6] to-[#22D3EE] px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {item.badge}
                </span>
              )}
              {hasChildren && (
                <button
                  type="button"
                  aria-label={`Toggle ${item.label} submenu`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    toggleGroup(item.label);
                  }}
                  className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <ChevronDown
                    className={cn('h-3.5 w-3.5 transition-transform', expanded && 'rotate-180')}
                  />
                </button>
              )}
            </>
          )}
        </div>
      );

      return (
        <div key={item.href}>
          {isCollapsed ? (
            <Tooltip delayDuration={120}>
              <TooltipTrigger asChild>
                <Link to={item.href} onClick={onCloseMobile}>
                  {linkInner}
                </Link>
              </TooltipTrigger>
              <TooltipContent side="right">{item.label}</TooltipContent>
            </Tooltip>
          ) : (
            <Link
              to={item.href}
              onClick={() => {
                if (hasChildren) {
                  ensureGroupExpanded(item.label);
                }
                onCloseMobile();
              }}
            >
              {linkInner}
            </Link>
          )}

          {!isCollapsed && hasChildren && expanded && item.children && (
            <div className="ml-7 mt-1 space-y-0.5 border-l border-border/70 pl-3">
              {item.children.map((sub) => {
                const subActive =
                  sub.href === item.href
                    ? location.pathname === sub.href
                    : location.pathname === sub.href || location.pathname.startsWith(`${sub.href}/`);
                return (
                  <Link
                    key={sub.href}
                    to={sub.href}
                    onClick={onCloseMobile}
                    className={cn(
                      'block rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                      subActive
                        ? 'bg-primary/10 text-[#C4B5FD]'
                        : 'text-muted-foreground hover:bg-muted/40 hover:text-foreground'
                    )}
                  >
                    {sub.label}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      );
    });
  };

  const sidebarContent = (isMobile = false) => {
    const isCollapsed = collapsed && !isMobile;
    return (
      <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
        {/* Header */}
        <div
          className={cn(
            'flex h-16 shrink-0 items-center border-b border-sidebar-border px-4',
            isCollapsed ? 'justify-center px-2' : 'justify-between'
          )}
        >
          <Link to="/dashboard" onClick={onCloseMobile}>
            <BrandLogo collapsed={isCollapsed} />
          </Link>
          {isMobile ? (
            <Button variant="ghost" size="icon-sm" onClick={onCloseMobile} aria-label="Close navigation">
              <X className="h-4 w-4" />
            </Button>
          ) : (
            !isCollapsed && (
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={toggleSidebar}
                aria-label="Collapse sidebar"
                className="text-muted-foreground"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
            )
          )}
        </div>

        {/* Navigation Links */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          <div className="space-y-1">
            {!isCollapsed && (
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/70">
                Preparation Suite
              </p>
            )}
            {renderNavSection(PRIMARY_NAV, isMobile)}
          </div>

          <div className="space-y-1 border-t border-sidebar-border pt-4">
            {!isCollapsed && (
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/70">
                Workspace
              </p>
            )}
            {renderNavSection(workspaceNav, isMobile)}
          </div>
        </div>

        {/* Footer Pro CTA or Collapse Expand Button */}
        <div className="shrink-0 border-t border-sidebar-border p-3">
          {isCollapsed ? (
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleSidebar}
              aria-label="Expand sidebar"
              className="mx-auto flex w-full"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          ) : isProSubscriber ? (
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/8 p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
                <Sparkles className="h-3.5 w-3.5" />
                InterviewPilot Pro Active
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Unlimited AI mock loops & all Pro tests unlocked.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-primary/25 bg-gradient-to-br from-[#7657F6]/15 to-[#4F8CFF]/10 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Sparkles className="h-3.5 w-3.5 text-[#22D3EE]" />
                Upgrade to Pro
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                Unlock every Pro mock test & unlimited AI interview scorecards.
              </p>
              <Button asChild variant="gradient" size="sm" className="mt-3 w-full">
                <Link to="/pricing" onClick={onCloseMobile}>
                  View Plans
                </Link>
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-30 hidden border-r border-sidebar-border transition-all duration-200 lg:block',
          collapsed ? 'w-[74px]' : 'w-[258px]'
        )}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/55 dark:bg-[#050814]/80 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-[272px] border-r border-sidebar-border shadow-2xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
