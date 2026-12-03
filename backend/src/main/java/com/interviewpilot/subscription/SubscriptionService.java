package com.interviewpilot.subscription;

import com.fasterxml.jackson.core.type.TypeReference;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.entitlement.EntitlementService;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.user.UserEntity;
import com.interviewpilot.user.UserRepository;
import jakarta.transaction.Transactional;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
public class SubscriptionService {

    public record PlanView(
            String id,
            String entitlementId,
            String name,
            String badge,
            String kind,
            String billingCycle,
            Integer durationDays,
            int interviewPackCredits,
            int priceInr,
            String description,
            List<String> features,
            boolean highlighted
    ) {}

    public record CurrentSubscriptionResponse(
            boolean isProSubscriber,
            String activePlanId,
            String activePlanName,
            String status,
            Instant currentPeriodStart,
            Instant currentPeriodEnd,
            boolean cancelAtPeriodEnd,
            int interviewCredits,
            List<EntitlementService.EntitlementView> entitlements
    ) {}

    public record SubscriptionHistoryView(
            UUID id,
            UUID subscriptionId,
            String eventType,
            String previousStatus,
            String newStatus,
            String note,
            Instant createdAt
    ) {}

    public record ChangePlanRequest(String targetPlanId) {}

    private final SubscriptionPlanRepository planRepository;
    private final SubscriptionRepository subscriptionRepository;
    private final SubscriptionHistoryRepository historyRepository;
    private final EntitlementService entitlementService;
    private final UserRepository userRepository;
    private final CryptoAndJsonUtils jsonUtils;

    public SubscriptionService(
            SubscriptionPlanRepository planRepository,
            SubscriptionRepository subscriptionRepository,
            SubscriptionHistoryRepository historyRepository,
            EntitlementService entitlementService,
            UserRepository userRepository,
            CryptoAndJsonUtils jsonUtils
    ) {
        this.planRepository = planRepository;
        this.subscriptionRepository = subscriptionRepository;
        this.historyRepository = historyRepository;
        this.entitlementService = entitlementService;
        this.userRepository = userRepository;
        this.jsonUtils = jsonUtils;
    }

    @Cacheable(value = "subscriptionPlans", key = "'active'")
    public List<PlanView> listActivePlans() {
        return planRepository.findByActiveTrueOrderByPriceInrAsc().stream()
                .map(p -> new PlanView(
                        p.getId(), p.getEntitlementId(), p.getName(), p.getBadge(),
                        p.getKind(), p.getBillingCycle(), p.getDurationDays(), p.getInterviewPackCredits(),
                        p.getPriceInr(), p.getDescription(),
                        jsonUtils.fromJson(p.getFeaturesJson(), new TypeReference<>() {}, List.of()),
                        p.isHighlighted()
                ))
                .toList();
    }

    public CurrentSubscriptionResponse getCurrentSubscription(UUID userId) {
        boolean isPro = entitlementService.hasActiveProSubscription(userId);
        int credits = userRepository.findById(userId).map(UserEntity::getInterviewCredits).orElse(0);
        Optional<SubscriptionEntity> latest = subscriptionRepository
                .findFirstByUserIdAndStatusInOrderByCreatedAtDesc(userId, List.of("ACTIVE", "GRACE_PERIOD"));

        if (latest.isPresent()) {
            SubscriptionEntity sub = latest.get();
            String planName = planRepository.findById(sub.getPlanId())
                    .map(SubscriptionPlanEntity::getName)
                    .orElse(sub.getPlanId());
            return new CurrentSubscriptionResponse(
                    isPro, sub.getPlanId(), planName, sub.getStatus(),
                    sub.getCurrentPeriodStart(), sub.getCurrentPeriodEnd(), sub.isCancelAtPeriodEnd(),
                    credits, entitlementService.listUserEntitlements(userId)
            );
        }

        return new CurrentSubscriptionResponse(
                isPro, "plan-free", "Starter Free", "ACTIVE",
                null, null, false, credits, entitlementService.listUserEntitlements(userId)
        );
    }

    public List<SubscriptionHistoryView> listHistory(UUID userId) {
        return historyRepository.findByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(h -> new SubscriptionHistoryView(
                        h.getId(), h.getSubscriptionId(), h.getEventType(),
                        h.getPreviousStatus(), h.getNewStatus(), h.getNote(), h.getCreatedAt()
                ))
                .toList();
    }

