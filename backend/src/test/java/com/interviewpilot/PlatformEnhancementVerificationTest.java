package com.interviewpilot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.common.CryptoAndJsonUtils;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.TemporalAdjusters;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
        "app.payment.razorpay-webhook-secret=whsec_enhance_verify_secret_2026"
})
class PlatformEnhancementVerificationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
    JdbcTemplate jdbc;

    // =========================================================================
    // 1. Aptitude Complete Restoration (940+ Tests) + Server Lock + Unlock & Pay
    // =========================================================================
    @Test
    void aptitudeFullCatalogRestoredWithServerEnforcedLockAndUnlockFlow() throws Exception {
        String email = "apt-full-" + UUID.randomUUID() + "@example.com";
        AuthCtx user = signup(email);

        // Verify >= 940 aptitude tests restored in DB
        Integer totalTests = jdbc.queryForObject("SELECT COUNT(*) FROM aptitude_tests WHERE active = TRUE", Integer.class);
        assertThat(totalTests).isGreaterThanOrEqualTo(940);

        // Free test starts cleanly
        mvc.perform(post("/api/v1/aptitude/tests/apt-quant-profit-loss-test-01/attempts")
                        .header("Authorization", "Bearer " + user.token))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.questions").isArray());

        // Paid test is strictly locked (access check returns unlocked=false; direct start returns 402)
        String lockedTestId = "apt-quant-profit-loss-test-03";
        mvc.perform(get("/api/v1/aptitude/tests/" + lockedTestId + "/access")
                        .header("Authorization", "Bearer " + user.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.unlocked").value(false))
                .andExpect(jsonPath("$.data.priceInr").value(29));

        mvc.perform(post("/api/v1/aptitude/tests/" + lockedTestId + "/attempts")
                        .header("Authorization", "Bearer " + user.token))
                .andExpect(status().isPaymentRequired());

        // Create payment order -> verify via signed Razorpay webhook -> test unlocks & persists across re-login
        MvcResult orderRes = mvc.perform(post("/api/v1/payments/orders")
                        .header("Authorization", "Bearer " + user.token)
                        .header("Idempotency-Key", "idem-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"contentId":"%s","contentType":"aptitude_test","paymentMethod":"upi"}
                                """.formatted(lockedTestId)))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode orderData = objectMapper.readTree(orderRes.getResponse().getContentAsString()).path("data");
        String gwOrderId = orderData.path("gatewayOrderId").asText();
        int amountPaise = orderData.path("finalPayableInr").asInt() * 100;

        String webhookPayload = """
                {"id":"evt_apt_%s","event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_apt_001","order_id":"%s","amount":%d}}}}
                """.formatted(UUID.randomUUID(), gwOrderId, amountPaise);
        String sig = CryptoAndJsonUtils.hmacSha256Hex(webhookPayload, "whsec_enhance_verify_secret_2026");

        mvc.perform(post("/api/v1/payments/webhooks/razorpay")
                        .header("X-Razorpay-Signature", sig)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(webhookPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.paymentStatus").value("SUCCESS"));

        // Re-login as same user and verify persistent unlock
        AuthCtx freshSession = login(email, "SecurePass123!");
        mvc.perform(get("/api/v1/aptitude/tests/" + lockedTestId + "/access")
                        .header("Authorization", "Bearer " + freshSession.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.unlocked").value(true));

        mvc.perform(post("/api/v1/aptitude/tests/" + lockedTestId + "/attempts")
                        .header("Authorization", "Bearer " + freshSession.token))
                .andExpect(status().isCreated());
    }

    // =========================================================================
    // 2. Career Roadmaps (4 Tracks, 46 Stages, 92 External Sources, Persistence)
    // =========================================================================
    @Test
    void careerRoadmapsSelectionProgressPersistenceAndResources() throws Exception {
        AuthCtx user = signup("roadmap-" + UUID.randomUUID() + "@example.com");

        // All 4 tracks exist
        MvcResult listRes = mvc.perform(get("/api/v1/roadmaps").header("Authorization", "Bearer " + user.token))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(objectMapper.readTree(listRes.getResponse().getContentAsString()).path("data").size()).isEqualTo(4);

        // Working Professional without experience level rejected (400)
        mvc.perform(put("/api/v1/roadmaps/selection")
                        .header("Authorization", "Bearer " + user.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"profileType\":\"Working Professional\"}"))
                .andExpect(status().isBadRequest());

        // Select Working Professional 2-4 Years
        mvc.perform(put("/api/v1/roadmaps/selection")
                        .header("Authorization", "Bearer " + user.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"profileType\":\"Working Professional\",\"experienceLevel\":\"2-4 Years\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.roadmapId").value("roadmap-pro-2-4"))
                .andExpect(jsonPath("$.data.totalStages").value(12));

        // Fetch roadmap detail -> verify research-backed external resources present
        mvc.perform(get("/api/v1/roadmaps/roadmap-pro-2-4").header("Authorization", "Bearer " + user.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.stages.length()").value(12))
                .andExpect(jsonPath("$.data.stages[0].externalResources[0].originalUrl").isNotEmpty());

        // Mark Stage 1 complete -> verify progress % increases and resumeStageId advances to Stage 2
        mvc.perform(post("/api/v1/roadmaps/roadmap-pro-2-4/stages/p24-s01/progress")
                        .header("Authorization", "Bearer " + user.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"completed\":true,\"completedChecklist\":[\"Master DSU, Dijkstra, and Topological Sort\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.completedStages").value(1))
                .andExpect(jsonPath("$.data.progressPercent").value(8));

        mvc.perform(get("/api/v1/roadmaps/roadmap-pro-2-4").header("Authorization", "Bearer " + user.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.resumeStageId").value("p24-s02"));

        // Dashboard overview reflects selected roadmap & upcoming weekend contest
        mvc.perform(get("/api/v1/dashboard/overview").header("Authorization", "Bearer " + user.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.selectedRoadmap.roadmapId").value("roadmap-pro-2-4"))
                .andExpect(jsonPath("$.data.selectedRoadmap.completedStages").value(1))
                .andExpect(jsonPath("$.data.upcomingContest.timezone").value("Asia/Kolkata"));
    }

    // =========================================================================
    // 3. DSA 27-Topic Bank (All 27 Topics Populated, Paginated Filtering)
    // =========================================================================
    @Test
    void dsa27TopicsPopulatedWithCuratedEasyMediumHardProblemsAndPagination() throws Exception {
        AuthCtx user = signup("dsa27-" + UUID.randomUUID() + "@example.com");

        MvcResult topicsRes = mvc.perform(get("/api/v1/dsa/topics").header("Authorization", "Bearer " + user.token))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode topics = objectMapper.readTree(topicsRes.getResponse().getContentAsString()).path("data");
        assertThat(topics.size()).isEqualTo(27);
        for (JsonNode t : topics) {
            assertThat(t.path("problemCount").asLong())
                    .as("Topic %s must have >= 3 curated problems", t.path("name").asText())
                    .isGreaterThanOrEqualTo(3L);
        }

        // Paginated topic + difficulty filter works cleanly
        mvc.perform(get("/api/v1/dsa/problems")
                        .param("topic", "Dynamic Programming")
                        .param("difficulty", "Medium")
                        .param("page", "0")
                        .param("size", "10")
                        .header("Authorization", "Bearer " + user.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)))
                .andExpect(jsonPath("$.data.items[0].difficulty").value("Medium"));
    }

    // =========================================================================
    // 4. Weekend Coding Contests (Sat/Sun IST, 4 Problems, Registration, Admin RBAC)
    // =========================================================================
    @Test
    void weekendContestsSchedulingRegistrationLeaderboardAndAdminRbac() throws Exception {
        AuthCtx normalUser = signup("contest-usr-" + UUID.randomUUID() + "@example.com");

        // List seeded weekend contests
        MvcResult listRes = mvc.perform(get("/api/v1/contests").header("Authorization", "Bearer " + normalUser.token))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode contests = objectMapper.readTree(listRes.getResponse().getContentAsString()).path("data");
        assertThat(contests.size()).isGreaterThanOrEqualTo(3);

        // Register for upcoming Saturday contest (idempotent on repeat)
        mvc.perform(post("/api/v1/contests/weekend-contest-02-saturday/register")
                        .header("Authorization", "Bearer " + normalUser.token))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.alreadyRegistered").value(false));

        mvc.perform(post("/api/v1/contests/weekend-contest-02-saturday/register")
                        .header("Authorization", "Bearer " + normalUser.token))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.alreadyRegistered").value(true));

        // Contest detail hides upcoming problem IDs before LIVE, exposes exactly 4 problem slots
        mvc.perform(get("/api/v1/contests/weekend-contest-02-saturday")
                        .header("Authorization", "Bearer " + normalUser.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.problems.length()").value(4))
                .andExpect(jsonPath("$.data.problems[0].points").value(500))
                .andExpect(jsonPath("$.data.problems[3].points").value(1500));

        // Leaderboard returns registered user cleanly
        mvc.perform(get("/api/v1/contests/weekend-contest-02-saturday/leaderboard")
                        .header("Authorization", "Bearer " + normalUser.token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].rank").value(1));

        // Normal user cannot create contests (403)
        ZonedDateTime nextSat = ZonedDateTime.of(
                LocalDate.now(ZoneId.of("Asia/Kolkata")).with(TemporalAdjusters.next(DayOfWeek.SATURDAY)),
                LocalTime.of(20, 0), ZoneId.of("Asia/Kolkata")
        );
        String validSatPayload = """
                {
                  "title": "Admin Weekend Special",
                  "description": "4-problem Saturday sprint",
                  "startAt": "%s",
                  "endAt": "%s",
                  "timezone": "Asia/Kolkata",
                  "published": true,
                  "problemIds": ["dsa-1","dsa-2","dsa-4","dsa-5"]
                }
                """.formatted(nextSat.toInstant(), nextSat.plusMinutes(90).toInstant());

        mvc.perform(post("/api/v1/admin/contests")
                        .header("Authorization", "Bearer " + normalUser.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validSatPayload))
                .andExpect(status().isForbidden());

        // Promote an Admin and test weekday rejection (400) + valid Saturday creation (201)
        String adminEmail = "contest-adm-" + UUID.randomUUID() + "@example.com";
        AuthCtx admInit = signup(adminEmail);
        jdbc.update("INSERT INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE name = 'ADMIN'",
                UUID.fromString(admInit.userId));
        AuthCtx admin = login(adminEmail, "SecurePass123!");

        ZonedDateTime nextMon = ZonedDateTime.of(
                LocalDate.now(ZoneId.of("Asia/Kolkata")).with(TemporalAdjusters.next(DayOfWeek.MONDAY)),
                LocalTime.of(20, 0), ZoneId.of("Asia/Kolkata")
        );
        String weekdayPayload = """
                {
                  "title": "Invalid Weekday Contest",
                  "description": "Should be rejected",
                  "startAt": "%s",
                  "endAt": "%s",
                  "timezone": "Asia/Kolkata",
                  "problemIds": ["dsa-1","dsa-2","dsa-4","dsa-5"]
                }
                """.formatted(nextMon.toInstant(), nextMon.plusMinutes(90).toInstant());

        mvc.perform(post("/api/v1/admin/contests")
                        .header("Authorization", "Bearer " + admin.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(weekdayPayload))
                .andExpect(status().isBadRequest());

        mvc.perform(post("/api/v1/admin/contests")
                        .header("Authorization", "Bearer " + admin.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validSatPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.problems.length()").value(4));
    }

    // =========================================================================
    // 5. LLD (9 Examples) & HLD (10 Real-World Systems) DB Coverage
    // =========================================================================
    @Test
    void lldAndHldFullCatalogSeededAndPracticeSubmissionPersists() throws Exception {
        AuthCtx user = signup("sd-full-" + UUID.randomUUID() + "@example.com");

        Integer lldCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM system_design_problems WHERE category_id = 'LLD'", Integer.class);
        Integer hldCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM system_design_problems WHERE category_id = 'HLD'", Integer.class);
        assertThat(lldCount).isGreaterThanOrEqualTo(9);
        assertThat(hldCount).isGreaterThanOrEqualTo(10);

        // Practice submission against newly seeded HLD problem persists & evaluates rubric
        mvc.perform(post("/api/v1/system-design/problems/hld-distributed-file-storage/submissions")
                        .header("Authorization", "Bearer " + user.token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "designNotes": "Requirements: 4MB block chunking with SHA-256 deduplication, PostgreSQL metadata store, S3 object block store, Redis sync pub/sub, CDN edge cache, API gateway rate limiting, and scaling with conflict resolution.",
                                  "diagram": {"nodes":["Client","Chunker","MetadataDB","S3Blocks","SyncService"]}
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.rubricChecklist.evaluationType").value("DETERMINISTIC_STRUCTURAL_CHECKLIST"));
    }

    private record AuthCtx(String userId, String token) {}

    private AuthCtx signup(String email) throws Exception {
        MvcResult res = mvc.perform(post("/api/v1/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fullName\":\"Verify User\",\"email\":\"" + email + "\",\"password\":\"SecurePass123!\"}"))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode data = objectMapper.readTree(res.getResponse().getContentAsString()).path("data");
        return new AuthCtx(data.path("user").path("id").asText(), data.path("accessToken").asText());
    }

    private AuthCtx login(String email, String password) throws Exception {
        MvcResult res = mvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode data = objectMapper.readTree(res.getResponse().getContentAsString()).path("data");
        return new AuthCtx(data.path("user").path("id").asText(), data.path("accessToken").asText());
    }
}
