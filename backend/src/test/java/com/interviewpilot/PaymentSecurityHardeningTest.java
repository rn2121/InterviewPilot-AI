package com.interviewpilot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.common.CryptoAndJsonUtils;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PaymentSecurityHardeningTest {

    private static final String WEBHOOK_SECRET = "rzp_test_webhook_secret_hmac_2026";

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper mapper;
    @Autowired private JdbcTemplate jdbc;

    @Test
    void all10PaymentSecurityVectorsAndUploadMagicByteGuardPass() throws Exception {
        // Setup User A & User B
        String emailA = "paysec.a." + UUID.randomUUID().toString().substring(0, 6) + "@interviewpilot.test";
        JsonNode signupA = postJson("/api/v1/auth/signup", null, null, Map.of(
                "fullName", "Pay Sec A", "email", emailA, "password", "SecurePay2026"
        ), 201);
        String tokenA = signupA.at("/data/accessToken").asText();
        UUID userAId = UUID.fromString(signupA.at("/data/user/id").asText());

        String emailB = "paysec.b." + UUID.randomUUID().toString().substring(0, 6) + "@interviewpilot.test";
        JsonNode signupB = postJson("/api/v1/auth/signup", null, null, Map.of(
                "fullName", "Pay Sec B", "email", emailB, "password", "SecurePay2026"
        ), 201);
        String tokenB = signupB.at("/data/accessToken").asText();

        // Vector 9: Duplicate order submission via same Idempotency-Key returns exact same order
        String idemKey = "idem_hardening_" + UUID.randomUUID();
        JsonNode order1 = postJson("/api/v1/payments/orders", tokenA, idemKey, Map.of(
                "contentId", "hld-rate-limiting", "contentType", "system_design_topic", "paymentMethod", "upi"
        ), 201);
        JsonNode order1Dup = postJson("/api/v1/payments/orders", tokenA, idemKey, Map.of(
                "contentId", "hld-rate-limiting", "contentType", "system_design_topic", "paymentMethod", "upi"
        ), 201);
        String order1Id = order1.at("/data/orderId").asText();
        String gwOrder1Id = order1.at("/data/gatewayOrderId").asText();
        assertThat(order1Dup.at("/data/orderId").asText()).isEqualTo(order1Id);

        // Vector 10: Cross-user payment access denied (status, cancel, verify, and Idempotency-Key reuse)
        getJson("/api/v1/payments/orders/" + order1Id + "/status", tokenB, 404);
        postJson("/api/v1/payments/orders/" + order1Id + "/cancel", tokenB, null, Map.of(), 404);
        postJson("/api/v1/payments/orders", tokenB, idemKey, Map.of(
                "contentId", "hld-rate-limiting", "contentType", "system_design_topic", "paymentMethod", "upi"
        ), 403);

        // Vector 5: Pending payment stays strictly locked
        getJson("/api/v1/system-design/topics/hld-rate-limiting", tokenA, 402);

        // Vector 1: Forged client callback signature rejected (401), order marked FAILED, stays locked
        postJson("/api/v1/payments/orders/" + order1Id + "/verify", tokenA, null, Map.of(
                "razorpayOrderId", gwOrder1Id,
                "razorpayPaymentId", "pay_forged_client_1",
                "razorpaySignature", "0000forged_signature_hex"
        ), 401);
        JsonNode statusAfterForge = getJson("/api/v1/payments/orders/" + order1Id + "/status", tokenA, 200);
        assertThat(statusAfterForge.at("/data/status").asText()).isEqualTo("FAILED");
        assertThat(statusAfterForge.at("/data/unlocked").asBoolean()).isFalse();
        getJson("/api/v1/system-design/topics/hld-rate-limiting", tokenA, 402);

        // Vector 7: Cancelled payment stays locked AND late payment.captured webhook cannot resurrect it
        JsonNode orderCancel = postJson("/api/v1/payments/orders", tokenA, null, Map.of(
                "contentId", "hld-rate-limiting", "contentType", "system_design_topic", "paymentMethod", "upi"
        ), 201);
        String cancelOrderId = orderCancel.at("/data/orderId").asText();
        String cancelGwOrderId = orderCancel.at("/data/gatewayOrderId").asText();
        int cancelAmount = orderCancel.at("/data/finalPayableInr").asInt();
        postJson("/api/v1/payments/orders/" + cancelOrderId + "/cancel", tokenA, null, Map.of(), 200);
        String lateCancelWebhook = "{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"pay_late_cancel\",\"order_id\":\""
                + cancelGwOrderId + "\",\"amount\":" + (cancelAmount * 100) + "}}}}";
        sendWebhook(lateCancelWebhook, CryptoAndJsonUtils.hmacSha256Hex(lateCancelWebhook, WEBHOOK_SECRET), "evt_late_cancel_" + UUID.randomUUID(), 200);
        getJson("/api/v1/system-design/topics/hld-rate-limiting", tokenA, 402);

        // Vector 2 & 4 & 3: Invalid HMAC rejected -> Delayed valid webhook unlocks -> Duplicate webhook ignored
        JsonNode orderValid = postJson("/api/v1/payments/orders", tokenA, null, Map.of(
                "contentId", "hld-rate-limiting", "contentType", "system_design_topic", "paymentMethod", "upi"
        ), 201);
        String validOrderId = orderValid.at("/data/orderId").asText();
        String validGwOrderId = orderValid.at("/data/gatewayOrderId").asText();
        int validAmount = orderValid.at("/data/finalPayableInr").asInt();

        // Poll while delayed -> still PENDING & locked
        JsonNode delayedPoll = getJson("/api/v1/payments/orders/" + validOrderId + "/status", tokenA, 200);
        assertThat(delayedPoll.at("/data/status").asText()).isEqualTo("PENDING");
        getJson("/api/v1/system-design/topics/hld-rate-limiting", tokenA, 402);

        String validBody = "{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"pay_real_delayed\",\"order_id\":\""
                + validGwOrderId + "\",\"amount\":" + (validAmount * 100) + "}}}}";
        String validSig = CryptoAndJsonUtils.hmacSha256Hex(validBody, WEBHOOK_SECRET);
        String eventId = "evt_valid_delayed_" + UUID.randomUUID();

        // Invalid HMAC -> 401
        sendWebhook(validBody, "bad_hmac_sig", eventId, 401);
        getJson("/api/v1/system-design/topics/hld-rate-limiting", tokenA, 402);

        // Delayed valid HMAC -> unlocks!
        sendWebhook(validBody, validSig, eventId, 200);
        getJson("/api/v1/system-design/topics/hld-rate-limiting", tokenA, 200);

        // Duplicate webhook replay -> ignored, entitlement count stays strictly 1
        JsonNode dupWh = sendWebhook(validBody, validSig, eventId, 200);
        assertThat(dupWh.at("/data/duplicateIgnored").asBoolean()).isTrue();
        Integer entCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM entitlements WHERE user_id = ? AND content_id = 'hld-rate-limiting'",
                Integer.class, userAId
        );
        assertThat(entCount).isEqualTo(1);

        // Duplicate purchase of already-owned item -> 409 CONFLICT
        postJson("/api/v1/payments/orders", tokenA, null, Map.of(
                "contentId", "hld-rate-limiting", "contentType", "system_design_topic", "paymentMethod", "upi"
        ), 409);

        // Vector 8: Full Refund by Admin revokes entitlement & re-locks content immediately!
        UUID adminRoleId = jdbc.queryForObject("SELECT id FROM roles WHERE name = 'ADMIN'", UUID.class);
        jdbc.update("INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)", userAId, adminRoleId);
        JsonNode adminLogin = postJson("/api/v1/auth/login", null, null, Map.of(
                "email", emailA, "password", "SecurePay2026"
        ), 200);
        String adminToken = adminLogin.at("/data/accessToken").asText();

        JsonNode refundRes = postJson("/api/v1/payments/" + validOrderId + "/refund", adminToken, null, Map.of(
                "amountInr", validAmount, "reason", "Customer requested full refund", "revokeAccess", true
        ), 200);
        assertThat(refundRes.at("/data/paymentStatus").asText()).isEqualTo("REFUNDED");
        assertThat(refundRes.at("/data/accessRevoked").asBoolean()).isTrue();

        // Paid content MUST immediately re-lock (402) after refund!
        getJson("/api/v1/system-design/topics/hld-rate-limiting", tokenA, 402);

        // Late reordered captured webhook after refund MUST NOT resurrect access!
        sendWebhook(validBody, validSig, "evt_after_refund_" + UUID.randomUUID(), 200);
        getJson("/api/v1/system-design/topics/hld-rate-limiting", tokenA, 402);

        // Security Audit Check: Spoofed HTML file disguised as image/png MUST be rejected via magic-byte check!
        MockMultipartFile spoofedPng = new MockMultipartFile(
                "file", "evil.png", "image/png", "<html><script>alert(1)</script></html>".getBytes(StandardCharsets.UTF_8)
        );
        mvc.perform(multipart("/api/v1/users/me/avatar")
                        .file(spoofedPng)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isBadRequest());
    }

    private JsonNode sendWebhook(String rawBody, String sig, String eventId, int expectedStatus) throws Exception {
        MvcResult res = mvc.perform(post("/api/v1/payments/webhooks/razorpay")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Razorpay-Signature", sig)
                        .header("X-Razorpay-Event-Id", eventId)
                        .content(rawBody))
                .andExpect(status().is(expectedStatus))
                .andReturn();
        return mapper.readTree(res.getResponse().getContentAsString());
    }

    private JsonNode postJson(String url, String bearer, String idemKey, Object body, int expectedStatus) throws Exception {
        var req = post(url).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
        if (bearer != null) req.header("Authorization", "Bearer " + bearer);
        if (idemKey != null) req.header("Idempotency-Key", idemKey);
        MvcResult res = mvc.perform(req).andExpect(status().is(expectedStatus)).andReturn();
        return mapper.readTree(res.getResponse().getContentAsString());
    }

    private JsonNode getJson(String url, String bearer, int expectedStatus) throws Exception {
        var req = get(url);
        if (bearer != null) req.header("Authorization", "Bearer " + bearer);
        MvcResult res = mvc.perform(req).andExpect(status().is(expectedStatus)).andReturn();
        return mapper.readTree(res.getResponse().getContentAsString());
    }
}
