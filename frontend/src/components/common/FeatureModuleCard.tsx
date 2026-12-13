import type { LucideIcon } from 'lucide-react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/utils/cn';

export type ModuleAccentTone =
  | 'amber'
  | 'blue'
  | 'violet'
  | 'cyan'
  | 'indigo'
  | 'emerald'
  | 'coral'
  | 'sky'
  | 'purple'
  | 'orange';

const ACCENT_STYLES: Record<
  ModuleAccentTone,
  {
    iconWrap: string;
    borderHover: string;
    pill: string;
  }
> = {
  amber: {
    iconWrap: 'bg-amber-50 text-amber-600 ring-1 ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/25',
    borderHover: 'hover:border-amber-400/60',
    pill: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/12 dark:text-amber-300 dark:border-amber-500/25',
  },
  blue: {
    iconWrap: 'bg-blue-50 text-blue-600 ring-1 ring-blue-200/80 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-500/25',
    borderHover: 'hover:border-blue-400/60',
    pill: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/12 dark:text-blue-300 dark:border-blue-500/25',
  },
  violet: {
    iconWrap: 'bg-[#F3E8FF] text-[#6D28D9] ring-1 ring-violet-200/90 dark:bg-violet-500/15 dark:text-[#A78BFA] dark:ring-violet-500/25',
    borderHover: 'hover:border-violet-400/60',
    pill: 'bg-[#F3E8FF] text-[#6D28D9] border-violet-200 dark:bg-violet-500/12 dark:text-[#C4B5FD] dark:border-violet-500/25',
  },
  cyan: {
    iconWrap: 'bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200/80 dark:bg-cyan-500/15 dark:text-[#22D3EE] dark:ring-cyan-500/25',
    borderHover: 'hover:border-cyan-400/60',
    pill: 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-500/12 dark:text-[#22D3EE] dark:border-cyan-500/25',
  },
  indigo: {
    iconWrap: 'bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/25',
    borderHover: 'hover:border-indigo-400/60',
    pill: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/12 dark:text-indigo-300 dark:border-indigo-500/25',
  },
  emerald: {
    iconWrap: 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-[#34D399] dark:ring-emerald-500/25',
    borderHover: 'hover:border-emerald-400/60',
    pill: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/12 dark:text-[#34D399] dark:border-emerald-500/25',
  },
  coral: {
    iconWrap: 'bg-rose-50 text-rose-600 ring-1 ring-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/25',
    borderHover: 'hover:border-rose-400/60',
    pill: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/12 dark:text-rose-300 dark:border-rose-500/25',
  },
  sky: {
    iconWrap: 'bg-sky-50 text-sky-600 ring-1 ring-sky-200/80 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/25',
    borderHover: 'hover:border-sky-400/60',
    pill: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/12 dark:text-sky-300 dark:border-sky-500/25',
  },
  purple: {
    iconWrap: 'bg-purple-50 text-purple-700 ring-1 ring-purple-200/80 dark:bg-purple-500/15 dark:text-purple-300 dark:ring-purple-500/25',
    borderHover: 'hover:border-purple-400/60',
    pill: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/12 dark:text-purple-300 dark:border-purple-500/25',
  },
  orange: {
    iconWrap: 'bg-orange-50 text-orange-600 ring-1 ring-orange-200/80 dark:bg-orange-500/15 dark:text-orange-300 dark:ring-orange-500/25',
    borderHover: 'hover:border-orange-400/60',
    pill: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/12 dark:text-orange-300 dark:border-orange-500/25',
  },
};

export interface FeatureModuleCardProps {
  title: string;
  description: string;
  href?: string;
  onClick?: () => void;
  ctaLabel: string;
  icon: LucideIcon;
  tone: ModuleAccentTone;
  badgeText?: string | null;
}

export function FeatureModuleCard({
  title,
  description,
  href,
  onClick,
  ctaLabel,
  icon: Icon,
  tone,
  badgeText,
}: FeatureModuleCardProps) {
  const styles = ACCENT_STYLES[tone];

  return (
    <Card className={cn('studio-card flex flex-col justify-between bg-card', styles.borderHover)}>
      <CardContent className="flex flex-1 flex-col justify-between gap-4 p-5">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div
              className={cn(
                'studio-icon flex h-11 w-11 items-center justify-center rounded-xl',
                styles.iconWrap
              )}
            >
              <Icon className="h-5 w-5" />
            </div>
            {badgeText && (
              <span
                className={cn(
                  'rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                  styles.pill
                )}
              >
                {badgeText}
              </span>
            )}
          </div>

          <div className="space-y-1">
            <h3 className="text-[15px] font-bold tracking-tight text-foreground">{title}</h3>
            <p className="text-xs leading-relaxed text-muted-foreground line-clamp-2">
              {description}
            </p>
          </div>
        </div>

        {href ? (
          <Button
            asChild
            variant="outline"
            size="sm"
            className="w-full justify-between rounded-xl font-semibold"
          >
            <Link to={href}>
              <span>{ctaLabel}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClick}
            className="w-full justify-between rounded-xl font-semibold"
          >
            <span>{ctaLabel}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
