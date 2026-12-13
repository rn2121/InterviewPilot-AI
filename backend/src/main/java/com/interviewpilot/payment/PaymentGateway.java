package com.interviewpilot.payment;

import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.exception.ApiException;
import com.razorpay.Order;
import com.razorpay.RazorpayClient;
import com.razorpay.Refund;
import com.razorpay.Utils;
import java.util.UUID;
import org.json.JSONObject;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;

/**
 * Payment Provider Abstraction designed for clean drop-in replacement
 * (currently wired to LocalTestPaymentGateway for local/test workflows,
 * replaceable by RazorpayPaymentGateway when live credentials are configured).
 */
public interface PaymentGateway {

    record GatewayOrderCreation(
            boolean liveGatewayConfigured,
            boolean testMode,
            String providerName,
            String gatewayOrderId,
            String publicKeyId,
            String currency,
            int amountPaise,
            String notice) {
    }

    record GatewayRefundResult(
            boolean liveGatewayConfigured,
            String gatewayRefundId,
            String status) {
    }

    String providerCode();

    boolean isTestMode();

    GatewayOrderCreation createOrder(String orderReference, int amountInr, String currency, String contentId,
            UUID userId);

    boolean verifyClientPaymentSignature(String gatewayOrderId, String gatewayPaymentId, String signature);

    boolean verifyWebhookSignature(String rawPayload, String signatureHeader);

    GatewayRefundResult initiateRefund(String gatewayPaymentId, int amountInr, String reason);
}

/**
 * Controlled Local/Test Payment Adapter.
 *
 * Guarantees:
 * - Clearly marks every order as `LOCAL_TEST` (testMode = true, liveGatewayConfigured = false).
 * - Never pretends simulated test transactions are real money.
 * - Orders always start in `PENDING` and NEVER unlock until explicitly confirmed via the
 *   backend authoritative test confirmation endpoint (or a signed webhook in integration tests).
 * - Rejects forged Razorpay client callbacks (fail-closed).
 */
class LocalTestPaymentGateway implements PaymentGateway {

    private final AppProperties properties;

    LocalTestPaymentGateway(AppProperties properties) {
        this.properties = properties;
    }

    @Override
    public String providerCode() {
        return "LOCAL_TEST";
    }

    @Override
    public boolean isTestMode() {
        return true;
    }

    @Override
    public GatewayOrderCreation createOrder(String orderReference, int amountInr, String currency, String contentId,
            UUID userId) {
        int amountPaise = Math.max(0, amountInr) * 100;
        String testOrderId = "order_test_" + UUID.randomUUID().toString().replace("-", "").substring(0, 14);
        return new GatewayOrderCreation(
                false,
                true,
                "LOCAL_TEST",
                testOrderId,
                "",
                currency,
                amountPaise,
                "TEST / SIMULATED CHECKOUT: No real money is charged. Confirm or fail this test transaction below to verify backend entitlement unlocking.");
    }

    @Override
    public boolean verifyClientPaymentSignature(String gatewayOrderId, String gatewayPaymentId, String signature) {
        // Forged or unsigned client callbacks must always fail closed
        return false;
    }

    @Override
    public boolean verifyWebhookSignature(String rawPayload, String signatureHeader) {
        String secret = properties.getPayment().getRazorpayWebhookSecret();
        if (secret == null || secret.isBlank() || rawPayload == null || signatureHeader == null
                || signatureHeader.isBlank()) {
            return false;
        }
        String expected = CryptoAndJsonUtils.hmacSha256Hex(rawPayload, secret);
        return CryptoAndJsonUtils.constantTimeEquals(expected, signatureHeader.trim());
    }

    @Override
    public GatewayRefundResult initiateRefund(String gatewayPaymentId, int amountInr, String reason) {
        String ref = "rfnd_test_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        return new GatewayRefundResult(false, ref, "PROCESSED");
    }
}

/**
 * Future-ready Razorpay Payment Gateway implementation.
 * Only selected when `PAYMENT_PROVIDER=razorpay` AND live Razorpay credentials are configured.
 */
class RazorpayPaymentGateway implements PaymentGateway {

    private final AppProperties properties;

    RazorpayPaymentGateway(AppProperties properties) {
        this.properties = properties;
    }

    @Override
    public String providerCode() {
        return properties.getPayment().isRazorpayConfigured() ? "RAZORPAY" : "RAZORPAY_UNCONFIGURED";
    }

    @Override
    public boolean isTestMode() {
        return false;
    }

    @Override
    public GatewayOrderCreation createOrder(String orderReference, int amountInr, String currency, String contentId,
            UUID userId) {
        int amountPaise = Math.max(0, amountInr) * 100;
        if (!properties.getPayment().isRazorpayConfigured()) {
            String pendingRef = "order_unconfigured_" + UUID.randomUUID().toString().replace("-", "").substring(0, 14);
            return new GatewayOrderCreation(
                    false,
                    false,
                    "RAZORPAY_UNCONFIGURED",
                    pendingRef,
                    "",
                    currency,
                    amountPaise,
                    "Razorpay credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured on the backend. Order stays PENDING and cannot unlock until a live gateway verifies payment.");
        }

        try {
            RazorpayClient client = new RazorpayClient(
                    properties.getPayment().getRazorpayKeyId(),
                    properties.getPayment().getRazorpayKeySecret());
            JSONObject req = new JSONObject();
            req.put("amount", amountPaise);
            req.put("currency", currency);
            req.put("receipt", orderReference);
            JSONObject notes = new JSONObject();
            notes.put("contentId", contentId);
            notes.put("userId", userId.toString());
            req.put("notes", notes);

            Order order = client.orders.create(req);
            String rzpOrderId = order.get("id");
            return new GatewayOrderCreation(
                    true,
                    false,
                    "RAZORPAY",
                    rzpOrderId,
                    properties.getPayment().getRazorpayKeyId(),
                    currency,
                    amountPaise,
                    null);
        } catch (Exception ex) {
            throw ApiException.serviceUnavailable(
                    com.interviewpilot.common.ErrorCode.INTERNAL_ERROR,
                    "Unable to create Razorpay order right now. Please retry shortly.");
        }
    }

