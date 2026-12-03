package com.interviewpilot.payment;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PaymentRefundRepository extends JpaRepository<PaymentRefundEntity, UUID> {
    List<PaymentRefundEntity> findByPaymentId(UUID paymentId);
    boolean existsByGatewayRefundId(String gatewayRefundId);
}
