package com.interviewpilot.entitlement;

import com.interviewpilot.common.ErrorCode;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.payment.PaymentEntity;
import com.interviewpilot.subscription.SubscriptionEntity;
import com.interviewpilot.subscription.SubscriptionHistoryEntity;
import com.interviewpilot.subscription.SubscriptionHistoryRepository;
import com.interviewpilot.subscription.SubscriptionPlanEntity;
import com.interviewpilot.subscription.SubscriptionPlanRepository;
import com.interviewpilot.subscription.SubscriptionRepository;
import com.interviewpilot.user.UserEntity;
import com.interviewpilot.user.UserRepository;
import jakarta.transaction.Transactional;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Centralized Paid-Content Entitlement & Authorization Engine.
 *
 * Security Invariant:
 * Backend database records (`entitlements`, `subscriptions`, `users.interview_credits`)
 * are the SOLE source of truth. Never trusts client flags such as `isPaid` or `isUnlocked`.
 */
@Service
public class EntitlementService {

    public record AccessCheckResult(
            boolean allowed,
            String accessStatus, // FREE | PURCHASED_UNLOCKED | PAID_LOCKED | PAYMENT_PENDING | PAYMENT_FAILED | REVOKED | SUBSCRIPTION_EXPIRED
            String contentId,
            String contentType,
            String reason
    ) {}

    public record EntitlementView(
            UUID id,
            UUID userId,
            String contentId,
            String contentType,
            UUID sourcePaymentId,
            String status,
            Instant grantedAt,
            Instant expiresAt,
            Instant revokedAt
    ) {}

    private final EntitlementRepository entitlementRepository;
    private final EntitlementHistoryRepository historyRepository;
    private final SubscriptionRepository subscriptionRepository;
    private final SubscriptionHistoryRepository subscriptionHistoryRepository;
    private final SubscriptionPlanRepository planRepository;
    private final UserRepository userRepository;

    public EntitlementService(
            EntitlementRepository entitlementRepository,
            EntitlementHistoryRepository historyRepository,
            SubscriptionRepository subscriptionRepository,
            SubscriptionHistoryRepository subscriptionHistoryRepository,
            SubscriptionPlanRepository planRepository,
            UserRepository userRepository
    ) {
        this.entitlementRepository = entitlementRepository;
        this.historyRepository = historyRepository;
        this.subscriptionRepository = subscriptionRepository;
        this.subscriptionHistoryRepository = subscriptionHistoryRepository;
        this.planRepository = planRepository;
        this.userRepository = userRepository;
    }

    public boolean hasActiveProSubscription(UUID userId) {
        Instant now = Instant.now();
        Optional<SubscriptionEntity> activeSub = subscriptionRepository
                .findFirstByUserIdAndStatusInOrderByCreatedAtDesc(userId, List.of("ACTIVE", "GRACE_PERIOD"));
        if (activeSub.isPresent()) {
            SubscriptionEntity sub = activeSub.get();
            if ("plan-pro-monthly".equals(sub.getPlanId()) || "plan-pro-annual".equals(sub.getPlanId())) {
                if (sub.getCurrentPeriodEnd() == null || now.isBefore(sub.getCurrentPeriodEnd())) {
                    return true;
                }
                if (sub.getGracePeriodEnd() != null && now.isBefore(sub.getGracePeriodEnd())) {
                    return true;
                }
            }
        }
        return isContentDirectlyActive(userId, "pro-monthly", now)
                || isContentDirectlyActive(userId, "pro-annual", now);
    }

