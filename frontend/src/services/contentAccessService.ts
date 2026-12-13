import { getAptitudeTestById } from '@/data/aptitudeData';
import { CORE_SUBJECTS } from '@/data/coreSubjectsData';
import { SUBSCRIPTION_PLANS } from '@/data/pricingData';
import type {
  ContentAccessDescriptor,
  ContentAccessStatus,
  ContentType,
  CouponEvaluation,
  PaymentRecord,
  UserEntitlementRecord,
} from '@/types';
import { evaluateCoupon } from '@/utils/couponEngine';

/**
 * Centralized Paid-Content Access Control & Entitlement Service.
 *
 * Production Backend Architecture Note:
 * This frontend milestone uses a clearly labeled simulated checkout adapter for
 * demonstration. In production, NEVER trust frontend booleans (`isPaid`, `isUnlocked`)
 * or client-calculated prices as proof of payment:
 *   1. Validate item prices and coupons server-side before creating gateway orders.
 *   2. Verify payment completion via signed payment gateway webhooks (Razorpay/Stripe).
 *   3. Create user-scoped entitlements server-side using idempotency keys.
 *   4. Enforce server-side authorization before returning protected questions/answers.
 */

export interface EntitlementContext {
  userId: string;
  entitlements: UserEntitlementRecord[];
  isProSubscriber: boolean;
  interviewCredits: number;
  /** Legacy migration fallback for earlier local state */
  legacyUnlockedItemIds?: string[];
}

export interface PurchaseInitiationRequest {
  userId: string;
  content: ContentAccessDescriptor;
  itemTitle: string;
  itemType: PaymentRecord['itemType'];
  paymentMethod: 'upi' | 'card' | 'netbanking';
  couponCode?: string;
  /**
   * Frontend simulation control only — allows verifying failed payment behavior
   * without unlocking entitlements. Ignored by real backend payment adapters.
   */
  simulateOutcome?: 'success' | 'failure';
}

export interface PurchasePriceBreakdown {
  originalAmountInr: number;
  discountInr: number;
  finalPayableInr: number;
  couponEvaluation: CouponEvaluation | null;
}

export type PurchaseInitiationResult =
  | {
      ok: true;
      payment: PaymentRecord;
      entitlement: UserEntitlementRecord;
      isSimulated: boolean;
    }
  | {
      ok: false;
      code:
        | 'ALREADY_OWNED'
        | 'INVALID_COUPON'
        | 'PAYMENT_FAILED'
        | 'INVALID_PRICE'
        | 'UNAUTHENTICATED';
      message: string;
      failedPayment?: PaymentRecord;
      failedEntitlement?: UserEntitlementRecord;
    };

export interface IPaymentGatewayAdapter {
  readonly isSimulated: boolean;
  processPayment(params: {
    orderId: string;
    userId: string;
    contentId: string;
    amountInr: number;
    paymentMethod: 'upi' | 'card' | 'netbanking';
    simulateOutcome?: 'success' | 'failure';
  }): Promise<{
    verified: boolean;
    transactionId?: string;
    failureReason?: string;
  }>;
}

/**
 * Strict gateway guard: never approves payments automatically on a timer.
 * All checkout flows must go through `paymentService` + `usePaymentStore` and
 * receive an explicit verified gateway callback before granting entitlements.
 */
class VerificationRequiredPaymentAdapter implements IPaymentGatewayAdapter {
  readonly isSimulated = true;

  async processPayment() {
    return {
      verified: false,
      failureReason:
        'Direct unverified payment bypass is disabled. Use the centralized payment verification flow.',
    };
  }
}

let activePaymentGateway: IPaymentGatewayAdapter = new VerificationRequiredPaymentAdapter();

export function setPaymentGatewayAdapter(adapter: IPaymentGatewayAdapter): void {
  activePaymentGateway = adapter;
}

export function getPaymentGatewayAdapter(): IPaymentGatewayAdapter {
  return activePaymentGateway;
}

/**
 * Resolves the authoritative configured price for a content item from central
 * catalog definitions (never trusts arbitrary negative or tampered client values).
 */
