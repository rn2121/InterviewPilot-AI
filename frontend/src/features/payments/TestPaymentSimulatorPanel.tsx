import { AlertTriangle, CheckCircle2, Clock, FlaskConical, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { isDemoPaymentSimulatorAllowed } from '@/services/testPaymentSimulator';

interface TestPaymentSimulatorPanelProps {
  disabled?: boolean;
  /** When the backend creates a LOCAL_TEST order, show the controlled test checkout actions */
  isLocalTestOrder?: boolean;
  onSimulate: (
    outcome: 'PAYMENT_SUCCESS' | 'PAYMENT_FAILED' | 'PAYMENT_CANCELLED' | 'PAYMENT_EXPIRED'
  ) => void;
}

/**
 * Controlled Local / Test Payment Checkout Panel.
 * Rendered ONLY when using the Local/Test payment adapter (never for live Razorpay orders).
 * Every action routes through the authoritative backend `/test-confirm` endpoint so
 * transactions and entitlements are persisted and enforced server-side.
 */
export function TestPaymentSimulatorPanel({
  disabled,
  isLocalTestOrder = false,
  onSimulate,
}: TestPaymentSimulatorPanelProps) {
  if (!isLocalTestOrder && !isDemoPaymentSimulatorAllowed()) {
    return null;
  }

  return (
    <div className="space-y-3 rounded-2xl border border-dashed border-primary/40 bg-primary/5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary">
          <FlaskConical className="h-3.5 w-3.5" />
          Test / Simulated Payment Checkout
        </span>
        <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-300">
          TEST / SIMULATED — No Real Charge
        </Badge>
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">
        No live payment gateway is connected yet. Confirm a simulated test transaction below to
        verify backend payment persistence and entitlement unlocking, or test failure and
        cancellation paths:
      </p>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => onSimulate('PAYMENT_SUCCESS')}
          className="h-9 border-emerald-500/40 bg-emerald-500/10 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          Confirm Test Payment
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => onSimulate('PAYMENT_FAILED')}
          className="h-9 border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          Simulate Failure
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => onSimulate('PAYMENT_CANCELLED')}
          className="h-9 text-xs"
        >
          <XCircle className="h-3.5 w-3.5" />
          Cancel Payment
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => onSimulate('PAYMENT_EXPIRED')}
          className="h-9 border-amber-500/40 bg-amber-500/10 text-xs text-amber-800 hover:bg-amber-500/20 dark:text-amber-300"
        >
          <Clock className="h-3.5 w-3.5" />
          Simulate Expiry
        </Button>
      </div>
    </div>
  );
}
