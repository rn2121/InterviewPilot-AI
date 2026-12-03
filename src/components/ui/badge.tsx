import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/utils/cn';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide transition-colors',
  {
    variants: {
      variant: {
        default: 'border-primary/30 bg-primary/12 text-primary dark:bg-primary/15 dark:text-[#B4A0FF]',
        secondary: 'border-secondary/30 bg-secondary/12 text-blue-700 dark:bg-secondary/15 dark:text-[#93B8FF]',
        accent: 'border-cyan-600/25 bg-cyan-500/12 text-cyan-700 dark:border-[#22D3EE]/30 dark:bg-[#22D3EE]/12 dark:text-[#67E8F9]',
        success: 'border-emerald-600/25 bg-emerald-500/12 text-emerald-700 dark:border-emerald-500/30 dark:text-emerald-400',
        warning: 'border-amber-600/25 bg-amber-500/12 text-amber-700 dark:border-amber-500/30 dark:text-amber-400',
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
