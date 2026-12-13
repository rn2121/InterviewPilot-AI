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
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class LldModuleVerificationTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper objectMapper;

    private String signupToken(String prefix) throws Exception {
        String email = prefix + "-" + UUID.randomUUID() + "@interviewpilot.test";
        MvcResult res = mvc.perform(post("/api/v1/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "fullName", "LLD Learner",
                                "email", email,
                                "password", "LldVerify@2026!"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).path("data").path("accessToken").asText();
    }

    @Test
    void lldCurriculumProgressBookmarksAndCrossUserIsolation() throws Exception {
        String tokenA = signupToken("lld-a");
        String tokenB = signupToken("lld-b");

        // 1. Overview shows exact seeded counts: 8 topics, 46 concepts, 35 questions, 14 examples, 35 exercises
        mvc.perform(get("/api/v1/lld/overview").header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalTopics").value(8))
                .andExpect(jsonPath("$.data.totalConcepts").value(46))
                .andExpect(jsonPath("$.data.completedConcepts").value(0))
                .andExpect(jsonPath("$.data.totalInterviewQuestions").value(35))
                .andExpect(jsonPath("$.data.totalDesignExamples").value(16))
                .andExpect(jsonPath("$.data.totalPracticeExercises").value(35))
                .andExpect(jsonPath("$.data.recommendedNext.kind").value("CONCEPT"));

        // 2. Opening a concept does NOT mark it complete automatically
        mvc.perform(get("/api/v1/lld/concepts/oop-encapsulation").header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.completed").value(false))
                .andExpect(jsonPath("$.data.content.diagrams.length()").value(1))
                .andExpect(jsonPath("$.data.content.codeExamples.length()").value(1));

        // 3. Explicit progress save persists completion & notes
        mvc.perform(post("/api/v1/lld/concepts/oop-encapsulation/progress")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "completed", true,
                                "readingProgressPct", 100,
                                "notes", "Always return defensive copies of mutable lists"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.completed").value(true));

        // 4. Bookmark persists in PostgreSQL bookmarks table under module='LLD'
        mvc.perform(post("/api/v1/lld/bookmarks/toggle")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "itemKey", "lld-concept:lld-oop-encapsulation",
                                "title", "Encapsulation",
                                "subtitle", "OOP Pillar",
                                "href", "/system-design/lld/concepts/oop-encapsulation"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bookmarked").value(true));

        // 5. Re-fetching confirms persistence for User A, while User B remains completely isolated (0 completed, not bookmarked)
        mvc.perform(get("/api/v1/lld/concepts/oop-encapsulation").header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.completed").value(true))
                .andExpect(jsonPath("$.data.bookmarked").value(true));

        mvc.perform(get("/api/v1/lld/concepts/oop-encapsulation").header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.completed").value(false))
                .andExpect(jsonPath("$.data.bookmarked").value(false));
    }

    @Test
    void lldInterviewQuestionBank7CategoriesAndDetailedAnswerFormat() throws Exception {
        String token = signupToken("lld-iq");

        MvcResult listRes = mvc.perform(get("/api/v1/lld/interview-questions")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalCount").value(35))
                .andReturn();
        JsonNode catCounts = objectMapper.readTree(listRes.getResponse().getContentAsString())
                .path("data").path("categoryCounts");
        assertThat(catCounts.size()).isEqualTo(7);

        // Fetch specific Abstraction vs Encapsulation question & mark practiced
        mvc.perform(get("/api/v1/lld/interview-questions/iq-oop-01").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.questionTitle").value("What is the difference between abstraction and encapsulation?"))
                .andExpect(jsonPath("$.data.interviewReadyAnswer").isNotEmpty())
                .andExpect(jsonPath("$.data.detailedExplanation").isNotEmpty())
                .andExpect(jsonPath("$.data.diagramMermaid").isNotEmpty())
                .andExpect(jsonPath("$.data.followUpQuestions.length()").value(3));

        mvc.perform(post("/api/v1/lld/interview-questions/iq-oop-01/progress")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("practiced", true, "confidenceLevel", "HIGH"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.practiced").value(true))
                .andExpect(jsonPath("$.data.confidenceLevel").value("HIGH"));
    }

    @Test
    void lld14RealWorldExamplesPracticeGradingAndHldUntouched() throws Exception {
        String token = signupToken("lld-ex");

        // All 16 Real-World Design Examples present
        mvc.perform(get("/api/v1/lld/design-examples").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(16));

        // 10-step detail includes Class & Sequence diagrams + Java code
        mvc.perform(get("/api/v1/lld/design-examples/vending-machine").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.problemId").value("lld-vending-machine"))
                .andExpect(jsonPath("$.data.walkthrough.step6ClassDiagram").isNotEmpty())
                .andExpect(jsonPath("$.data.walkthrough.step7SequenceDiagram").isNotEmpty())
                .andExpect(jsonPath("$.data.walkthrough.step8JavaCode").isNotEmpty());

        // Existing system_design_submissions endpoint works seamlessly for new V6 LLD problem
        mvc.perform(post("/api/v1/system-design/problems/lld-vending-machine/submissions")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "designNotes", "VendingMachine uses State pattern (Idle -> HasMoney -> Dispensing) plus ChangeCalculator chain for exact coin return."
                        ))))
                .andExpect(status().isCreated());

        // Practice MCQ server-side grading & history persistence
        mvc.perform(post("/api/v1/lld/practice/exercises/prac-mcq-01/submit")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("selectedOptionIndex", 1))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.correct").value(true))
                .andExpect(jsonPath("$.data.score").value(100))
                .andExpect(jsonPath("$.data.detailedExplanation").isNotEmpty());

        // Open-ended Class Design rubric grading rejects trivial <25 char input (400) and scores thoughtful answers
        mvc.perform(post("/api/v1/lld/practice/exercises/prac-cls-01/submit")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("submittedText", "too short"))))
                .andExpect(status().isBadRequest());

        mvc.perform(post("/api/v1/lld/practice/exercises/prac-cls-01/submit")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "submittedText", "Define a Cart holding immutable Money totals, a DiscountRule Strategy interface obeying OCP, and a CouponValidator Chain of Responsibility checking expiration and user quota cleanly."
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.correct").value(true))
                .andExpect(jsonPath("$.data.feedback.evaluationType").value("STRUCTURAL_RUBRIC"));

        mvc.perform(get("/api/v1/lld/practice/history").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(2));

        // Verify HLD remains completely untouched (10 HLD problems still intact)
        mvc.perform(get("/api/v1/system-design/problems?category=HLD&page=0&size=20")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(10));
    }
}
