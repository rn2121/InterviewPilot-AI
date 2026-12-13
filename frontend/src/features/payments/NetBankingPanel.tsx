import { Building2, ExternalLink, Loader2, RefreshCw, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SUPPORTED_BANKS } from '@/services/paymentService';
import type { PaymentLifecycleState, PaymentOrder, SupportedBankCode } from '@/types';
import { cn } from '@/utils/cn';
import { formatCurrencyINR } from '@/utils/format';

interface NetBankingSelectPanelProps {
  selectedBank: SupportedBankCode | null;
  onSelectBank: (bank: SupportedBankCode) => void;
  disabled?: boolean;
}

export function NetBankingSelectPanel({
  selectedBank,
  onSelectBank,
  disabled,
}: NetBankingSelectPanelProps) {
  return (
    <div className="space-y-2.5 rounded-xl border border-border bg-muted/35 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Building2 className="h-3.5 w-3.5 text-primary" />
          Select Your Bank
        </span>
        <span className="text-[10px] text-muted-foreground">Gateway redirect required</span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {SUPPORTED_BANKS.map((bank) => {
          const active = selectedBank === bank.code;
          return (
            <button
              key={bank.code}
              type="button"
              disabled={disabled}
              onClick={() => onSelectBank(bank.code)}
              className={cn(
                'flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors',
                active
                  ? 'border-primary bg-primary/15 text-foreground'
                  : 'border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground'
              )}
            >
              <Building2 className={cn('h-3.5 w-3.5 shrink-0', active && 'text-primary')} />
              <span className="truncate">{bank.name}</span>
            </button>
          );
        })}
      </div>

      <p className="text-[10px] leading-relaxed text-muted-foreground">
        You will continue through your bank&apos;s gateway page. Returning to InterviewPilot AI
        alone does not unlock access until the backend verifies the bank callback.
      </p>
    </div>
  );
}

interface NetBankingPendingPanelProps {
  order: PaymentOrder;
  state: PaymentLifecycleState;
  statusMessage: string | null;
  onCheckStatus: () => void;
  onCancel: () => void;
}

export function NetBankingPendingPanel({
  order,
  state,
  statusMessage,
  onCheckStatus,
  onCancel,
}: NetBankingPendingPanelProps) {
  const isVerifying = state === 'PAYMENT_VERIFICATION_PENDING';

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
          {isVerifying ? (
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
          ) : (
            <ExternalLink className="h-4 w-4 shrink-0" />
          )}
          <span>
            {isVerifying
              ? 'Verifying Net Banking return callback...'
              : `Awaiting ${order.netBankingData?.bankName ?? 'Bank'} Gateway Confirmation`}
          </span>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {statusMessage ??
            'Complete authorization on your bank portal. Returning to this page without verified gateway status keeps content locked.'}
        </p>
      </div>

      <div className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs space-y-1.5">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Order Reference</span>
          <span className="font-mono font-semibold text-foreground">{order.orderReference}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Bank</span>
          <span className="font-semibold text-foreground">
            {order.netBankingData?.bankName ?? 'Selected Bank'}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Payable Amount</span>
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
              Verifying Return...
            </>
          ) : (
            <>
              <RefreshCw className="h-3.5 w-3.5" />
              Returned from Bank? Check Status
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