export function getContentPrice(contentId: string, fallbackPriceInr?: number): number {
  const aptTest = getAptitudeTestById(contentId);
  if (aptTest) {
    return aptTest.isFree ? 0 : Math.max(0, Math.round(aptTest.priceInr));
  }

  for (const subject of CORE_SUBJECTS) {
    const coreMock = subject.mockTests.find((m) => m.id === contentId);
    if (coreMock) {
      return coreMock.isFree ? 0 : Math.max(0, Math.round(coreMock.priceInr));
    }
  }

  const plan = SUBSCRIPTION_PLANS.find(
    (p) => p.entitlementId === contentId || p.id === contentId
  );
  if (plan) {
    return Math.max(0, Math.round(plan.priceInr));
  }

  return Math.max(0, Math.round(fallbackPriceInr ?? 0));
}

export function mapItemTypeToContentType(itemType: PaymentRecord['itemType']): ContentType {
  switch (itemType) {
    case 'Aptitude Test':
      return 'aptitude_test';
    case 'Core Subject Mock':
      return 'core_subject_mock';
    case 'Learning Lesson':
      return 'learning_lesson';
    case 'DSA Problem':
      return 'dsa_problem';
    case 'System Design':
      return 'system_design_hld';
    case 'Interview Pack':
      return 'interview_pack';
    case 'Test Bundle':
      return 'test_bundle';
    case 'Subscription':
      return 'subscription';
    default:
      return 'aptitude_test';
  }
}

export function mapContentTypeToItemType(contentType: ContentType): PaymentRecord['itemType'] {
  switch (contentType) {
    case 'aptitude_test':
      return 'Aptitude Test';
    case 'core_subject_mock':
      return 'Core Subject Mock';
    case 'learning_lesson':
      return 'Learning Lesson';
    case 'dsa_problem':
      return 'DSA Problem';
    case 'system_design_lld':
    case 'system_design_hld':
      return 'System Design';
    case 'mock_interview_session':
    case 'interview_pack':
      return 'Interview Pack';
    case 'test_bundle':
      return 'Test Bundle';
    case 'subscription':
      return 'Subscription';
  }
}

export function buildContentDescriptorForAssessment(item: {
  id: string;
  title?: string;
  isFree: boolean;
  priceInr: number;
}): ContentAccessDescriptor {
  const isCore = item.id.startsWith('core-');
  return {
    contentId: item.id,
    contentType: isCore ? 'core_subject_mock' : 'aptitude_test',
    title: item.title,
    isFree: item.isFree,
    priceInr: getContentPrice(item.id, item.priceInr),
  };
}

/**
 * Returns the latest entitlement record for a specific user + contentId.
 */
export function findLatestUserEntitlement(
  entitlements: UserEntitlementRecord[],
  userId: string,
  contentId: string
): UserEntitlementRecord | null {
  for (const record of entitlements) {
    if (record.userId === userId && record.contentId === contentId) {
      return record;
    }
  }
  return null;
}

/**
 * Computes structured access status for ANY content item across the platform.
 * Uses only structured content metadata and verified user entitlement records —
 * never inspects display strings like "PAID".
 */
