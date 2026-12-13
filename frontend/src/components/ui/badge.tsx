import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/utils/cn';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide transition-colors',
  {
    variants: {
      variant: {
        default: 'border-[#DDD6FE] bg-[#F3E8FF] text-[#6D28D9] dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-[#C4B5FD]',
        subtle: 'border-[#DDD6FE] bg-[#F3E8FF] text-[#6D28D9] dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-[#C4B5FD]',
        secondary: 'border-border bg-muted text-foreground dark:border-violet-500/25 dark:bg-[#192442] dark:text-[#C4B5FD]',
        accent: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-[#22D3EE]/30 dark:bg-[#22D3EE]/12 dark:text-[#22D3EE]',
        success: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/12 dark:text-[#34D399]',
        warning: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/12 dark:text-[#FBBF24]',
        destructive: 'border-rose-600/25 bg-rose-500/12 text-rose-700 dark:border-rose-500/30 dark:text-rose-400',
        outline: 'border-border bg-transparent text-muted-foreground',
        muted: 'border-transparent bg-muted text-muted-foreground',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
