import { COUPON_CATALOG } from '@/data/couponConfig';
import type { CouponDefinition, CouponEvaluation } from '@/types';

/**
 * Pure, deterministic coupon validation and price calculation engine.
 * Guarantees:
 * - Always calculates against the ORIGINAL order amount (no accidental stacking).
 * - Respects active flag, expiry date, minimum purchase amount, and optional maxDiscount cap.
 * - Ensures originalAmountInr - discountInr === finalAmountInr and finalAmountInr >= 0.
 */
export function evaluateCoupon(
  rawCode: string,
  originalAmountInr: number,
  now: Date = new Date(),
  catalog: CouponDefinition[] = COUPON_CATALOG
): CouponEvaluation {
  const safeOriginal = Math.max(0, Math.round(originalAmountInr));
  const normalizedCode = rawCode.trim().toUpperCase();

  if (!normalizedCode) {
    return {
      valid: false,
      error: 'Please enter a coupon code.',
      originalAmountInr: safeOriginal,
      discountInr: 0,
      finalAmountInr: safeOriginal,
    };
  }

  const coupon = catalog.find((c) => c.code.toUpperCase() === normalizedCode);
  if (!coupon) {
    return {
      valid: false,
      error: `Coupon "${normalizedCode}" is invalid. Please check the code and try again.`,
      originalAmountInr: safeOriginal,
      discountInr: 0,
      finalAmountInr: safeOriginal,
    };
  }

  if (!coupon.isActive) {
    return {
      valid: false,
      error: `Coupon "${coupon.code}" is currently inactive.`,
      originalAmountInr: safeOriginal,
      discountInr: 0,
      finalAmountInr: safeOriginal,
    };
  }

  const expiryMs = new Date(coupon.expiryDate).getTime();
  if (Number.isNaN(expiryMs) || expiryMs < now.getTime()) {
    return {
      valid: false,
      error: `Coupon "${coupon.code}" has expired.`,
      originalAmountInr: safeOriginal,
      discountInr: 0,
      finalAmountInr: safeOriginal,
    };
  }

  if (safeOriginal < coupon.minPurchaseAmount) {
    return {
      valid: false,
      error: `Coupon "${coupon.code}" requires a minimum order of ₹${coupon.minPurchaseAmount}.`,
      originalAmountInr: safeOriginal,
      discountInr: 0,
      finalAmountInr: safeOriginal,
    };
  }

  let computedDiscount = 0;
  if (coupon.discountType === 'percentage') {
    const pct = Math.max(0, Math.min(100, coupon.discountValue));
    computedDiscount = Math.round((safeOriginal * pct) / 100);
    if (coupon.maxDiscount !== undefined) {
      computedDiscount = Math.min(computedDiscount, Math.max(0, Math.round(coupon.maxDiscount)));
    }
  } else {
    computedDiscount = Math.max(0, Math.round(coupon.discountValue));
  }

  // Clamp discount so final payable amount is NEVER negative
  const discountInr = Math.min(safeOriginal, Math.max(0, computedDiscount));
  const finalAmountInr = safeOriginal - discountInr;

  return {
    valid: true,
    coupon,
    originalAmountInr: safeOriginal,
    discountInr,
    finalAmountInr,
  };
}

/**
 * Returns only currently active, non-expired coupons from the centralized catalog
 * that are eligible for the given order amount (or all active non-expired coupons if no amount passed).
 */
export function getPublicActiveCoupons(
  orderAmountInr?: number,
  now: Date = new Date(),
  catalog: CouponDefinition[] = COUPON_CATALOG
): CouponDefinition[] {
  return catalog.filter((c) => {
    if (!c.isActive) return false;
    const expiryMs = new Date(c.expiryDate).getTime();
    if (Number.isNaN(expiryMs) || expiryMs < now.getTime()) return false;
    if (orderAmountInr !== undefined && orderAmountInr < c.minPurchaseAmount) return false;
    return true;
  });
}