export function getContentAccessStatus(
  content: ContentAccessDescriptor,
  context: EntitlementContext
): ContentAccessStatus {
  if (content.isFree) {
    return 'free';
  }

  // AI Mock Interview session access relies on Pro subscription or available credits
  if (content.contentType === 'mock_interview_session') {
    if (context.isProSubscriber || context.interviewCredits > 0) {
      return 'purchased_unlocked';
    }
    const packRecord = findLatestUserEntitlement(
      context.entitlements,
      context.userId,
      'interview-pack-5'
    );
    if (packRecord?.purchaseStatus === 'pending') return 'payment_pending';
    if (packRecord?.purchaseStatus === 'failed') return 'payment_failed';
    return 'paid_locked';
  }

  const isNotExpired = (rec: UserEntitlementRecord | undefined): boolean => {
    if (!rec) return false;
    if (!rec.expiresAt) return true;
    const expMs = Date.parse(rec.expiresAt);
    return Number.isNaN(expMs) || Date.now() < expMs;
  };

  // Direct user-scoped active entitlement for this exact contentId wins immediately
  const direct = findLatestUserEntitlement(
    context.entitlements,
    context.userId,
    content.contentId
  );

  if (
    direct &&
    direct.purchaseStatus === 'completed' &&
    direct.accessStatus === 'purchased_unlocked' &&
    isNotExpired(direct)
  ) {
    return 'purchased_unlocked';
  }

  // Check active Pro subscription entitlement (Monthly OR Annual) owned by this user
  const proIds = ['pro-monthly', 'pro-annual', 'plan-pro-monthly', 'plan-pro-annual'];
  const hasActiveProRecord = proIds.some((pid) => {
    const rec = findLatestUserEntitlement(context.entitlements, context.userId, pid);
    return (
      rec?.purchaseStatus === 'completed' &&
      rec.accessStatus === 'purchased_unlocked' &&
      isNotExpired(rec)
    );
  });
  const hasActivePro = hasActiveProRecord || context.isProSubscriber;

  if (hasActivePro && content.contentType !== 'interview_pack') {
    return 'purchased_unlocked';
  }

  // Check Complete Aptitude Test Pass bundle for aptitude tests
  if (content.contentType === 'aptitude_test') {
    const bundleRecord = findLatestUserEntitlement(
      context.entitlements,
      context.userId,
      'aptitude-all-pass'
    );
    const hasAptitudePass =
      (bundleRecord?.purchaseStatus === 'completed' &&
        bundleRecord.accessStatus === 'purchased_unlocked' &&
        isNotExpired(bundleRecord)) ||
      Boolean(context.legacyUnlockedItemIds?.includes('aptitude-all-pass'));
    if (hasAptitudePass) {
      return 'purchased_unlocked';
    }
  }

  // Surface non-active direct status only when no broader pass/subscription grants access
  if (direct) {
    if (direct.purchaseStatus === 'refunded' || direct.purchaseStatus === 'revoked') {
      return 'revoked';
    }
    if (direct.purchaseStatus === 'pending') {
      return 'payment_pending';
    }
    if (direct.purchaseStatus === 'failed') {
      return 'payment_failed';
    }
  }

  // Legacy migration fallback for earlier local state (only if no revoked record exists)
  if (context.legacyUnlockedItemIds?.includes(content.contentId)) {
    return 'purchased_unlocked';
  }

  return 'paid_locked';
}

/**
 * Boolean access helper derived strictly from `getContentAccessStatus`.
 */
export function canAccessContent(
  content: ContentAccessDescriptor,
  context: EntitlementContext
): boolean {
  const status = getContentAccessStatus(content, context);
  return status === 'free' || status === 'purchased_unlocked';
}

/**
 * Pure price + coupon calculation helper (non-stacking, non-negative guaranteed).
 */
export function computeCheckoutPriceBreakdown(
  contentId: string,
  fallbackPriceInr: number,
  couponCode?: string
): PurchasePriceBreakdown {
  const originalAmountInr = getContentPrice(contentId, fallbackPriceInr);
  if (!couponCode || !couponCode.trim()) {
    return {
      originalAmountInr,
      discountInr: 0,
      finalPayableInr: originalAmountInr,
      couponEvaluation: null,
    };
  }

  const evaluation = evaluateCoupon(couponCode, originalAmountInr);
  return {
    originalAmountInr,
    discountInr: evaluation.valid ? evaluation.discountInr : 0,
    finalPayableInr: Math.max(0, evaluation.finalAmountInr),
    couponEvaluation: evaluation,
  };
}

/**
 * Executes the full checkout lifecycle through the configured payment gateway adapter:
 * - Blocks duplicate purchases of already-owned non-consumable items
 * - Verifies authoritative catalog price & coupon rules
 * - Processes payment via gateway adapter
 * - Only emits an active `purchased_unlocked` entitlement when payment succeeds
 * - Records `payment_failed` (never unlocked) when payment fails
 */
