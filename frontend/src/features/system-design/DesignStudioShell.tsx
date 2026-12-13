import * as React from 'react';
import {
  BookOpen,
  ClipboardCheck,
  Layers,
  MessageSquareText,
  Sparkles,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/utils/cn';

export type DesignStudioTab = 'learning' | 'practice' | 'interview' | 'questions';

interface DesignStudioShellProps {
  track: 'LLD' | 'HLD';
  title: string;
  description: string;
  learnHighlights: string[];
  activeTab: DesignStudioTab;
  onTabChange: (tab: DesignStudioTab) => void;
  children: React.ReactNode;
}

export function DesignStudioShell({
  track,
  title,
  description,
  learnHighlights,
  activeTab,
  onTabChange,
  children,
}: DesignStudioShellProps) {
  const isLld = track === 'LLD';

  const tabs: Array<{
    key: DesignStudioTab;
    label: string;
    shortHint: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      key: 'learning',
      label: 'Learning',
      shortHint: isLld ? 'OOP, SOLID, UML & Patterns' : 'Core distributed architecture',
      icon: BookOpen,
    },
    {
      key: 'practice',
      label: 'Practice',
      shortHint: isLld ? 'Interactive design exercises' : 'Hands-on system drills',
      icon: ClipboardCheck,
    },
    {
      key: 'interview',
      label: 'Interview Preparation',
      shortHint: 'Frameworks, Q&A & follow-ups',
      icon: MessageSquareText,
    },
    {
      key: 'questions',
      label: isLld ? 'Practice LLD Questions' : 'Practice HLD Questions',
      shortHint: isLld ? '16 real-world LLD problems' : '17 real-world HLD systems',
      icon: Layers,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Unified Vibrant Learning Studio Header */}
      <section
        className={cn(
          'rounded-2xl border bg-card p-6 shadow-soft transition-colors sm:p-7',
          isLld ? 'studio-hero-purple' : 'studio-hero-blue'
        )}
      >
        <div className="max-w-3xl space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className={cn(
                'rounded-full px-3 py-1 text-xs font-semibold',
                isLld
                  ? 'border-violet-500/35 bg-violet-500/12 text-violet-700 dark:text-violet-200'
                  : 'border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-200'
              )}
            >
              <Sparkles className="mr-1 h-3.5 w-3.5" />
              {isLld ? 'Welcome to Low-Level Design Studio' : 'Welcome to High-Level Design Studio'}
            </Badge>
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {title}
          </h1>

          <p className="text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
            {description}
          </p>

          {/* Contextual motivational strip */}
          <div
            className={cn(
              'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium',
              isLld
                ? 'border-violet-500/25 bg-violet-500/10 text-violet-800 dark:text-violet-200'
                : 'border-sky-500/25 bg-sky-500/10 text-sky-800 dark:text-sky-200'
            )}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>
              {isLld
                ? "Great designs start with understanding the problem. Let's build something scalable, one class at a time."
                : 'Think big. Every large-scale system starts with a simple architecture.'}
            </span>
          </div>

          {/* Compact What You'll Learn strip */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-semibold text-foreground/80">What you&apos;ll learn:</span>
            {learnHighlights.map((item) => (
              <span
                key={item}
                className="rounded-full border border-border/80 bg-card/85 px-3 py-1 text-xs font-medium text-muted-foreground"
              >
                {item}
              </span>
            ))}
          </div>
        </div>

        {/* Four Prominent Action Buttons */}
        <div
          role="tablist"
          aria-label={`${title} sections`}
          className="mt-6 grid grid-cols-1 gap-3 border-t border-border/70 pt-5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => onTabChange(tab.key)}
                className={cn(
                  'group flex items-center gap-3.5 rounded-xl border-2 px-4 py-3.5 text-left transition-all duration-150 hover:-translate-y-0.5',
                  isActive
                    ? isLld
                      ? 'border-violet-600 bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-500/25'
                      : 'border-blue-600 bg-gradient-to-r from-blue-600 to-cyan-600 text-white shadow-md shadow-blue-500/25'
                    : 'border-border bg-card/90 text-foreground hover:border-primary/50 hover:bg-card hover:shadow-sm'
                )}
              >
                <div
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-150 group-hover:scale-105',
                    isActive
                      ? 'bg-white/20 text-white'
                      : isLld
                        ? 'bg-violet-500/12 text-violet-700 dark:text-violet-300'
                        : 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
                  )}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold leading-tight">{tab.label}</p>
                  <p
                    className={cn(
                      'mt-0.5 truncate text-[11px]',
                      isActive ? 'text-white/90' : 'text-muted-foreground'
                    )}
                  >
                    {tab.shortHint}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Unified Section Content */}
      <div role="tabpanel" className="min-w-0">
        {children}
      </div>
    </div>
  );
}
