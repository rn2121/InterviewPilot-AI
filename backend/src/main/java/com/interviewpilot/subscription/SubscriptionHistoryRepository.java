package com.interviewpilot.subscription;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SubscriptionHistoryRepository extends JpaRepository<SubscriptionHistoryEntity, UUID> {
    List<SubscriptionHistoryEntity> findByUserIdOrderByCreatedAtDesc(UUID userId);
}
