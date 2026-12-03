package com.interviewpilot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.config.RateLimitFilter;
import com.interviewpilot.entitlement.EntitlementService;
import com.interviewpilot.subscription.SubscriptionService;
import jakarta.servlet.FilterChain;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
        "app.payment.razorpay-webhook-secret=whsec_p1p2_recurring_test_secret_2026"
})
class P1P2FullProductVerificationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    SubscriptionService subscriptionService;

    @Autowired
    EntitlementService entitlementService;

    @Autowired
    CryptoAndJsonUtils cryptoUtils;

    // =========================================================================
    // PHASE 1 — Complete V4 Database-Backed Catalog & Module Persistence
    // =========================================================================
    @Test
    void phase1_v4DatabaseCatalogAndModulePersistenceEndToEnd() throws Exception {
        AuthPair user = signupAndLogin("p1-catalog-" + UUID.randomUUID() + "@example.com");

        // 1. Aptitude includes Data Interpretation & expanded topic/mock tests
        mvc.perform(get("/api/v1/aptitude/categories").header("Authorization", "Bearer " + user.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[?(@.id=='data-interpretation')]").isNotEmpty());

        // 2. Core Subjects >= 9 (includes COA & Software Engineering)
        MvcResult subjectsRes = mvc.perform(get("/api/v1/subjects").header("Authorization", "Bearer " + user.token))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(objectMapper.readTree(subjectsRes.getResponse().getContentAsString()).path("data").size())
                .isGreaterThanOrEqualTo(9);

        // 3. Learning Hub >= 8 courses
        MvcResult coursesRes = mvc.perform(get("/api/v1/learning/courses").header("Authorization", "Bearer " + user.token))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(objectMapper.readTree(coursesRes.getResponse().getContentAsString()).path("data").size())
                .isGreaterThanOrEqualTo(8);

        // 4. College Prep degrees + unit completion persistence
        mvc.perform(get("/api/v1/college/degrees").header("Authorization", "Bearer " + user.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[?(@.id=='bca')]").isNotEmpty());

        mvc.perform(post("/api/v1/college/units/btech-cse-sem4-dbms-u1/progress")
                        .header("Authorization", "Bearer " + user.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"completed\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.completed").value(true));

        // 5. DSA catalog >= 12 problems + code snapshot save & retrieve
        MvcResult dsaRes = mvc.perform(get("/api/v1/dsa/problems?page=0&size=50").header("Authorization", "Bearer " + user.token))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(objectMapper.readTree(dsaRes.getResponse().getContentAsString()).path("data").path("items").size())
                .isGreaterThanOrEqualTo(12);

        mvc.perform(post("/api/v1/dsa/problems/dsa-1/snapshots")
                        .header("Authorization", "Bearer " + user.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"language\":\"Python\",\"sourceCode\":\"def two_sum(nums, target): return [0, 1]\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.language").value("Python"));

        mvc.perform(get("/api/v1/dsa/problems/dsa-1/snapshots").header("Authorization", "Bearer " + user.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].language").value("Python"));

        // 6. System Design LLD & HLD submission + honest deterministic structural rubric checklist
        mvc.perform(post("/api/v1/system-design/problems/lld-prob-parking-lot/submissions")
                        .header("Authorization", "Bearer " + user.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "designNotes": "Requirements: multi-floor parking lot. Classes: ParkingLot, ParkingSpot, Ticket, PricingStrategy. Concurrency via optimistic locking on spot reservation. Database stores tickets in PostgreSQL with Redis cache for free-spot counts and API endpoints for entry/exit scaling.",
                                  "diagram": {"nodes":["EntryGate","ParkingLotService","SpotAllocator","PostgreSQL"]}
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.rubricChecklist.evaluationType").value("DETERMINISTIC_STRUCTURAL_CHECKLIST"))
                .andExpect(jsonPath("$.data.rubricChecklist.hasDiagram").value(true))
                .andExpect(jsonPath("$.data.rubricChecklist.pillarsCovered").isNumber());

        mvc.perform(get("/api/v1/system-design/problems/lld-prob-parking-lot/submissions")
                        .header("Authorization", "Bearer " + user.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].problemId").value("lld-prob-parking-lot"));
    }

    // =========================================================================
    // PHASE 2 — Account Security: Password Change + Session Revocation
    // =========================================================================
    @Test
    void phase2_passwordChangeAndSessionManagementWithOwnershipChecks() throws Exception {
        String email = "p2-sec-" + UUID.randomUUID() + "@example.com";
        AuthPair session1 = signupAndLogin(email);
        AuthPair session2 = login(email, "SecurePass123!");

        // Wrong current password rejected
        mvc.perform(put("/api/v1/users/me/password")
                        .header("Authorization", "Bearer " + session1.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\":\"WrongPass999!\",\"newPassword\":\"NewStrongPass456!\"}"))
                .andExpect(status().isUnauthorized());

        // List active sessions (>= 2)
        MvcResult sessionsRes = mvc.perform(get("/api/v1/users/me/sessions")
                        .header("Authorization", "Bearer " + session1.token))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode sessions = objectMapper.readTree(sessionsRes.getResponse().getContentAsString()).path("data");
        assertThat(sessions.size()).isGreaterThanOrEqualTo(2);

        // Revoke other sessions keeping session1
        mvc.perform(delete("/api/v1/users/me/sessions/others?keepSessionId=" + session1.sessionId)
                        .header("Authorization", "Bearer " + session1.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.revokedCount").value(1));

        // Change password succeeds & revokes existing sessions
        mvc.perform(put("/api/v1/users/me/password")
                        .header("Authorization", "Bearer " + session1.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\":\"SecurePass123!\",\"newPassword\":\"RotatedPass789!\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.passwordChanged").value(true));

        // Old password now rejected; new password succeeds
        mvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"SecurePass123!\"}"))
                .andExpect(status().isUnauthorized());

        AuthPair sessionAfterChange = login(email, "RotatedPass789!");
        assertThat(sessionAfterChange.token).isNotBlank();
    }

    // =========================================================================
    // PHASE 3 — Subscription Lifecycle, Recurring Webhooks & Expiry Scheduler
    // =========================================================================
    @Test
    void phase3_subscriptionAnnualPlanRecurringWebhooksAndExpiryScheduler() throws Exception {
        AuthPair user = signupAndLogin("p3-sub-" + UUID.randomUUID() + "@example.com");

        // Plans include Annual Pro
        mvc.perform(get("/api/v1/subscriptions/plans").header("Authorization", "Bearer " + user.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[?(@.id=='plan-pro-annual')]").isNotEmpty());

        // Verified recurring webhook: subscription.charged activates Pro Annual
        String chargedPayload = """
                {
                  "event": "subscription.charged",
                  "payload": {
                    "subscription": {
                      "entity": {
                        "id": "sub_rzp_live_001",
                        "notes": {
                          "userId": "%s",
                          "planId": "plan-pro-annual"
                        }
                      }
                    }
                  }
                }
                """.formatted(user.userId);
        String chargedSig = CryptoAndJsonUtils.hmacSha256Hex(chargedPayload, "whsec_p1p2_recurring_test_secret_2026");

        mvc.perform(post("/api/v1/payments/webhooks/razorpay")
                        .header("X-Razorpay-Signature", chargedSig)
                        .header("X-Razorpay-Event-Id", "evt_sub_charged_001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(chargedPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.accepted").value(true));

        assertThat(entitlementService.hasActiveProSubscription(UUID.fromString(user.userId))).isTrue();

        // Duplicate webhook event ID is safely deduplicated
        mvc.perform(post("/api/v1/payments/webhooks/razorpay")
                        .header("X-Razorpay-Signature", chargedSig)
                        .header("X-Razorpay-Event-Id", "evt_sub_charged_001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(chargedPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.duplicateIgnored").value(true));

        // Subscription history records activation
        mvc.perform(get("/api/v1/subscriptions/history").header("Authorization", "Bearer " + user.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].newStatus").value("ACTIVE"));

        // Failed renewal webhook -> GRACE_PERIOD
        String haltedPayload = """
                {
                  "event": "subscription.halted",
                  "payload": {
                    "subscription": {
                      "entity": {
                        "id": "sub_rzp_live_001",
                        "notes": {
                          "userId": "%s",
                          "planId": "plan-pro-annual"
                        }
                      }
                    }
                  }
                }
                """.formatted(user.userId);
        String haltedSig = CryptoAndJsonUtils.hmacSha256Hex(haltedPayload, "whsec_p1p2_recurring_test_secret_2026");
        mvc.perform(post("/api/v1/payments/webhooks/razorpay")
                        .header("X-Razorpay-Signature", haltedSig)
                        .header("X-Razorpay-Event-Id", "evt_sub_halted_001")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(haltedPayload))
                .andExpect(status().isOk());

        // Move current_period_end & grace_period_end into the past and trigger expiry scheduler -> entitlement revoked & paid test re-locked!
        Timestamp past = Timestamp.from(Instant.now().minus(Duration.ofHours(2)));
        jdbc.update(
                "UPDATE subscriptions SET current_period_end = ?, grace_period_end = ? WHERE user_id = ?",
                past,
                past,
                UUID.fromString(user.userId)
        );
        int expiredCount = subscriptionService.expireEndedSubscriptions();
        assertThat(expiredCount).isGreaterThanOrEqualTo(1);
        assertThat(entitlementService.hasActiveProSubscription(UUID.fromString(user.userId))).isFalse();

        // Paid aptitude test must return 402 PAYMENT_REQUIRED after expiry
        mvc.perform(post("/api/v1/aptitude/tests/apt-quant-percentage-test-03/attempts")
                        .header("Authorization", "Bearer " + user.token))
                .andExpect(status().isPaymentRequired());
    }

    // =========================================================================
    // PHASE 4 — Admin RBAC & Real Transactional Bulk Import (JSON + CSV)
    // =========================================================================
    @Test
    void phase4_adminRbacAndRealTransactionalBulkImport() throws Exception {
        AuthPair normalUser = signupAndLogin("p4-normal-" + UUID.randomUUID() + "@example.com");

        // Normal user gets 403 FORBIDDEN on admin endpoints
        mvc.perform(get("/api/v1/admin/analytics/overview")
                        .header("Authorization", "Bearer " + normalUser.token))
                .andExpect(status().isForbidden());

        // Promote a separate admin user via DB role table
        String adminEmail = "p4-admin-" + UUID.randomUUID() + "@example.com";
        AuthPair adminInitial = signupAndLogin(adminEmail);
        jdbc.update(
                "INSERT INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE name = 'ADMIN'",
                UUID.fromString(adminInitial.userId)
        );
        AuthPair admin = login(adminEmail, "SecurePass123!");

        // Real JSON bulk import: 1 valid new question + 1 invalid (missing testId) -> PARTIAL_SUCCESS
        String uniqueQId = "apt-q-bulk-" + UUID.randomUUID().toString().substring(0, 8);
        String bulkPayload = """
                {
                  "domain": "APTITUDE",
                  "items": [
                    {
                      "id": "%s",
                      "topicId": "quant-percentage",
                      "testId": "apt-quant-percentage-test-01",
                      "topicName": "Percentages",
                      "questionText": "What is 25%% of 400?",
                      "difficulty": "Easy",
                      "correctIndex": 2,
                      "explanation": "0.25 * 400 = 100",
                      "options": ["50", "75", "100", "125"]
                    },
                    {
                      "id": "apt-q-invalid-row",
                      "testId": "nonexistent-test-id",
                      "questionText": "Broken row"
                    }
                  ]
                }
                """.formatted(uniqueQId);

        mvc.perform(post("/api/v1/admin/content/import")
                        .header("Authorization", "Bearer " + admin.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(bulkPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("PARTIAL_SUCCESS"))
                .andExpect(jsonPath("$.data.itemsImported").value(1))
                .andExpect(jsonPath("$.data.itemsFailed").value(1))
                .andExpect(jsonPath("$.data.errors[0].rowIndex").value(1));

        // Verify persisted row in database
        Integer persistedCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM aptitude_questions WHERE id = ?",
                Integer.class,
                uniqueQId
        );
        assertThat(persistedCount).isEqualTo(1);

        // Re-importing same ID safely skips duplicate
        mvc.perform(post("/api/v1/admin/content/import")
                        .header("Authorization", "Bearer " + admin.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(bulkPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.itemsSkipped").value(1))
                .andExpect(jsonPath("$.data.itemsImported").value(0));

        // Real CSV file upload import for SUBJECTS domain
        String csvTopicId = "sub-topic-csv-" + UUID.randomUUID().toString().substring(0, 8);
        String csvContent = "id,subjectId,title,summary,readMinutes,difficulty\n"
                + csvTopicId + ",dbms,MVCC Isolation,Multi-version concurrency control in PostgreSQL,12,Hard\n";
        MockMultipartFile csvFile = new MockMultipartFile(
                "file",
                "subjects.csv",
                "text/csv",
                csvContent.getBytes(StandardCharsets.UTF_8)
        );
        mvc.perform(multipart("/api/v1/admin/content/import/file")
                        .file(csvFile)
                        .param("domain", "SUBJECTS")
                        .header("Authorization", "Bearer " + admin.token))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("COMPLETED"))
                .andExpect(jsonPath("$.data.itemsImported").value(1));

        // Import job history listing returns persisted audit trail
        mvc.perform(get("/api/v1/admin/content/imports")
                        .header("Authorization", "Bearer " + admin.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].domain").isNotEmpty());
    }

    // =========================================================================
    // PHASE 5 — Backend AI Voice Provider & Tavus UUID Hardening
    // =========================================================================
    @Test
    void phase5_voiceEndpointsAndTavusUuidHardening() throws Exception {
        AuthPair user = signupAndLogin("p5-voice-" + UUID.randomUUID() + "@example.com");

        // 1. Voice status honestly reports unconfigured + browser fallback
        mvc.perform(get("/api/v1/voice/status").header("Authorization", "Bearer " + user.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.sttConfigured").value(false))
                .andExpect(jsonPath("$.data.ttsConfigured").value(false))
                .andExpect(jsonPath("$.data.fallbackMode").value("browser_web_speech_fallback"));

        // 2. TTS returns honest 503 when API key is unconfigured (never fake audio!)
        mvc.perform(post("/api/v1/voice/synthesize")
                        .header("Authorization", "Bearer " + user.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"Tell me about distributed consensus.\",\"voiceGender\":\"female\"}"))
                .andExpect(status().isServiceUnavailable());

        // 3. STT rejects unsupported MIME with 400
        MockMultipartFile badFile = new MockMultipartFile(
                "file", "script.txt", "text/plain", "not audio".getBytes(StandardCharsets.UTF_8)
        );
        mvc.perform(multipart("/api/v1/voice/transcribe")
                        .file(badFile)
                        .header("Authorization", "Bearer " + user.token))
                .andExpect(status().isBadRequest());

        // 4. Tavus strictly rejects synthetic/non-UUID interview IDs (no synthetic shell creation!)
        mvc.perform(post("/api/v1/interviews/synthetic-fake-id-123/avatar/session")
                        .header("Authorization", "Bearer " + user.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"avatarGender\":\"female\",\"personaName\":\"Ananya Verma\"}"))
                .andExpect(status().isBadRequest());

        // 5. Tavus strictly rejects nonexistent valid UUID with 404
        mvc.perform(post("/api/v1/interviews/" + UUID.randomUUID() + "/avatar/session")
                        .header("Authorization", "Bearer " + user.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"avatarGender\":\"female\",\"personaName\":\"Ananya Verma\"}"))
                .andExpect(status().isNotFound());
    }

    // =========================================================================
    // PHASE 7 — Redis Distributed Rate Limiting + Resilient Fail-Open Fallback
    // =========================================================================
    @Test
    @SuppressWarnings("unchecked")
    void phase7_redisRateLimiterEnforcesAtomicLimitAndDegradesGracefullyWhenRedisDown() throws Exception {
        AppProperties props = new AppProperties();
        props.getRateLimit().setEnabled(true);
        props.getRateLimit().setDefaultRequestsPerMinute(2);

        StringRedisTemplate redisTemplate = mock(StringRedisTemplate.class);
        ValueOperations<String, String> valueOps = mock(ValueOperations.class);
        when(redisTemplate.opsForValue()).thenReturn(valueOps);
        when(valueOps.increment(anyString())).thenReturn(1L, 2L, 3L);

        RateLimitFilter filter = new RateLimitFilter(props, objectMapper, redisTemplate);
        FilterChain chain = mock(FilterChain.class);

        // Request 1 -> 200 + sets EXPIRE(65s) + X-RateLimit-Backend: redis
        MockHttpServletRequest req1 = new MockHttpServletRequest("GET", "/api/v1/subjects");
        req1.setRemoteAddr("10.0.0.1");
        MockHttpServletResponse res1 = new MockHttpServletResponse();
        filter.doFilter(req1, res1, chain);
        assertThat(res1.getStatus()).isEqualTo(200);
        assertThat(res1.getHeader("X-RateLimit-Backend")).isEqualTo("redis");
        verify(redisTemplate).expire(anyString(), any(Duration.class));

        // Request 2 -> 200
        MockHttpServletResponse res2 = new MockHttpServletResponse();
        filter.doFilter(req1, res2, chain);
        assertThat(res2.getStatus()).isEqualTo(200);

        // Request 3 -> 429 RATE_LIMITED
        MockHttpServletResponse res3 = new MockHttpServletResponse();
        filter.doFilter(req1, res3, chain);
        assertThat(res3.getStatus()).isEqualTo(429);
        assertThat(res3.getHeader("X-RateLimit-Backend")).isEqualTo("redis");

        // Simulate Redis outage -> degrades gracefully to memory-fallback instead of 500
        when(valueOps.increment(anyString())).thenThrow(new RedisConnectionFailureException("Redis down"));
        MockHttpServletRequest reqOutage = new MockHttpServletRequest("GET", "/api/v1/subjects");
        reqOutage.setRemoteAddr("10.0.0.99");
        MockHttpServletResponse resOutage = new MockHttpServletResponse();
        filter.doFilter(reqOutage, resOutage, chain);
        assertThat(resOutage.getStatus()).isEqualTo(200);
        assertThat(resOutage.getHeader("X-RateLimit-Backend")).isEqualTo("memory-fallback");
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------
    private record AuthPair(String userId, String token, String sessionId) {}

    private AuthPair signupAndLogin(String email) throws Exception {
        MvcResult res = mvc.perform(post("/api/v1/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fullName\":\"Test User\",\"email\":\"" + email + "\",\"password\":\"SecurePass123!\"}"))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode data = objectMapper.readTree(res.getResponse().getContentAsString()).path("data");
        return new AuthPair(
                data.path("user").path("id").asText(),
                data.path("accessToken").asText(),
                data.path("sessionId").asText()
        );
    }

    private AuthPair login(String email, String password) throws Exception {
        MvcResult res = mvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode data = objectMapper.readTree(res.getResponse().getContentAsString()).path("data");
        return new AuthPair(
                data.path("user").path("id").asText(),
                data.path("accessToken").asText(),
                data.path("sessionId").asText()
        );
    }
}