    @Transactional
    public CurrentSubscriptionResponse cancelSubscription(UUID userId, boolean immediate) {
        SubscriptionEntity sub = subscriptionRepository
                .findFirstByUserIdAndStatusInOrderByCreatedAtDesc(userId, List.of("ACTIVE", "GRACE_PERIOD"))
                .orElseThrow(() -> ApiException.badRequest("No active paid subscription to cancel"));

        String prev = sub.getStatus();
        Instant now = Instant.now();
        if (immediate) {
            sub.setStatus("CANCELLED");
            sub.setCancelledAt(now);
            sub.setGracePeriodEnd(null);
            entitlementService.revokeEntitlement(userId, "pro-monthly", "User requested immediate cancellation", userId);
            entitlementService.revokeEntitlement(userId, "pro-annual", "User requested immediate cancellation", userId);
        } else {
            sub.setCancelAtPeriodEnd(true);
            sub.setCancelledAt(now);
        }
        subscriptionRepository.save(sub);
        recordHistory(sub, immediate ? "CANCELLED_IMMEDIATELY" : "CANCEL_AT_PERIOD_END", prev, sub.getStatus(), "Cancelled by user");
        return getCurrentSubscription(userId);
    }

    @Transactional
    public Map<String, Object> requestPlanChange(UUID userId, String targetPlanId) {
        if (targetPlanId == null || targetPlanId.isBlank()) {
            throw ApiException.badRequest("targetPlanId is required");
        }
        SubscriptionPlanEntity targetPlan = planRepository.findById(targetPlanId.trim())
                .filter(SubscriptionPlanEntity::isActive)
                .orElseThrow(() -> ApiException.notFound("Target subscription plan not found: " + targetPlanId));

        if ("plan-free".equals(targetPlan.getId())) {
            CurrentSubscriptionResponse updated = cancelSubscription(userId, false);
            return Map.of(
                    "action", "SCHEDULED_DOWNGRADE_TO_FREE",
                    "requiresCheckout", false,
                    "subscription", updated
            );
        }

        Optional<SubscriptionEntity> active = subscriptionRepository
                .findFirstByUserIdAndStatusInOrderByCreatedAtDesc(userId, List.of("ACTIVE", "GRACE_PERIOD"));
        if (active.isPresent() && active.get().getPlanId().equals(targetPlan.getId())) {
            throw ApiException.conflict("You are already subscribed to " + targetPlan.getName());
        }

        // Paid upgrades/switches MUST go through verified Razorpay payment checkout — never free-upgraded!
        return Map.of(
                "action", active.isPresent() ? "UPGRADE_REQUIRES_CHECKOUT" : "NEW_SUBSCRIPTION_REQUIRES_CHECKOUT",
                "requiresCheckout", true,
                "targetPlanId", targetPlan.getId(),
                "entitlementId", targetPlan.getEntitlementId(),
                "priceInr", targetPlan.getPriceInr()
        );
    }

    /**
     * Authoritative expiry scheduler: transitions subscriptions whose billing & grace windows
     * have elapsed to `EXPIRED` and revokes Pro entitlements so expired users lose paid access.
     */
    @Scheduled(fixedDelay = 300_000)
    @Transactional
    public int expireEndedSubscriptions() {
        Instant now = Instant.now();
        List<SubscriptionEntity> candidates = subscriptionRepository
                .findByStatusInAndCurrentPeriodEndBefore(List.of("ACTIVE", "GRACE_PERIOD"), now);
        int expiredCount = 0;
        for (SubscriptionEntity sub : candidates) {
            boolean stillInGrace = !sub.isCancelAtPeriodEnd()
                    && "GRACE_PERIOD".equals(sub.getStatus())
                    && sub.getGracePeriodEnd() != null
                    && now.isBefore(sub.getGracePeriodEnd());
            if (stillInGrace) {
                continue;
            }
            String prev = sub.getStatus();
            sub.setStatus("EXPIRED");
            subscriptionRepository.save(sub);
            entitlementService.revokeEntitlement(sub.getUserId(), "pro-monthly", "Subscription period expired", null);
            entitlementService.revokeEntitlement(sub.getUserId(), "pro-annual", "Subscription period expired", null);
            recordHistory(sub, "EXPIRED", prev, "EXPIRED",
                    sub.isCancelAtPeriodEnd() ? "Ended at scheduled period end" : "Billing period elapsed without renewal");
            expiredCount++;
        }
        return expiredCount;
    }

