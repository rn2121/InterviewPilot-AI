package com.interviewpilot.payment;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CouponRedemptionRepository extends JpaRepository<CouponRedemptionEntity, UUID> {
    boolean existsByPaymentId(UUID paymentId);
}
