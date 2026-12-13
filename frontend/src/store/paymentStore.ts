import { create } from 'zustand';
import { isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import {
  paymentService,
  type CardValidationInput,
  validateCardInput,
} from '@/services/paymentService';
import {
  assertValidPaymentTransition,
  canTransitionPaymentState,
  isPaymentInFlight,
} from '@/services/paymentStateMachine';
import {
  buildSimulatedWebhookEvent,
  type GatewayWebhookEvent,
} from '@/services/testPaymentSimulator';
import { useAppStore } from '@/store/appStore';
import { useAuthStore } from '@/store/authStore';
import type {
  ContentType,
  PaymentLifecycleState,
  PaymentMethod,
  PaymentOrder,
  PaymentRecord,
  SupportedBankCode,
  UserEntitlementRecord,
} from '@/types';

export interface PaymentCheckoutTarget {
  contentId: string;
  contentType: ContentType;
  itemTitle: string;
  itemType: PaymentRecord['itemType'];
  fallbackPriceInr: number;
}

interface PaymentStoreState {
  target: PaymentCheckoutTarget | null;
  state: PaymentLifecycleState;
  selectedMethod: PaymentMethod;
  selectedBank: SupportedBankCode | null;
  appliedCouponCode: string | null;
  activeOrder: PaymentOrder | null;
  verifiedPayment: PaymentRecord | null;
  statusMessage: string | null;
  errorMessage: string | null;
  processedEventIds: string[];

  openCheckout: (target: PaymentCheckoutTarget) => void;
  selectMethod: (method: PaymentMethod) => void;
  selectBank: (bank: SupportedBankCode) => void;
  setAppliedCouponCode: (code: string | null) => void;
  initiatePayment: (params?: { cardInput?: CardValidationInput }) => Promise<boolean>;
  checkVerificationStatus: () => Promise<void>;
  verifyRazorpayClientCallback: (payload: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }) => Promise<boolean>;
  reportGatewayFailure: (reason: string) => void;
  applyGatewayWebhookEvent: (event: GatewayWebhookEvent) => {
    accepted: boolean;
    unlocked: boolean;
    reason?: string;
  };
  triggerTestSimulatorOutcome: (
    outcome: 'PAYMENT_SUCCESS' | 'PAYMENT_FAILED' | 'PAYMENT_CANCELLED' | 'PAYMENT_EXPIRED'
  ) => Promise<boolean>;
  cancelActivePayment: () => void;
  markActiveOrderExpired: () => void;
  retryPayment: () => void;
  resetCheckout: () => void;
}

