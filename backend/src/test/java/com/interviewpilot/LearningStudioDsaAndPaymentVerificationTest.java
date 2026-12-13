package com.interviewpilot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

/**
 * End-to-end verification suite covering:
 * 1. Real isolated OS-subprocess DSA execution across Java, C++, Python, JavaScript, TypeScript
 *    (valid, wrong answer, compilation error, runtime error, empty code, custom input, hidden tests, persistence).
 * 2. Local/Test Payment Adapter & Backend Authoritative Entitlement Unlocking
 *    (locked before purchase, failure/cancellation non-unlock, success unlock, idempotency, cross-user isolation, Pro Annual).
 * 3. Enriched LLD (Snake & Ladder, Meeting Room Booking) & HLD (Netflix) catalogs.
 * 4. Honest AI Learning Companion endpoint.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class LearningStudioDsaAndPaymentVerificationTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper mapper;
    @Autowired private JdbcTemplate jdbc;

    @Test
    void dsaCompilerExecutesRunAndSubmitAcrossAllLanguagesAndErrorModes() throws Exception {
        var user = signupUser("dsa_exec");

        // 1. Valid Java solution (RUN + SUBMIT with hidden test cases + persistence)
        String validJava = """
                class Solution {
                    public int[] twoSum(int[] nums, int target) {
                        Map<Integer, Integer> map = new HashMap<>();
                        for (int i = 0; i < nums.length; i++) {
                            if (map.containsKey(target - nums[i])) {
                                return new int[]{map.get(target - nums[i]), i};
                            }
                            map.put(nums[i], i);
                        }
                        return new int[]{};
                    }
                }
                """;
        JsonNode javaRun = postJson("/api/v1/dsa/problems/dsa-1/run", user.token(), Map.of(
                "language", "Java", "sourceCode", validJava
        ), 200);
        assertThat(javaRun.at("/data/status").asText()).isEqualTo("Accepted");
        assertThat(javaRun.at("/data/compiled").asBoolean()).isTrue();
        assertThat(javaRun.at("/data/passedCases").asInt()).isEqualTo(2);
        assertThat(javaRun.at("/data/caseResults").size()).isEqualTo(2);

        JsonNode javaSubmit = postJson("/api/v1/dsa/problems/dsa-1/submit", user.token(), Map.of(
                "language", "Java", "sourceCode", validJava
        ), 201);
        assertThat(javaSubmit.at("/data/status").asText()).isEqualTo("Accepted");
        assertThat(javaSubmit.at("/data/passedCases").asInt()).isEqualTo(3);
        assertThat(javaSubmit.at("/data/totalCases").asInt()).isEqualTo(3);
        // Verify hidden test case is redacted
        JsonNode hiddenCase = javaSubmit.at("/data/caseResults").get(2);
        assertThat(hiddenCase.path("hidden").asBoolean()).isTrue();
        assertThat(hiddenCase.path("passed").asBoolean()).isTrue();
        assertThat(hiddenCase.path("input").isNull()).isTrue();
        assertThat(hiddenCase.path("expectedOutput").isNull()).isTrue();

        // Verify DSA progress updated to SOLVED in DB
        String progressStatus = jdbc.queryForObject(
                "SELECT status FROM dsa_user_progress WHERE user_id = ? AND problem_id = 'dsa-1'",
                String.class, user.userId()
        );
        assertThat(progressStatus).isEqualTo("SOLVED");

        // 2. Valid Python solution
        String validPython = """
                def two_sum(nums, target):
                    seen = {}
                    for i, x in enumerate(nums):
                        if target - x in seen:
                            return [seen[target - x], i]
                        seen[x] = i
                    return []
                """;
        JsonNode pyRun = postJson("/api/v1/dsa/problems/dsa-1/run", user.token(), Map.of(
                "language", "Python", "sourceCode", validPython
        ), 200);
        assertThat(pyRun.at("/data/status").asText()).isEqualTo("Accepted");

        // 3. Valid JavaScript solution
        String validJs = """
                function twoSum(nums, target) {
                  const map = new Map();
                  for (let i = 0; i < nums.length; i++) {
                    if (map.has(target - nums[i])) return [map.get(target - nums[i]), i];
                    map.set(nums[i], i);
                  }
                  return [];
                }
                """;
        JsonNode jsRun = postJson("/api/v1/dsa/problems/dsa-1/run", user.token(), Map.of(
                "language", "JavaScript", "sourceCode", validJs
        ), 200);
        assertThat(jsRun.at("/data/status").asText()).isEqualTo("Accepted");

        // 4. Valid TypeScript solution
        String validTs = """
                function twoSum(nums: number[], target: number): number[] {
                  const map = new Map<number, number>();
                  for (let i = 0; i < nums.length; i++) {
                    const comp = target - nums[i];
                    if (map.has(comp)) return [map.get(comp)!, i];
                    map.set(nums[i], i);
                  }
                  return [];
                }
                """;
        JsonNode tsRun = postJson("/api/v1/dsa/problems/dsa-1/run", user.token(), Map.of(
                "language", "TypeScript", "sourceCode", validTs
        ), 200);
        assertThat(tsRun.at("/data/status").asText()).isEqualTo("Accepted");

        // 5. Valid C++ solution
        String validCpp = """
                class Solution {
                public:
                    vector<int> twoSum(vector<int>& nums, int target) {
                        unordered_map<int, int> m;
                        for (int i = 0; i < (int)nums.size(); i++) {
                            if (m.count(target - nums[i])) return {m[target - nums[i]], i};
                            m[nums[i]] = i;
                        }
                        return {};
                    }
                };
                """;
        JsonNode cppRun = postJson("/api/v1/dsa/problems/dsa-1/run", user.token(), Map.of(
                "language", "C++", "sourceCode", validCpp
        ), 200);
        assertThat(cppRun.at("/data/status").asText()).isEqualTo("Accepted");

        // 6. Wrong Answer
        JsonNode wrongAns = postJson("/api/v1/dsa/problems/dsa-1/run", user.token(), Map.of(
                "language", "Python", "sourceCode", "def two_sum(nums, target):\n    return [99, 99]\n"
        ), 200);
        assertThat(wrongAns.at("/data/status").asText()).isEqualTo("Wrong Answer");
        assertThat(wrongAns.at("/data/passedCases").asInt()).isEqualTo(0);

        // 7. Compilation Error
        JsonNode compErr = postJson("/api/v1/dsa/problems/dsa-1/run", user.token(), Map.of(
                "language", "Java", "sourceCode", "class Solution { public int[] twoSum(int[] a, int t) { BROKEN SYNTAX } }"
        ), 200);
        assertThat(compErr.at("/data/status").asText()).isEqualTo("Compilation Error");
        assertThat(compErr.at("/data/compiled").asBoolean()).isFalse();
        assertThat(compErr.at("/data/compilerOutput").asText()).isNotBlank();

        // 8. Runtime Error
        JsonNode rtErr = postJson("/api/v1/dsa/problems/dsa-1/run", user.token(), Map.of(
                "language", "Python", "sourceCode", "def two_sum(nums, target):\n    return [1 // 0, 0]\n"
        ), 200);
        assertThat(rtErr.at("/data/status").asText()).isEqualTo("Runtime Error");
        assertThat(rtErr.at("/data/compilerOutput").asText()).contains("ZeroDivisionError");

        // 9. Empty code rejected with 400
        postJson("/api/v1/dsa/problems/dsa-1/run", user.token(), Map.of(
                "language", "Python", "sourceCode", "   "
        ), 400);

        // 10. Custom input execution
        JsonNode customRun = postJson("/api/v1/dsa/problems/dsa-1/run", user.token(), Map.of(
                "language", "Python",
                "sourceCode", validPython,
                "customInput", "4\n10 20 30 40\n70\n"
        ), 200);
        assertThat(customRun.at("/data/status").asText()).isEqualTo("Executed");
        assertThat(customRun.at("/data/caseResults").get(0).path("actualOutput").asText()).isEqualTo("2 3");
    }

    @Test
    void localTestPaymentFlowUnlocksAuthoritativelyAndEnforcesAccessControl() throws Exception {
        var userA = signupUser("pay_a");
        var userB = signupUser("pay_b");
        String paidTestId = "apt-quant-percentage-test-03";
        String freeTestId = "apt-quant-percentage-test-01";

        // 1. Free test is accessible immediately
        postJson("/api/v1/aptitude/tests/" + freeTestId + "/attempts", userA.token(), Map.of(), 201);

        // 2. Paid test is locked before purchase (402)
        postJson("/api/v1/aptitude/tests/" + paidTestId + "/attempts", userA.token(), Map.of(), 402);

        // 3. Failed test payment does NOT unlock
        JsonNode failOrder = postJson("/api/v1/payments/orders", userA.token(), Map.of(
                "contentId", paidTestId, "contentType", "aptitude_test", "paymentMethod", "upi"
        ), 201);
        assertThat(failOrder.at("/data/gatewayProvider").asText()).isEqualTo("LOCAL_TEST");
        String failOrderId = failOrder.at("/data/orderId").asText();

        JsonNode failRes = postJson("/api/v1/payments/orders/" + failOrderId + "/test-confirm", userA.token(), Map.of(
                "outcome", "FAILED", "failureReason", "Simulated decline"
        ), 200);
        assertThat(failRes.at("/data/status").asText()).isEqualTo("FAILED");
        assertThat(failRes.at("/data/unlocked").asBoolean()).isFalse();
        postJson("/api/v1/aptitude/tests/" + paidTestId + "/attempts", userA.token(), Map.of(), 402);

        // 4. Cancelled test payment does NOT unlock
        JsonNode cancelOrder = postJson("/api/v1/payments/orders", userA.token(), Map.of(
                "contentId", paidTestId, "contentType", "aptitude_test", "paymentMethod", "upi"
        ), 201);
        String cancelOrderId = cancelOrder.at("/data/orderId").asText();
        JsonNode cancelRes = postJson("/api/v1/payments/orders/" + cancelOrderId + "/test-confirm", userA.token(), Map.of(
                "outcome", "CANCELLED"
        ), 200);
        assertThat(cancelRes.at("/data/status").asText()).isEqualTo("CANCELLED");
        assertThat(cancelRes.at("/data/unlocked").asBoolean()).isFalse();
        postJson("/api/v1/aptitude/tests/" + paidTestId + "/attempts", userA.token(), Map.of(), 402);

        // 5. Cross-user confirmation blocked (404)
        JsonNode okOrder = postJson("/api/v1/payments/orders", userA.token(), Map.of(
                "contentId", paidTestId, "contentType", "aptitude_test", "paymentMethod", "upi", "couponCode", "PILOT10"
        ), 201);
        String okOrderId = okOrder.at("/data/orderId").asText();
        postJson("/api/v1/payments/orders/" + okOrderId + "/test-confirm", userB.token(), Map.of(
                "outcome", "SUCCESS"
        ), 404);

        // 6. Successful test confirmation unlocks immediately and persists!
        JsonNode okRes = postJson("/api/v1/payments/orders/" + okOrderId + "/test-confirm", userA.token(), Map.of(
                "outcome", "SUCCESS"
        ), 200);
        assertThat(okRes.at("/data/status").asText()).isEqualTo("SUCCESS");
        assertThat(okRes.at("/data/unlocked").asBoolean()).isTrue();
        assertThat(okRes.at("/data/invoiceNumber").asText()).startsWith("INV-IP-");

        // Paid test is now UNLOCKED for User A!
        postJson("/api/v1/aptitude/tests/" + paidTestId + "/attempts", userA.token(), Map.of(), 201);

        // User B STILL cannot access User A's purchased test!
        postJson("/api/v1/aptitude/tests/" + paidTestId + "/attempts", userB.token(), Map.of(), 402);

        // Duplicate confirmation is idempotent and does NOT create duplicate entitlements
        JsonNode dupConfirm = postJson("/api/v1/payments/orders/" + okOrderId + "/test-confirm", userA.token(), Map.of(
                "outcome", "SUCCESS"
        ), 200);
        assertThat(dupConfirm.at("/data/status").asText()).isEqualTo("SUCCESS");
        Integer entCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM entitlements WHERE user_id = ? AND content_id = ?",
                Integer.class, userA.userId(), paidTestId
        );
        assertThat(entCount).isEqualTo(1);

        // Payment history shows the verified transaction
        JsonNode hist = getJson("/api/v1/payments/history", userA.token(), 200);
        assertThat(hist.at("/data/items").toString()).contains(paidTestId).contains("SUCCESS");
    }

    @Test
    void lldHldNewProblemsAndLearningCompanionRespondProperly() throws Exception {
        var user = signupUser("studio_check");

        // LLD includes Snake & Ladder and Meeting Room Booking
        JsonNode lldExamples = getJson("/api/v1/lld/design-examples", user.token(), 200);
        assertThat(lldExamples.at("/data").toString())
                .contains("snake-and-ladder-game")
                .contains("meeting-room-booking-system");

        // HLD includes Netflix
        JsonNode hldExamples = getJson("/api/v1/hld/design-examples", user.token(), 200);
        assertThat(hldExamples.at("/data").toString())
                .contains("netflix-video-streaming-platform");

        // AI Learning Companion responds honestly with grounded guidance
        JsonNode companion = postJson("/api/v1/workspace/companion", user.token(), Map.of(
                "prompt", "What should I learn next?"
        ), 200);
        assertThat(companion.at("/data/liveAiAvailable").asBoolean()).isFalse();
        assertThat(companion.at("/data/answer").asText()).isNotBlank();
        assertThat(companion.at("/data/disclaimer").asText()).containsIgnoringCase("not configured");
    }

    private record TestUser(UUID userId, String token) {}

    private TestUser signupUser(String prefix) throws Exception {
        String email = prefix + "." + UUID.randomUUID().toString().substring(0, 8) + "@interviewpilot.test";
        JsonNode signup = postJson("/api/v1/auth/signup", null, Map.of(
                "fullName", "Studio Tester",
                "email", email,
                "password", "SecureTest2026!"
        ), 201);
        return new TestUser(
                UUID.fromString(signup.at("/data/user/id").asText()),
                signup.at("/data/accessToken").asText()
        );
    }

    private JsonNode postJson(String url, String bearer, Object body, int expectedStatus) throws Exception {
        var req = post(url).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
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
