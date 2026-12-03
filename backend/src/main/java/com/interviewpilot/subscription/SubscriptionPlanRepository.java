package com.interviewpilot.subscription;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface SubscriptionPlanRepository extends JpaRepository<SubscriptionPlanEntity, String> {
    List<SubscriptionPlanEntity> findByActiveTrueOrderByPriceInrAsc();
    Optional<SubscriptionPlanEntity> findByEntitlementId(String entitlementId);
}