export async function initiateContentPurchase(
  request: PurchaseInitiationRequest,
  context: EntitlementContext
): Promise<PurchaseInitiationResult> {
  if (!request.userId) {
    return {
      ok: false,
      code: 'UNAUTHENTICATED',
      message: 'Please sign in before purchasing paid content.',
    };
  }

  // Prevent duplicate purchases for already-owned non-consumable content
  const isConsumablePack = request.content.contentType === 'interview_pack';
  if (!isConsumablePack && canAccessContent(request.content, context)) {
    return {
      ok: false,
      code: 'ALREADY_OWNED',
      message: 'You already have active access to this content — no duplicate payment needed.',
    };
  }

  const breakdown = computeCheckoutPriceBreakdown(
    request.content.contentId,
    request.content.priceInr,
    request.couponCode
  );

  if (request.couponCode?.trim() && breakdown.couponEvaluation && !breakdown.couponEvaluation.valid) {
    return {
      ok: false,
      code: 'INVALID_COUPON',
      message: breakdown.couponEvaluation.error ?? 'Applied coupon code is invalid.',
    };
  }

  const nowIso = new Date().toISOString();
  const purchaseId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const invoiceNumber = `INV-IP-2026-${Math.floor(1000 + Math.random() * 9000)}`;

  const gateway = getPaymentGatewayAdapter();
  const gatewayResult = await gateway.processPayment({
    orderId: purchaseId,
    userId: request.userId,
    contentId: request.content.contentId,
    amountInr: breakdown.finalPayableInr,
    paymentMethod: request.paymentMethod,
    simulateOutcome: request.simulateOutcome,
  });

  if (!gatewayResult.verified) {
    const failureReason =
      gatewayResult.failureReason ?? 'Payment could not be verified. Access remains locked.';

    const failedPayment: PaymentRecord = {
      id: purchaseId,
      userId: request.userId,
      itemId: request.content.contentId,
      itemTitle: request.itemTitle,
      itemType: request.itemType,
      originalAmountInr: breakdown.originalAmountInr,
      discountInr: breakdown.discountInr,
      couponCode: breakdown.couponEvaluation?.valid
        ? breakdown.couponEvaluation.coupon?.code
        : undefined,
      amountInr: breakdown.finalPayableInr,
      status: 'Failed',
      paidAt: nowIso,
      invoiceNumber,
      isSimulated: gateway.isSimulated,
      failureReason,
    };

    const failedEntitlement: UserEntitlementRecord = {
      id: `ent_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: request.userId,
      contentId: request.content.contentId,
      contentType: request.content.contentType,
      purchaseId,
      purchaseStatus: 'failed',
      purchasedAt: nowIso,
      accessStatus: 'payment_failed',
      isSimulated: gateway.isSimulated,
      failureReason,
    };

    return {
      ok: false,
      code: 'PAYMENT_FAILED',
      message: failureReason,
      failedPayment,
      failedEntitlement,
    };
  }

  const payment: PaymentRecord = {
    id: purchaseId,
    userId: request.userId,
    itemId: request.content.contentId,
    itemTitle: request.itemTitle,
    itemType: request.itemType,
    originalAmountInr: breakdown.originalAmountInr,
    discountInr: breakdown.discountInr,
    couponCode: breakdown.couponEvaluation?.valid
      ? breakdown.couponEvaluation.coupon?.code
      : undefined,
    amountInr: breakdown.finalPayableInr,
    status: 'Completed',
    paidAt: nowIso,
    invoiceNumber,
    isSimulated: gateway.isSimulated,
  };

  const entitlement: UserEntitlementRecord = {
    id: `ent_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    userId: request.userId,
    contentId: request.content.contentId,
    contentType: request.content.contentType,
    purchaseId,
    purchaseStatus: 'completed',
    purchasedAt: nowIso,
    accessStatus: 'purchased_unlocked',
    isSimulated: gateway.isSimulated,
  };

  return {
    ok: true,
    payment,
    entitlement,
    isSimulated: gateway.isSimulated,
  };
}

/**
 * Backend-ready entitlement refresh contract.
 * Currently normalizes local user-scoped entitlements; swap with
 * `GET /api/v1/entitlements` when connecting a production billing backend.
 */
export async function refreshUserEntitlements(
  userId: string,
  currentEntitlements: UserEntitlementRecord[]
): Promise<UserEntitlementRecord[]> {
  return currentEntitlements.filter((ent) => ent.userId === userId);
}
