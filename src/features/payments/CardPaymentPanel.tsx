import { CreditCard, Loader2, Lock, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { CardValidationInput } from '@/services/paymentService';
import type { PaymentLifecycleState, PaymentOrder } from '@/types';
import { formatCurrencyINR } from '@/utils/format';

interface CardEntryFormProps {
  value: CardValidationInput;
  errors: Partial<Record<keyof CardValidationInput, string>>;
  onChange: (next: CardValidationInput) => void;
  disabled?: boolean;
}

function formatCardNumberDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiryDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

/**
 * Ephemeral card input form for gateway-hosted checkout preview.
 * Raw PAN & CVV exist only inside local React component state and are NEVER
 * written to Zustand, localStorage, or sessionStorage.
 */
export function CardEntryForm({ value, errors, onChange, disabled }: CardEntryFormProps) {
  return (
    <div className="space-y-3 rounded-xl border border-border bg-muted/35 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <CreditCard className="h-3.5 w-3.5 text-primary" />
          Card Details (Gateway Hosted Fields Ready)
        </span>
        <Badge variant="outline" className="text-[10px]">
          <ShieldCheck className="h-3 w-3 text-emerald-500" />
          Not Stored Locally
        </Badge>
      </div>

      <div className="space-y-1">
        <Label htmlFor="pay-card-name" className="text-xs">
          Cardholder Name
        </Label>
        <Input
          id="pay-card-name"
          value={value.holderName}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, holderName: e.target.value })}
          placeholder="Name on card"
          autoComplete="off"
          className="h-9 text-xs"
        />
        {errors.holderName && (
          <p className="text-[11px] font-medium text-destructive">{errors.holderName}</p>
        )}
      </div>

      <div className="space-y-1">
        <Label htmlFor="pay-card-number" className="text-xs">
          Card Number
        </Label>
        <Input
          id="pay-card-number"
          inputMode="numeric"
          value={value.cardNumber}
          disabled={disabled}
          onChange={(e) =>
            onChange({ ...value, cardNumber: formatCardNumberDisplay(e.target.value) })
          }
          placeholder="4242 4242 4242 4242"
          autoComplete="off"
          className="h-9 font-mono text-xs"
        />
        {errors.cardNumber && (
          <p className="text-[11px] font-medium text-destructive">{errors.cardNumber}</p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="pay-card-expiry" className="text-xs">
            Expiry (MM/YY)
          </Label>
          <Input
            id="pay-card-expiry"
            inputMode="numeric"
            value={value.expiry}
            disabled={disabled}
            onChange={(e) =>
              onChange({ ...value, expiry: formatExpiryDisplay(e.target.value) })
            }
            placeholder="12/28"
            autoComplete="off"
            className="h-9 font-mono text-xs"
          />
          {errors.expiry && (
            <p className="text-[11px] font-medium text-destructive">{errors.expiry}</p>
          )}
        </div>

        <div className="space-y-1">
          <Label htmlFor="pay-card-cvv" className="text-xs">
            CVV
          </Label>
          <Input
            id="pay-card-cvv"
            type="password"
            inputMode="numeric"
            maxLength={4}
            value={value.cvv}
            disabled={disabled}
            onChange={(e) =>
              onChange({ ...value, cvv: e.target.value.replace(/\D/g, '').slice(0, 4) })
            }
            placeholder="•••"
            autoComplete="off"
            className="h-9 font-mono text-xs"
          />
          {errors.cvv && (
            <p className="text-[11px] font-medium text-destructive">{errors.cvv}</p>
          )}
        </div>
      </div>

      <p className="text-[10px] leading-relaxed text-muted-foreground">
        In production, card fields mount inside PCI-DSS compliant Razorpay/Stripe hosted iframes.
        Raw card numbers and CVV are never persisted in client state or storage.
      </p>
    </div>
  );
}

interface CardPendingPanelProps {
  order: PaymentOrder;
  state: PaymentLifecycleState;
  statusMessage: string | null;
  onCheckStatus: () => void;
  onCancel: () => void;
}

export function CardPendingPanel({
  order,
  state,
  statusMessage,
  onCheckStatus,
  onCancel,
}: CardPendingPanelProps) {
  const isVerifying = state === 'PAYMENT_VERIFICATION_PENDING';

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
          {isVerifying ? (
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
          ) : (
            <Lock className="h-4 w-4 shrink-0" />
          )}
          <span>
            {isVerifying
              ? 'Verifying card authorization with gateway...'
              : 'Awaiting 3D Secure / Bank OTP Verification'}
          </span>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {statusMessage ??
            'Your issuing bank must confirm 3DS authorization before the gateway verifies this transaction.'}
        </p>
      </div>

      <div className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs space-y-1.5">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Order Reference</span>
          <span className="font-mono font-semibold text-foreground">{order.orderReference}</span>
        </div>
        {order.cardMetadata && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">Card</span>
            <span className="font-mono font-semibold text-foreground">
              {order.cardMetadata.cardBrand} •••• {order.cardMetadata.cardLast4}
            </span>
          </div>
        )}
        <div className="flex justify-between">
          <span className="text-muted-foreground">Amount</span>
          <span className="font-mono font-bold text-accent">
            {formatCurrencyINR(order.finalPayableInr)}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="flex-1"
          disabled={isVerifying}
          onClick={onCheckStatus}
        >
          {isVerifying ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Verifying...
            </>
          ) : (
            <>
              <RefreshCw className="h-3.5 w-3.5" />
              Check Verification Status
            </>
          )}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={isVerifying}
          onClick={onCancel}
          className="text-destructive hover:text-destructive"
        >
          <XCircle className="h-3.5 w-3.5" />
          Cancel
        </Button>
      </div>
    </div>
  );
}
