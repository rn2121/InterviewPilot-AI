import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Tag,
  X,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { CardEntryForm, CardPendingPanel } from '@/features/payments/CardPaymentPanel';
import { NetBankingPendingPanel, NetBankingSelectPanel } from '@/features/payments/NetBankingPanel';
import { TestPaymentSimulatorPanel } from '@/features/payments/TestPaymentSimulatorPanel';
import { UpiPaymentPanel } from '@/features/payments/UpiPaymentPanel';
import { useContentAccess } from '@/hooks/useContentAccess';
import { isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { mapItemTypeToContentType } from '@/services/contentAccessService';
import {
  getPaymentGatewayStatus,
  paymentService,
  validateCardInput,
  type CardValidationInput,
} from '@/services/paymentService';
import {
  getPaymentStateDisplayLabel,
  isPaymentInFlight,
  isPaymentTerminalFailure,
} from '@/services/paymentStateMachine';
import { useAuthStore } from '@/store/authStore';
import { usePaymentStore } from '@/store/paymentStore';
import { useToast } from '@/store/toastStore';
import type { ContentType, CouponEvaluation, PaymentMethod, PaymentRecord } from '@/types';
import { evaluateCoupon, getPublicActiveCoupons } from '@/utils/couponEngine';
import { formatCurrencyINR } from '@/utils/format';

export interface CheckoutItem {
  itemId: string;
  itemTitle: string;
  itemType: PaymentRecord['itemType'];
  contentType?: ContentType;
  amountInr: number;
  description?: string;
  onStartActionLabel?: string;
  onStartAction?: () => void;
}

interface PurchaseModalProps {
  item: CheckoutItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: (payment: PaymentRecord) => void;
}

const EMPTY_CARD: CardValidationInput = {
  holderName: '',
  cardNumber: '',
  expiry: '',
  cvv: '',
};

export function PurchaseModal({ item, open, onOpenChange, onSuccess }: PurchaseModalProps) {
  const queryClient = useQueryClient();
  const { canAccessContent, getContentPrice } = useContentAccess();
  const { toast } = useToast();

  // Centralized payment state machine
  const state = usePaymentStore((s) => s.state);
  const selectedMethod = usePaymentStore((s) => s.selectedMethod);
  const selectedBank = usePaymentStore((s) => s.selectedBank);
  const activeOrder = usePaymentStore((s) => s.activeOrder);
  const verifiedPayment = usePaymentStore((s) => s.verifiedPayment);
  const statusMessage = usePaymentStore((s) => s.statusMessage);
  const errorMessage = usePaymentStore((s) => s.errorMessage);

  const openCheckout = usePaymentStore((s) => s.openCheckout);
  const selectMethod = usePaymentStore((s) => s.selectMethod);
  const selectBank = usePaymentStore((s) => s.selectBank);
  const setAppliedCouponCode = usePaymentStore((s) => s.setAppliedCouponCode);
  const initiatePayment = usePaymentStore((s) => s.initiatePayment);
  const checkVerificationStatus = usePaymentStore((s) => s.checkVerificationStatus);
  const verifyRazorpayClientCallback = usePaymentStore((s) => s.verifyRazorpayClientCallback);
  const reportGatewayFailure = usePaymentStore((s) => s.reportGatewayFailure);
  const triggerTestSimulatorOutcome = usePaymentStore((s) => s.triggerTestSimulatorOutcome);
  const cancelActivePayment = usePaymentStore((s) => s.cancelActivePayment);
  const markActiveOrderExpired = usePaymentStore((s) => s.markActiveOrderExpired);
  const retryPayment = usePaymentStore((s) => s.retryPayment);
  const resetCheckout = usePaymentStore((s) => s.resetCheckout);
  const currentUser = useAuthStore((s) => s.user);
  const [razorpayLaunching, setRazorpayLaunching] = useState(false);
  const [launchedRazorpayOrderId, setLaunchedRazorpayOrderId] = useState<string | null>(null);

  // Ephemeral UI-only state (raw card fields NEVER touch Zustand or browser storage)
  const [couponInput, setCouponInput] = useState('');
  const [appliedEval, setAppliedEval] = useState<CouponEvaluation | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [cardInput, setCardInput] = useState<CardValidationInput>(EMPTY_CARD);
  const [cardErrors, setCardErrors] = useState<
    Partial<Record<keyof CardValidationInput, string>>
  >({});

  const gatewayStatus = useMemo(() => getPaymentGatewayStatus(), []);

  // Resolve authoritative price from catalog config
  const originalPrice = useMemo(() => {
    if (!item) return 0;
    return getContentPrice(item.itemId, item.amountInr);
  }, [item, getContentPrice]);

  const activeEligibleCoupons = useMemo(() => {
    if (!item) return [];
    return getPublicActiveCoupons(originalPrice);
  }, [item, originalPrice]);

  // Initialize / resume centralized checkout state only when opening or changing itemId
  const itemId = item?.itemId;
  const itemTitle = item?.itemTitle;
  const itemType = item?.itemType;
  const itemContentType = item?.contentType;

  useEffect(() => {
    if (open && itemId && itemTitle && itemType) {
      const contentType = itemContentType ?? mapItemTypeToContentType(itemType);
      openCheckout({
        contentId: itemId,
        contentType,
        itemTitle,
        itemType,
        fallbackPriceInr: originalPrice,
      });
      setCouponInput('');
      setAppliedEval(null);
      setCouponError(null);
      setCardInput(EMPTY_CARD);
      setCardErrors({});
    } else if (!open) {
      // Immediately clear sensitive ephemeral card memory on close
      setCardInput(EMPTY_CARD);
      setCardErrors({});
      setLaunchedRazorpayOrderId(null);
      resetCheckout();
    }
  }, [open, itemId, itemTitle, itemType, itemContentType, originalPrice, openCheckout, resetCheckout]);

  // Fire success toast, invalidate React Query caches & callback strictly when verified PAYMENT_SUCCESS arrives
  useEffect(() => {
    if (state === 'PAYMENT_SUCCESS' && verifiedPayment && item) {
      void queryClient.invalidateQueries();
      toast({
        tone: 'success',
        title: 'Payment Verified — Access Unlocked!',
        description: `${verifiedPayment.itemTitle} is now unlocked (${verifiedPayment.invoiceNumber}).`,
      });
      onSuccess?.(verifiedPayment);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, verifiedPayment?.id]);

  const handleLaunchRazorpayCheckout = async (orderOverride = activeOrder) => {
    if (!orderOverride || !orderOverride.liveGatewayConfigured || razorpayLaunching) return;
    setRazorpayLaunching(true);
    try {
      await paymentService.openRazorpayCheckout({
        order: orderOverride,
        prefill: {
          name: currentUser?.fullName,
          email: currentUser?.email,
        },
        onVerifiedCallback: async (resp) => {
          await verifyRazorpayClientCallback({
            razorpayOrderId: resp.razorpay_order_id,
            razorpayPaymentId: resp.razorpay_payment_id,
            razorpaySignature: resp.razorpay_signature,
          });
        },
        onGatewayFailure: (reason) => {
          reportGatewayFailure(reason);
        },
        onDismiss: () => {
          toast({
            tone: 'default',
            title: 'Checkout closed',
            description:
              'Payment is still pending. You can reopen Checkout, verify status, or cancel the order.',
          });
        },
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Unable to open Checkout',
        description:
          err instanceof Error
            ? err.message
            : 'Checkout SDK could not be loaded. Your order remains locked until verified.',
      });
    } finally {
      setRazorpayLaunching(false);
    }
  };

  // Auto-open external gateway checkout once when a live gateway order enters PAYMENT_PENDING
  useEffect(() => {
    if (
      open &&
      state === 'PAYMENT_PENDING' &&
      activeOrder?.liveGatewayConfigured &&
      activeOrder.gatewayOrderId &&
      activeOrder.razorpayKeyId &&
      launchedRazorpayOrderId !== activeOrder.orderId
    ) {
      setLaunchedRazorpayOrderId(activeOrder.orderId);
      void handleLaunchRazorpayCheckout(activeOrder);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, state, activeOrder?.orderId, activeOrder?.liveGatewayConfigured]);

  if (!item) return null;

  const resolvedContentType = item.contentType ?? mapItemTypeToContentType(item.itemType);
  const isConsumablePack = resolvedContentType === 'interview_pack';
  const alreadyOwned =
    !isConsumablePack &&
    state !== 'PAYMENT_SUCCESS' &&
    canAccessContent({
      contentId: item.itemId,
      contentType: resolvedContentType,
      title: item.itemTitle,
      isFree: originalPrice === 0,
      priceInr: originalPrice,
    });

  const discountInr = appliedEval?.valid ? appliedEval.discountInr : 0;
  const finalPayableInr = Math.max(0, originalPrice - discountInr);
  const inFlight = isPaymentInFlight(state);
  const isTerminalFail = isPaymentTerminalFailure(state);

  const handleApplyCoupon = async (codeOverride?: string) => {
    if (inFlight || !item) return;
    const codeToCheck = (codeOverride ?? couponInput).trim();
    if (!codeToCheck) {
      setCouponError('Enter a coupon code first.');
      return;
    }

    if (isBackendApiEnabled() && tokenStorage.get()) {
      try {
        const res = await paymentService.validateCouponOnBackend(
          item.itemId,
          resolvedContentType,
          codeToCheck
        );
        if (!res.valid) {
          setCouponError(res.error ?? 'Invalid coupon code.');
          setAppliedEval(null);
          setAppliedCouponCode(null);
          return;
        }
        const upperCode = (res.code || codeToCheck).toUpperCase();
        setCouponInput(upperCode);
        setAppliedEval({
          valid: true,
          originalAmountInr: res.originalAmountInr,
          discountInr: res.discountInr,
          finalAmountInr: res.finalPayableInr,
          coupon: {
            code: upperCode,
            description: res.description ?? `${upperCode} applied`,
            discountType: 'fixed',
            discountValue: res.discountInr,
            minPurchaseAmount: 0,
            expiryDate: '',
            isActive: true,
          },
        });
        setAppliedCouponCode(upperCode);
        setCouponError(null);
        return;
      } catch {
        // Fall through to local coupon evaluator when offline
      }
    }

    const evaluation = evaluateCoupon(codeToCheck, originalPrice);

    if (!evaluation.valid) {
      setCouponError(evaluation.error ?? 'Invalid coupon code.');
      setAppliedEval(null);
      setAppliedCouponCode(null);
      return;
    }

    const code = evaluation.coupon?.code ?? codeToCheck.toUpperCase();
    setCouponInput(code);
    setAppliedEval(evaluation);
    setAppliedCouponCode(code);
    setCouponError(null);
  };

  const handleRemoveCoupon = () => {
    if (inFlight) return;
    setAppliedEval(null);
    setAppliedCouponCode(null);
    setCouponError(null);
    setCouponInput('');
  };

  const handleMethodChange = (method: PaymentMethod) => {
    setCardErrors({});
    if (method !== 'card') {
      setCardInput(EMPTY_CARD);
    }
    selectMethod(method);
  };

  const handleInitiateOrder = async () => {
    if (inFlight) return;

    if (selectedMethod === 'card') {
      const check = validateCardInput(cardInput);
      if (!check.valid) {
        setCardErrors(check.errors);
        return;
      }
      setCardErrors({});
      const started = await initiatePayment({ cardInput });
      // Immediately scrub raw card number and CVV from component memory
      setCardInput(EMPTY_CARD);
      if (!started) return;
      return;
    }

    await initiatePayment();
  };

  const handleSimulateOutcome = async (
    outcome: 'PAYMENT_SUCCESS' | 'PAYMENT_FAILED' | 'PAYMENT_CANCELLED' | 'PAYMENT_EXPIRED'
  ) => {
    await triggerTestSimulatorOutcome(outcome);
  };

  const primaryCtaLabel =
    selectedMethod === 'upi'
      ? `Generate UPI QR · ${formatCurrencyINR(finalPayableInr)}`
      : selectedMethod === 'card'
        ? `Verify Card & Pay ${formatCurrencyINR(finalPayableInr)}`
        : `Continue to Bank · ${formatCurrencyINR(finalPayableInr)}`;

  const stateBadgeVariant =
    state === 'PAYMENT_SUCCESS'
      ? 'success'
      : isTerminalFail
        ? 'destructive'
        : inFlight
          ? 'warning'
          : 'outline';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        {state === 'PAYMENT_SUCCESS' && verifiedPayment ? (
          /* ================= VERIFIED PAYMENT_SUCCESS SCREEN ================= */
          <div className="space-y-5 py-1">
            <div className="flex flex-col items-center space-y-2.5 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-500 dark:text-emerald-400">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <Badge variant="success">PAYMENT_SUCCESS</Badge>
                {verifiedPayment.isSimulated && (
                  <Badge variant="outline">Test Simulator Verified</Badge>
                )}
              </div>
              <DialogTitle className="text-xl">Purchased &amp; Unlocked!</DialogTitle>
              <DialogDescription>
                <strong className="text-foreground">{verifiedPayment.itemTitle}</strong> has been
                verified and unlocked automatically in your account entitlements.
              </DialogDescription>
            </div>

            <div className="space-y-2 rounded-xl border border-border bg-muted/50 p-4 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Invoice Number</span>
                <span className="font-mono font-semibold text-foreground">
                  {verifiedPayment.invoiceNumber}
                </span>
              </div>
              {verifiedPayment.orderReference && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Order Reference</span>
                  <span className="font-mono text-foreground">
                    {verifiedPayment.orderReference}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-muted-foreground">Payment Method</span>
                <span className="font-semibold uppercase text-foreground">
                  {verifiedPayment.paymentMethod ?? 'UPI'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Configured Price</span>
                <span className="font-mono text-foreground">
                  {formatCurrencyINR(verifiedPayment.originalAmountInr)}
                </span>
              </div>
              {verifiedPayment.discountInr > 0 && (
                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                  <span>Coupon ({verifiedPayment.couponCode})</span>
                  <span className="font-mono">
                    −{formatCurrencyINR(verifiedPayment.discountInr)}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-2 text-sm font-bold">
                <span className="text-foreground">
                  Verified Paid {verifiedPayment.isSimulated ? '(Demo)' : ''}
                </span>
                <span className="font-mono text-accent">
                  {verifiedPayment.amountInr === 0
                    ? '₹0'
                    : formatCurrencyINR(verifiedPayment.amountInr)}
                </span>
              </div>
            </div>

            <DialogFooter className="gap-2 sm:justify-between">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              {item.onStartAction && (
                <Button
                  variant="gradient"
                  onClick={() => {
                    onOpenChange(false);
                    item.onStartAction?.();
                  }}
                >
                  {item.onStartActionLabel ?? 'Open Test'}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              )}
            </DialogFooter>
          </div>
        ) : alreadyOwned ? (
          /* ================= DUPLICATE PURCHASE GUARD ================= */
          <div className="space-y-5 py-1">
            <div className="flex flex-col items-center space-y-2.5 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-500 dark:text-emerald-400">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <Badge variant="success">ALREADY PURCHASED</Badge>
              <DialogTitle className="text-lg">You Already Own This Item</DialogTitle>
              <DialogDescription>
                <strong className="text-foreground">{item.itemTitle}</strong> is already unlocked in
                your account. Duplicate checkout is automatically prevented.
              </DialogDescription>
            </div>

            <DialogFooter className="gap-2 sm:justify-between">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              {item.onStartAction && (
                <Button
                  variant="gradient"
                  onClick={() => {
                    onOpenChange(false);
                    item.onStartAction?.();
                  }}
                >
                  {item.onStartActionLabel ?? 'Open Test'}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              )}
            </DialogFooter>
          </div>
        ) : isTerminalFail ? (
          /* ================= FAILED / CANCELLED / EXPIRED SCREEN ================= */
          <div className="space-y-5 py-1">
            <div className="flex flex-col items-center space-y-2.5 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/15 text-rose-500">
                {state === 'PAYMENT_EXPIRED' ? (
                  <Clock className="h-6 w-6" />
                ) : (
                  <XCircle className="h-6 w-6" />
                )}
              </div>
              <Badge variant="destructive">{getPaymentStateDisplayLabel(state)}</Badge>
              <DialogTitle className="text-lg">
                {state === 'PAYMENT_CANCELLED'
                  ? 'Payment Cancelled'
                  : state === 'PAYMENT_EXPIRED'
                    ? 'Payment Session Expired'
                    : 'Payment Verification Failed'}
              </DialogTitle>
              <DialogDescription>
                {errorMessage ??
                  'Payment was not verified. This content remains locked and no entitlement was created.'}
              </DialogDescription>
            </div>

            {activeOrder && (
              <div className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Order Reference</span>
                  <span className="font-mono text-foreground">{activeOrder.orderReference}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Entitlement Status</span>
                  <span className="font-semibold text-destructive">Locked</span>
                </div>
              </div>
            )}

            <DialogFooter className="gap-2 sm:justify-between">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              <Button variant="gradient" onClick={retryPayment}>
                <RefreshCw className="h-4 w-4" />
                Retry Payment
              </Button>
            </DialogFooter>
          </div>
        ) : (
          /* ================= CHECKOUT & PENDING VERIFICATION FLOW ================= */
          <>
            <DialogHeader>
              <div className="mb-1 flex flex-wrap items-center gap-1.5">
                <Badge variant={gatewayStatus.isRealGatewayConfigured ? 'accent' : 'default'}>
                  <Sparkles className="h-3 w-3" />
                  {gatewayStatus.isRealGatewayConfigured
                    ? 'Verified Payment Gateway'
                    : 'DEMO / SIMULATED PAYMENT'}
                </Badge>
                <Badge variant={stateBadgeVariant}>{getPaymentStateDisplayLabel(state)}</Badge>
              </div>
              <DialogTitle>Unlock {item.itemTitle}</DialogTitle>
              <DialogDescription>
                {inFlight
                  ? 'Complete payment verification below. Content remains strictly locked until verified PAYMENT_SUCCESS.'
                  : item.description ??
                    'Select a payment method to create a verified order. Content unlocks automatically only after payment verification.'}
              </DialogDescription>
            </DialogHeader>

            {inFlight && activeOrder ? (
              /* ================= ACTIVE PENDING / VERIFICATION STAGE ================= */
              <div className="space-y-4 py-1">
                {activeOrder.liveGatewayConfigured && activeOrder.gatewayOrderId && (
                  <div className="space-y-2.5 rounded-xl border border-indigo-500/35 bg-indigo-500/10 p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        Razorpay Secure Checkout Ready
                      </span>
                      <Badge variant="accent">LIVE GATEWAY</Badge>
                    </div>
                    <p className="text-muted-foreground">
                      Order <span className="font-mono text-foreground">{activeOrder.gatewayOrderId}</span>{' '}
                      created on backend. Complete payment in Razorpay Checkout; access unlocks only
                      after server-side HMAC signature verification.
                    </p>
                    <Button
                      type="button"
                      variant="gradient"
                      size="sm"
                      className="w-full"
                      disabled={razorpayLaunching || state === 'PAYMENT_VERIFICATION_PENDING'}
                      onClick={() => void handleLaunchRazorpayCheckout(activeOrder)}
                    >
                      {razorpayLaunching ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Opening Razorpay Checkout...
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Open Razorpay Checkout · {formatCurrencyINR(activeOrder.finalPayableInr)}
                        </>
                      )}
                    </Button>
                  </div>
                )}

                {!activeOrder.liveGatewayConfigured && activeOrder.notice && (
                  <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                    {activeOrder.notice}
                  </div>
                )}

                {activeOrder.paymentMethod === 'upi' && (
                  <UpiPaymentPanel
                    order={activeOrder}
                    state={state}
                    statusMessage={statusMessage}
                    onCheckStatus={() => void checkVerificationStatus()}
                    onCancel={cancelActivePayment}
                    onExpired={markActiveOrderExpired}
                  />
                )}

                {activeOrder.paymentMethod === 'card' && (
                  <CardPendingPanel
                    order={activeOrder}
                    state={state}
                    statusMessage={statusMessage}
                    onCheckStatus={() => void checkVerificationStatus()}
                    onCancel={cancelActivePayment}
                  />
                )}

                {activeOrder.paymentMethod === 'netbanking' && (
                  <NetBankingPendingPanel
                    order={activeOrder}
                    state={state}
                    statusMessage={statusMessage}
                    onCheckStatus={() => void checkVerificationStatus()}
                    onCancel={cancelActivePayment}
                  />
                )}

                {/* Controlled Local / Test Payment Checkout Panel (hidden when real live gateway is active) */}
                {!activeOrder.liveGatewayConfigured && (
                  <TestPaymentSimulatorPanel
                    disabled={state === 'PAYMENT_VERIFICATION_PENDING'}
                    isLocalTestOrder={
                      activeOrder.gatewayProvider === 'LOCAL_TEST' ||
                      activeOrder.gatewayProvider === 'RAZORPAY_UNCONFIGURED' ||
                      activeOrder.isSimulatedGateway
                    }
                    onSimulate={(outcome) => void handleSimulateOutcome(outcome)}
                  />
                )}
              </div>
            ) : (
              /* ================= METHOD SELECTION, DETAILS & COUPON STAGE ================= */
              <div className="space-y-4 py-1">
                {errorMessage && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                {/* Coupon Section */}
                <div className="space-y-2">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Have a Coupon Code?
                  </p>

                  {appliedEval?.valid && appliedEval.coupon ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs">
                      <div className="flex min-w-0 items-center gap-2">
                        <Tag className="h-3.5 w-3.5 shrink-0 text-emerald-500 dark:text-emerald-400" />
                        <div className="truncate">
                          <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                            {appliedEval.coupon.code}
                          </span>
                          <span className="ml-2 text-emerald-700/80 dark:text-emerald-200/80">
                            Saved ₹{appliedEval.discountInr}
                          </span>
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                        onClick={handleRemoveCoupon}
                      >
                        <X className="h-3.5 w-3.5" />
                        Remove
                      </Button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <Input
                        value={couponInput}
                        onChange={(e) => {
                          setCouponInput(e.target.value);
                          if (couponError) setCouponError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleApplyCoupon();
                          }
                        }}
                        placeholder="Enter coupon code (e.g. PILOT10)"
                        className="font-mono text-xs uppercase"
                        aria-label="Coupon code"
                      />
                      <Button type="button" variant="outline" onClick={() => handleApplyCoupon()}>
                        Apply
                      </Button>
                    </div>
                  )}

                  {couponError && (
                    <div className="flex items-start gap-1.5 text-xs text-destructive">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{couponError}</span>
                    </div>
                  )}

                  {!appliedEval?.valid && activeEligibleCoupons.length > 0 && (
                    <div className="space-y-1.5 pt-0.5">
                      <p className="text-[11px] text-muted-foreground">
                        Eligible configured codes:
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {activeEligibleCoupons.slice(0, 3).map((c) => (
                          <button
                            key={c.code}
                            type="button"
                            onClick={() => handleApplyCoupon(c.code)}
                            title={c.description}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/60 px-2 py-1 font-mono text-[11px] font-semibold text-primary transition-colors hover:border-primary/50 hover:bg-primary/10 dark:text-[#C4B5FD]"
                          >
                            <Tag className="h-3 w-3" />
                            {c.code}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Order & Amount Summary */}
                <div className="space-y-2 rounded-xl border border-border bg-muted/50 p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">{item.itemType} Price</span>
                    <span className="font-mono font-semibold text-foreground">
                      {formatCurrencyINR(originalPrice)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">
                      Discount{appliedEval?.coupon ? ` (${appliedEval.coupon.code})` : ''}
                    </span>
                    <span
                      className={
                        discountInr > 0
                          ? 'font-mono font-semibold text-emerald-600 dark:text-emerald-400'
                          : 'font-mono text-muted-foreground'
                      }
                    >
                      {discountInr > 0 ? `−₹${discountInr}` : '₹0'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-border pt-2.5">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Final Payable Amount
                    </span>
                    <span className="font-mono text-lg font-bold text-accent">
                      {finalPayableInr === 0 ? '₹0' : formatCurrencyINR(finalPayableInr)}
                    </span>
                  </div>
                </div>

                {/* Payment Method Tabs */}
                <div className="space-y-2.5">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Choose Payment Method
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'upi', label: 'UPI QR', icon: QrCode },
                        { id: 'card', label: 'Card', icon: CreditCard },
                        { id: 'netbanking', label: 'NetBanking', icon: Building2 },
                      ] as const
                    ).map((m) => {
                      const Icon = m.icon;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleMethodChange(m.id)}
                          className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2.5 text-xs font-semibold transition-colors ${
                            selectedMethod === m.id
                              ? 'border-primary bg-primary/15 text-foreground'
                              : 'border-border bg-card/50 text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {m.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Method-Specific Pre-Initiation Panel */}
                  {selectedMethod === 'upi' && (
                    <div className="rounded-xl border border-border bg-muted/35 p-3 text-xs text-muted-foreground">
                      <p className="font-semibold text-foreground">UPI QR Verification</p>
                      <p className="mt-1 leading-relaxed">
                        Clicking below generates a unique order reference and UPI QR view. Access
                        stays <strong>locked</strong> until payment is verified by the gateway.
                      </p>
                    </div>
                  )}

                  {selectedMethod === 'card' && (
                    <CardEntryForm
                      value={cardInput}
                      errors={cardErrors}
                      onChange={(next) => {
                        setCardInput(next);
                        if (Object.keys(cardErrors).length > 0) setCardErrors({});
                      }}
                    />
                  )}

                  {selectedMethod === 'netbanking' && (
                    <NetBankingSelectPanel
                      selectedBank={selectedBank}
                      onSelectBank={selectBank}
                    />
                  )}
                </div>

                {/* Transparent Security Notice */}
                <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500 dark:text-emerald-400" />
                  <span>
                    {gatewayStatus.isRealGatewayConfigured
                      ? 'Secured via verified payment gateway and server-side webhook signature checks.'
                      : 'Demo / Simulated Mode: No real UPI or bank charge occurs. Selecting a payment method or displaying a QR code never unlocks content without verified confirmation.'}
                  </span>
                </div>

                <DialogFooter>
                  <Button variant="outline" onClick={() => onOpenChange(false)}>
                    Cancel
                  </Button>
                  <Button
                    variant="gradient"
                    onClick={() => void handleInitiateOrder()}
                    disabled={
                      state === 'PAYMENT_INITIATED' ||
                      (selectedMethod === 'netbanking' && !selectedBank)
                    }
                  >
                    {state === 'PAYMENT_INITIATED' ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Creating Order...
                      </>
                    ) : (
                      <>
                        <Lock className="h-3.5 w-3.5" />
                        {primaryCtaLabel}
                      </>
                    )}
                  </Button>
                </DialogFooter>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function EntitlementPill({ unlocked }: { unlocked: boolean }) {
  if (!unlocked) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
      <CheckCircle2 className="h-3.5 w-3.5" />
      Purchased
    </span>
  );
}
