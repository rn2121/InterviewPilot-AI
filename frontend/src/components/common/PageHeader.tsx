import * as React from 'react';
import { Sparkles } from 'lucide-react';
import { Breadcrumbs, type BreadcrumbEntry } from '@/components/common/Breadcrumbs';
import { cn } from '@/utils/cn';

type HeaderTone = 'purple' | 'blue' | 'emerald' | 'coral' | 'amber';

interface PageHeaderProps {
  title: string;
  description?: string;
  motivation?: string;
  tone?: HeaderTone;
  breadcrumbs?: BreadcrumbEntry[];
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

const TONE_CLASS: Record<HeaderTone, string> = {
  purple: 'studio-hero-purple',
  blue: 'studio-hero-blue',
  emerald: 'studio-hero-emerald',
  coral: 'studio-hero-coral',
  amber: 'studio-hero-amber',
};

const MOTIVATION_ACCENT: Record<HeaderTone, string> = {
  purple: 'bg-[#F3E8FF] text-[#6D28D9] border-[#DDD6FE] dark:bg-violet-500/15 dark:text-[#C4B5FD] dark:border-violet-500/30',
  blue: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-200 dark:border-sky-500/30',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-[#34D399] dark:border-emerald-500/30',
  coral: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/15 dark:text-orange-200 dark:border-orange-500/30',
  amber: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-[#FBBF24] dark:border-amber-500/30',
};

export function PageHeader({
  title,
  description,
  motivation,
  tone = 'purple',
  breadcrumbs,
  badge,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        'relative mb-6 flex flex-col gap-3 overflow-hidden rounded-2xl border bg-card px-5 py-5 shadow-soft sm:px-6 sm:py-6',
        TONE_CLASS[tone],
        className
      )}
    >
      {breadcrumbs && breadcrumbs.length > 0 && <Breadcrumbs items={breadcrumbs} />}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-[28px]">
              {title}
            </h1>
            {badge}
          </div>
          {description && (
            <p className="max-w-2xl text-sm text-muted-foreground leading-relaxed">{description}</p>
          )}
          {motivation && (
            <div
              className={cn(
                'inline-flex items-center gap-2 rounded-xl border px-3.5 py-1.5 text-xs font-medium',
                MOTIVATION_ACCENT[tone]
              )}
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>{motivation}</span>
            </div>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
    </div>
  );
}
