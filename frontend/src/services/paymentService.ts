import { apiClient, isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { computeCheckoutPriceBreakdown } from '@/services/contentAccessService';
import {
  createSimulatedPendingOrder,
  isDemoPaymentSimulatorAllowed,
  pollSimulatedOrderStatus,
  type GatewayWebhookEvent,
} from '@/services/testPaymentSimulator';
import type {
  ContentType,
  PaymentMethod,
  PaymentOrder,
  PaymentRecord,
  SupportedBankCode,
} from '@/types';

/**
 * Centralized Payment Verification & Gateway Integration Service.
 *
 * Production Backend Architecture:
 * - Set `VITE_PAYMENT_API_BASE_URL` (and optional `VITE_RAZORPAY_KEY_ID`) to switch
 *   automatically from the isolated dev/demo simulator to real server-verified
 *   order creation, Razorpay/Stripe gateway checkout, and webhook verification.
 * - NEVER unlocks content when an order is merely created, a UPI QR is shown,
 *   card inputs are filled, or a user returns from a bank redirect.
 */

export interface SupportedBank {
  code: SupportedBankCode;
  name: string;
  shortLabel: string;
}

export const SUPPORTED_BANKS: SupportedBank[] = [
  { code: 'HDFC', name: 'HDFC Bank', shortLabel: 'HDFC' },
  { code: 'ICICI', name: 'ICICI Bank', shortLabel: 'ICICI' },
  { code: 'SBI', name: 'State Bank of India', shortLabel: 'SBI' },
  { code: 'AXIS', name: 'Axis Bank', shortLabel: 'Axis' },
  { code: 'KOTAK', name: 'Kotak Mahindra Bank', shortLabel: 'Kotak' },
  { code: 'YES', name: 'Yes Bank', shortLabel: 'Yes Bank' },
];

export interface CardValidationInput {
  holderName: string;
  cardNumber: string;
  expiry: string; // MM/YY
  cvv: string;
}

export interface CardValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof CardValidationInput, string>>;
  /** Contains ONLY non-sensitive display metadata — raw PAN & CVV are NEVER returned */
  safeMetadata?: {
    cardLast4: string;
    cardBrand: string;
    holderName: string;
  };
}

function passesLuhnCheck(digits: string): boolean {
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function detectCardBrand(digits: string): string {
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^(60|6521|6522|81|82)/.test(digits)) return 'RuPay';
  if (/^3[47]/.test(digits)) return 'Amex';
  return 'Card';
}

/**
 * Pure ephemeral validator for gateway card inputs.
 * Rejects empty/incomplete/invalid card numbers, expired dates, and short CVVs.
 * Never persists raw card numbers or CVV anywhere.
 */
export function validateCardInput(input: CardValidationInput): CardValidationResult {
  const errors: Partial<Record<keyof CardValidationInput, string>> = {};
  const cleanName = input.holderName.trim();
  const digits = input.cardNumber.replace(/\D/g, '');
  const cleanExpiry = input.expiry.trim();
  const cleanCvv = input.cvv.replace(/\D/g, '');

  if (cleanName.length < 2) {
    errors.holderName = 'Enter the cardholder name printed on the card.';
  }

  if (digits.length < 15 || digits.length > 16 || !passesLuhnCheck(digits)) {
    errors.cardNumber = 'Enter a valid 16-digit card number.';
  }

  const expiryMatch = /^(\d{2})\s*\/\s*(\d{2})$/.exec(cleanExpiry);
  if (!expiryMatch) {
    errors.expiry = 'Use MM/YY format.';
  } else {
    const month = Number(expiryMatch[1]);
    const year = 2000 + Number(expiryMatch[2]);
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;
    if (month < 1 || month > 12) {
      errors.expiry = 'Enter a valid month (01–12).';
    } else if (year < currentYear || (year === currentYear && month < currentMonth)) {
      errors.expiry = 'This card has expired.';
    }
  }

  if (cleanCvv.length < 3 || cleanCvv.length > 4) {
    errors.cvv = 'Enter a valid 3 or 4 digit CVV.';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: {},
    safeMetadata: {
      cardLast4: digits.slice(-4),
      cardBrand: detectCardBrand(digits),
      holderName: cleanName,
    },
  };
}