function buildPaymentRecordFromOrder(
  order: PaymentOrder,
  status: PaymentRecord['status'],
  failureReason?: string,
  transactionId?: string
): PaymentRecord {
  const invoiceSuffix = order.orderReference.split('-').slice(-2).join('-');
  return {
    id: transactionId ?? `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    orderId: order.orderId,
    orderReference: order.orderReference,
    userId: order.userId,
    itemId: order.contentId,
    itemTitle: order.itemTitle,
    itemType: order.itemType,
    paymentMethod: order.paymentMethod,
    originalAmountInr: order.originalAmountInr,
    discountInr: order.discountInr,
    couponCode: order.couponCode,
    amountInr: order.finalPayableInr,
    status,
    paidAt: new Date().toISOString(),
    invoiceNumber: `INV-IP-2026-${invoiceSuffix}`,
    isSimulated: order.isSimulatedGateway,
    failureReason,
  };
}

/**
 * Centralized Payment State Machine Store.
 *
 * Guarantees:
 * - Only verified `PAYMENT_SUCCESS` creates an active `purchased_unlocked` entitlement.
 * - Selecting UPI / Card / NetBanking, showing QR, or returning from a bank redirect
 *   NEVER grants access.
 * - Prevents duplicate orders while an attempt is in-flight (`PAYMENT_INITIATED`,
 *   `PAYMENT_PENDING`, `PAYMENT_VERIFICATION_PENDING`).
 * - Deduplicates duplicate or out-of-order gateway events via `processedEventIds`.
 */
export const usePaymentStore = create<PaymentStoreState>((set, get) => ({
  target: null,
  state: 'IDLE',
  selectedMethod: 'upi',
  selectedBank: null,
  appliedCouponCode: null,
  activeOrder: null,
  verifiedPayment: null,
  statusMessage: null,
  errorMessage: null,
  processedEventIds: [],

  openCheckout: (target) => {
    const curr = get();
    const activeUserId = useAuthStore.getState().user?.id ?? 'usr_starter_01';

    // Resume an active unexpired pending order for the same item & user (prevents duplicate orders)
    if (
      curr.activeOrder &&
      curr.activeOrder.contentId === target.contentId &&
      curr.activeOrder.userId === activeUserId &&
      isPaymentInFlight(curr.state) &&
      Date.now() < Date.parse(curr.activeOrder.expiresAt)
    ) {
      set({ target, errorMessage: null });
      return;
    }

    set({
      target,
      state: 'METHOD_SELECTED',
      selectedMethod: 'upi',
      selectedBank: null,
      appliedCouponCode: null,
      activeOrder: null,
      verifiedPayment: null,
      statusMessage: null,
      errorMessage: null,
    });
  },

  selectMethod: (method) => {
    const curr = get();
    if (isPaymentInFlight(curr.state) || curr.state === 'PAYMENT_SUCCESS') {
      return;
    }

    const nextState: PaymentLifecycleState =
      method === 'upi' ? 'METHOD_SELECTED' : 'PAYMENT_DETAILS_REQUIRED';

    if (canTransitionPaymentState(curr.state, nextState)) {
      set({
        selectedMethod: method,
        state: nextState,
        errorMessage: null,
        statusMessage: null,
      });
    }
  },

  selectBank: (bank) => {
    const curr = get();
    if (isPaymentInFlight(curr.state)) return;
    set({ selectedBank: bank, errorMessage: null });
  },

  setAppliedCouponCode: (code) => {
    const curr = get();
    if (isPaymentInFlight(curr.state)) return;
    set({ appliedCouponCode: code });
  },

  initiatePayment: async (params) => {
    const curr = get();
    if (!curr.target) return false;

    // Prevent multiple simultaneous orders for an in-flight payment attempt
    if (isPaymentInFlight(curr.state) || curr.state === 'PAYMENT_SUCCESS') {
      return false;
    }

    const userId = useAuthStore.getState().user?.id;
    if (!userId) {
      set({ errorMessage: 'Please sign in before initiating payment.' });
      return false;
    }

    // Prevent duplicate purchase for already-owned non-consumable content
    const isConsumablePack = curr.target.contentType === 'interview_pack';
    if (
      !isConsumablePack &&
      useAppStore.getState().canAccessContent(
        {
          contentId: curr.target.contentId,
          contentType: curr.target.contentType,
          title: curr.target.itemTitle,
          isFree: false,
          priceInr: curr.target.fallbackPriceInr,
        },
        userId
      )
    ) {
      set({ errorMessage: 'You already own this item. Duplicate payment is blocked.' });
      return false;
    }

    // Method-specific pre-initiation validation (never stores raw card number or CVV)
    let cardMetadata: { cardLast4: string; cardBrand: string; holderName: string } | undefined;
    if (curr.selectedMethod === 'card') {
      if (!params?.cardInput) {
        set({
          state: 'PAYMENT_DETAILS_REQUIRED',
          errorMessage: 'Enter valid card details before proceeding.',
        });
        return false;
      }
      const validation = validateCardInput(params.cardInput);
      if (!validation.valid || !validation.safeMetadata) {
        const firstErr = Object.values(validation.errors)[0] ?? 'Card details are incomplete.';
        set({
          state: 'PAYMENT_DETAILS_REQUIRED',
          errorMessage: firstErr,
        });
        return false;
      }
      cardMetadata = validation.safeMetadata;
    }

    if (curr.selectedMethod === 'netbanking' && !curr.selectedBank) {
      set({
        state: 'PAYMENT_DETAILS_REQUIRED',
        errorMessage: 'Select your bank before proceeding to Net Banking.',
      });
      return false;
    }

    assertValidPaymentTransition(curr.state, 'PAYMENT_INITIATED');
    set({
      state: 'PAYMENT_INITIATED',
      errorMessage: null,
      statusMessage: 'Creating unique payment order reference...',
    });

    const orderRes = await paymentService.createOrder({
      userId,
      contentId: curr.target.contentId,
      contentType: curr.target.contentType,
      itemTitle: curr.target.itemTitle,
      itemType: curr.target.itemType,
      fallbackPriceInr: curr.target.fallbackPriceInr,
      paymentMethod: curr.selectedMethod,
      couponCode: curr.appliedCouponCode ?? undefined,
      cardMetadata,
      bankCode: curr.selectedBank ?? undefined,
    });

    if (!orderRes.ok) {
      assertValidPaymentTransition('PAYMENT_INITIATED', 'PAYMENT_FAILED');
      set({
        state: 'PAYMENT_FAILED',
        errorMessage: orderRes.message,
        statusMessage: null,
      });
      return false;
    }

    // Mark content payment pending — content remains strictly LOCKED!
    useAppStore.getState().markContentPaymentPending(
      {
        contentId: orderRes.order.contentId,
        contentType: orderRes.order.contentType,
        title: orderRes.order.itemTitle,
        isFree: false,
        priceInr: orderRes.order.originalAmountInr,
      },
      userId
    );

    assertValidPaymentTransition('PAYMENT_INITIATED', 'PAYMENT_PENDING');
    set({
      activeOrder: orderRes.order,
      state: 'PAYMENT_PENDING',
      errorMessage: null,
      statusMessage:
        curr.selectedMethod === 'upi'
          ? 'Waiting for UPI payment confirmation from gateway...'
          : curr.selectedMethod === 'card'
            ? 'Waiting for bank 3DS / OTP card verification...'
            : 'Waiting for Net Banking confirmation from bank gateway...',
    });

    return true;
  },

  checkVerificationStatus: async () => {
    const curr = get();
    if (!curr.activeOrder || curr.state !== 'PAYMENT_PENDING') return;

    assertValidPaymentTransition(curr.state, 'PAYMENT_VERIFICATION_PENDING');
    set({
      state: 'PAYMENT_VERIFICATION_PENDING',
      statusMessage: 'Checking payment status with gateway...',
      errorMessage: null,
    });

    const check = await paymentService.verifyPaymentStatus(curr.activeOrder);

    // Guard against stale async completion if state changed while checking
    const latest = get();
    if (latest.activeOrder?.orderId !== curr.activeOrder.orderId) return;
    if (latest.state === 'PAYMENT_SUCCESS' || latest.state === 'PAYMENT_CANCELLED') return;

    if (check.state === 'PAYMENT_SUCCESS') {
      if (check.webhookEvent) {
        get().applyGatewayWebhookEvent(check.webhookEvent);
        return;
      }
      // Backend authoritatively verified payment
      await useAppStore.getState().refreshUserEntitlements(curr.activeOrder.userId);
      await useAppStore.getState().syncFromBackend(true);
      const verifiedPayment = buildPaymentRecordFromOrder(curr.activeOrder, 'Completed');
      if (check.invoiceNumber) {
        verifiedPayment.invoiceNumber = check.invoiceNumber;
      }
      assertValidPaymentTransition('PAYMENT_VERIFICATION_PENDING', 'PAYMENT_SUCCESS');
      set({
        state: 'PAYMENT_SUCCESS',
        verifiedPayment,
        statusMessage: check.message || 'Payment verified and content unlocked!',
        errorMessage: null,
      });
      return;
    }

    if (check.state === 'PAYMENT_EXPIRED') {
      get().markActiveOrderExpired();
      return;
    }

    if (check.state === 'PAYMENT_FAILED') {
      get().applyGatewayWebhookEvent({
        eventId: `evt_poll_fail_${Date.now()}`,
        orderId: curr.activeOrder.orderId,
        userId: curr.activeOrder.userId,
        contentId: curr.activeOrder.contentId,
        amountInr: curr.activeOrder.finalPayableInr,
        targetState: 'PAYMENT_FAILED',
        reason: check.message,
      });
      return;
    }

    // Still unverified -> stay in PAYMENT_PENDING (NEVER unlock!)
    assertValidPaymentTransition('PAYMENT_VERIFICATION_PENDING', 'PAYMENT_PENDING');
    set({
      state: 'PAYMENT_PENDING',
      statusMessage: check.message,
    });
  },

  verifyRazorpayClientCallback: async (payload) => {
    const curr = get();
    if (!curr.activeOrder) return false;
    if (curr.state === 'PAYMENT_SUCCESS') return true;
    if (curr.state !== 'PAYMENT_PENDING' && curr.state !== 'PAYMENT_VERIFICATION_PENDING') {
      return false;
    }

    if (curr.state === 'PAYMENT_PENDING') {
      assertValidPaymentTransition('PAYMENT_PENDING', 'PAYMENT_VERIFICATION_PENDING');
      set({
        state: 'PAYMENT_VERIFICATION_PENDING',
        statusMessage: 'Verifying Razorpay cryptographic signature on backend...',
        errorMessage: null,
      });
    }

    try {
      // SECURITY: Never unlock from client callback alone — backend HMAC verification is the sole authority!
      const verification = await paymentService.verifyClientSignature(curr.activeOrder.orderId, payload);
      const latest = get();
      if (latest.activeOrder?.orderId !== curr.activeOrder.orderId) return false;

      if (verification.state === 'PAYMENT_SUCCESS' && verification.unlocked !== false) {
        await useAppStore.getState().refreshUserEntitlements(curr.activeOrder.userId);
        await useAppStore.getState().syncFromBackend(true);
        const verifiedPayment = buildPaymentRecordFromOrder(
          curr.activeOrder,
          'Completed',
          undefined,
          payload.razorpayPaymentId
        );
        if (verification.invoiceNumber) {
          verifiedPayment.invoiceNumber = verification.invoiceNumber;
        }
        assertValidPaymentTransition('PAYMENT_VERIFICATION_PENDING', 'PAYMENT_SUCCESS');
        set({
          state: 'PAYMENT_SUCCESS',
          verifiedPayment,
          statusMessage: verification.message || 'Payment verified by server and content unlocked!',
          errorMessage: null,
        });
        return true;
      }

      const failReason =
        verification.message || 'Backend payment signature verification did not confirm payment.';
      get().reportGatewayFailure(failReason);
      return false;
    } catch (err) {
      const failReason =
        err instanceof Error
          ? err.message
          : 'Backend payment signature verification failed. Content remains locked.';
      get().reportGatewayFailure(failReason);
      return false;
    }
  },

  reportGatewayFailure: (reason) => {
    const curr = get();
    if (!curr.activeOrder) return;
    if (curr.state === 'PAYMENT_SUCCESS') return;
    get().applyGatewayWebhookEvent({
      eventId: `evt_rzp_fail_${curr.activeOrder.orderId}_${Date.now()}`,
      orderId: curr.activeOrder.orderId,
      userId: curr.activeOrder.userId,
      contentId: curr.activeOrder.contentId,
      amountInr: curr.activeOrder.finalPayableInr,
      targetState: 'PAYMENT_FAILED',
      reason,
    });
  },

  applyGatewayWebhookEvent: (event) => {
    const curr = get();

    // Idempotent deduplication of duplicate webhook deliveries
    if (curr.processedEventIds.includes(event.eventId)) {
      return { accepted: false, unlocked: false, reason: 'Duplicate payment event ignored.' };
    }

    // Out-of-order protection: never downgrade an already verified PAYMENT_SUCCESS
    if (curr.state === 'PAYMENT_SUCCESS') {
      return {
        accepted: false,
        unlocked: false,
        reason: 'Payment already verified — ignoring late out-of-order event.',
      };
    }

    const order = curr.activeOrder;
    if (!order) {
      return { accepted: false, unlocked: false, reason: 'No active payment order.' };
    }

    const validation = paymentService.validateWebhookVerification(order, event);
    if (!validation.accepted) {
      return { accepted: false, unlocked: false, reason: validation.reason };
    }

    const nextProcessed = [event.eventId, ...curr.processedEventIds].slice(0, 50);

    // ===== VERIFIED PAYMENT_SUCCESS PATH (THE ONLY PATH THAT UNLOCKS CONTENT) =====
    if (event.targetState === 'PAYMENT_SUCCESS') {
      // Strictly transition through PAYMENT_VERIFICATION_PENDING before PAYMENT_SUCCESS
      if (curr.state === 'PAYMENT_PENDING') {
        assertValidPaymentTransition('PAYMENT_PENDING', 'PAYMENT_VERIFICATION_PENDING');
        set({ state: 'PAYMENT_VERIFICATION_PENDING' });
      }
      const preSuccessState = get().state;
      if (!canTransitionPaymentState(preSuccessState, 'PAYMENT_SUCCESS')) {
        return {
          accepted: false,
          unlocked: false,
          reason: `Cannot transition from ${preSuccessState} to PAYMENT_SUCCESS.`,
        };
      }

      const payment = buildPaymentRecordFromOrder(
        order,
        'Completed',
        undefined,
        event.verificationProof?.transactionId
      );

      const entitlement: UserEntitlementRecord = {
        id: `ent_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: order.userId,
        contentId: order.contentId,
        contentType: order.contentType,
        purchaseId: payment.id,
        purchaseStatus: 'completed',
        purchasedAt: payment.paidAt,
        accessStatus: 'purchased_unlocked',
        isSimulated: order.isSimulatedGateway,
      };

      // Update central entitlement store immediately -> refreshes all UI cards/routes without reload
      useAppStore.getState().recordConfirmedPurchase(payment, entitlement);

      set({
        state: 'PAYMENT_SUCCESS',
        verifiedPayment: payment,
        statusMessage: 'Payment verified and content unlocked!',
        errorMessage: null,
        processedEventIds: nextProcessed,
      });

      return { accepted: true, unlocked: true };
    }

    // ===== FAILURE / CANCELLATION / EXPIRY PATHS (NEVER UNLOCK CONTENT) =====
    const targetState = event.targetState;
    if (!canTransitionPaymentState(curr.state, targetState)) {
      return {
        accepted: false,
        unlocked: false,
        reason: `Cannot transition from ${curr.state} to ${targetState}.`,
      };
    }

    const statusLabel: PaymentRecord['status'] =
      targetState === 'PAYMENT_FAILED'
        ? 'Failed'
        : targetState === 'PAYMENT_CANCELLED'
          ? 'Cancelled'
          : 'Expired';

    const reason =
      event.reason ??
      (targetState === 'PAYMENT_CANCELLED'
        ? 'Payment was cancelled before confirmation. Content remains locked.'
        : targetState === 'PAYMENT_EXPIRED'
          ? 'Payment session expired before confirmation. Content remains locked.'
          : 'Payment verification failed. Content remains locked.');

    const failedPayment = buildPaymentRecordFromOrder(order, statusLabel, reason);
    const nonUnlockedEntitlement: UserEntitlementRecord = {
      id: `ent_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: order.userId,
      contentId: order.contentId,
      contentType: order.contentType,
      purchaseId: failedPayment.id,
      purchaseStatus: 'failed',
      purchasedAt: failedPayment.paidAt,
      accessStatus: targetState === 'PAYMENT_FAILED' ? 'payment_failed' : 'paid_locked',
      isSimulated: order.isSimulatedGateway,
      failureReason: reason,
    };

    useAppStore.getState().recordFailedPurchase(failedPayment, nonUnlockedEntitlement);

    set({
      state: targetState,
      statusMessage: null,
      errorMessage: reason,
      processedEventIds: nextProcessed,
    });

    return { accepted: true, unlocked: false };
  },

  triggerTestSimulatorOutcome: async (outcome) => {
    const curr = get();
    if (!curr.activeOrder) return false;
    if (curr.state !== 'PAYMENT_PENDING' && curr.state !== 'PAYMENT_VERIFICATION_PENDING') {
      return false;
    }

    const order = curr.activeOrder;

    if (curr.state === 'PAYMENT_PENDING') {
      assertValidPaymentTransition('PAYMENT_PENDING', 'PAYMENT_VERIFICATION_PENDING');
      set({
        state: 'PAYMENT_VERIFICATION_PENDING',
        statusMessage: 'Confirming test transaction on backend...',
        errorMessage: null,
      });
    }

    // Authoritative Backend Local/Test Payment Adapter path (persists transaction + entitlement in DB!)
    if (isBackendApiEnabled() && tokenStorage.get()) {
      const backendOutcome: 'SUCCESS' | 'FAILED' | 'CANCELLED' | 'EXPIRED' =
        outcome === 'PAYMENT_SUCCESS'
          ? 'SUCCESS'
          : outcome === 'PAYMENT_FAILED'
            ? 'FAILED'
            : outcome === 'PAYMENT_CANCELLED'
              ? 'CANCELLED'
              : 'EXPIRED';
      try {
        const res = await paymentService.confirmLocalTestPayment(order.orderId, backendOutcome);
        const latest = get();
        if (latest.activeOrder?.orderId !== order.orderId) return false;

        if (res.state === 'PAYMENT_SUCCESS' && res.unlocked) {
          // Refresh authoritative entitlements, subscription, credits, and payment history from backend
          await useAppStore.getState().refreshUserEntitlements(order.userId);
          const verifiedPayment = buildPaymentRecordFromOrder(order, 'Completed');
          if (res.invoiceNumber) {
            verifiedPayment.invoiceNumber = res.invoiceNumber;
          }
          verifiedPayment.isSimulated = true;
          assertValidPaymentTransition('PAYMENT_VERIFICATION_PENDING', 'PAYMENT_SUCCESS');
          set({
            state: 'PAYMENT_SUCCESS',
            verifiedPayment,
            statusMessage: res.message || 'Test payment verified by backend and content unlocked!',
            errorMessage: null,
          });
          return true;
        }

        // Non-success outcome persisted on backend -> refresh entitlements so item remains strictly locked
        await useAppStore.getState().refreshUserEntitlements(order.userId);

        const targetState =
          res.state === 'PAYMENT_CANCELLED' || res.state === 'PAYMENT_EXPIRED'
            ? res.state
            : 'PAYMENT_FAILED';
        assertValidPaymentTransition('PAYMENT_VERIFICATION_PENDING', targetState);
        set({
          state: targetState,
          statusMessage: null,
          errorMessage: res.message || 'Test payment did not succeed. Content remains locked.',
        });
        return true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Backend test payment confirmation failed. Content remains locked.';
        assertValidPaymentTransition('PAYMENT_VERIFICATION_PENDING', 'PAYMENT_FAILED');
        set({
          state: 'PAYMENT_FAILED',
          statusMessage: null,
          errorMessage: msg,
        });
        return false;
      }
    }

    // Offline unit-test fallback only (when backend API is not active)
    const simulatedEvent = await buildSimulatedWebhookEvent(order, outcome);
    if ('blocked' in simulatedEvent) {
      assertValidPaymentTransition('PAYMENT_VERIFICATION_PENDING', 'PAYMENT_FAILED');
      set({
        state: 'PAYMENT_FAILED',
        errorMessage: simulatedEvent.reason,
        statusMessage: null,
      });
      return false;
    }

    const applied = get().applyGatewayWebhookEvent(simulatedEvent);
    return applied.accepted;
  },

  cancelActivePayment: () => {
    const curr = get();
    if (!curr.activeOrder || !isPaymentInFlight(curr.state)) return;

    const orderIdToCancel = curr.activeOrder.orderId;
    void paymentService.cancelOrderOnBackend(orderIdToCancel).catch(() => {});

    get().applyGatewayWebhookEvent({
      eventId: `evt_cancel_${Date.now()}`,
      orderId: curr.activeOrder.orderId,
      userId: curr.activeOrder.userId,
      contentId: curr.activeOrder.contentId,
      amountInr: curr.activeOrder.finalPayableInr,
      targetState: 'PAYMENT_CANCELLED',
      reason: 'Payment cancelled by user before confirmation. Content remains locked.',
    });
  },

  markActiveOrderExpired: () => {
    const curr = get();
    if (!curr.activeOrder || !isPaymentInFlight(curr.state)) return;

    get().applyGatewayWebhookEvent({
      eventId: `evt_exp_${Date.now()}`,
      orderId: curr.activeOrder.orderId,
      userId: curr.activeOrder.userId,
      contentId: curr.activeOrder.contentId,
      amountInr: curr.activeOrder.finalPayableInr,
      targetState: 'PAYMENT_EXPIRED',
      reason: 'Payment timer expired before gateway confirmation was received. Content remains locked.',
    });
  },

  retryPayment: () => {
    const curr = get();
    if (
      curr.state !== 'PAYMENT_FAILED' &&
      curr.state !== 'PAYMENT_CANCELLED' &&
      curr.state !== 'PAYMENT_EXPIRED'
    ) {
      return;
    }

    const nextState: PaymentLifecycleState =
      curr.selectedMethod === 'upi' ? 'METHOD_SELECTED' : 'PAYMENT_DETAILS_REQUIRED';

    assertValidPaymentTransition(curr.state, nextState);
    set({
      state: nextState,
      activeOrder: null,
      verifiedPayment: null,
      errorMessage: null,
      statusMessage: null,
    });
  },

  resetCheckout: () => {
    const curr = get();
    // If user closes modal while payment is still pending, preserve activeOrder so duplicate orders cannot spawn
    if (isPaymentInFlight(curr.state)) {
      return;
    }
    set({
      target: null,
      state: 'IDLE',
      selectedMethod: 'upi',
      selectedBank: null,
      appliedCouponCode: null,
      activeOrder: null,
      verifiedPayment: null,
      statusMessage: null,
      errorMessage: null,
    });
  },
}));
