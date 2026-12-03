package com.interviewpilot.payment;

import java.time.Instant;
import org.springframework.stereotype.Service;

@Service
public class CouponService {

    public record CouponValidationResult(
            boolean valid,
            String code,
            String description,
            String error,
            int originalAmountInr,
            int discountInr,
            int finalAmountInr
    ) {}

    private final CouponRepository couponRepository;

    public CouponService(CouponRepository couponRepository) {
        this.couponRepository = couponRepository;
    }

    public CouponValidationResult evaluate(String rawCode, int originalAmountInr) {
        int safeOriginal = Math.max(0, originalAmountInr);
        if (rawCode == null || rawCode.isBlank()) {
            return new CouponValidationResult(false, null, null, "Enter a coupon code", safeOriginal, 0, safeOriginal);
        }

        String code = rawCode.trim().toUpperCase();
        CouponEntity coupon = couponRepository.findByCodeIgnoreCase(code).orElse(null);
        if (coupon == null) {
            return new CouponValidationResult(false, code, null, "Coupon code not found", safeOriginal, 0, safeOriginal);
        }
        if (!coupon.isActive()) {
            return new CouponValidationResult(false, coupon.getCode(), coupon.getDescription(), "This coupon is currently inactive", safeOriginal, 0, safeOriginal);
        }
        if (Instant.now().isAfter(coupon.getExpiresAt())) {
            return new CouponValidationResult(false, coupon.getCode(), coupon.getDescription(), "This coupon has expired", safeOriginal, 0, safeOriginal);
        }
        if (coupon.getMaxRedemptions() != null && coupon.getCurrentRedemptions() >= coupon.getMaxRedemptions()) {
            return new CouponValidationResult(false, coupon.getCode(), coupon.getDescription(), "Coupon redemption limit reached", safeOriginal, 0, safeOriginal);
        }
        if (safeOriginal < coupon.getMinPurchaseAmount()) {
            return new CouponValidationResult(
                    false, coupon.getCode(), coupon.getDescription(),
                    "Minimum order value Rs." + coupon.getMinPurchaseAmount() + " required for " + coupon.getCode(),
                    safeOriginal, 0, safeOriginal
            );
        }

        int discount;
        if ("PERCENTAGE".equalsIgnoreCase(coupon.getDiscountType())) {
            discount = (int) Math.round((safeOriginal * coupon.getDiscountValue()) / 100.0);
            if (coupon.getMaxDiscount() != null) {
                discount = Math.min(discount, coupon.getMaxDiscount());
            }
        } else {
            discount = coupon.getDiscountValue();
        }
        discount = Math.min(discount, safeOriginal);
        int finalAmount = Math.max(0, safeOriginal - discount);

        return new CouponValidationResult(
                true, coupon.getCode(), coupon.getDescription(), null,
                safeOriginal, discount, finalAmount
        );
    }
}