    /**
     * Processes verified Razorpay recurring subscription webhooks (`subscription.charged`,
     * `subscription.activated`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`,
     * `invoice.payment_failed`). Called ONLY after HMAC signature verification and event-ID deduplication.
     */
    @Transactional
    public String handleRecurringWebhook(
            String eventType,
            String gatewaySubscriptionId,
            UUID userIdHint,
            String planIdHint,
            Instant periodStart,
            Instant periodEnd
    ) {
        Instant now = Instant.now();
        Optional<SubscriptionEntity> found = (gatewaySubscriptionId != null && !gatewaySubscriptionId.isBlank())
                ? subscriptionRepository.findByGatewaySubscriptionId(gatewaySubscriptionId)
                : Optional.empty();
        if (found.isEmpty() && userIdHint != null) {
            found = subscriptionRepository.findFirstByUserIdAndStatusInOrderByCreatedAtDesc(
                    userIdHint, List.of("ACTIVE", "GRACE_PERIOD", "PENDING")
            );
        }

        if ("subscription.charged".equals(eventType) || "subscription.activated".equals(eventType)) {
            SubscriptionEntity sub = found.orElseGet(() -> {
                if (userIdHint == null) return null;
                SubscriptionEntity s = new SubscriptionEntity();
                s.setId(UUID.randomUUID());
                s.setUserId(userIdHint);
                s.setPlanId(resolveValidPlanId(planIdHint));
                return s;
            });
            if (sub == null) return "UNMATCHED_SUBSCRIPTION";

            String prev = sub.getStatus();
            if (gatewaySubscriptionId != null && !gatewaySubscriptionId.isBlank()) {
                sub.setGatewaySubscriptionId(gatewaySubscriptionId);
            }
            String planId = sub.getPlanId() != null ? sub.getPlanId() : resolveValidPlanId(planIdHint);
            sub.setPlanId(planId);
            int days = "plan-pro-annual".equals(planId) ? 365 : 30;
            Instant start = periodStart != null ? periodStart : now;
            Instant end = periodEnd != null ? periodEnd : start.plus(days, ChronoUnit.DAYS);

            sub.setStatus("ACTIVE");
            sub.setCurrentPeriodStart(start);
            sub.setCurrentPeriodEnd(end);
            sub.setGracePeriodEnd(end.plus(3, ChronoUnit.DAYS));
            sub.setCancelAtPeriodEnd(false);
            sub.setCancelledAt(null);
            subscriptionRepository.save(sub);

            entitlementService.grantOrRenewProEntitlement(sub.getUserId(), planId, end, "Razorpay webhook " + eventType);
            recordHistory(sub, "RENEWED_WEBHOOK", prev, "ACTIVE", "Processed " + eventType);
            return "ACTIVE";
        }

        if (found.isEmpty()) {
            return "UNMATCHED_SUBSCRIPTION";
        }
        SubscriptionEntity sub = found.get();
        String prev = sub.getStatus();

        if ("subscription.halted".equals(eventType) || "invoice.payment_failed".equals(eventType)) {
            sub.setStatus("GRACE_PERIOD");
            sub.setGracePeriodEnd(now.plus(3, ChronoUnit.DAYS));
            subscriptionRepository.save(sub);
            recordHistory(sub, "RENEWAL_FAILED_GRACE", prev, "GRACE_PERIOD", "Failed renewal via " + eventType + "; 3-day grace window started");
            return "GRACE_PERIOD";
        }

        if ("subscription.cancelled".equals(eventType) || "subscription.completed".equals(eventType)) {
            String nextStatus = "subscription.completed".equals(eventType) ? "EXPIRED" : "CANCELLED";
            sub.setStatus(nextStatus);
            sub.setCancelledAt(now);
            sub.setGracePeriodEnd(null);
            subscriptionRepository.save(sub);
            entitlementService.revokeEntitlement(sub.getUserId(), "pro-monthly", "Razorpay webhook " + eventType, null);
            entitlementService.revokeEntitlement(sub.getUserId(), "pro-annual", "Razorpay webhook " + eventType, null);
            recordHistory(sub, "WEBHOOK_" + nextStatus, prev, nextStatus, "Processed " + eventType);
            return nextStatus;
        }

        return sub.getStatus();
    }

    private String resolveValidPlanId(String hint) {
        if ("plan-pro-annual".equals(hint) || "pro-annual".equals(hint)) {
            return "plan-pro-annual";
        }
        return "plan-pro-monthly";
    }

    private void recordHistory(SubscriptionEntity sub, String eventType, String prev, String next, String note) {
        SubscriptionHistoryEntity h = new SubscriptionHistoryEntity();
        h.setId(UUID.randomUUID());
        h.setSubscriptionId(sub.getId());
        h.setUserId(sub.getUserId());
        h.setEventType(eventType);
        h.setPreviousStatus(prev);
        h.setNewStatus(next);
        h.setNote(note);
        historyRepository.save(h);
    }
}
