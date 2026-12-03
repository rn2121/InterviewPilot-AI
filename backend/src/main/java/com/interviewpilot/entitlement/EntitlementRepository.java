package com.interviewpilot.entitlement;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface EntitlementRepository extends JpaRepository<EntitlementEntity, UUID> {
    List<EntitlementEntity> findByUserIdOrderByGrantedAtDesc(UUID userId);
    List<EntitlementEntity> findByUserIdAndContentIdOrderByGrantedAtDesc(UUID userId, String contentId);
    Optional<EntitlementEntity> findByUserIdAndContentIdAndSourcePaymentId(UUID userId, String contentId, UUID sourcePaymentId);
    List<EntitlementEntity> findBySourcePaymentId(UUID sourcePaymentId);
}
