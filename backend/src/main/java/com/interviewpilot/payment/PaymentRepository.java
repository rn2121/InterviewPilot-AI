package com.interviewpilot.payment;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PaymentRepository extends JpaRepository<PaymentEntity, UUID> {
    Optional<PaymentEntity> findByIdempotencyKey(String idempotencyKey);
    Optional<PaymentEntity> findByGatewayOrderId(String gatewayOrderId);
    Optional<PaymentEntity> findByGatewayPaymentId(String gatewayPaymentId);
    Optional<PaymentEntity> findByIdAndUserId(UUID id, UUID userId);
    Optional<PaymentEntity> findFirstByUserIdAndContentIdAndStatusAndExpiresAtAfterOrderByCreatedAtDesc(
            UUID userId, String contentId, PaymentStatus status, Instant now);
    Page<PaymentEntity> findByUserIdOrderByCreatedAtDesc(UUID userId, Pageable pageable);
    List<PaymentEntity> findByStatusAndExpiresAtBefore(PaymentStatus status, Instant now);
    long countByStatus(PaymentStatus status);
}