    @Override
    public boolean verifyClientPaymentSignature(String gatewayOrderId, String gatewayPaymentId, String signature) {
        String secret = properties.getPayment().getRazorpayKeySecret();
        if (secret == null || secret.isBlank() || gatewayOrderId == null || gatewayPaymentId == null
                || signature == null || signature.isBlank()) {
            return false;
        }
        try {
            JSONObject attrs = new JSONObject();
            attrs.put("razorpay_order_id", gatewayOrderId);
            attrs.put("razorpay_payment_id", gatewayPaymentId);
            attrs.put("razorpay_signature", signature);
            return Utils.verifyPaymentSignature(attrs, secret);
        } catch (Exception e) {
            String expected = CryptoAndJsonUtils.hmacSha256Hex(gatewayOrderId + "|" + gatewayPaymentId, secret);
            return CryptoAndJsonUtils.constantTimeEquals(expected, signature.trim());
        }
    }

    @Override
    public boolean verifyWebhookSignature(String rawPayload, String signatureHeader) {
        String secret = properties.getPayment().getRazorpayWebhookSecret();
        if (secret == null || secret.isBlank() || rawPayload == null || signatureHeader == null
                || signatureHeader.isBlank()) {
            return false;
        }
        try {
            return Utils.verifyWebhookSignature(rawPayload, signatureHeader.trim(), secret);
        } catch (Exception e) {
            String expected = CryptoAndJsonUtils.hmacSha256Hex(rawPayload, secret);
            return CryptoAndJsonUtils.constantTimeEquals(expected, signatureHeader.trim());
        }
    }

    @Override
    public GatewayRefundResult initiateRefund(String gatewayPaymentId, int amountInr, String reason) {
        if (!properties.getPayment().isRazorpayConfigured() || gatewayPaymentId == null || gatewayPaymentId.isBlank()) {
            return new GatewayRefundResult(false, "rfnd_local_" + UUID.randomUUID().toString().substring(0, 12),
                    "PENDING_GATEWAY_CONFIG");
        }
        try {
            RazorpayClient client = new RazorpayClient(
                    properties.getPayment().getRazorpayKeyId(),
                    properties.getPayment().getRazorpayKeySecret());
            JSONObject req = new JSONObject();
            req.put("amount", amountInr * 100);
            JSONObject notes = new JSONObject();
            notes.put("reason", reason);
            req.put("notes", notes);
            Refund refund = client.payments.refund(gatewayPaymentId, req);
            return new GatewayRefundResult(true, refund.get("id"), "PROCESSED");
        } catch (Exception ex) {
            throw ApiException.serviceUnavailable(
                    com.interviewpilot.common.ErrorCode.INTERNAL_ERROR,
                    "Razorpay refund initiation failed");
        }
    }
}

/**
 * Primary PaymentGateway Router selecting between LocalTestPaymentGateway and RazorpayPaymentGateway
 * based on server configuration. Enables seamless Razorpay drop-in later without touching controllers/services.
 */
@Primary
@Component
class RoutingPaymentGateway implements PaymentGateway {

    private final AppProperties properties;
    private final LocalTestPaymentGateway localTestGateway;
    private final RazorpayPaymentGateway razorpayGateway;

    RoutingPaymentGateway(AppProperties properties) {
        this.properties = properties;
        this.localTestGateway = new LocalTestPaymentGateway(properties);
        this.razorpayGateway = new RazorpayPaymentGateway(properties);
    }

    private PaymentGateway active() {
        return properties.getPayment().isLocalTestActive() ? localTestGateway : razorpayGateway;
    }

    @Override
    public String providerCode() {
        return active().providerCode();
    }

    @Override
    public boolean isTestMode() {
        return active().isTestMode();
    }

    @Override
    public GatewayOrderCreation createOrder(String orderReference, int amountInr, String currency, String contentId,
            UUID userId) {
        return active().createOrder(orderReference, amountInr, currency, contentId, userId);
    }

    @Override
    public boolean verifyClientPaymentSignature(String gatewayOrderId, String gatewayPaymentId, String signature) {
        return active().verifyClientPaymentSignature(gatewayOrderId, gatewayPaymentId, signature);
    }

    @Override
    public boolean verifyWebhookSignature(String rawPayload, String signatureHeader) {
        return active().verifyWebhookSignature(rawPayload, signatureHeader);
    }

    @Override
    public GatewayRefundResult initiateRefund(String gatewayPaymentId, int amountInr, String reason) {
        return active().initiateRefund(gatewayPaymentId, amountInr, reason);
    }
}
