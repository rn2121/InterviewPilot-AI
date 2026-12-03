import { useEffect, useMemo, useState } from 'react';
import { Clock, Loader2, QrCode, RefreshCw, ShieldAlert, Smartphone, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { PaymentLifecycleState, PaymentOrder } from '@/types';
import { formatCurrencyINR, formatDuration } from '@/utils/format';

interface UpiPaymentPanelProps {
  order: PaymentOrder;
  state: PaymentLifecycleState;
  statusMessage: string | null;
  onCheckStatus: () => void;
  onCancel: () => void;
  onExpired: () => void;
}

/**
 * Generates a deterministic visual matrix for clearly marked DEMO / TEST QR preview.
 * Real UPI QR codes must come directly from the configured payment gateway (e.g. Razorpay).
 */
function buildDeterministicQrCells(seed: string, size = 19): boolean[][] {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (top: number, left: number) => {
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const border = r === 0 || r === 4 || c === 0 || c === 4;
        const center = r === 2 && c === 2;
        grid[top + r][left + c] = border || center;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 5);
  drawFinder(size - 5, 0);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inFinder =
        (r < 6 && c < 6) || (r < 6 && c >= size - 6) || (r >= size - 6 && c < 6);
      if (inFinder) continue;
      hash = Math.imul(hash ^ (r * 37 + c * 17), 16777619);
      grid[r][c] = (hash & 1) === 1;
    }
  }

  return grid;
}

export function UpiPaymentPanel({
  order,
  state,
  statusMessage,
  onCheckStatus,
  onCancel,
  onExpired,
}: UpiPaymentPanelProps) {
  const [remainingSeconds, setRemainingSeconds] = useState(() =>
    Math.max(0, Math.floor((Date.parse(order.expiresAt) - Date.now()) / 1000))
  );

  useEffect(() => {
    const interval = window.setInterval(() => {
      const next = Math.max(0, Math.floor((Date.parse(order.expiresAt) - Date.now()) / 1000));
      setRemainingSeconds(next);
      if (next <= 0) {
        window.clearInterval(interval);
        onExpired();
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [order.expiresAt, onExpired]);

  const qrCells = useMemo(
    () => buildDeterministicQrCells(order.upiData?.qrPayload ?? order.orderReference),
    [order.upiData?.qrPayload, order.orderReference]
  );

  const isVerifying = state === 'PAYMENT_VERIFICATION_PENDING';

  return (
    <div className="space-y-4">
      {/* Pending Status Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs">
        <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
          {isVerifying ? (
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
          ) : (
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-500 shrink-0" />
          )}
          <span>{isVerifying ? 'Verifying UPI payment...' : 'Waiting for UPI payment'}</span>
        </div>
        <span className="inline-flex items-center gap-1 font-mono font-semibold text-foreground">
          <Clock className="h-3.5 w-3.5 text-amber-500" />
          {formatDuration(remainingSeconds)}
        </span>
      </div>

      {/* QR Code Card */}
      <div className="flex flex-col items-center rounded-2xl border border-border bg-muted/40 p-4 text-center space-y-3">
        {order.upiData?.isDemoQr && (
          <Badge variant="warning" className="text-[10px]">
            <ShieldAlert className="h-3 w-3" />
            DEMO TEST QR — NOT A REAL UPI PAYMENT
          </Badge>
        )}

        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <svg
            width="152"
            height="152"
            viewBox="0 0 19 19"
            shapeRendering="crispEdges"
            role="img"
            aria-label={
              order.upiData?.isDemoQr
                ? `Demo test UPI QR code placeholder for order ${order.orderReference}`
                : `UPI payment QR code for order ${order.orderReference}`
            }
          >
            <rect width="19" height="19" fill="#FFFFFF" />
            {qrCells.map((row, r) =>
              row.map((filled, c) =>
                filled ? (
                  <rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill="#0F172A" />
                ) : null
              )
            )}
          </svg>
        </div>

        <div className="space-y-1">
          <p className="font-mono text-lg font-extrabold text-foreground">
            {formatCurrencyINR(order.finalPayableInr)}
          </p>
          <p className="text-[11px] font-mono text-muted-foreground">
            Order Ref: <span className="font-semibold text-foreground">{order.orderReference}</span>
          </p>
          {order.upiData?.vpaLabel && (
            <p className="text-[11px] text-muted-foreground">{order.upiData.vpaLabel}</p>
          )}
        </div>

        <div className="w-full rounded-xl border border-border bg-card/80 p-3 text-left text-[11px] text-muted-foreground space-y-1.5">
          <p className="flex items-center gap-1.5 font-semibold text-foreground">
            <Smartphone className="h-3.5 w-3.5 text-primary" />
            How UPI Payment Verification Works
          </p>
          <ol className="list-decimal space-y-1 pl-4">
            <li>Scan the gateway-generated QR code in GPay, PhonePe, Paytm, or BHIM.</li>
            <li>Approve the exact payable amount with your UPI PIN.</li>
            <li>
              Access unlocks <strong>only after verified gateway confirmation</strong> — scanning
              alone does not unlock content.
            </li>
          </ol>
        </div>
      </div>

      {statusMessage && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <QrCode className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span>{statusMessage}</span>
        </p>
      )}

      {/* Pending Action Controls (NEVER exposes Open Test while pending) */}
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
              Checking...
            </>
          ) : (
            <>
              <RefreshCw className="h-3.5 w-3.5" />
              Check Payment Status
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
          Cancel Payment
        </Button>
      </div>
    </div>
  );
}
