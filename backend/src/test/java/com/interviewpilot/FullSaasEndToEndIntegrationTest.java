package com.interviewpilot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.dsa.CodeExecutionProvider;
import com.interviewpilot.dsa.CodeExecutionProvider.ExecutionResult;
import com.interviewpilot.integration.EmailService;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.mock.mockito.SpyBean;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class FullSaasEndToEndIntegrationTest {

    private static final String WEBHOOK_SECRET = "rzp_test_webhook_secret_hmac_2026";

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper mapper;
    @Autowired private JdbcTemplate jdbc;

    @MockBean private CodeExecutionProvider codeExecutionProvider;
    @SpyBean private EmailService emailService;

    @Test
    void complete20JourneySaasEndToEndAndSecuritySuite() throws Exception {
        // 1. Unauthenticated protected API access must return 401 AUTH_REQUIRED
        mvc.perform(get("/api/v1/dashboard/overview"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("AUTH_REQUIRED"));

        // 2. Signup User A + verify JWT tokens issued & password never leaked
        String emailA = "candidate.a." + UUID.randomUUID().toString().substring(0, 6) + "@interviewpilot.test";
        JsonNode signupA = postJson("/api/v1/auth/signup", null, Map.of(
                "fullName", "Priya Sharma",
                "email", emailA,
                "password", "StrongPass2026"
        ), 201);
        String tokenA = signupA.at("/data/accessToken").asText();
        String refreshA1 = signupA.at("/data/refreshToken").asText();
        String userAId = signupA.at("/data/user/id").asText();
        assertThat(tokenA).isNotBlank();
        assertThat(signupA.toString()).doesNotContain("StrongPass2026").doesNotContain("passwordHash");

        // 2b. Verify email via token dispatched to EmailService (never leaked in HTTP response)
        ArgumentCaptor<String> verifLinkCaptor = ArgumentCaptor.forClass(String.class);
        verify(emailService, atLeastOnce()).sendVerificationEmail(anyString(), verifLinkCaptor.capture());
        String verifToken = verifLinkCaptor.getValue().substring(verifLinkCaptor.getValue().indexOf("token=") + 6);
        postJson("/api/v1/auth/verify-email", null, Map.of("token", verifToken), 200);

        // 3. Refresh token rotation + replay theft detection revokes family
        JsonNode refreshed = postJson("/api/v1/auth/refresh", null, Map.of("refreshToken", refreshA1), 200);
        String refreshA2 = refreshed.at("/data/refreshToken").asText();
        assertThat(refreshA2).isNotEqualTo(refreshA1);

        // Replaying old rotated refreshA1 must fail and revoke family
        postJson("/api/v1/auth/refresh", null, Map.of("refreshToken", refreshA1), 401);
        // Because family was revoked on replay detection, refreshA2 is now revoked too!
        postJson("/api/v1/auth/refresh", null, Map.of("refreshToken", refreshA2), 401);

        // Fresh login after family revocation succeeds
        JsonNode loginA = postJson("/api/v1/auth/login", null, Map.of(
                "email", emailA,
                "password", "StrongPass2026",
                "rememberMe", true
        ), 200);
        tokenA = loginA.at("/data/accessToken").asText();
        String activeRefreshA = loginA.at("/data/refreshToken").asText();

        // 4. Forgot password & reset password flow (reset token never leaked in HTTP response)
        JsonNode forgot = postJson("/api/v1/auth/forgot-password", null, Map.of("email", emailA), 200);
        assertThat(forgot.at("/data/devTokenHint").isNull()).isTrue();
        ArgumentCaptor<String> resetLinkCaptor = ArgumentCaptor.forClass(String.class);
        verify(emailService, atLeastOnce()).sendPasswordResetEmail(anyString(), resetLinkCaptor.capture());
        String resetToken = resetLinkCaptor.getValue().substring(resetLinkCaptor.getValue().indexOf("token=") + 6);
        assertThat(resetToken).isNotBlank();
        postJson("/api/v1/auth/reset-password", null, Map.of(
                "token", resetToken,
                "newPassword", "UpdatedPass2026"
        ), 200);
        // Re-login with updated password
        JsonNode reloginA = postJson("/api/v1/auth/login", null, Map.of(
                "email", emailA,
                "password", "UpdatedPass2026"
        ), 200);
        tokenA = reloginA.at("/data/accessToken").asText();
        activeRefreshA = reloginA.at("/data/refreshToken").asText();

        // 5. Onboarding + Profile + Preferences persistence
        postJson("/api/v1/onboarding", tokenA, Map.of(
                "profileType", "Working Professional",
                "experienceBand", "2-4 years",
                "designation", "Backend Engineer",
                "preferredLanguage", "Java",
                "targetRole", "Senior Java Backend Developer",
                "collegeOrCompany", "Acme Cloud"
        ), 200);
        JsonNode profileA = getJson("/api/v1/users/me", tokenA, 200);
        assertThat(profileA.at("/data/onboardingCompleted").asBoolean()).isTrue();
        assertThat(profileA.at("/data/targetRole").asText()).isEqualTo("Senior Java Backend Developer");

        // 6. Fresh DB-backed Dashboard shows zero fake attempts before real work
        JsonNode dashInitial = getJson("/api/v1/dashboard/overview", tokenA, 200);
        assertThat(dashInitial.at("/data/stats/totalQuestionsAttempted").asInt()).isZero();
        assertThat(dashInitial.at("/data/stats/hasAnyProgress").asBoolean()).isFalse();

        // 7. Free Aptitude test: correct answers redacted before submit; grading accurate after submit
        JsonNode freeAttempt = postJson("/api/v1/aptitude/tests/apt-quant-percentage-test-01/attempts", tokenA, Map.of(), 201);
        String attemptId = freeAttempt.at("/data/attemptId").asText();
        assertThat(freeAttempt.toString()).doesNotContain("correctIndex");

        putJson("/api/v1/aptitude/attempts/" + attemptId + "/answers", tokenA, Map.of(
                "questionId", "q-pct-01", "selectedIndex", 2, "markedForReview", false
        ), 200);
        putJson("/api/v1/aptitude/attempts/" + attemptId + "/answers", tokenA, Map.of(
                "questionId", "q-pct-02", "selectedIndex", 1, "markedForReview", false
        ), 200);
        JsonNode graded = postJson("/api/v1/aptitude/attempts/" + attemptId + "/submit", tokenA, Map.of(), 200);
        assertThat(graded.at("/data/correct").asInt()).isEqualTo(2);
        assertThat(graded.at("/data/attempted").asInt()).isEqualTo(2);

        // Dashboard reflects real persisted attempt immediately
        JsonNode dashAfterApt = getJson("/api/v1/dashboard/overview", tokenA, 200);
        assertThat(dashAfterApt.at("/data/stats/totalQuestionsAttempted").asInt()).isEqualTo(2);
        assertThat(dashAfterApt.at("/data/stats/hasAnyProgress").asBoolean()).isTrue();

        // 8. Paid Aptitude test MUST be blocked (402 PAYMENT_REQUIRED) before verified payment
        postJson("/api/v1/aptitude/tests/apt-quant-percentage-test-03/attempts", tokenA, Map.of(), 402);

        // 9. Create payment order (with PILOT10 coupon) -> stays PENDING, paid content STILL LOCKED!
        JsonNode order1 = postJson("/api/v1/payments/orders", tokenA, Map.of(
                "contentId", "apt-quant-percentage-test-03",
                "contentType", "aptitude_test",
                "paymentMethod", "upi",
                "couponCode", "PILOT10"
        ), 201);
        String order1Id = order1.at("/data/orderId").asText();
        String gwOrder1Id = order1.at("/data/gatewayOrderId").asText();
        int finalAmount1 = order1.at("/data/finalPayableInr").asInt();
        assertThat(order1.at("/data/status").asText()).isEqualTo("PENDING");
        assertThat(finalAmount1).isEqualTo(26); // 29 - round(2.9)=3 => 26
        postJson("/api/v1/aptitude/tests/apt-quant-percentage-test-03/attempts", tokenA, Map.of(), 402);

        // 10. Forged Razorpay webhook signature MUST be rejected (401) -> stays LOCKED!
        String capturedBody1 = "{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"pay_forged\",\"order_id\":\""
                + gwOrder1Id + "\",\"amount\":" + (finalAmount1 * 100) + "}}}}";
        mvc.perform(post("/api/v1/payments/webhooks/razorpay")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Razorpay-Signature", "forged_bad_sig")
                        .header("X-Razorpay-Event-Id", "evt_forged_1")
                        .content(capturedBody1))
                .andExpect(status().isUnauthorized());
        postJson("/api/v1/aptitude/tests/apt-quant-percentage-test-03/attempts", tokenA, Map.of(), 402);

        // 11. Cancelled payment order MUST remain LOCKED!
        JsonNode cancelRes = postJson("/api/v1/payments/orders/" + order1Id + "/cancel", tokenA, Map.of(), 200);
        assertThat(cancelRes.at("/data/status").asText()).isEqualTo("CANCELLED");
        assertThat(cancelRes.at("/data/unlocked").asBoolean()).isFalse();
        postJson("/api/v1/aptitude/tests/apt-quant-percentage-test-03/attempts", tokenA, Map.of(), 402);

        // 12. Failed payment webhook MUST remain LOCKED!
        JsonNode order2 = postJson("/api/v1/payments/orders", tokenA, Map.of(
                "contentId", "apt-quant-percentage-test-03",
                "contentType", "aptitude_test",
                "paymentMethod", "upi"
        ), 201);
        String gwOrder2Id = order2.at("/data/gatewayOrderId").asText();
        String failedBody = "{\"event\":\"payment.failed\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"pay_fail_2\",\"order_id\":\""
                + gwOrder2Id + "\",\"error_description\":\"Bank declined\"}}}}";
        String failSig = CryptoAndJsonUtils.hmacSha256Hex(failedBody, WEBHOOK_SECRET);
        mvc.perform(post("/api/v1/payments/webhooks/razorpay")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Razorpay-Signature", failSig)
                        .header("X-Razorpay-Event-Id", "evt_fail_2")
                        .content(failedBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paymentStatus").value("FAILED"));
        postJson("/api/v1/aptitude/tests/apt-quant-percentage-test-03/attempts", tokenA, Map.of(), 402);

        // 13. Verified signed Razorpay webhook unlocks paid content immediately!
        JsonNode order3 = postJson("/api/v1/payments/orders", tokenA, Map.of(
                "contentId", "apt-quant-percentage-test-03",
                "contentType", "aptitude_test",
                "paymentMethod", "upi"
        ), 201);
        String order3Id = order3.at("/data/orderId").asText();
        String gwOrder3Id = order3.at("/data/gatewayOrderId").asText();
        int amount3 = order3.at("/data/finalPayableInr").asInt();
        String okBody = "{\"event\":\"payment.captured\",\"payload\":{\"payment\":{\"entity\":{\"id\":\"pay_verified_3\",\"order_id\":\""
                + gwOrder3Id + "\",\"amount\":" + (amount3 * 100) + "}}}}";
        String okSig = CryptoAndJsonUtils.hmacSha256Hex(okBody, WEBHOOK_SECRET);
        mvc.perform(post("/api/v1/payments/webhooks/razorpay")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Razorpay-Signature", okSig)
                        .header("X-Razorpay-Event-Id", "evt_ok_3")
                        .content(okBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paymentStatus").value("SUCCESS"));

        // 14. Duplicate webhook replay is idempotently ignored
        mvc.perform(post("/api/v1/payments/webhooks/razorpay")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Razorpay-Signature", okSig)
                        .header("X-Razorpay-Event-Id", "evt_ok_3")
                        .content(okBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.duplicateIgnored").value(true));

        // Paid aptitude test NOW unlocks cleanly!
        postJson("/api/v1/aptitude/tests/apt-quant-percentage-test-03/attempts", tokenA, Map.of(), 201);

        // 15. DSA problem hides hidden test cases; Judge0 execution submits & persists history
        JsonNode dsaProb = getJson("/api/v1/dsa/problems/dsa-1", tokenA, 200);
        assertThat(dsaProb.toString()).doesNotContain("Hidden duplicate value case");
        assertThat(dsaProb.toString()).doesNotContain("dsa-1-tc-3");

        when(codeExecutionProvider.isConfigured()).thenReturn(true);
        when(codeExecutionProvider.providerName()).thenReturn("JUDGE0");
        when(codeExecutionProvider.supportsLanguage(anyString())).thenReturn(true);
        when(codeExecutionProvider.executeSingleCase(anyString(), anyString(), anyString(), anyString()))
                .thenAnswer(inv -> new ExecutionResult(
                        true, true, true, "Accepted", inv.getArgument(3), null, null, 18,
                        new java.math.BigDecimal("12.40"), "JUDGE0"
                ));

        JsonNode dsaSubmit = postJson("/api/v1/dsa/problems/dsa-1/submit", tokenA, Map.of(
                "language", "Java",
                "sourceCode", "class Solution { public int[] twoSum(int[] nums, int target) { return new int[]{0,1}; } }"
        ), 201);
        assertThat(dsaSubmit.at("/data/status").asText()).isEqualTo("Accepted");
        assertThat(dsaSubmit.at("/data/passedCases").asInt()).isEqualTo(3);

        // 16. System Design LLD/HLD + Core Subjects + Learning Hub + College Prep
        getJson("/api/v1/system-design/topics/lld-solid-principles", tokenA, 200);
        getJson("/api/v1/system-design/topics/hld-rate-limiting", tokenA, 402); // Paid HLD locked!
        postJson("/api/v1/system-design/items/lld-solid-principles/progress", tokenA, Map.of("categoryId", "LLD", "completed", true), 200);
        postJson("/api/v1/subjects/topics/dbms-acid/progress", tokenA, Map.of("completed", true), 200);
        postJson("/api/v1/learning/lessons/lesson-java-hashmap/complete?completed=true", tokenA, Map.of(), 200);
        getJson("/api/v1/college/degrees", tokenA, 200);

        // 17. AI Mock Interview lifecycle: create -> multi-turn + duplicate idempotency -> complete -> report
        JsonNode interview = postJson("/api/v1/interviews", tokenA, Map.of(
                "role", "Java Backend Developer",
                "experience", "2-4 years",
                "type", "Technical + DSA",
                "difficulty", "Medium",
                "durationMinutes", 45,
                "language", "Java",
                "topics", List.of("HashMap", "Concurrency"),
                "avatarGender", "female"
        ), 201);
        String interviewId = interview.at("/data/interviewId").asText();

        JsonNode turn1 = postJson("/api/v1/interviews/" + interviewId + "/turns", tokenA, Map.of(
                "candidateMessage", "Hi, I build Spring Boot microservices with PostgreSQL and Redis.",
                "idempotencyKey", "turn_idem_1"
        ), 200);
        assertThat(turn1.at("/data/duplicateIgnored").asBoolean()).isFalse();

        JsonNode turn1Dup = postJson("/api/v1/interviews/" + interviewId + "/turns", tokenA, Map.of(
                "candidateMessage", "Hi, I build Spring Boot microservices with PostgreSQL and Redis.",
                "idempotencyKey", "turn_idem_1"
        ), 200);
        assertThat(turn1Dup.at("/data/duplicateIgnored").asBoolean()).isTrue();

        postJson("/api/v1/interviews/" + interviewId + "/turns", tokenA, Map.of(
                "candidateMessage", "Using a one-pass HashMap gives O(N) time complexity and O(N) space complexity.",
                "idempotencyKey", "turn_idem_2"
        ), 200);

        JsonNode report = postJson("/api/v1/interviews/" + interviewId + "/complete", tokenA, Map.of(
                "durationSpentMinutes", 12,
                "finalLanguage", "Java",
                "finalCode", "class Solution { /* O(N) HashMap */ }"
        ), 200);
        String reportId = report.at("/data/id").asText();
        assertThat(report.at("/data/overallScore").asInt()).isGreaterThan(0);
        getJson("/api/v1/reports/" + reportId, tokenA, 200);

        // 18. Bookmarks deduplication + Activity + Notifications
        postJson("/api/v1/bookmarks", tokenA, Map.of(
                "itemKey", "dsa-1", "module", "DSA", "title", "Two Sum", "subtitle", "Easy", "href", "/dsa/dsa-1"
        ), 201);
        postJson("/api/v1/bookmarks", tokenA, Map.of(
                "itemKey", "dsa-1", "module", "DSA", "title", "Two Sum", "subtitle", "Easy", "href", "/dsa/dsa-1"
        ), 201);
        JsonNode bms = getJson("/api/v1/bookmarks", tokenA, 200);
        assertThat(bms.at("/data/totalElements").asInt()).isEqualTo(1);
        getJson("/api/v1/activity", tokenA, 200);
        getJson("/api/v1/notifications", tokenA, 200);

        // 19. Cross-user access denial (User B cannot access User A's attempt, order, interview, or report)
        String emailB = "candidate.b." + UUID.randomUUID().toString().substring(0, 6) + "@interviewpilot.test";
        JsonNode signupB = postJson("/api/v1/auth/signup", null, Map.of(
                "fullName", "Rohan Verma",
                "email", emailB,
                "password", "OtherPass2026"
        ), 201);
        String tokenB = signupB.at("/data/accessToken").asText();
        getJson("/api/v1/aptitude/attempts/" + attemptId, tokenB, 404);
        getJson("/api/v1/payments/orders/" + order3Id + "/status", tokenB, 404);
        getJson("/api/v1/interviews/" + interviewId, tokenB, 403);
        getJson("/api/v1/reports/" + reportId, tokenB, 404);

        // 20. Admin RBAC + Audit Logs + Logout revocation
        getJson("/api/v1/admin/analytics/overview", tokenA, 403);
        // Promote User A to ADMIN in DB and re-login to get ADMIN JWT claim
        UUID adminRoleId = jdbc.queryForObject("SELECT id FROM roles WHERE name = 'ADMIN'", UUID.class);
        jdbc.update("INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)", UUID.fromString(userAId), adminRoleId);
        JsonNode adminLogin = postJson("/api/v1/auth/login", null, Map.of(
                "email", emailA,
                "password", "UpdatedPass2026"
        ), 200);
        String adminToken = adminLogin.at("/data/accessToken").asText();
        getJson("/api/v1/admin/analytics/overview", adminToken, 200);
        postJson("/api/v1/admin/coupons", adminToken, Map.of(
                "code", "E2ESAVE25",
                "description", "E2E Admin Test Coupon",
                "discountType", "PERCENTAGE",
                "discountValue", 25,
                "minPurchaseAmount", 100,
                "maxDiscount", 250,
                "expiresAt", "2027-12-31T23:59:59Z",
                "active", true
        ), 200);
        JsonNode auditLogs = getJson("/api/v1/admin/audit-logs", adminToken, 200);
        assertThat(auditLogs.toString()).contains("COUPON_UPSERTED").contains("E2ESAVE25");

        // Logout revokes refresh session
        postJson("/api/v1/auth/logout", tokenA, Map.of("refreshToken", activeRefreshA), 200);
        postJson("/api/v1/auth/refresh", null, Map.of("refreshToken", activeRefreshA), 401);
    }

    private JsonNode postJson(String url, String bearer, Object body, int expectedStatus) throws Exception {
        var req = post(url).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
        if (bearer != null) req.header("Authorization", "Bearer " + bearer);
        MvcResult res = mvc.perform(req).andExpect(status().is(expectedStatus)).andReturn();
        return mapper.readTree(res.getResponse().getContentAsString());
    }

    private JsonNode putJson(String url, String bearer, Object body, int expectedStatus) throws Exception {
        var req = put(url).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
        if (bearer != null) req.header("Authorization", "Bearer " + bearer);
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