    public AccessCheckResult checkAccess(UUID userId, String contentId, String contentType, boolean isFree) {
        if (isFree) {
            return new AccessCheckResult(true, "FREE", contentId, contentType, "Free content");
        }

        Instant now = Instant.now();
        String normType = contentType != null ? contentType.toLowerCase() : "aptitude_test";

        // 1. AI Mock Interview Session access: Pro subscription OR available interview credits
        if ("mock_interview_session".equals(normType)) {
            if (hasActiveProSubscription(userId)) {
                return new AccessCheckResult(true, "PURCHASED_UNLOCKED", contentId, normType, "Active InterviewPilot Pro subscription");
            }
            int credits = userRepository.findById(userId).map(UserEntity::getInterviewCredits).orElse(0);
            if (credits > 0) {
                return new AccessCheckResult(true, "PURCHASED_UNLOCKED", contentId, normType, "Available interview credits: " + credits);
            }
            return new AccessCheckResult(false, "PAID_LOCKED", contentId, normType, "No remaining AI Mock Interview credits");
        }

        // 2. Check direct user-scoped entitlement for exact contentId (active direct entitlement wins immediately)
        List<EntitlementEntity> directRecords = entitlementRepository.findByUserIdAndContentIdOrderByGrantedAtDesc(userId, contentId);
        String directFailureStatus = null;
        String directFailureReason = null;
        if (!directRecords.isEmpty()) {
            EntitlementEntity latest = directRecords.getFirst();
            if ("ACTIVE".equals(latest.getStatus())) {
                if (latest.getExpiresAt() == null || now.isBefore(latest.getExpiresAt())) {
                    return new AccessCheckResult(true, "PURCHASED_UNLOCKED", contentId, normType, "Direct entitlement active");
                }
                directFailureStatus = "SUBSCRIPTION_EXPIRED";
                directFailureReason = "Entitlement has expired";
            } else if ("REVOKED".equals(latest.getStatus())) {
                directFailureStatus = "REVOKED";
                directFailureReason = "Entitlement was revoked";
            }
        }

        // 3. Active Pro subscription unlocks all non-pack paid modules (even if an older individual purchase was revoked)
        if (!"interview_pack".equals(normType) && hasActiveProSubscription(userId)) {
            return new AccessCheckResult(true, "PURCHASED_UNLOCKED", contentId, normType, "Included in InterviewPilot Pro");
        }

        // 4. Complete Aptitude Test Pass unlocks all paid aptitude tests
        if ("aptitude_test".equals(normType) && isContentDirectlyActive(userId, "aptitude-all-pass", now)) {
            return new AccessCheckResult(true, "PURCHASED_UNLOCKED", contentId, normType, "Included in Complete Aptitude Test Pass");
        }

        if (directFailureStatus != null) {
            return new AccessCheckResult(false, directFailureStatus, contentId, normType, directFailureReason);
        }

        return new AccessCheckResult(false, "PAID_LOCKED", contentId, normType, "Payment required to unlock this content");
    }

    public void requireAccess(UUID userId, String contentId, String contentType, boolean isFree) {
        AccessCheckResult check = checkAccess(userId, contentId, contentType, isFree);
        if (!check.allowed()) {
            if ("SUBSCRIPTION_EXPIRED".equals(check.accessStatus())) {
                throw new ApiException(
                        org.springframework.http.HttpStatus.PAYMENT_REQUIRED,
                        ErrorCode.SUBSCRIPTION_EXPIRED,
                        "Your subscription or pass has expired. Renew to regain access."
                );
            }
            throw ApiException.paymentRequired(check.reason());
        }
    }

    /**
     * Grants entitlements strictly from a verified PAYMENT_SUCCESS record.
     * Enforces idempotency via `(user_id, content_id, source_payment_id)` so duplicate
     * callbacks or webhooks NEVER grant duplicate credits or duplicate entitlements.
     */
    @Transactional
    public EntitlementEntity grantFromVerifiedPayment(PaymentEntity payment) {
        Optional<EntitlementEntity> existing = entitlementRepository
                .findByUserIdAndContentIdAndSourcePaymentId(payment.getUserId(), payment.getContentId(), payment.getId());
        if (existing.isPresent()) {
            return existing.get();
        }

        Instant now = Instant.now();
        Instant expiresAt = null;
        SubscriptionPlanEntity matchedPlan = planRepository.findByEntitlementId(payment.getContentId())
                .or(() -> planRepository.findById(payment.getContentId()))
                .orElse(null);

        if (matchedPlan != null && matchedPlan.getDurationDays() != null) {
            expiresAt = now.plus(matchedPlan.getDurationDays(), ChronoUnit.DAYS);
        }

        EntitlementEntity ent = new EntitlementEntity();
        ent.setId(UUID.randomUUID());
        ent.setUserId(payment.getUserId());
        ent.setContentId(payment.getContentId());
        ent.setContentType(payment.getContentType());
        ent.setSourcePaymentId(payment.getId());
        ent.setStatus("ACTIVE");
        ent.setGrantedAt(now);
        ent.setExpiresAt(expiresAt);
        entitlementRepository.save(ent);

        recordHistory(ent, "GRANTED", "Verified payment " + payment.getOrderReference(), null);

        // Apply plan side effects (Pro subscription Monthly/Annual OR Interview 5-Pack credits)
        if ("pro-monthly".equals(payment.getContentId())
                || "plan-pro-monthly".equals(payment.getContentId())
                || "pro-annual".equals(payment.getContentId())
                || "plan-pro-annual".equals(payment.getContentId())) {
            boolean isAnnual = "pro-annual".equals(payment.getContentId()) || "plan-pro-annual".equals(payment.getContentId());
            String planId = isAnnual ? "plan-pro-annual" : "plan-pro-monthly";
            int days = isAnnual ? 365 : 30;
            activateProSubscription(payment.getUserId(), planId, now, expiresAt != null ? expiresAt : now.plus(days, ChronoUnit.DAYS), payment.getOrderReference());
        } else if ("interview-pack-5".equals(payment.getContentId()) || "pack-mock-interviews".equals(payment.getContentId())) {
            int creditsToAdd = matchedPlan != null && matchedPlan.getInterviewPackCredits() > 0
                    ? matchedPlan.getInterviewPackCredits() : 5;
            userRepository.findById(payment.getUserId()).ifPresent(u -> {
                u.setInterviewCredits(u.getInterviewCredits() + creditsToAdd);
                userRepository.save(u);
            });
        }

        return ent;
    }

    @Transactional
    public void revokeByPayment(UUID paymentId, String reason, UUID actorUserId) {
        List<EntitlementEntity> linked = entitlementRepository.findBySourcePaymentId(paymentId);
        Instant now = Instant.now();
        for (EntitlementEntity ent : linked) {
            if (!"REVOKED".equals(ent.getStatus())) {
                ent.setStatus("REVOKED");
                ent.setRevokedAt(now);
                ent.setRevokeReason(reason);
                entitlementRepository.save(ent);
                recordHistory(ent, "REVOKED", reason, actorUserId);

                if ("pro-monthly".equals(ent.getContentId()) || "pro-annual".equals(ent.getContentId())) {
                    subscriptionRepository
                            .findFirstByUserIdAndStatusInOrderByCreatedAtDesc(ent.getUserId(), List.of("ACTIVE", "GRACE_PERIOD"))
                            .ifPresent(sub -> {
                                String prev = sub.getStatus();
                                sub.setStatus("CANCELLED");
                                sub.setCancelledAt(now);
                                subscriptionRepository.save(sub);
                                saveSubHistory(sub, "REVOKED_REFUND", prev, "CANCELLED", reason);
                            });
                }
            }
        }
    }

    @Transactional
    public void revokeEntitlement(UUID userId, String contentId, String reason, UUID actorUserId) {
        List<EntitlementEntity> records = entitlementRepository.findByUserIdAndContentIdOrderByGrantedAtDesc(userId, contentId);
        Instant now = Instant.now();
        for (EntitlementEntity ent : records) {
            if ("ACTIVE".equals(ent.getStatus())) {
                ent.setStatus("REVOKED");
                ent.setRevokedAt(now);
                ent.setRevokeReason(reason);
                entitlementRepository.save(ent);
                recordHistory(ent, "REVOKED", reason, actorUserId);
            }
        }
    }

    public List<EntitlementView> listUserEntitlements(UUID userId) {
        return entitlementRepository.findByUserIdOrderByGrantedAtDesc(userId).stream()
                .map(e -> new EntitlementView(
                        e.getId(), e.getUserId(), e.getContentId(), e.getContentType(),
                        e.getSourcePaymentId(), e.getStatus(), e.getGrantedAt(), e.getExpiresAt(), e.getRevokedAt()
                ))
                .toList();
    }

    private boolean isContentDirectlyActive(UUID userId, String contentId, Instant now) {
        List<EntitlementEntity> list = entitlementRepository.findByUserIdAndContentIdOrderByGrantedAtDesc(userId, contentId);
        if (list.isEmpty()) return false;
        EntitlementEntity latest = list.getFirst();
        return "ACTIVE".equals(latest.getStatus())
                && (latest.getExpiresAt() == null || now.isBefore(latest.getExpiresAt()));
    }

    @Transactional
    public void grantOrRenewProEntitlement(UUID userId, String planId, Instant expiresAt, String note) {
        String contentId = "plan-pro-annual".equals(planId) ? "pro-annual" : "pro-monthly";
        Instant now = Instant.now();
        EntitlementEntity ent = new EntitlementEntity();
        ent.setId(UUID.randomUUID());
        ent.setUserId(userId);
        ent.setContentId(contentId);
        ent.setContentType("subscription");
        ent.setStatus("ACTIVE");
        ent.setGrantedAt(now);
        ent.setExpiresAt(expiresAt);
        entitlementRepository.save(ent);
        recordHistory(ent, "RENEWED", note, null);
    }

    private void activateProSubscription(UUID userId, String planId, Instant start, Instant end, String orderRef) {
        // Prevent duplicate active subscriptions: update existing active/grace subscription in-place
        SubscriptionEntity sub = subscriptionRepository
                .findFirstByUserIdAndStatusInOrderByCreatedAtDesc(userId, List.of("ACTIVE", "GRACE_PERIOD"))
                .orElseGet(() -> {
                    SubscriptionEntity s = new SubscriptionEntity();
                    s.setId(UUID.randomUUID());
                    s.setUserId(userId);
                    return s;
                });
        String prev = sub.getStatus();
        sub.setPlanId(planId);
        sub.setStatus("ACTIVE");
        sub.setCurrentPeriodStart(start);
        sub.setCurrentPeriodEnd(end);
        sub.setGracePeriodEnd(end.plus(3, ChronoUnit.DAYS));
        sub.setCancelAtPeriodEnd(false);
        sub.setCancelledAt(null);
        subscriptionRepository.save(sub);
        saveSubHistory(sub, prev == null ? "ACTIVATED" : "RENEWED", prev, "ACTIVE", "Activated from verified payment " + orderRef);
    }

    private void saveSubHistory(SubscriptionEntity sub, String eventType, String prev, String next, String note) {
        SubscriptionHistoryEntity h = new SubscriptionHistoryEntity();
        h.setId(UUID.randomUUID());
        h.setSubscriptionId(sub.getId());
        h.setUserId(sub.getUserId());
        h.setEventType(eventType);
        h.setPreviousStatus(prev);
        h.setNewStatus(next);
        h.setNote(note);
        subscriptionHistoryRepository.save(h);
    }

    private void recordHistory(EntitlementEntity ent, String action, String reason, UUID actor) {
        EntitlementHistoryEntity h = new EntitlementHistoryEntity();
        h.setId(UUID.randomUUID());
        h.setEntitlementId(ent.getId());
        h.setUserId(ent.getUserId());
        h.setContentId(ent.getContentId());
        h.setAction(action);
        h.setReason(reason);
        h.setActorUserId(actor);
        historyRepository.save(h);
    }
}
