package com.interviewpilot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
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

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AiInterview15TurnHardeningTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper mapper;
    @Autowired private JdbcTemplate jdbc;

    @Test
    void fifteenConsecutiveInterviewTurnsPreserveContextDeduplicateAndGenerateEvidenceReport() throws Exception {
        String email = "int15." + UUID.randomUUID().toString().substring(0, 6) + "@interviewpilot.test";
        JsonNode signup = postJson("/api/v1/auth/signup", null, Map.of(
                "fullName", "Ankit Rao", "email", email, "password", "InterviewPass2026"
        ), 201);
        String token = signup.at("/data/accessToken").asText();

        JsonNode created = postJson("/api/v1/interviews", token, Map.of(
                "role", "Senior Java Backend Engineer",
                "experience", "4-6 years",
                "type", "Technical + DSA",
                "difficulty", "Medium",
                "durationMinutes", 45,
                "language", "Java",
                "topics", List.of("HashMap", "Concurrency", "PostgreSQL", "System Design"),
                "avatarGender", "female"
        ), 201);
        String interviewId = created.at("/data/interviewId").asText();
        assertThat(created.at("/data/openingTurn/directive/spokenText").asText()).isNotBlank();

        List<String> candidateTurns = List.of(
                "Hi Ananya, I have 5 years building Java 21 Spring Boot services with PostgreSQL and Kafka.",
                "Recently I redesigned our billing pipeline to enforce webhook idempotency using unique gateway event keys.",
                "In Java HashMap, buckets treeify into red-black trees when a bin exceeds 8 entries and table capacity is at least 64.",
                "For thread-safe concurrent caching I prefer ConcurrentHashMap with computeIfAbsent to avoid lock contention across segments.",
                "For Two Sum, a brute-force nested loop is O(N^2), whereas a single-pass HashMap lookup reduces time complexity to O(N) with O(N) space.",
                "Edge cases include duplicate numbers like [3,3] with target 6, negative values, and integer overflow on large sums.",
                "In PostgreSQL, MVCC lets readers see a consistent snapshot without blocking concurrent writers, and we use B-Tree indexes for range predicates.",
                "To avoid lost updates under high concurrency, I combine optimistic locking via @Version with idempotent retry keys.",
                "When scaling read-heavy endpoints, I put Redis cache-aside in front of PostgreSQL with jittered TTLs to prevent cache stampedes.",
                "For distributed rate limiting across pods, I run an atomic Redis Lua token-bucket script instead of separate GET and INCR calls.",
                "With Kafka consumers, we commit offsets only after durable database writes and route poison messages to a dead-letter topic.",
                "In Spring transactions, self-invocation bypasses the AOP proxy so transactional boundaries belong on separate beans or explicit TransactionTemplate.",
                "For observability, every HTTP request carries an X-Correlation-Id in MDC logs plus Prometheus latency histograms.",
                "I will write a clean Java solution using a HashMap and walk through each line and space-time trade-off.",
                "Thank you for the interview — I would love to ask about how your engineering team handles zero-downtime schema migrations."
        );

        int prevTurnNumber = 0;
        for (int i = 0; i < candidateTurns.size(); i++) {
            String idem = "turn_15_idem_" + interviewId + "_" + (i + 1);
            JsonNode resp = postJson("/api/v1/interviews/" + interviewId + "/turns", token, Map.of(
                    "candidateMessage", candidateTurns.get(i),
                    "idempotencyKey", idem
            ), 200);

            assertThat(resp.at("/data/duplicateIgnored").asBoolean()).isFalse();
            int turnNum = resp.at("/data/turnNumber").asInt();
            assertThat(turnNum).isGreaterThan(prevTurnNumber);
            prevTurnNumber = turnNum;

            String spokenText = resp.at("/data/directive/spokenText").asText();
            assertThat(spokenText).isNotBlank();
            assertThat(spokenText.length()).isGreaterThan(20);

            // Replay exact idempotencyKey on turn 5 & 10 to prove zero duplicate AI responses
            if (i == 4 || i == 9) {
                JsonNode dup = postJson("/api/v1/interviews/" + interviewId + "/turns", token, Map.of(
                        "candidateMessage", candidateTurns.get(i),
                        "idempotencyKey", idem
                ), 200);
                assertThat(dup.at("/data/duplicateIgnored").asBoolean()).isTrue();
                assertThat(dup.at("/data/turnNumber").asInt()).isEqualTo(turnNum);
            }
        }

        // Persist code snapshot & submit event during interview
        postJson("/api/v1/interviews/" + interviewId + "/code-events", token, Map.of(
                "language", "Java",
                "sourceCode", "class Solution { public int[] twoSum(int[] nums, int target) { Map<Integer,Integer> m = new HashMap<>(); for (int i=0;i<nums.length;i++) { if (m.containsKey(target-nums[i])) return new int[]{m.get(target-nums[i]), i}; m.put(nums[i], i);} return new int[]{}; } }",
                "action", "SUBMIT",
                "executionStatus", "Accepted"
        ), 200);

        // Complete interview & verify evidence-backed report
        JsonNode report = postJson("/api/v1/interviews/" + interviewId + "/complete", token, Map.of(
                "durationSpentMinutes", 38,
                "finalLanguage", "Java",
                "finalCode", "class Solution { /* O(N) HashMap twoSum */ }"
        ), 200);

        String reportId = report.at("/data/id").asText();
        assertThat(report.at("/data/transcriptCount").asInt()).isGreaterThanOrEqualTo(15);
        assertThat(report.at("/data/overallScore").asInt()).isGreaterThanOrEqualTo(60);
        assertThat(report.at("/data/codeSubmitted").asBoolean()).isTrue();

        // Confirm database persisted exact 16 unique turns (1 opening + 15 candidate turns) & >= 31 messages
        Integer persistedTurns = jdbc.queryForObject(
                "SELECT COUNT(*) FROM interview_turns WHERE interview_id = ?",
                Integer.class, UUID.fromString(interviewId)
        );
        Integer persistedMessages = jdbc.queryForObject(
                "SELECT COUNT(*) FROM interview_messages WHERE interview_id = ?",
                Integer.class, UUID.fromString(interviewId)
        );
        assertThat(persistedTurns).isEqualTo(16);
        assertThat(persistedMessages).isGreaterThanOrEqualTo(31);

        // Confirm report is retrievable later via /api/v1/reports/{reportId}
        MvcResult fetched = mvc.perform(get("/api/v1/reports/" + reportId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(fetched.getResponse().getContentAsString()).contains(reportId);
    }

    private JsonNode postJson(String url, String bearer, Object body, int expectedStatus) throws Exception {
        var req = post(url).contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(body));
        if (bearer != null) req.header("Authorization", "Bearer " + bearer);
        MvcResult res = mvc.perform(req).andExpect(status().is(expectedStatus)).andReturn();
        return mapper.readTree(res.getResponse().getContentAsString());
    }
}
