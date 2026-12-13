package com.interviewpilot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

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
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PersonalizedWorkspaceVerificationTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper objectMapper;

    private String signupAndOnboard(String prefix, String profileType, String experienceBand, String targetRole) throws Exception {
        String email = prefix + "-" + UUID.randomUUID() + "@workspace.test";
        MvcResult res = mvc.perform(post("/api/v1/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "fullName", "Workspace " + prefix,
                                "email", email,
                                "password", "WorkspaceTest@2026!"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String token = objectMapper.readTree(res.getResponse().getContentAsString())
                .path("data").path("accessToken").asText();

        mvc.perform(post("/api/v1/onboarding")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "profileType", profileType,
                                "experienceBand", experienceBand,
                                "designation", "College Student".equals(profileType) ? "B.Tech CSE · 3rd Year" : "Senior Software Engineer",
                                "preferredLanguage", "Java",
                                "targetRole", targetRole,
                                "collegeOrCompany", "Test Institute",
                                "learningGoals", "Crack SDE interviews"
                        ))))
                .andExpect(status().isOk());
        return token;
    }

    @Test
    void studentAndProfessionalWorkspacesRoadmapSyncLearnRevisionTestAndIsolation() throws Exception {
        // 0. Unauthenticated rejected (401)
        mvc.perform(get("/api/v1/workspace/dashboard")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/workspace/reports")).andExpect(status().isUnauthorized());

        String studentToken = signupAndOnboard("student", "College Student", "Fresher", "SDE-1");
        String proToken = signupAndOnboard("pro", "Working Professional", "2–4 years", "Senior Backend Engineer");

        // 1. College Student gets STUDENT workspace, auto-assigned college roadmap, managerialEligible=false
        MvcResult studentDash = mvc.perform(get("/api/v1/workspace/dashboard")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.workspaceMode").value("STUDENT"))
                .andExpect(jsonPath("$.data.managerialEligible").value(false))
                .andExpect(jsonPath("$.data.professionalHighlights").isEmpty())
                .andExpect(jsonPath("$.data.roadmap.roadmapId").value("roadmap-college-student"))
                .andExpect(jsonPath("$.data.roadmap.completedStages").value(0))
                .andExpect(jsonPath("$.data.improvementSummary.hasAssessmentHistory").value(false))
                .andReturn();

        JsonNode studentDashData = objectMapper.readTree(studentDash.getResponse().getContentAsString()).path("data");
        String firstStageId = studentDashData.path("roadmap").path("stages").path(0).path("id").asText();
        int totalStudentStages = studentDashData.path("roadmap").path("totalStages").asInt();
        assertThat(totalStudentStages).isGreaterThanOrEqualTo(5);

        // 2. Complete Stage 1 and verify dashboard & reports stay 100% consistent
        mvc.perform(post("/api/v1/roadmaps/roadmap-college-student/stages/" + firstStageId + "/progress")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "completed", true,
                                "completedChecklist", List.of("done")
                        ))))
                .andExpect(status().isOk());

        MvcResult dashAfter = mvc.perform(get("/api/v1/workspace/dashboard")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.roadmap.completedStages").value(1))
                .andExpect(jsonPath("$.data.roadmap.remainingStages").value(totalStudentStages - 1))
                .andReturn();
        int dashPct = objectMapper.readTree(dashAfter.getResponse().getContentAsString())
                .path("data").path("roadmap").path("progressPercent").asInt();

        mvc.perform(get("/api/v1/workspace/reports")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.roadmap.completedStages").value(1))
                .andExpect(jsonPath("$.data.roadmap.progressPercent").value(dashPct));

        // 3. Learn / Revision / Test rules: opening (LEARN_PROGRESS) never marks COMPLETED
        mvc.perform(post("/api/v1/workspace/topics/action")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "moduleKey", "HLD",
                                "topicKey", "load-balancing",
                                "topicTitle", "Load Balancing & Scaling",
                                "actionType", "LEARN_PROGRESS"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.learnStatus").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.data.completionStatus").value("IN_PROGRESS"));

        // Completing Learn + Revision marks COMPLETED and persists revision count without duplicate rows
        mvc.perform(post("/api/v1/workspace/topics/action")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "moduleKey", "HLD",
                                "topicKey", "load-balancing",
                                "topicTitle", "Load Balancing & Scaling",
                                "actionType", "LEARN_COMPLETE"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.learnStatus").value("COMPLETED"));

        mvc.perform(post("/api/v1/workspace/topics/action")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "moduleKey", "HLD",
                                "topicKey", "load-balancing",
                                "topicTitle", "Load Balancing & Scaling",
                                "actionType", "REVISION_COMPLETE",
                                "notesReviewed", "L4 vs L7, health checks, sticky sessions",
                                "durationSeconds", 180
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.revisionStatus").value("COMPLETED"))
                .andExpect(jsonPath("$.data.revisionCount").value(1))
                .andExpect(jsonPath("$.data.completionStatus").value("COMPLETED"));

        // Low test score (< 60%) flags NEEDS_IMPROVEMENT and shows in weakTopics on My Reports
        mvc.perform(post("/api/v1/workspace/topics/action")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "moduleKey", "LLD",
                                "topicKey", "solid-principles",
                                "topicTitle", "SOLID Principles",
                                "actionType", "TEST_RESULT",
                                "scorePercent", 45
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.completionStatus").value("NEEDS_IMPROVEMENT"));

        MvcResult reportRes = mvc.perform(get("/api/v1/workspace/reports")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalRevisionsCount").value(1))
                .andReturn();
        assertThat(reportRes.getResponse().getContentAsString()).contains("SOLID Principles (LLD)");

        // Verify HLD topic list has strictly 1 deduplicated row for load-balancing
        mvc.perform(get("/api/v1/workspace/topics/progress?moduleKey=HLD")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1));

        // 4. Working Professional gets PROFESSIONAL workspace, roadmap-pro-2-4, managerialEligible=true, and strict data isolation
        mvc.perform(get("/api/v1/workspace/dashboard")
                        .header("Authorization", "Bearer " + proToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.workspaceMode").value("PROFESSIONAL"))
                .andExpect(jsonPath("$.data.managerialEligible").value(true))
                .andExpect(jsonPath("$.data.roadmap.roadmapId").value("roadmap-pro-2-4"))
                .andExpect(jsonPath("$.data.roadmap.completedStages").value(0))
                .andExpect(jsonPath("$.data.totalRevisionsCount").value(0))
                .andExpect(jsonPath("$.data.weeklyActivity.length()").value(7))
                .andExpect(jsonPath("$.data.recommendedNextSteps").isNotEmpty())
                .andExpect(jsonPath("$.data.professionalHighlights.managerialEligible").value(true));

        // 5. Verify Student dashboard has weeklyActivity (7 days), continueLearning populated, and ZERO /college-prep links
        MvcResult studentDashAfter = mvc.perform(get("/api/v1/workspace/dashboard")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.weeklyActivity.length()").value(7))
                .andExpect(jsonPath("$.data.continueLearning").isNotEmpty())
                .andExpect(jsonPath("$.data.recommendedNextSteps").isNotEmpty())
                .andReturn();
        String studentDashBody = studentDashAfter.getResponse().getContentAsString();
        assertThat(studentDashBody).doesNotContain("/college-prep");
        assertThat(studentDashBody).doesNotContain("Managerial");

        // 6. Verify Personal Study Notes CRUD + Cross-User Isolation
        mvc.perform(put("/api/v1/workspace/notes")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "moduleKey", "CORE_SUBJECTS",
                                "topicKey", "dbms-acid",
                                "topicTitle", "ACID & Transactions",
                                "content", "Remember MVCC vs 2PL trade-offs for interviews."
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content").value("Remember MVCC vs 2PL trade-offs for interviews."));

        // Update same note idempotently
        mvc.perform(put("/api/v1/workspace/notes")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "moduleKey", "CORE_SUBJECTS",
                                "topicKey", "dbms-acid",
                                "topicTitle", "ACID & Transactions",
                                "content", "Updated: Compare READ COMMITTED vs REPEATABLE READ."
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.content").value("Updated: Compare READ COMMITTED vs REPEATABLE READ."));

        // Student sees 1 note; Professional sees 0 notes (isolation)
        mvc.perform(get("/api/v1/workspace/notes?moduleKey=CORE_SUBJECTS&topicKey=dbms-acid")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].content").value("Updated: Compare READ COMMITTED vs REPEATABLE READ."));

        mvc.perform(get("/api/v1/workspace/notes?moduleKey=CORE_SUBJECTS&topicKey=dbms-acid")
                        .header("Authorization", "Bearer " + proToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(0));

        // Delete note
        mvc.perform(delete("/api/v1/workspace/notes?moduleKey=CORE_SUBJECTS&topicKey=dbms-acid")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.deleted").value(true));

        // Module progress endpoints work cleanly for Aptitude, Core Subjects, DSA, LLD, HLD
        for (String mod : List.of("APTITUDE", "CORE_SUBJECTS", "DSA", "LLD", "HLD")) {
            mvc.perform(get("/api/v1/workspace/modules/" + mod + "/progress")
                            .header("Authorization", "Bearer " + studentToken))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.moduleKey").value(mod));
        }
    }
}
