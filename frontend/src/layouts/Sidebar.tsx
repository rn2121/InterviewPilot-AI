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
  Compass,
  Cpu,
  CreditCard,
  FileText,
  LayoutDashboard,
  Library,
  Network,
  Settings,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandLogo';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAppStore } from '@/store/appStore';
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
      { label: 'Overview & All Tests', href: '/aptitude' },
      { label: 'Quantitative', href: '/aptitude/quantitative/topics' },
      { label: 'Logical Reasoning', href: '/aptitude/logical/topics' },
      { label: 'Verbal Ability', href: '/aptitude/verbal/topics' },
      { label: 'Puzzles', href: '/aptitude/puzzles/topics' },
    ],
  },
  { label: 'Career Roadmap', href: '/career-roadmap', icon: Compass, badge: 'NEW' },
  { label: 'DSA Practice', href: '/dsa', icon: Code2 },
  { label: 'Weekend Contest', href: '/contests', icon: Trophy, badge: 'LIVE' },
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
  { label: 'Low-Level Design', href: '/system-design/lld', icon: Cpu },
  { label: 'High-Level Design', href: '/system-design/hld', icon: Network },
  { label: 'AI Mock Interview', href: '/mock-interview', icon: Bot, badge: 'AI' },
  {
    label: 'Resume Studio',
    href: '/resume-studio',
    icon: FileText,
    badge: 'NEW',
    children: [
      { label: 'Studio Overview', href: '/resume-studio' },
      { label: 'Analyze Resume', href: '/resume-studio/analyze' },
      { label: 'Templates', href: '/resume-studio/templates' },
      { label: 'JD Matcher', href: '/resume-studio/jd-match' },
    ],
  },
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
  // Customer workspace navigation stays strictly separated from the dedicated Admin Portal (/admin/login).
  const workspaceNav: NavItem[] = SECONDARY_NAV;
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
            'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150',
            active
              ? 'bg-[#F3E8FF] text-[#6D28D9] font-semibold ring-1 ring-[#DDD6FE] dark:bg-[#192442] dark:text-[#F8FAFC] dark:ring-violet-500/30'
              : 'text-muted-foreground hover:bg-[#F3E8FF]/55 hover:text-foreground dark:hover:bg-[#141D35]',
            isCollapsed && 'justify-center px-2'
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
              'h-[18px] w-[18px] shrink-0 transition-transform duration-150 group-hover:scale-105',
              active ? 'text-[#6D28D9] dark:text-[#A78BFA]' : 'text-muted-foreground group-hover:text-primary'
            )}
          />
          {!isCollapsed && (
            <>
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.badge && (
                <span className="rounded-full bg-[#F3E8FF] px-2 py-0.5 text-[10px] font-bold text-[#6D28D9] ring-1 ring-[#DDD6FE] dark:bg-violet-500/20 dark:text-[#C4B5FD] dark:ring-violet-500/30">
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
                        ? 'bg-[#F3E8FF] text-[#6D28D9] font-semibold dark:bg-violet-500/15 dark:text-[#C4B5FD]'
                        : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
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

        {/* Footer Pro CTA + Quick Theme Control or Collapse Expand Button */}
        <div className="shrink-0 border-t border-sidebar-border p-3 space-y-2.5">
          {isCollapsed ? (
            <div className="flex flex-col items-center gap-2">
              <ThemeToggle />
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleSidebar}
                aria-label="Expand sidebar"
                className="mx-auto flex w-full"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          ) : isProSubscriber ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-500/25 dark:bg-emerald-500/10">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-[#34D399]">
                <Sparkles className="h-3.5 w-3.5" />
                InterviewPilot Pro Active
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Unlimited AI mock loops &amp; all Pro tests unlocked.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-[#DDD6FE] bg-[#F3E8FF]/60 p-3.5 dark:border-violet-500/25 dark:bg-[#192442]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Sparkles className="h-3.5 w-3.5 text-[#6D28D9] dark:text-[#22D3EE]" />
                Upgrade to Pro
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                Unlock every Pro mock test &amp; unlimited AI interview scorecards.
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
