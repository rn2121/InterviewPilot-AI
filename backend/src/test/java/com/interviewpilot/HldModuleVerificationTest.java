package com.interviewpilot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.greaterThanOrEqualTo;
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
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class HldModuleVerificationTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper objectMapper;

    private String signupToken(String prefix) throws Exception {
        String email = prefix + "-" + UUID.randomUUID() + "@interviewpilot.test";
        MvcResult res = mvc.perform(post("/api/v1/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "fullName", "HLD Architect",
                                "email", email,
                                "password", "HldVerify@2026!"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString())
                .path("data").path("accessToken").asText();
    }

    @Test
    void hldCurriculumProgressBookmarksRecentlyStudiedAndIsolation() throws Exception {
        String tokenA = signupToken("hld-a");
        String tokenB = signupToken("hld-b");

        // 0. Unauthenticated requests are rejected (401)
        mvc.perform(get("/api/v1/hld/overview"))
                .andExpect(status().isUnauthorized());

        // 1. Overview reflects exact seeded HLD counts: 13 topics, 52 concepts, 46 questions, 16 examples, 48 exercises
        mvc.perform(get("/api/v1/hld/overview").header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalTopics").value(13))
                .andExpect(jsonPath("$.data.totalConcepts").value(52))
                .andExpect(jsonPath("$.data.completedConcepts").value(0))
                .andExpect(jsonPath("$.data.totalInterviewQuestions").value(46))
                .andExpect(jsonPath("$.data.totalDesignExamples").value(17))
                .andExpect(jsonPath("$.data.totalPracticeExercises").value(48))
                .andExpect(jsonPath("$.data.recommendedNext.kind").value("CONCEPT"))
                .andExpect(jsonPath("$.data.recentlyStudied.length()").value(0));

        // 2. Full 13-module curriculum loads with all concepts
        mvc.perform(get("/api/v1/hld/curriculum").header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(13));

        // 3. Opening a concept does NOT mark it complete automatically, and exposes diagrams + theory
        mvc.perform(get("/api/v1/hld/concepts/what-is-system-design-hld-vs-lld")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.completed").value(false))
                .andExpect(jsonPath("$.data.content.introduction").isNotEmpty())
                .andExpect(jsonPath("$.data.content.detailedTheory").isNotEmpty())
                .andExpect(jsonPath("$.data.content.diagrams.length()").value(1))
                .andExpect(jsonPath("$.data.content.diagrams[0].mermaid").isNotEmpty())
                .andExpect(jsonPath("$.data.content.diagrams[0].componentExplanations").isArray())
                .andExpect(jsonPath("$.data.content.diagrams[0].stepByStepFlow").isArray())
                .andExpect(jsonPath("$.data.nextConcept.slug").isNotEmpty());

        // 4. Explicit progress save persists completion, reading %, notes & populates recentlyStudied
        mvc.perform(post("/api/v1/hld/concepts/what-is-system-design-hld-vs-lld/progress")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "completed", true,
                                "readingProgressPct", 100,
                                "notes", "Always derive architecture components from bottlenecks and SLAs."
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.completed").value(true))
                .andExpect(jsonPath("$.data.readingProgressPct").value(100));

        // 5. Toggle HLD bookmark persists under module='HLD'
        mvc.perform(post("/api/v1/hld/bookmarks/toggle")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "itemKey", "hld-concept:hld-intro-what-is-hld",
                                "title", "What is System Design?",
                                "subtitle", "HLD Module 1",
                                "href", "/system-design/hld/concepts/what-is-system-design-hld-vs-lld"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bookmarked").value(true));

        // 6. Overview for User A reflects completedConcepts=1, bookmarkCount=1, recentlyStudied=1; User B stays isolated
        mvc.perform(get("/api/v1/hld/overview").header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.completedConcepts").value(1))
                .andExpect(jsonPath("$.data.bookmarkCount").value(1))
                .andExpect(jsonPath("$.data.recentlyStudied.length()").value(1));

        mvc.perform(get("/api/v1/hld/concepts/what-is-system-design-hld-vs-lld")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.completed").value(false))
                .andExpect(jsonPath("$.data.bookmarked").value(false));
    }

    @Test
    void hldInterviewQuestionBank11CategoriesAndDualAnswerFormats() throws Exception {
        String token = signupToken("hld-iq");

        MvcResult res = mvc.perform(get("/api/v1/hld/interview-questions?page=0&size=60")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalCount").value(46))
                .andReturn();
        JsonNode cats = objectMapper.readTree(res.getResponse().getContentAsString())
                .path("data").path("categoryCounts");
        assertThat(cats.size()).isEqualTo(11);

        // Fetch question detail verifying Detailed Explanation + Interview-Ready Answer + Diagram + Tradeoffs + Follow-ups
        mvc.perform(get("/api/v1/hld/interview-questions/hld-iq-api-01")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.category").value("API Design"))
                .andExpect(jsonPath("$.data.detailedExplanation").isNotEmpty())
                .andExpect(jsonPath("$.data.interviewReadyAnswer").isNotEmpty())
                .andExpect(jsonPath("$.data.realWorldExample").isNotEmpty())
                .andExpect(jsonPath("$.data.diagramMermaid").isNotEmpty())
                .andExpect(jsonPath("$.data.tradeOffs.length()").value(2))
                .andExpect(jsonPath("$.data.followUpQuestions.length()").value(3));

        // Save practiced status + confidence
        mvc.perform(post("/api/v1/hld/interview-questions/hld-iq-api-01/progress")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "practiced", true,
                                "confidenceLevel", "HIGH",
                                "notes", "Remember UNIQUE(merchant_id, idempotency_key) inside ACID tx"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.practiced").value(true))
                .andExpect(jsonPath("$.data.confidenceLevel").value("HIGH"));
    }

    @Test
    void hld16RealWorldExamplesSubmissionsAndPractice8Types() throws Exception {
        String token = signupToken("hld-ex");

        // 1. All 17 Real-World System Design Examples present
        mvc.perform(get("/api/v1/hld/design-examples").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(17));

        // 2. Verify 10-step walkthrough detail on a new system (Ticket Booking)
        mvc.perform(get("/api/v1/hld/design-examples/ticket-booking-system")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.walkthrough.step1ProblemUnderstanding.functionalRequirements").isArray())
                .andExpect(jsonPath("$.data.walkthrough.step2CapacityEstimation.metrics").isArray())
                .andExpect(jsonPath("$.data.walkthrough.step3ApiDesign.endpoints").isArray())
                .andExpect(jsonPath("$.data.walkthrough.step4DatabaseDesign.schemaSql").isNotEmpty())
                .andExpect(jsonPath("$.data.walkthrough.step5HighLevelArchitecture.architectureDiagramMermaid").isNotEmpty())
                .andExpect(jsonPath("$.data.walkthrough.step6DataFlow.sequenceDiagramMermaid").isNotEmpty())
                .andExpect(jsonPath("$.data.walkthrough.step7Scalability.strategies").isArray())
                .andExpect(jsonPath("$.data.walkthrough.step8Reliability.failureScenarios").isArray())
                .andExpect(jsonPath("$.data.walkthrough.step9Tradeoffs").isArray())
                .andExpect(jsonPath("$.data.walkthrough.step10InterviewDiscussion").isArray());

        // 3. Incomplete design submission is saved as complete=false and NEVER marks example completed
        mvc.perform(post("/api/v1/hld/design-examples/ticket-booking-system/submissions")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "designNotes", "Just a brief initial draft without capacity math or database schema."
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.complete").value(false));

        mvc.perform(get("/api/v1/hld/design-examples/ticket-booking-system")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.completed").value(false));

        // 4. Complete design submission with Mermaid diagram scores >= 65 and complete=true
        String thoroughArchitecture = """
                Functional requirements include browsing shows and zero double-booking seat holds under 99.99% availability SLA.
                Capacity estimation targets 1M flash-sale arrivals metered to 2,000 RPS peak with 1.4 TB 5-year storage.
                API design exposes REST POST /holds with Idempotency-Key and API Gateway rate limiting.
                Database schema uses PostgreSQL partitioned by show_id with sorted SELECT FOR UPDATE NOWAIT indexes and sync replicas.
                Caching and load balancing use Edge Virtual Waiting Room, Redis seat map cache, and Kafka SSE updates.
                Reliability includes 12m grace buffer failover, retries, and circuit breakers; trade-offs favor CP pessimistic locks over eventual consistency.
                """;
        mvc.perform(post("/api/v1/hld/design-examples/ticket-booking-system/submissions")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "designNotes", thoroughArchitecture,
                                "diagramMermaid", "flowchart LR\n  FANS[Fans] --> VWR[Waiting Room] --> PG[(Postgres)]"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.complete").value(true))
                .andExpect(jsonPath("$.data.evaluationRubric.pillarsCovered").value(7))
                .andExpect(jsonPath("$.data.score").value(greaterThanOrEqualTo(90)));

        mvc.perform(get("/api/v1/hld/design-examples/ticket-booking-system/submissions")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(2));

        // 5. Practice exercises across all 8 types: MCQ exact grading + open-ended rubric grading + rejection of short input
        mvc.perform(get("/api/v1/hld/practice/exercises?page=0&size=60")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(48));

        mvc.perform(post("/api/v1/hld/practice/exercises/hld-prac-mcq-01/submit")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("selectedOptionIndex", 1))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.correct").value(true))
                .andExpect(jsonPath("$.data.score").value(100));

        mvc.perform(post("/api/v1/hld/practice/exercises/hld-prac-db-01/submit")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("submittedText", "too short"))))
                .andExpect(status().isBadRequest());

        mvc.perform(post("/api/v1/hld/practice/exercises/hld-prac-db-01/submit")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "submittedText", "Use Cassandra or ScyllaDB with composite partition key (conversation_id, bucket_month) to avoid wide partitions and clustering key Snowflake message_id DESC for sequential reads."
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.correct").value(true))
                .andExpect(jsonPath("$.data.feedback.evaluationType").value("HLD_STRUCTURAL_RUBRIC"));

        mvc.perform(get("/api/v1/hld/practice/history").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(2));

        // 6. Verify LLD module remains 100% intact and untouched
        mvc.perform(get("/api/v1/lld/overview").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalTopics").value(8))
                .andExpect(jsonPath("$.data.totalConcepts").value(46));
    }
}
