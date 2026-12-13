import * as React from 'react';
import { Card } from '@/components/ui/card';
import { cn } from '@/utils/cn';

interface StatCardProps {
  label: string;
  value: string | number;
  helper?: string;
  trend?: string;
  trendPositive?: boolean;
  icon: React.ReactNode;
  accentClass?: string;
  className?: string;
}

export function StatCard({
  label,
  value,
  helper,
  trend,
  trendPositive = true,
  icon,
  accentClass = 'bg-[#F3E8FF] text-[#6D28D9] dark:bg-violet-500/15 dark:text-[#A78BFA]',
  className,
}: StatCardProps) {
  return (
    <Card className={cn('studio-card p-5 hover:border-primary/40', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {label}
          </p>
          <p className="mt-2 text-2xl font-extrabold tracking-tight text-foreground">{value}</p>
        </div>
        <div
          className={cn(
            'studio-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
            accentClass
          )}
        >
          {icon}
        </div>
      </div>
      {(helper || trend) && (
        <div className="mt-3 flex items-center justify-between gap-2 text-xs">
          {helper && <span className="truncate text-muted-foreground">{helper}</span>}
          {trend && (
            <span
              className={cn(
                'shrink-0 font-semibold',
                trendPositive
                  ? 'text-emerald-600 dark:text-[#34D399]'
                  : 'text-amber-600 dark:text-[#FBBF24]'
              )}
            >
              {trend}
            </span>
          )}
        </div>
      )}
    </Card>
  );
}
