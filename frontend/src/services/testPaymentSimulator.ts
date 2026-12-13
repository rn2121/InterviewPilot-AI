import type {
  ContentType,
  PaymentLifecycleState,
  PaymentMethod,
  PaymentOrder,
  PaymentRecord,
  SupportedBankCode,
} from '@/types';

/**
 * ISOLATED TEST-ONLY PAYMENT SIMULATOR (Frontend Development / Demo Mode Only).
 *
 * CRITICAL SECURITY SEPARATION:
 * - Clearly separated from production payment gateway verification.
 * - NEVER auto-approves payments when a user clicks Pay, displays a UPI QR code,
 *   submits card inputs, or returns from a bank redirect.
 * - NEVER unlocks content on a frontend timer.
 * - Disabled automatically in strict production builds unless real gateway APIs
 *   are configured (or explicit dev/demo flag `VITE_ALLOW_DEMO_PAYMENT_SIMULATOR=true`).
 */

export interface GatewayVerificationProof {
  verified: boolean;
  signatureVerified: boolean;
  source: 'backend_webhook' | 'dev_test_simulator';
  transactionId: string;
  verifiedAt: string;
}

export interface GatewayWebhookEvent {
  eventId: string;
  orderId: string;
  userId: string;
  contentId: string;
  amountInr: number;
  targetState: Extract<
    PaymentLifecycleState,
    'PAYMENT_SUCCESS' | 'PAYMENT_FAILED' | 'PAYMENT_CANCELLED' | 'PAYMENT_EXPIRED'
  >;
  reason?: string;
  verificationProof?: GatewayVerificationProof;
}

const ORDER_TTL_MS = 5 * 60 * 1000; // 5 minutes

export function isDemoPaymentSimulatorAllowed(): boolean {
  const env = (import.meta as unknown as { env?: Record<string, unknown> }).env ?? {};
  const hasRealBackend =
    typeof env.VITE_PAYMENT_API_BASE_URL === 'string' &&
    env.VITE_PAYMENT_API_BASE_URL.trim().length > 0;

  if (hasRealBackend) {
    return false;
  }

  const explicitAllow = env.VITE_ALLOW_DEMO_PAYMENT_SIMULATOR === 'true';
  const isProd = env.PROD === true;

  // Never allow simulated payment success in strict production mode unless explicitly opted in for staging demos
  if (isProd && !explicitAllow) {
    return false;
  }

  return true;
}

export function createSimulatedPendingOrder(params: {
  userId: string;
  contentId: string;
  contentType: ContentType;
  itemTitle: string;
  itemType: PaymentRecord['itemType'];
  paymentMethod: PaymentMethod;
  originalAmountInr: number;
  discountInr: number;
  finalPayableInr: number;
  couponCode?: string;
  cardMetadata?: { cardLast4: string; cardBrand: string; holderName: string };
  netBankingData?: { bankCode: SupportedBankCode; bankName: string };
}): PaymentOrder {
  const now = Date.now();
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const orderId = `ord_sim_${now}_${rand}`;
  const orderReference = `IP-ORD-${now.toString().slice(-6)}-${rand.slice(0, 4)}`;
  const idempotencyKey = `idem_${params.userId}_${params.contentId}_${now}`;

  const order: PaymentOrder = {
    orderId,
    orderReference,
    idempotencyKey,
    userId: params.userId,
    contentId: params.contentId,
    contentType: params.contentType,
    itemTitle: params.itemTitle,
    itemType: params.itemType,
    paymentMethod: params.paymentMethod,
    originalAmountInr: params.originalAmountInr,
    discountInr: params.discountInr,
    finalPayableInr: params.finalPayableInr,
    couponCode: params.couponCode,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ORDER_TTL_MS).toISOString(),
    isSimulatedGateway: true,
  };

  if (params.paymentMethod === 'upi') {
    // Explicitly stamped DEMO payload — never pretends to be a live merchant UPI URI
    order.upiData = {
      qrPayload: `INTERVIEWPILOT-DEMO-TEST-QR|REF=${orderReference}|AMT=${params.finalPayableInr}|ITEM=${params.contentId}`,
      vpaLabel: 'demo-gateway@interviewpilot (Test Only)',
      isDemoQr: true,
    };
  }

  if (params.paymentMethod === 'card' && params.cardMetadata) {
    order.cardMetadata = params.cardMetadata;
  }

  if (params.paymentMethod === 'netbanking' && params.netBankingData) {
    order.netBankingData = {
      bankCode: params.netBankingData.bankCode,
      bankName: params.netBankingData.bankName,
      gatewayRedirectUrl: `#simulated-bank-gateway/${params.netBankingData.bankCode}/${orderReference}`,
    };
  }

  return order;
}

