import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/utils/cn';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-sm shadow-primary/20 hover:-translate-y-0.5 hover:bg-primary/92 hover:shadow-md hover:shadow-primary/25',
        gradient:
          'bg-gradient-to-r from-[#6D28D9] via-[#7C3AED] to-[#8B5CF6] text-white shadow-sm shadow-violet-600/25 hover:-translate-y-0.5 hover:brightness-105 hover:shadow-md hover:shadow-violet-600/30',
        success:
          'bg-emerald-600 text-white shadow-sm shadow-emerald-600/20 hover:-translate-y-0.5 hover:bg-emerald-500 hover:shadow-md hover:shadow-emerald-600/25',
        emerald:
          'bg-gradient-to-r from-emerald-600 to-teal-500 text-white shadow-sm shadow-emerald-600/20 hover:-translate-y-0.5 hover:brightness-105 hover:shadow-md hover:shadow-emerald-600/25',
        indigo:
          'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-600/20 hover:-translate-y-0.5 hover:brightness-105 hover:shadow-md hover:shadow-indigo-600/25',
        coral:
          'bg-gradient-to-r from-orange-500 to-rose-500 text-white shadow-sm shadow-orange-500/20 hover:-translate-y-0.5 hover:brightness-105 hover:shadow-md hover:shadow-orange-500/25',
        amber:
          'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm shadow-amber-500/20 hover:-translate-y-0.5 hover:brightness-105 hover:shadow-md hover:shadow-amber-500/25',
        destructive:
          'bg-destructive text-destructive-foreground shadow-sm hover:-translate-y-0.5 hover:bg-destructive/90 hover:shadow-md',
        outline:
          'border border-border bg-card text-foreground shadow-xs hover:-translate-y-0.5 hover:border-primary/45 hover:bg-[#F3E8FF]/60 dark:hover:bg-[#192442] hover:shadow-sm',
        secondary:
          'bg-muted text-foreground border border-border/80 hover:-translate-y-0.5 hover:border-primary/35 hover:bg-muted/85',
        ghost:
          'text-muted-foreground hover:bg-[#F3E8FF]/70 hover:text-foreground dark:hover:bg-[#192442]',
        link:
          'text-primary underline-offset-4 hover:underline',
        subtle:
          'bg-[#F3E8FF] text-[#6D28D9] border border-[#DDD6FE] hover:bg-[#EDE9FE] dark:bg-violet-500/15 dark:text-[#C4B5FD] dark:border-violet-500/30 dark:hover:bg-violet-500/22',
      },
      size: {
        default: 'h-10 px-4 py-2 text-sm',
        sm: 'h-9 rounded-lg px-3.5 text-xs',
        lg: 'h-11 rounded-xl px-6 text-sm font-semibold',
        xl: 'h-12 rounded-2xl px-7 text-[15px] font-bold',
        icon: 'h-10 w-10',
        'icon-sm': 'h-9 w-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, disabled, children, ...props }, ref) => {
    if (asChild) {
      return (
        <Slot
          className={cn(buttonVariants({ variant, size, className }))}
          ref={ref}
          {...props}
        >
          {children}
        </Slot>
      );
    }
    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };
