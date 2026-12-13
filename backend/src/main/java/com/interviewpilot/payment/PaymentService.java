package com.interviewpilot.payment;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.activity.ActivityService;
import com.interviewpilot.analytics.PlatformEventService;
import com.interviewpilot.common.ErrorCode;
import com.interviewpilot.common.PageResponse;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.entitlement.EntitlementService;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.integration.EmailService;
import com.interviewpilot.notification.NotificationService;
import com.interviewpilot.payment.PaymentDtos.CreateOrderRequest;
import com.interviewpilot.payment.PaymentDtos.PaymentOrderResponse;
import com.interviewpilot.payment.PaymentDtos.PaymentStatusResponse;
import com.interviewpilot.payment.PaymentDtos.RefundRequest;
import com.interviewpilot.payment.PaymentDtos.RefundResponse;
import com.interviewpilot.payment.PaymentDtos.TestPaymentConfirmRequest;
import com.interviewpilot.payment.PaymentDtos.ValidateCouponRequest;
import com.interviewpilot.payment.PaymentDtos.VerifyPaymentRequest;
import com.interviewpilot.payment.PaymentDtos.WebhookProcessResult;
import com.interviewpilot.subscription.SubscriptionService;
import com.interviewpilot.user.UserRepository;
import jakarta.transaction.Transactional;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Authoritative Payment Verification & State-Machine Service.
 *
 * Security Guarantees:
 * - Creating an order NEVER unlocks paid content (stays strictly in PENDING).
 * - Only cryptographically verified gateway signatures (client callback HMAC or
 *   signed Razorpay webhook HMAC) transition a payment to SUCCESS and grant entitlements.
 * - Failed, Cancelled, Expired, Pending, or Forged events NEVER grant access.
 * - Webhook replay attacks are blocked via UNIQUE `gateway_event_id` deduplication.
 */
@Service
public class PaymentService {

    private final PaymentRepository paymentRepository;
    private final PaymentAttemptRepository attemptRepository;
    private final PaymentEventRepository eventRepository;
    private final PaymentRefundRepository refundRepository;
    private final CouponRepository couponRepository;
    private final CouponRedemptionRepository redemptionRepository;
    private final InvoiceRepository invoiceRepository;
    private final CouponService couponService;
    private final AuthoritativePriceResolver priceResolver;
    private final PaymentGateway paymentGateway;
    private final EntitlementService entitlementService;
    private final SubscriptionService subscriptionService;
    private final UserRepository userRepository;
    private final EmailService emailService;
    private final ActivityService activityService;
    private final NotificationService notificationService;
    private final PlatformEventService platformEventService;
    private final AppProperties properties;
    private final ObjectMapper objectMapper;

    public PaymentService(
            PaymentRepository paymentRepository,
            PaymentAttemptRepository attemptRepository,
            PaymentEventRepository eventRepository,
            PaymentRefundRepository refundRepository,
            CouponRepository couponRepository,
            CouponRedemptionRepository redemptionRepository,
            InvoiceRepository invoiceRepository,
            CouponService couponService,
            AuthoritativePriceResolver priceResolver,
            PaymentGateway paymentGateway,
            EntitlementService entitlementService,
            SubscriptionService subscriptionService,
            UserRepository userRepository,
            EmailService emailService,
            ActivityService activityService,
            NotificationService notificationService,
            PlatformEventService platformEventService,
            AppProperties properties,
            ObjectMapper objectMapper
    ) {
        this.paymentRepository = paymentRepository;
        this.attemptRepository = attemptRepository;
        this.eventRepository = eventRepository;
        this.refundRepository = refundRepository;
        this.couponRepository = couponRepository;
        this.redemptionRepository = redemptionRepository;
        this.invoiceRepository = invoiceRepository;
        this.couponService = couponService;
        this.priceResolver = priceResolver;
        this.paymentGateway = paymentGateway;
        this.entitlementService = entitlementService;
        this.subscriptionService = subscriptionService;
        this.userRepository = userRepository;
        this.emailService = emailService;
        this.activityService = activityService;
        this.notificationService = notificationService;
        this.platformEventService = platformEventService;
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    public CouponService.CouponValidationResult validateCoupon(ValidateCouponRequest req) {
        AuthoritativePriceResolver.ResolvedCatalogItem item = priceResolver.resolve(req.contentId(), req.contentType());
        if (item.free()) {
            return new CouponService.CouponValidationResult(false, req.couponCode(), null,
                    "This content is already free — no coupon needed.", 0, 0, 0);
        }
        return couponService.evaluate(req.couponCode(), item.priceInr());
    }

    @Transactional
    public PaymentOrderResponse createOrder(UUID userId, CreateOrderRequest req, String idempotencyKeyHeader) {
        String method = req.paymentMethod().trim().toLowerCase();
        if (!List.of("upi", "card", "netbanking").contains(method)) {
            throw ApiException.badRequest("Supported payment methods are: upi, card, netbanking");
        }

        // 1. Idempotency check (exact same Idempotency-Key returns existing order cleanly)
        if (idempotencyKeyHeader != null && !idempotencyKeyHeader.isBlank()) {
            Optional<PaymentEntity> existingByKey = paymentRepository.findByIdempotencyKey(idempotencyKeyHeader.trim());
            if (existingByKey.isPresent()) {
                PaymentEntity existing = existingByKey.get();
                if (!existing.getUserId().equals(userId)) {
                    throw ApiException.forbidden("Idempotency key belongs to another user");
                }
                return toOrderResponse(existing, properties.getPayment().isRazorpayConfigured(), null);
            }
        }

        // 2. Resolve authoritative server-side price
        AuthoritativePriceResolver.ResolvedCatalogItem item = priceResolver.resolve(req.contentId(), req.contentType());
        if (item.free() || item.priceInr() <= 0) {
            throw ApiException.badRequest("Selected item is already free");
        }

        // 3. Block duplicate purchase for already-owned non-consumable content
        //    (Allow Pro Monthly subscribers to upgrade to Pro Annual!)
        boolean isConsumable = "interview_pack".equals(item.contentType());
        boolean isAnnualUpgrade = "pro-annual".equals(item.contentId()) || "plan-pro-annual".equals(item.contentId());
        if (!isConsumable) {
            if (isAnnualUpgrade) {
                boolean alreadyOwnsAnnual = entitlementService.listUserEntitlements(userId).stream()
                        .anyMatch(e -> ("pro-annual".equals(e.contentId()) || "plan-pro-annual".equals(e.contentId()))
                                && "ACTIVE".equals(e.status())
                                && (e.expiresAt() == null || Instant.now().isBefore(e.expiresAt())));
                if (alreadyOwnsAnnual) {
                    throw ApiException.conflict("You already own an active Pro Annual subscription");
                }
            } else {
                EntitlementService.AccessCheckResult access =
                        entitlementService.checkAccess(userId, item.contentId(), item.contentType(), false);
                if (access.allowed()) {
                    throw ApiException.conflict("You already own active access to this content");
                }
            }
        }

        // 4. Resume unexpired pending order for same item & method to prevent duplicate orders
        Instant now = Instant.now();
        Optional<PaymentEntity> pendingReuse = paymentRepository
                .findFirstByUserIdAndContentIdAndStatusAndExpiresAtAfterOrderByCreatedAtDesc(
                        userId, item.contentId(), PaymentStatus.PENDING, now);
        if (pendingReuse.isPresent()
                && pendingReuse.get().getPaymentMethod().equalsIgnoreCase(method)
                && equalsNullable(pendingReuse.get().getCouponCode(), normalizeCoupon(req.couponCode()))) {
            PaymentEntity reused = pendingReuse.get();
            boolean isLive = "RAZORPAY".equals(reused.getGatewayProvider());
            String reuseNotice = "LOCAL_TEST".equals(reused.getGatewayProvider())
                    ? "TEST / SIMULATED CHECKOUT: Resumed your pending test order. Confirm or fail below to test backend entitlement unlocking."
                    : null;
            return toOrderResponse(reused, isLive, reuseNotice);
        }

        // 5. Server-side coupon calculation
        int discountInr = 0;
        String appliedCoupon = null;
        if (req.couponCode() != null && !req.couponCode().isBlank()) {
            CouponService.CouponValidationResult eval = couponService.evaluate(req.couponCode(), item.priceInr());
            if (!eval.valid()) {
                throw ApiException.badRequest(eval.error());
            }
            discountInr = eval.discountInr();
            appliedCoupon = eval.code();
        }
        int finalPayable = Math.max(1, item.priceInr() - discountInr);

        String orderRef = "IP-ORD-" + UUID.randomUUID().toString().replace("-", "").substring(0, 10).toUpperCase();
        String idemKey = (idempotencyKeyHeader != null && !idempotencyKeyHeader.isBlank())
                ? idempotencyKeyHeader.trim()
                : "idem_" + userId + "_" + item.contentId() + "_" + UUID.randomUUID();

        // 6. Create Razorpay gateway order (or honest RAZORPAY_UNCONFIGURED pending order — NEVER auto-succeeds!)
        PaymentGateway.GatewayOrderCreation gw = paymentGateway.createOrder(
                orderRef, finalPayable, properties.getPayment().getCurrency(), item.contentId(), userId
        );

        PaymentEntity payment = new PaymentEntity();
        payment.setId(UUID.randomUUID());
        payment.setOrderReference(orderRef);
        payment.setIdempotencyKey(idemKey);
        payment.setUserId(userId);
        payment.setContentId(item.contentId());
        payment.setContentType(item.contentType());
        payment.setItemTitle(item.itemTitle());
        payment.setItemType(item.itemType());
        payment.setGatewayProvider(gw.providerName());
        payment.setGatewayOrderId(gw.gatewayOrderId());
        payment.setPaymentMethod(method);
        payment.setCurrency(gw.currency());
        payment.setOriginalAmountInr(item.priceInr());
        payment.setDiscountInr(discountInr);
        payment.setFinalAmountInr(finalPayable);
        payment.setCouponCode(appliedCoupon);
        payment.setStatus(PaymentStatus.PENDING);
        payment.setExpiresAt(now.plus(properties.getPayment().getOrderExpiryMinutes(), ChronoUnit.MINUTES));
        paymentRepository.save(payment);

        PaymentAttemptEntity attempt = new PaymentAttemptEntity();
        attempt.setId(UUID.randomUUID());
        attempt.setPaymentId(payment.getId());
        attempt.setAttemptNumber(1);
        attempt.setPaymentMethod(method);
        attempt.setStatus(PaymentStatus.PENDING.name());
        attemptRepository.save(attempt);
        platformEventService.record(
                "PAYMENT_INITIATED",
                userId,
                "PAYMENT",
                payment.getId().toString(),
                "pay_init_" + payment.getId(),
                finalPayable,
                Map.of("contentId", item.contentId(), "paymentMethod", method, "provider", gw.providerName())
        );

        return toOrderResponse(payment, gw.liveGatewayConfigured(), gw.notice());
    }

    public PaymentStatusResponse getOrderStatus(UUID userId, UUID orderId) {
        PaymentEntity payment = paymentRepository.findByIdAndUserId(orderId, userId)
                .orElseThrow(() -> ApiException.notFound("Payment order not found"));

        if (payment.getStatus() == PaymentStatus.PENDING && Instant.now().isAfter(payment.getExpiresAt())) {
            payment.setStatus(PaymentStatus.EXPIRED);
            paymentRepository.save(payment);
        }

        boolean unlocked = payment.getStatus() == PaymentStatus.SUCCESS;
        String msg = switch (payment.getStatus()) {
            case SUCCESS -> "Payment verified and content unlocked.";
            case PENDING, CREATED, AUTHORIZED, VERIFICATION_PENDING ->
                    "Payment has not been verified yet. Access remains locked until gateway confirmation.";
            case FAILED -> "Payment failed (" + (payment.getFailureReason() != null ? payment.getFailureReason() : "declined") + "). Access remains locked.";
            case CANCELLED -> "Payment cancelled. Access remains locked.";
            case EXPIRED -> "Payment order expired. Create a new order to continue.";
            case REFUNDED -> "Payment was refunded and associated access has been adjusted.";
            case PARTIALLY_REFUNDED -> "Payment was partially refunded.";
        };

        return new PaymentStatusResponse(
                payment.getId(), payment.getOrderReference(), payment.getStatus().name(),
                unlocked, msg, payment.getInvoiceNumber(), payment.getVerifiedAt()
        );
    }

    /**
     * Verifies Razorpay client callback signature cryptographically on the backend.
     * Rejects missing/forged signatures, order mismatches, and expired orders — keeping content LOCKED.
     */
    @Transactional(dontRollbackOn = ApiException.class)
    public PaymentStatusResponse verifyClientPayment(UUID userId, UUID orderId, VerifyPaymentRequest req) {
        PaymentEntity payment = paymentRepository.findByIdAndUserId(orderId, userId)
                .orElseThrow(() -> ApiException.notFound("Payment order not found"));

        if (payment.getStatus() == PaymentStatus.SUCCESS) {
            return getOrderStatus(userId, orderId);
        }
        if (payment.getStatus().isTerminalWithoutAccess()) {
            throw ApiException.conflict("Cannot verify payment in terminal state: " + payment.getStatus());
        }
        if (!req.razorpayOrderId().equals(payment.getGatewayOrderId())) {
            throw ApiException.badRequest("Gateway order ID does not match this payment order");
        }
        if (Instant.now().isAfter(payment.getExpiresAt())) {
            payment.setStatus(PaymentStatus.EXPIRED);
            paymentRepository.save(payment);
            throw ApiException.conflict("Payment order has expired");
        }

        transition(payment, PaymentStatus.VERIFICATION_PENDING);

        boolean validSig = paymentGateway.verifyClientPaymentSignature(
                req.razorpayOrderId(), req.razorpayPaymentId(), req.razorpaySignature()
        );
        if (!validSig) {
            payment.setFailureReason("Gateway HMAC signature verification failed");
            payment.setStatus(PaymentStatus.FAILED);
            paymentRepository.save(payment);
            throw ApiException.unauthorized(ErrorCode.ACCESS_DENIED,
                    "Payment signature verification failed — access remains locked.");
        }

        completeVerifiedPayment(payment, req.razorpayPaymentId());
        return getOrderStatus(userId, orderId);
    }

    /**
     * Authoritative Backend Confirmation for Controlled Local/Test Payment Adapter.
     *
     * Security & Correctness Guarantees:
     * - Strictly disabled (`403 FORBIDDEN`) whenever a real gateway is active or in production profile.
     * - Enforces user ownership (`findByIdAndUserId`), order expiry, and state machine transitions.
     * - Idempotent: repeated SUCCESS confirmations on an already-SUCCESS order return existing status
     *   without creating duplicate entitlements, invoices, or interview credits.
     * - FAILED / CANCELLED / EXPIRED outcomes persist terminal failure state and NEVER grant access.
     */
    @Transactional(dontRollbackOn = ApiException.class)
    public PaymentStatusResponse confirmLocalTestPayment(UUID userId, UUID orderId, TestPaymentConfirmRequest req) {
        if (!paymentGateway.isTestMode()) {
            throw ApiException.forbidden(
                    "Local/test payment confirmation is disabled when a live payment gateway is active.");
        }

        PaymentEntity payment = paymentRepository.findByIdAndUserId(orderId, userId)
                .orElseThrow(() -> ApiException.notFound("Payment order not found"));

        String normalizedOutcome = req.outcome().trim().toUpperCase();
        if (!List.of("SUCCESS", "FAILED", "CANCELLED", "EXPIRED").contains(normalizedOutcome)) {
            throw ApiException.badRequest("Invalid test payment outcome. Allowed: SUCCESS, FAILED, CANCELLED, EXPIRED");
        }

        // Idempotent handling: already verified SUCCESS order returns cleanly without duplicate entitlements
        if (payment.getStatus() == PaymentStatus.SUCCESS) {
            if ("SUCCESS".equals(normalizedOutcome)) {
                return getOrderStatus(userId, orderId);
            }
            throw ApiException.conflict("Payment is already verified as SUCCESS and cannot be changed to " + normalizedOutcome);
        }

        if (payment.getStatus().isTerminalWithoutAccess()) {
            throw ApiException.conflict("Cannot confirm payment in terminal state: " + payment.getStatus());
        }

        if (!"LOCAL_TEST".equals(payment.getGatewayProvider())
                && !"RAZORPAY_UNCONFIGURED".equals(payment.getGatewayProvider())) {
            throw ApiException.forbidden("Order was not created by the local/test payment adapter");
        }

        if (Instant.now().isAfter(payment.getExpiresAt())) {
            payment.setStatus(PaymentStatus.EXPIRED);
            payment.setFailureReason("Test payment order expired before confirmation");
            paymentRepository.save(payment);
            throw ApiException.conflict("Payment order has expired. Create a new order to continue.");
        }

        String eventId = "local_test_evt_" + payment.getId() + "_" + normalizedOutcome + "_" + UUID.randomUUID().toString().substring(0, 8);
        PaymentEventEntity eventRecord = new PaymentEventEntity();
        eventRecord.setId(UUID.randomUUID());
        eventRecord.setPaymentId(payment.getId());
        eventRecord.setGatewayProvider("LOCAL_TEST");
        eventRecord.setGatewayEventId(eventId);
        eventRecord.setEventType("local_test." + normalizedOutcome.toLowerCase());
        eventRecord.setSignatureValid(true);
        eventRecord.setProcessed(true);
        eventRecord.setRawPayload("{\"mode\":\"LOCAL_TEST\",\"orderId\":\"" + payment.getId()
                + "\",\"outcome\":\"" + normalizedOutcome + "\",\"amountInr\":" + payment.getFinalAmountInr() + "}");
        eventRepository.save(eventRecord);

        switch (normalizedOutcome) {
            case "SUCCESS" -> {
                transition(payment, PaymentStatus.VERIFICATION_PENDING);
                String testTxRef = "pay_test_" + UUID.randomUUID().toString().replace("-", "").substring(0, 14);
                completeVerifiedPayment(payment, testTxRef);
            }
            case "FAILED" -> {
                payment.setStatus(PaymentStatus.FAILED);
                payment.setFailureReason(
                        req.failureReason() != null && !req.failureReason().isBlank()
                                ? req.failureReason().trim()
                                : "Simulated test payment declined — access remains locked.");
                paymentRepository.save(payment);
            }
            case "CANCELLED" -> {
                payment.setStatus(PaymentStatus.CANCELLED);
                payment.setFailureReason("Cancelled by user during test checkout — access remains locked.");
                paymentRepository.save(payment);
            }
            case "EXPIRED" -> {
                payment.setStatus(PaymentStatus.EXPIRED);
                payment.setFailureReason("Test payment session expired before confirmation — access remains locked.");
                paymentRepository.save(payment);
            }
            default -> throw ApiException.badRequest("Unsupported test outcome: " + normalizedOutcome);
        }

        return getOrderStatus(userId, orderId);
    }

    /**
     * Authoritative Signed Razorpay Webhook Processor.
     * Validates HMAC-SHA256 signature, deduplicates via UNIQUE `gateway_event_id`,
     * verifies order ownership and amount in paise, and grants entitlements idempotently.
     */
    @Transactional(dontRollbackOn = ApiException.class)
    public WebhookProcessResult processRazorpayWebhook(String rawBody, String signatureHeader, String eventIdHeader) {
        boolean sigValid = paymentGateway.verifyWebhookSignature(rawBody, signatureHeader);
        if (!sigValid) {
            throw ApiException.unauthorized(ErrorCode.ACCESS_DENIED, "Invalid Razorpay webhook signature");
        }

        JsonNode root;
        try {
            root = objectMapper.readTree(rawBody);
        } catch (Exception e) {
            throw ApiException.badRequest("Malformed webhook JSON payload");
        }

        String eventType = root.path("event").asText("");
        String eventId = (eventIdHeader != null && !eventIdHeader.isBlank())
                ? eventIdHeader.trim()
                : root.path("id").asText("rzp_evt_" + UUID.randomUUID());

        // Strict idempotency / replay prevention via UNIQUE `gateway_event_id`
        if (eventRepository.existsByGatewayEventId(eventId)) {
            return new WebhookProcessResult(true, true, eventType, "DUPLICATE_IGNORED",
                    "Duplicate webhook event safely ignored — no duplicate entitlement created.");
        }

        JsonNode paymentNode = root.path("payload").path("payment").path("entity");
        JsonNode refundNode = root.path("payload").path("refund").path("entity");
        String gwOrderId = paymentNode.path("order_id").asText("");
        String gwPaymentId = paymentNode.path("id").asText("");
        if (gwPaymentId.isBlank()) {
            gwPaymentId = refundNode.path("payment_id").asText("");
        }
        int amountPaise = paymentNode.path("amount").asInt(-1);

        PaymentEntity payment = !gwOrderId.isBlank()
                ? paymentRepository.findByGatewayOrderId(gwOrderId).orElse(null)
                : null;
        if (payment == null && !gwPaymentId.isBlank()) {
            payment = paymentRepository.findByGatewayPaymentId(gwPaymentId).orElse(null);
        }

        PaymentEventEntity eventRecord = new PaymentEventEntity();
        eventRecord.setId(UUID.randomUUID());
        eventRecord.setPaymentId(payment != null ? payment.getId() : null);
        eventRecord.setGatewayProvider("RAZORPAY");
        eventRecord.setGatewayEventId(eventId);
        eventRecord.setEventType(eventType);
        eventRecord.setSignatureValid(true);
        eventRecord.setProcessed(false);
        eventRecord.setRawPayload(rawBody);
        eventRepository.save(eventRecord);

        if (eventType.startsWith("subscription.") || "invoice.payment_failed".equals(eventType)) {
            JsonNode subNode = root.path("payload").path("subscription").path("entity");
            String gwSubId = subNode.path("id").asText("");
            if (gwSubId.isBlank()) {
                gwSubId = root.path("payload").path("invoice").path("entity").path("subscription_id").asText("");
            }
            UUID userHint = null;
            String userNote = subNode.path("notes").path("userId").asText("");
            if (!userNote.isBlank()) {
                try { userHint = UUID.fromString(userNote); } catch (IllegalArgumentException ignored) {}
            }
            String planHint = subNode.path("notes").path("planId").asText(subNode.path("plan_id").asText(""));
            long curStartEpoch = subNode.path("current_start").asLong(0L);
            long curEndEpoch = subNode.path("current_end").asLong(0L);
            Instant periodStart = curStartEpoch > 0 ? Instant.ofEpochSecond(curStartEpoch) : null;
            Instant periodEnd = curEndEpoch > 0 ? Instant.ofEpochSecond(curEndEpoch) : null;

            String subStatus = subscriptionService.handleRecurringWebhook(
                    eventType, gwSubId, userHint, planHint, periodStart, periodEnd
            );
            eventRecord.setProcessed(true);
            eventRepository.save(eventRecord);
            return new WebhookProcessResult(true, false, eventType, subStatus, "Subscription webhook processed");
        }

        if (payment == null) {
            eventRecord.setProcessed(true);
            eventRepository.save(eventRecord);
            return new WebhookProcessResult(true, false, eventType, "UNMATCHED_ORDER", "No matching local order found");
        }

        if ("payment.captured".equals(eventType) || "order.paid".equals(eventType)) {
            int expectedPaise = payment.getFinalAmountInr() * 100;
            if (amountPaise >= 0 && amountPaise != expectedPaise) {
                payment.setFailureReason("Webhook captured amount mismatch (expected " + expectedPaise + " paise, got " + amountPaise + ")");
                payment.setStatus(PaymentStatus.FAILED);
                paymentRepository.save(payment);
                eventRecord.setProcessed(true);
                eventRepository.save(eventRecord);
                throw ApiException.badRequest("Webhook amount mismatch — payment rejected");
            }
            if (payment.getStatus() == PaymentStatus.REFUNDED
                    || payment.getStatus() == PaymentStatus.PARTIALLY_REFUNDED
                    || payment.getStatus() == PaymentStatus.CANCELLED) {
                eventRecord.setProcessed(true);
                eventRepository.save(eventRecord);
                return new WebhookProcessResult(true, false, eventType, payment.getStatus().name(),
                        "Ignored captured event for terminal order state " + payment.getStatus());
            }
            if (payment.getStatus() != PaymentStatus.SUCCESS) {
                completeVerifiedPayment(payment, gwPaymentId.isBlank() ? "pay_wh_" + eventId : gwPaymentId);
            }
        } else if ("payment.failed".equals(eventType)) {
            if (payment.getStatus() != PaymentStatus.SUCCESS && !payment.getStatus().isTerminalWithoutAccess()) {
                String errDesc = paymentNode.path("error_description").asText("Gateway reported payment failure");
                payment.setFailureReason(errDesc);
                payment.setStatus(PaymentStatus.FAILED);
                paymentRepository.save(payment);
            }
        } else if ("refund.processed".equals(eventType)
                || "refund.created".equals(eventType)
                || "payment.refunded".equals(eventType)) {
            if (payment.getStatus() == PaymentStatus.SUCCESS || payment.getStatus() == PaymentStatus.PARTIALLY_REFUNDED) {
                String gwRefundId = refundNode.path("id").asText("");
                if (gwRefundId.isBlank()) {
                    gwRefundId = "rfnd_wh_" + eventId;
                }
                int refundPaise = refundNode.path("amount").asInt(-1);
                if (refundPaise < 0) {
                    refundPaise = paymentNode.path("amount_refunded").asInt(payment.getFinalAmountInr() * 100);
                }
                int refundInr = Math.max(0, Math.min(payment.getFinalAmountInr(), refundPaise / 100));

                if (refundInr > 0 && !refundRepository.existsByGatewayRefundId(gwRefundId)) {
                    PaymentRefundEntity refund = new PaymentRefundEntity();
                    refund.setId(UUID.randomUUID());
                    refund.setPaymentId(payment.getId());
                    refund.setGatewayRefundId(gwRefundId);
                    refund.setAmountInr(refundInr);
                    refund.setReason("Razorpay webhook: " + eventType);
                    refund.setStatus("refund.created".equals(eventType) ? "CREATED" : "PROCESSED");
                    int totalAfter = refundRepository.findByPaymentId(payment.getId()).stream()
                            .mapToInt(PaymentRefundEntity::getAmountInr)
                            .sum() + refundInr;
                    boolean isFull = totalAfter >= payment.getFinalAmountInr();
                    refund.setRevokeAccess(isFull);
                    refundRepository.save(refund);

                    payment.setStatus(isFull ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED);
                    paymentRepository.save(payment);
                    if (isFull) {
                        entitlementService.revokeByPayment(payment.getId(),
                                "Razorpay webhook refund (" + gwRefundId + ")", null);
                    }
                }
            }
        }

        eventRecord.setProcessed(true);
        eventRepository.save(eventRecord);
        return new WebhookProcessResult(true, false, eventType, payment.getStatus().name(), "Webhook processed");
    }

    @Transactional
    public PaymentStatusResponse cancelOrder(UUID userId, UUID orderId) {
        PaymentEntity payment = paymentRepository.findByIdAndUserId(orderId, userId)
                .orElseThrow(() -> ApiException.notFound("Payment order not found"));

        if (payment.getStatus() == PaymentStatus.SUCCESS) {
            throw ApiException.conflict("Cannot cancel an already completed payment; initiate a refund instead.");
        }
        if (payment.getStatus().canTransitionTo(PaymentStatus.CANCELLED)) {
            payment.setStatus(PaymentStatus.CANCELLED);
            payment.setFailureReason("Cancelled by user before verification");
            paymentRepository.save(payment);
        }
        return getOrderStatus(userId, orderId);
    }

    /**
     * Initiates full or partial refund.
     * Policy: Full refund revokes entitlement automatically; partial refund revokes access ONLY if
     * explicitly requested (`revokeAccess = true`).
     */
    @Transactional
    public RefundResponse initiateRefund(UUID actorUserId, UUID paymentId, RefundRequest req) {
        PaymentEntity payment = paymentRepository.findById(paymentId)
                .orElseThrow(() -> ApiException.notFound("Payment record not found"));

        if (payment.getStatus() != PaymentStatus.SUCCESS && payment.getStatus() != PaymentStatus.PARTIALLY_REFUNDED) {
            throw ApiException.conflict("Only verified SUCCESS or PARTIALLY_REFUNDED payments can be refunded");
        }

        int alreadyRefunded = refundRepository.findByPaymentId(paymentId).stream()
                .mapToInt(PaymentRefundEntity::getAmountInr)
                .sum();
        int remaining = payment.getFinalAmountInr() - alreadyRefunded;
        if (req.amountInr() > remaining) {
            throw ApiException.badRequest("Refund amount exceeds remaining refundable balance (Rs." + remaining + ")");
        }

        boolean isFullRefund = (alreadyRefunded + req.amountInr()) >= payment.getFinalAmountInr();
        boolean shouldRevoke = isFullRefund || Boolean.TRUE.equals(req.revokeAccess());

        PaymentGateway.GatewayRefundResult gw = paymentGateway.initiateRefund(
                payment.getGatewayPaymentId(), req.amountInr(), req.reason()
        );

        PaymentRefundEntity refund = new PaymentRefundEntity();
        refund.setId(UUID.randomUUID());
        refund.setPaymentId(paymentId);
        refund.setGatewayRefundId(gw.gatewayRefundId());
        refund.setAmountInr(req.amountInr());
        refund.setReason(req.reason().trim());
        refund.setStatus(gw.status());
        refund.setRevokeAccess(shouldRevoke);
        refund.setInitiatedBy(actorUserId);
        refundRepository.save(refund);

        payment.setStatus(isFullRefund ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED);
        paymentRepository.save(payment);

        if (shouldRevoke) {
            entitlementService.revokeByPayment(paymentId, "Refund: " + req.reason(), actorUserId);
        }
        platformEventService.record(
                "PAYMENT_REFUNDED",
                payment.getUserId(),
                "PAYMENT",
                paymentId.toString(),
                "pay_refund_" + refund.getId(),
                refund.getAmountInr(),
                Map.of("fullRefund", isFullRefund, "revokeAccess", shouldRevoke)
        );

        return new RefundResponse(
                refund.getId(), paymentId, refund.getGatewayRefundId(),
                refund.getAmountInr(), refund.getStatus(), shouldRevoke, payment.getStatus().name()
        );
    }

    public PageResponse<PaymentOrderResponse> listUserPayments(UUID userId, int page, int size) {
        Page<PaymentOrderResponse> res = paymentRepository
                .findByUserIdOrderByCreatedAtDesc(userId, PageRequest.of(Math.max(0, page), Math.min(50, Math.max(1, size))))
                .map(p -> toOrderResponse(p, "RAZORPAY".equals(p.getGatewayProvider()), null));
        return PageResponse.from(res);
    }

    @Scheduled(fixedDelay = 300_000)
    @Transactional
    public void expireStalePendingOrders() {
        List<PaymentEntity> stale = paymentRepository.findByStatusAndExpiresAtBefore(PaymentStatus.PENDING, Instant.now());
        for (PaymentEntity p : stale) {
            p.setStatus(PaymentStatus.EXPIRED);
            paymentRepository.save(p);
        }
    }

    private void completeVerifiedPayment(PaymentEntity payment, String gatewayPaymentId) {
        Instant now = Instant.now();
        String invoiceNo = "INV-IP-" + now.toString().substring(0, 4) + "-"
                + payment.getOrderReference().substring(Math.max(0, payment.getOrderReference().length() - 6));

        payment.setGatewayPaymentId(gatewayPaymentId);
        payment.setStatus(PaymentStatus.SUCCESS);
        payment.setVerifiedAt(now);
        payment.setInvoiceNumber(invoiceNo);
        payment.setFailureReason(null);
        paymentRepository.save(payment);
        platformEventService.record(
                "PAYMENT_SUCCESS",
                payment.getUserId(),
                "PAYMENT",
                payment.getId().toString(),
                "pay_success_" + payment.getId(),
                payment.getFinalAmountInr(),
                Map.of(
                        "contentId", payment.getContentId(),
                        "itemType", payment.getItemType(),
                        "paymentMethod", payment.getPaymentMethod(),
                        "provider", payment.getGatewayProvider()
                )
        );
        if (payment.getCouponCode() != null && !payment.getCouponCode().isBlank()) {
            platformEventService.record(
                    "COUPON_REDEEMED",
                    payment.getUserId(),
                    "COUPON",
                    payment.getCouponCode(),
                    "coupon_redeem_" + payment.getId(),
                    payment.getDiscountInr(),
                    Map.of("paymentId", payment.getId().toString())
            );
        }

        if (!invoiceRepository.existsByPaymentId(payment.getId())) {
            InvoiceEntity inv = new InvoiceEntity();
            inv.setId(UUID.randomUUID());
            inv.setInvoiceNumber(invoiceNo);
            inv.setPaymentId(payment.getId());
            inv.setUserId(payment.getUserId());
            inv.setSubtotalInr(payment.getOriginalAmountInr());
            inv.setDiscountInr(payment.getDiscountInr());
            inv.setTotalInr(payment.getFinalAmountInr());
            inv.setCurrency(payment.getCurrency());
            inv.setIssuedAt(now);
            invoiceRepository.save(inv);
        }

        if (payment.getCouponCode() != null && !redemptionRepository.existsByPaymentId(payment.getId())) {
            couponRepository.findByCodeIgnoreCase(payment.getCouponCode()).ifPresent(coupon -> {
                coupon.setCurrentRedemptions(coupon.getCurrentRedemptions() + 1);
                couponRepository.save(coupon);

                CouponRedemptionEntity red = new CouponRedemptionEntity();
                red.setId(UUID.randomUUID());
                red.setCouponId(coupon.getId());
                red.setUserId(payment.getUserId());
                red.setPaymentId(payment.getId());
                red.setDiscountInr(payment.getDiscountInr());
                redemptionRepository.save(red);
            });
        }

        // Grant verified entitlement atomically inside the same transaction
        entitlementService.grantFromVerifiedPayment(payment);

        String href = payment.getContentId().startsWith("apt-")
                ? "/aptitude/test/" + payment.getContentId()
                : "/pricing";
        activityService.record(
                payment.getUserId(),
                "purchase",
                "Unlocked " + payment.getItemTitle(),
                payment.getItemType() + " · Invoice " + invoiceNo
                        + (payment.getCouponCode() != null ? " · Coupon " + payment.getCouponCode() : ""),
                "₹" + payment.getFinalAmountInr(),
                0,
                href
        );
        notificationService.create(
                payment.getUserId(),
                "billing",
                "Payment Confirmed",
                payment.getItemTitle() + " is now unlocked in your account (" + invoiceNo + ").",
                href
        );

        userRepository.findById(payment.getUserId()).ifPresent(u ->
                emailService.sendPaymentReceipt(u.getEmail(), invoiceNo, payment.getItemTitle(), payment.getFinalAmountInr())
        );
    }

    private void transition(PaymentEntity payment, PaymentStatus next) {
        if (!payment.getStatus().canTransitionTo(next)) {
            throw ApiException.conflict("Invalid payment state transition: " + payment.getStatus() + " -> " + next);
        }
        payment.setStatus(next);
        paymentRepository.save(payment);
    }

    private String normalizeCoupon(String code) {
        return (code == null || code.isBlank()) ? null : code.trim().toUpperCase();
    }

    private boolean equalsNullable(String a, String b) {
        return a == null ? b == null : a.equals(b);
    }

    private PaymentOrderResponse toOrderResponse(PaymentEntity p, boolean liveGatewayConfigured, String notice) {
        return new PaymentOrderResponse(
                p.getId(), p.getOrderReference(), p.getIdempotencyKey(), p.getUserId(),
                p.getContentId(), p.getContentType(), p.getItemTitle(), p.getItemType(),
                p.getPaymentMethod(), p.getStatus().name(), p.getGatewayProvider(),
                p.getGatewayOrderId(), liveGatewayConfigured ? properties.getPayment().getRazorpayKeyId() : "",
                liveGatewayConfigured, p.getOriginalAmountInr(), p.getDiscountInr(), p.getFinalAmountInr(),
                p.getCurrency(), p.getCouponCode(), p.getInvoiceNumber(),
                p.getCreatedAt(), p.getExpiresAt(), p.getVerifiedAt(), notice
        );
    }
}