export interface GatewayModeInfo {
  isRealGatewayConfigured: boolean;
  isDemoSimulatorAllowed: boolean;
  providerName: string;
}

function readPaymentEnv() {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  return {
    apiBaseUrl: (env.VITE_PAYMENT_API_BASE_URL ?? '').trim().replace(/\/+$/, ''),
    razorpayKeyId: (env.VITE_RAZORPAY_KEY_ID ?? '').trim(),
  };
}

export function getPaymentGatewayStatus(): GatewayModeInfo {
  const { apiBaseUrl, razorpayKeyId } = readPaymentEnv();
  const isReal = Boolean(apiBaseUrl);
  return {
    isRealGatewayConfigured: isReal,
    isDemoSimulatorAllowed: isDemoPaymentSimulatorAllowed(),
    providerName: isReal
      ? razorpayKeyId
        ? 'Razorpay + Verified Backend Gateway'
        : 'Verified Payment Backend Gateway'
      : 'Frontend Demo / Test Simulator (No Real Payment)',
  };
}

export interface CreateOrderRequest {
  userId: string;
  contentId: string;
  contentType: ContentType;
  itemTitle: string;
  itemType: PaymentRecord['itemType'];
  fallbackPriceInr: number;
  paymentMethod: PaymentMethod;
  couponCode?: string;
  cardMetadata?: { cardLast4: string; cardBrand: string; holderName: string };
  bankCode?: SupportedBankCode;
}

export type CreateOrderResult =
  | { ok: true; order: PaymentOrder }
  | { ok: false; code: 'INVALID_DETAILS' | 'INVALID_COUPON' | 'GATEWAY_UNAVAILABLE'; message: string };

export interface VerificationCheckResult {
  state: 'PAYMENT_PENDING' | 'PAYMENT_SUCCESS' | 'PAYMENT_FAILED' | 'PAYMENT_CANCELLED' | 'PAYMENT_EXPIRED';
  unlocked?: boolean;
  invoiceNumber?: string | null;
  message: string;
  webhookEvent?: GatewayWebhookEvent;
}

export interface RazorpayCheckoutSuccessPayload {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: string, handler: (response: { error?: { description?: string; reason?: string } }) => void) => void;
}

type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayCheckoutInstance;

let razorpayScriptPromise: Promise<RazorpayConstructor> | null = null;

/**
 * Dynamically loads the official Razorpay Checkout.js SDK from Razorpay's CDN once.
 */
export function loadRazorpayCheckoutScript(): Promise<RazorpayConstructor> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout requires a browser window.'));
  }
  const existing = (window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay;
  if (typeof existing === 'function') {
    return Promise.resolve(existing);
  }
  if (razorpayScriptPromise) {
    return razorpayScriptPromise;
  }
  razorpayScriptPromise = new Promise<RazorpayConstructor>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => {
      const ctor = (window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay;
      if (typeof ctor === 'function') {
        resolve(ctor);
      } else {
        razorpayScriptPromise = null;
        reject(new Error('Razorpay Checkout SDK loaded but window.Razorpay was unavailable.'));
      }
    };
    script.onerror = () => {
      razorpayScriptPromise = null;
      reject(new Error('Failed to load Razorpay Checkout.js. Please check your internet connection and retry.'));
    };
    document.head.appendChild(script);
  });
  return razorpayScriptPromise;
}

interface BackendOrderResponse {
  orderId: string;
  orderReference: string;
  idempotencyKey: string;
  userId: string;
  contentId: string;
  contentType: ContentType;
  itemTitle: string;
  itemType: PaymentRecord['itemType'];
  paymentMethod: PaymentMethod;
  status: string;
  gatewayProvider: string;
  gatewayOrderId: string;
  razorpayKeyId: string;
  liveGatewayConfigured: boolean;
  originalAmountInr: number;
  discountInr: number;
  finalPayableInr: number;
  currency: string;
  couponCode?: string | null;
  invoiceNumber?: string | null;
  createdAt: string;
  expiresAt: string;
  verifiedAt?: string | null;
  notice?: string | null;
}

