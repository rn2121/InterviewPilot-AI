import { AlertTriangle, CheckCircle2, Clock, FlaskConical, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { isDemoPaymentSimulatorAllowed } from '@/services/testPaymentSimulator';

interface TestPaymentSimulatorPanelProps {
  disabled?: boolean;
  onSimulate: (
    outcome: 'PAYMENT_SUCCESS' | 'PAYMENT_FAILED' | 'PAYMENT_CANCELLED' | 'PAYMENT_EXPIRED'
  ) => void;
}

/**
 * Explicitly separated Test-Only Payment Gateway Webhook Simulator.
 * Rendered ONLY during frontend development/demo mode when no real gateway is connected.
 * Never active in strict production builds.
 */
export function TestPaymentSimulatorPanel({
  disabled,
  onSimulate,
}: TestPaymentSimulatorPanelProps) {
  if (!isDemoPaymentSimulatorAllowed()) {
    return null;
  }

  return (
    <div className="space-y-2.5 rounded-xl border border-dashed border-primary/45 bg-primary/6 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary dark:text-[#C4B5FD]">
          <FlaskConical className="h-3.5 w-3.5" />
          Dev / Demo Gateway Webhook Simulator
        </span>
        <Badge variant="outline" className="text-[10px]">
          Test Mode Only
        </Badge>
      </div>

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        No live Razorpay/backend gateway is connected yet. Trigger an explicit test webhook below to
        verify how the state machine handles verified payment outcomes:
      </p>

      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => onSimulate('PAYMENT_SUCCESS')}
          className="h-8 border-emerald-500/40 bg-emerald-500/10 text-[11px] text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          Verify Success
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => onSimulate('PAYMENT_FAILED')}
          className="h-8 border-rose-500/40 bg-rose-500/10 text-[11px] text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          Simulate Fail
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => onSimulate('PAYMENT_EXPIRED')}
          className="h-8 border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-800 hover:bg-amber-500/20 dark:text-amber-300"
        >
          <Clock className="h-3.5 w-3.5" />
          Simulate Expiry
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => onSimulate('PAYMENT_CANCELLED')}
          className="h-8 text-[11px]"
        >
          <XCircle className="h-3.5 w-3.5" />
          Simulate Cancel
        </Button>
      </div>
    </div>
  );
}
