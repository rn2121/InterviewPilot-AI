import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { useToastStore, type ToastTone } from '@/store/toastStore';
import { cn } from '@/utils/cn';

const toneStyles: Record<ToastTone, { border: string; icon: typeof Info; iconColor: string }> = {
  default: { border: 'border-primary/40', icon: Info, iconColor: 'text-primary' },
  success: { border: 'border-emerald-500/40', icon: CheckCircle2, iconColor: 'text-emerald-400' },
  warning: { border: 'border-amber-500/40', icon: TriangleAlert, iconColor: 'text-amber-400' },
  error: { border: 'border-rose-500/40', icon: AlertCircle, iconColor: 'text-rose-400' },
};

export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-5 right-5 z-[100] flex w-full max-w-sm flex-col gap-2.5"
    >
      <AnimatePresence initial={false}>
        {toasts.map((item) => {
          const config = toneStyles[item.tone];
          const Icon = config.icon;
          return (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className={cn(
                'pointer-events-auto flex items-start gap-3 rounded-xl border bg-popover/95 text-popover-foreground p-3.5 shadow-2xl backdrop-blur',
                config.border
              )}
            >
              <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', config.iconColor)} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{item.title}</p>
                {item.description && (
                  <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                    {item.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(item.id)}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