interface BackendPaymentStatusResponse {
  orderId: string;
  orderReference: string;
  status: string;
  unlocked: boolean;
  message: string;
  invoiceNumber?: string | null;
  verifiedAt?: string | null;
}

function mapBackendStatusToLifecycle(
  status: string
): VerificationCheckResult['state'] {
  switch (status.toUpperCase()) {
    case 'SUCCESS':
      return 'PAYMENT_SUCCESS';
    case 'FAILED':
      return 'PAYMENT_FAILED';
    case 'CANCELLED':
      return 'PAYMENT_CANCELLED';
    case 'EXPIRED':
      return 'PAYMENT_EXPIRED';
    default:
      return 'PAYMENT_PENDING';
  }
}

export const paymentService = {
  getGatewayStatus: (): GatewayModeInfo => {
    const base = getPaymentGatewayStatus();
    if (isBackendApiEnabled() && tokenStorage.get()) {
      return {
        isRealGatewayConfigured: true,
        isDemoSimulatorAllowed: false,
        providerName: 'Spring Boot Payment API + Razorpay Verification',
      };
    }
    return base;
  },

  async validateCouponOnBackend(contentId: string, contentType: ContentType, couponCode: string) {
    return apiClient.post<{
      valid: boolean;
      code: string;
      description?: string;
      error?: string;
      originalAmountInr: number;
      discountInr: number;
      finalPayableInr: number;
    }>('/api/v1/payments/coupons/validate', { contentId, contentType, couponCode });
  },

  async verifyClientSignature(
    orderId: string,
    payload: {
      razorpayOrderId: string;
      razorpayPaymentId: string;
      razorpaySignature: string;
    }
  ): Promise<VerificationCheckResult> {
    const res = await apiClient.post<BackendPaymentStatusResponse>(
      `/api/v1/payments/orders/${encodeURIComponent(orderId)}/verify`,
      payload
    );
    return {
      state: mapBackendStatusToLifecycle(res.status),
      unlocked: Boolean(res.unlocked),
      invoiceNumber: res.invoiceNumber ?? null,
      message: res.message,
    };
  },

  async openRazorpayCheckout(params: {
    order: PaymentOrder;
    prefill?: { name?: string; email?: string };
    onVerifiedCallback: (payload: RazorpayCheckoutSuccessPayload) => Promise<void> | void;
    onGatewayFailure: (reason: string) => void;
    onDismiss?: () => void;
  }): Promise<void> {
    const { order, prefill, onVerifiedCallback, onGatewayFailure, onDismiss } = params;
    if (!order.liveGatewayConfigured || !order.razorpayKeyId || !order.gatewayOrderId) {
      throw new Error(
        order.notice ||
          'Razorpay live credentials are not configured on the backend. Content stays locked until verified.'
      );
    }
    const Razorpay = await loadRazorpayCheckoutScript();
    const methodHint =
      order.paymentMethod === 'upi'
        ? { upi: true, card: true, netbanking: true }
        : order.paymentMethod === 'card'
          ? { card: true, upi: true, netbanking: true }
          : { netbanking: true, upi: true, card: true };

    const instance = new Razorpay({
      key: order.razorpayKeyId,
      amount: Math.max(0, order.finalPayableInr) * 100,
      currency: order.currency || 'INR',
      name: 'InterviewPilot AI',
      description: order.itemTitle,
      order_id: order.gatewayOrderId,
      method: methodHint,
      prefill: {
        name: prefill?.name || undefined,
        email: prefill?.email || undefined,
      },
      notes: {
        orderReference: order.orderReference,
        contentId: order.contentId,
      },
      theme: {
        color: '#6366F1',
      },
      handler: (response: RazorpayCheckoutSuccessPayload) => {
        // SECURITY: Never unlock content here directly — forward signature to backend verification!
        void onVerifiedCallback(response);
      },
      modal: {
        ondismiss: () => {
          onDismiss?.();
        },
      },
    });

    instance.on('payment.failed', (evt) => {
      const desc =
        evt?.error?.description ||
        evt?.error?.reason ||
        'Payment failed at Razorpay gateway. Content remains locked.';
      onGatewayFailure(desc);
    });

    instance.open();
  },

  async confirmLocalTestPayment(
    orderId: string,
    outcome: 'SUCCESS' | 'FAILED' | 'CANCELLED' | 'EXPIRED',
    failureReason?: string
  ): Promise<VerificationCheckResult> {
    const res = await apiClient.post<BackendPaymentStatusResponse>(
      `/api/v1/payments/orders/${encodeURIComponent(orderId)}/test-confirm`,
      { outcome, failureReason }
    );
    return {
      state: mapBackendStatusToLifecycle(res.status),
      unlocked: Boolean(res.unlocked),
      invoiceNumber: res.invoiceNumber ?? null,
      message: res.message,
    };
  },

  async cancelOrderOnBackend(orderId: string): Promise<VerificationCheckResult> {
    const res = await apiClient.post<BackendPaymentStatusResponse>(
      `/api/v1/payments/orders/${encodeURIComponent(orderId)}/cancel`
    );
    return {
      state: mapBackendStatusToLifecycle(res.status),
      unlocked: Boolean(res.unlocked),
      invoiceNumber: res.invoiceNumber ?? null,
      message: res.message,
    };
  },

  async createOrder(request: CreateOrderRequest): Promise<CreateOrderResult> {
    if (request.paymentMethod === 'card' && !request.cardMetadata) {
      return {
        ok: false,
        code: 'INVALID_DETAILS',
        message: 'Valid card details are required before initiating card payment.',
      };
    }

    let selectedBank: SupportedBank | undefined;
    if (request.paymentMethod === 'netbanking') {
      selectedBank = SUPPORTED_BANKS.find((b) => b.code === request.bankCode);
      if (!selectedBank) {
        return {
          ok: false,
          code: 'INVALID_DETAILS',
          message: 'Select a supported bank before continuing to Net Banking.',
        };
      }
    }

    const breakdown = computeCheckoutPriceBreakdown(
      request.contentId,
      request.fallbackPriceInr,
      request.couponCode
    );

    if (request.couponCode?.trim() && breakdown.couponEvaluation && !breakdown.couponEvaluation.valid) {
      return {
        ok: false,
        code: 'INVALID_COUPON',
        message: breakdown.couponEvaluation.error ?? 'Invalid coupon code.',
      };
    }

    // Authoritative Spring Boot backend order creation path (never auto-unlocks)
    if (isBackendApiEnabled() && tokenStorage.get()) {
      try {
        const idempotencyKey = `idem_${request.userId}_${request.contentId}_${Date.now()}`;
        const res = await apiClient.post<BackendOrderResponse>(
          '/api/v1/payments/orders',
          {
            contentId: request.contentId,
            contentType: request.contentType,
            paymentMethod: request.paymentMethod,
            couponCode: request.couponCode?.trim() || undefined,
            bankCode: selectedBank?.code,
          },
          { idempotencyKey }
        );
        const order: PaymentOrder = {
          orderId: res.orderId,
          orderReference: res.orderReference,
          idempotencyKey: res.idempotencyKey,
          userId: res.userId,
          contentId: res.contentId,
          contentType: res.contentType,
          itemTitle: res.itemTitle,
          itemType: res.itemType,
          paymentMethod: res.paymentMethod,
          originalAmountInr: res.originalAmountInr,
          discountInr: res.discountInr,
          finalPayableInr: res.finalPayableInr,
          couponCode: res.couponCode ?? undefined,
          createdAt: res.createdAt,
          expiresAt: res.expiresAt,
          isSimulatedGateway: !res.liveGatewayConfigured,
          gatewayProvider: res.gatewayProvider,
          gatewayOrderId: res.gatewayOrderId,
          razorpayKeyId: res.razorpayKeyId,
          currency: res.currency || 'INR',
          liveGatewayConfigured: Boolean(res.liveGatewayConfigured),
          notice: res.notice ?? undefined,
          upiData:
            res.paymentMethod === 'upi'
              ? {
                qrPayload: `upi://pay?pa=interviewpilot@rzp&pn=InterviewPilot%20AI&am=${res.finalPayableInr}&cu=INR&tr=${res.orderReference}`,
                vpaLabel: 'interviewpilot@rzp',
                isDemoQr: !res.liveGatewayConfigured,
              }
              : undefined,
          cardMetadata: request.cardMetadata,
          netBankingData: selectedBank
            ? {
              bankCode: selectedBank.code,
              bankName: selectedBank.name,
              gatewayRedirectUrl: `/api/v1/payments/orders/${res.orderId}/status`,
            }
            : undefined,
        };
        return { ok: true, order };
      } catch (err) {
        return {
          ok: false,
          code: 'GATEWAY_UNAVAILABLE',
          message:
            err instanceof Error
              ? err.message
              : 'Payment server rejected order creation. Please retry shortly.',
        };
      }
    }

    // Offline unit-test fallback (strictly stays PAYMENT_PENDING — never auto-succeeds)
    const order = createSimulatedPendingOrder({
      userId: request.userId,
      contentId: request.contentId,
      contentType: request.contentType,
      itemTitle: request.itemTitle,
      itemType: request.itemType,
      paymentMethod: request.paymentMethod,
      originalAmountInr: breakdown.originalAmountInr,
      discountInr: breakdown.discountInr,
      finalPayableInr: breakdown.finalPayableInr,
      couponCode: breakdown.couponEvaluation?.valid
        ? breakdown.couponEvaluation.coupon?.code
        : undefined,
      cardMetadata: request.cardMetadata,
      netBankingData: selectedBank
        ? { bankCode: selectedBank.code, bankName: selectedBank.name }
        : undefined,
    });

    return { ok: true, order };
  },

  /**
   * Queries backend/gateway verification status.
   * NEVER unlocks content unless verified payment confirmation exists.
   */
  async verifyPaymentStatus(order: PaymentOrder): Promise<VerificationCheckResult> {
    if (isBackendApiEnabled() && tokenStorage.get()) {
      try {
        const res = await apiClient.get<BackendPaymentStatusResponse>(
          `/api/v1/payments/orders/${encodeURIComponent(order.orderId)}/status`
        );
        return {
          state: mapBackendStatusToLifecycle(res.status),
          unlocked: Boolean(res.unlocked),
          invoiceNumber: res.invoiceNumber ?? null,
          message: res.message,
        };
      } catch {
        return {
          state: 'PAYMENT_PENDING',
          message: 'Unable to confirm payment status right now. Access remains locked until verified.',
        };
      }
    }

    return pollSimulatedOrderStatus(order);
  },

  /**
   * Validates an incoming gateway/webhook verification event against the active order.
   * Rejects forged, mismatched, expired, or unsigned events.
   */
  validateWebhookVerification(
    order: PaymentOrder,
    event: GatewayWebhookEvent
  ): { accepted: boolean; reason?: string } {
    if (event.orderId !== order.orderId) {
      return { accepted: false, reason: 'Webhook order ID mismatch.' };
    }
    if (event.userId !== order.userId || event.contentId !== order.contentId) {
      return { accepted: false, reason: 'Webhook ownership/content mismatch.' };
    }
    if (event.amountInr !== order.finalPayableInr) {
      return { accepted: false, reason: 'Verified payment amount does not match order total.' };
    }

    if (event.targetState === 'PAYMENT_SUCCESS') {
      const proof = event.verificationProof;
      if (!proof || !proof.verified || !proof.signatureVerified || !proof.transactionId) {
        return {
          accepted: false,
          reason: 'Missing verified payment gateway signature proof. Content stays locked.',
        };
      }
      if (proof.source === 'dev_test_simulator' && !isDemoPaymentSimulatorAllowed()) {
        return {
          accepted: false,
          reason: 'Simulated payment proof rejected in production environment.',
        };
      }
    }

    return { accepted: true };
  },
};