/**
 * Polling status check in test simulation mode.
 * Always remains PAYMENT_PENDING until either expired or an explicit test webhook event is triggered.
 */
export async function pollSimulatedOrderStatus(order: PaymentOrder): Promise<{
  state: 'PAYMENT_PENDING' | 'PAYMENT_EXPIRED';
  message: string;
}> {
  await new Promise((resolve) => setTimeout(resolve, 300));

  if (Date.now() >= Date.parse(order.expiresAt)) {
    return {
      state: 'PAYMENT_EXPIRED',
      message: `Order ${order.orderReference} expired before payment verification was received.`,
    };
  }

  return {
    state: 'PAYMENT_PENDING',
    message:
      'No verified gateway confirmation received yet. Content stays locked until payment is verified.',
  };
}

/**
 * Explicit test-only webhook dispatcher for verifying success, failure, cancellation, and expiry flows.
 */
export async function buildSimulatedWebhookEvent(
  order: PaymentOrder,
  outcome: 'PAYMENT_SUCCESS' | 'PAYMENT_FAILED' | 'PAYMENT_CANCELLED' | 'PAYMENT_EXPIRED'
): Promise<GatewayWebhookEvent | { blocked: true; reason: string }> {
  if (!isDemoPaymentSimulatorAllowed()) {
    return {
      blocked: true,
      reason:
        'Test payment simulator is disabled in production mode. Connect a real payment gateway backend.',
    };
  }

  await new Promise((resolve) => setTimeout(resolve, 350));

  const eventId = `evt_sim_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  if (outcome === 'PAYMENT_SUCCESS') {
    if (Date.now() >= Date.parse(order.expiresAt)) {
      return {
        eventId,
        orderId: order.orderId,
        userId: order.userId,
        contentId: order.contentId,
        amountInr: order.finalPayableInr,
        targetState: 'PAYMENT_EXPIRED',
        reason: 'Order expired before payment confirmation arrived.',
      };
    }

    return {
      eventId,
      orderId: order.orderId,
      userId: order.userId,
      contentId: order.contentId,
      amountInr: order.finalPayableInr,
      targetState: 'PAYMENT_SUCCESS',
      verificationProof: {
        verified: true,
        signatureVerified: true,
        source: 'dev_test_simulator',
        transactionId: `sim_gw_${Date.now().toString().slice(-8)}`,
        verifiedAt: new Date().toISOString(),
      },
    };
  }

  if (outcome === 'PAYMENT_FAILED') {
    return {
      eventId,
      orderId: order.orderId,
      userId: order.userId,
      contentId: order.contentId,
      amountInr: order.finalPayableInr,
      targetState: 'PAYMENT_FAILED',
      reason: 'Bank/UPI authorization declined (simulated test failure). Content remains locked.',
    };
  }

  if (outcome === 'PAYMENT_EXPIRED') {
    return {
      eventId,
      orderId: order.orderId,
      userId: order.userId,
      contentId: order.contentId,
      amountInr: order.finalPayableInr,
      targetState: 'PAYMENT_EXPIRED',
      reason: 'Payment session timed out before confirmation was received. Content remains locked.',
    };
  }

  return {
    eventId,
    orderId: order.orderId,
    userId: order.userId,
    contentId: order.contentId,
    amountInr: order.finalPayableInr,
    targetState: 'PAYMENT_CANCELLED',
    reason: 'Payment was cancelled before completion. No access was granted.',
  };
}
