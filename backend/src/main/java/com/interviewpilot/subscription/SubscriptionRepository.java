package com.interviewpilot.subscription;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SubscriptionRepository extends JpaRepository<SubscriptionEntity, UUID> {
    List<SubscriptionEntity> findByUserIdOrderByCreatedAtDesc(UUID userId);
    Optional<SubscriptionEntity> findFirstByUserIdAndStatusInOrderByCreatedAtDesc(UUID userId, List<String> statuses);
    Optional<SubscriptionEntity> findByGatewaySubscriptionId(String gatewaySubscriptionId);
    List<SubscriptionEntity> findByStatusInAndCurrentPeriodEndBefore(List<String> statuses, Instant cutoff);
}
