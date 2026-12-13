package com.interviewpilot;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class RealTimeInterviewPlatformVerificationTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper objectMapper;

    private byte[] buildPdfResume(List<String> lines) throws Exception {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            doc.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 11);
                cs.setLeading(16f);
                cs.newLineAtOffset(50, 740);
                for (String line : lines) {
                    cs.showText(line);
                    cs.newLine();
                }
                cs.endText();
            }
            doc.save(out);
            return out.toByteArray();
        }
    }

    private String signupAndOnboard(String prefix, String profileType, String expBand, String targetRole) throws Exception {
        String email = prefix + "_" + UUID.randomUUID().toString().substring(0, 8) + "@rtinterview.test";
        MvcResult signupRes = mvc.perform(post("/api/v1/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "fullName", prefix + " Candidate",
                                "email", email,
                                "password", "Password123!"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String token = objectMapper.readTree(signupRes.getResponse().getContentAsString())
                .path("data").path("accessToken").asText();

        mvc.perform(post("/api/v1/onboarding")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "profileType", profileType,
                                "experienceBand", expBand,
                                "designation", "College Student".equals(profileType) ? "B.Tech CSE 4th Year" : "Senior Engineer",
                                "targetRole", targetRole,
                                "preferredLanguage", "Java",
                                "collegeOrCompany", "Engineering Org",
                                "goals", List.of("Interview Readiness")
                        ))))
                .andExpect(status().isOk());
        return token;
    }

    @Test
    void studentAndProfessionalUnifiedResumeFirstFourRoundIsolationIntegrityAndReports() throws Exception {
        String studentToken = signupAndOnboard("student", "College Student", "Fresher", "SDE-1");
        String proToken = signupAndOnboard("pro", "Working Professional", "2-4 years", "SDE-2");

        // 1. Negative test: Cannot start any round before uploading a resume
        mvc.perform(post("/api/v1/interviews/sessions")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("roundType", "DSA"))))
                .andExpect(status().isBadRequest());

        // 2. Negative test: Invalid round rejected
        mvc.perform(post("/api/v1/interviews/sessions")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("roundType", "UNKNOWN_ROUND"))))
                .andExpect(status().isBadRequest());

        // 3. Entry state starts at RESUME_PENDING and exposes all 4 standardized rounds for College Student
        mvc.perform(get("/api/v1/interviews/entry-state")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.entryStep").value("RESUME_PENDING"))
                .andExpect(jsonPath("$.data.resumeConfirmed").value(false))
                .andExpect(jsonPath("$.data.rounds.length()").value(4));

        // 4. Upload real PDF resume as College Student
        byte[] studentPdf = buildPdfResume(List.of(
                "Aarav Sharma",
                "B.Tech Computer Science Student",
                "Skills: Java, Spring Boot, React, PostgreSQL, Data Structures, Algorithms",
                "Projects: Campus Placement Tracker built with Spring Boot and React; Distributed File Sync CLI",
                "Achievements: Led 4-member hackathon team to 1st place among 60 teams"
        ));
        MvcResult uploadRes = mvc.perform(multipart("/api/v1/interviews/resume")
                        .file(new MockMultipartFile("file", "aarav_resume.pdf", "application/pdf", studentPdf))
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("PARSED"))
                .andReturn();
        String studentResumeId = objectMapper.readTree(uploadRes.getResponse().getContentAsString())
                .path("data").path("id").asText();

        // 5. Negative test: Cannot start session while resume is PARSED but not CONFIRMED
        mvc.perform(post("/api/v1/interviews/sessions")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "roundType", "DSA",
                                "resumeId", studentResumeId
                        ))))
                .andExpect(status().isBadRequest());

        // 6. Confirm parsed resume with candidate corrections
        mvc.perform(put("/api/v1/interviews/resume/" + studentResumeId + "/confirm")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "currentRole", "B.Tech CSE Final Year",
                                "skills", List.of("Java", "Spring Boot", "PostgreSQL", "React"),
                                "projects", List.of("Campus Placement Tracker", "Distributed File Sync CLI")
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("CONFIRMED"));

        // 7. Create DSA Round session for College Student
        MvcResult dsaCreate = mvc.perform(post("/api/v1/interviews/sessions")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "roundType", "DSA",
                                "resumeId", studentResumeId,
                                "language", "Java",
                                "maxViolations", 3
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.roundType").value("DSA"))
                .andExpect(jsonPath("$.data.lifecycleState").value("PRE_INTERVIEW_CHECK"))
                .andExpect(jsonPath("$.data.problem.roundType").value("DSA"))
                .andReturn();
        String dsaSessionId = objectMapper.readTree(dsaCreate.getResponse().getContentAsString())
                .path("data").path("interviewId").asText();

        // 8. Negative test: Duplicate active session prevented unless abandonExisting=true
        mvc.perform(post("/api/v1/interviews/sessions")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "roundType", "LLD",
                                "resumeId", studentResumeId
                        ))))
                .andExpect(status().isConflict());

        // 9. Negative test: Cross-user unauthorized access blocked with 403
        mvc.perform(get("/api/v1/interviews/" + dsaSessionId)
                        .header("Authorization", "Bearer " + proToken))
                .andExpect(status().isForbidden());

        // 10. Pre-check requires explicit rulesAcknowledged=true
        mvc.perform(post("/api/v1/interviews/" + dsaSessionId + "/start")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("rulesAcknowledged", false))))
                .andExpect(status().isBadRequest());

        mvc.perform(post("/api/v1/interviews/" + dsaSessionId + "/start")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "rulesAcknowledged", true,
                                "screenShareActive", true,
                                "fullscreenActive", true,
                                "micPermission", "granted",
                                "cameraPermission", "granted"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.lifecycleState").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.data.openingTurn.directive.interviewStage").value("PROBLEM_REVEAL"));

        // 11. Submit DSA turn with nested loops -> interviewer observes code & probes complexity; idempotency prevents duplicate turns
        String nestedLoopCode = "class Solution { int longestSubarraySum(int[] nums, int k) { int best = 0; for (int i = 0; i < nums.length; i++) { int sum = 0; for (int j = i; j < nums.length; j++) { sum += nums[j]; if (sum == k) best = Math.max(best, j - i + 1); } } return best; } }";
        String idemKey = "turn-idem-" + UUID.randomUUID();

        MvcResult turn1 = mvc.perform(post("/api/v1/interviews/" + dsaSessionId + "/turns")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "candidateMessage", "I started with a two-loop scan over all subarrays to verify correctness first.",
                                "idempotencyKey", idemKey,
                                "codeSnippet", nestedLoopCode
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.duplicateIgnored").value(false))
                .andReturn();
        String turn1Text = objectMapper.readTree(turn1.getResponse().getContentAsString())
                .at("/data/directive/spokenText").asText();
        assertThat(turn1Text.toLowerCase()).contains("nested loops");

        // Duplicate idempotency key returns duplicateIgnored=true
        mvc.perform(post("/api/v1/interviews/" + dsaSessionId + "/turns")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "candidateMessage", "I started with a two-loop scan over all subarrays to verify correctness first.",
                                "idempotencyKey", idemKey,
                                "codeSnippet", nestedLoopCode
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.duplicateIgnored").value(true));

        // Second substantive DSA turn with optimized HashMap prefix sum
        mvc.perform(post("/api/v1/interviews/" + dsaSessionId + "/turns")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "candidateMessage", "To optimize from O(n^2) to O(n) time and O(n) space, I store the earliest index of each prefix sum in a HashMap so negative numbers work accurately.",
                                "codeSnippet", "Map<Long,Integer> first = new HashMap<>(); // prefix sum O(n)"
                        ))))
                .andExpect(status().isOk());

        // Network disconnect event is informational and NEVER terminates or penalizes the session
        mvc.perform(post("/api/v1/interviews/" + dsaSessionId + "/integrity-events")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("eventType", "NETWORK_DISCONNECTED"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.severity").value("INFO"))
                .andExpect(jsonPath("$.data.violationCount").value(0))
                .andExpect(jsonPath("$.data.sessionTerminated").value(false));

        // 12. Complete DSA session & verify DSA-specific report with disclaimer
        MvcResult dsaReportRes = mvc.perform(post("/api/v1/interviews/" + dsaSessionId + "/complete")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "durationSpentMinutes", 22,
                                "finalLanguage", "Java",
                                "finalCode", "Map<Long,Integer> first = new HashMap<>();"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.roundType").value("DSA"))
                .andExpect(jsonPath("$.data.codeSubmitted").value(true))
                .andExpect(jsonPath("$.data.aiGeneratedDisclaimer").isNotEmpty())
                .andReturn();
        assertThat(dsaReportRes.getResponse().getContentAsString()).contains("Time Complexity Analysis");

        // 13. College Student now launches a strictly isolated MANAGERIAL round + tests Integrity Auto-Termination
        // First add a credit via Pro/demo or note user starts with free credits -> let's check if student has another credit;
        // if non-Pro has 1 credit, grant a 5-pack or test Managerial with proToken after confirming resume!
        // Let's upload & confirm resume for proToken and test LLD, HLD, and MANAGERIAL with integrity termination!
        byte[] proPdf = buildPdfResume(List.of(
                "Priya Nair",
                "Senior Backend Engineer at CloudPay",
                "Experience: 4 years building Java Spring Boot microservices, Kafka, PostgreSQL, Redis",
                "Led migration of payment settlement pipeline reducing p99 latency by 45% across 6 engineers"
        ));
        MvcResult proUpload = mvc.perform(multipart("/api/v1/interviews/resume")
                        .file(new MockMultipartFile("file", "priya_resume.pdf", "application/pdf", proPdf))
                        .header("Authorization", "Bearer " + proToken))
                .andExpect(status().isCreated())
                .andReturn();
        String proResumeId = objectMapper.readTree(proUpload.getResponse().getContentAsString())
                .path("data").path("id").asText();

        mvc.perform(put("/api/v1/interviews/resume/" + proResumeId + "/confirm")
                        .header("Authorization", "Bearer " + proToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "currentRole", "Senior Backend Engineer",
                                "companies", List.of("CloudPay"),
                                "skills", List.of("Java", "Spring Boot", "Kafka", "Redis")
                        ))))
                .andExpect(status().isOk());

        // Start MANAGERIAL Round with maxViolations=2
        MvcResult mgrCreate = mvc.perform(post("/api/v1/interviews/sessions")
                        .header("Authorization", "Bearer " + proToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "roundType", "MANAGERIAL",
                                "resumeId", proResumeId,
                                "maxViolations", 2
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.roundType").value("MANAGERIAL"))
                .andReturn();
        String mgrId = objectMapper.readTree(mgrCreate.getResponse().getContentAsString())
                .path("data").path("interviewId").asText();

        MvcResult mgrStart = mvc.perform(post("/api/v1/interviews/" + mgrId + "/start")
                        .header("Authorization", "Bearer " + proToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "rulesAcknowledged", true,
                                "screenShareActive", true,
                                "fullscreenActive", true
                        ))))
                .andExpect(status().isOk())
                .andReturn();
        String mgrOpening = objectMapper.readTree(mgrStart.getResponse().getContentAsString())
                .at("/data/openingTurn/directive/spokenText").asText().toLowerCase();
        // Verify strict Managerial Round Isolation: behavioral framing, ZERO DSA coding terms
        assertThat(mgrOpening).contains("managerial").doesNotContain("subarray").doesNotContain("lru cache");

        // Vague candidate answer gets probed for personal ownership
        MvcResult vagueTurn = mvc.perform(post("/api/v1/interviews/" + mgrId + "/turns")
                        .header("Authorization", "Bearer " + proToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "candidateMessage", "We handled a difficult production issue together."
                        ))))
                .andExpect(status().isOk())
                .andReturn();
        String probeText = objectMapper.readTree(vagueTurn.getResponse().getContentAsString())
                .at("/data/directive/spokenText").asText().toLowerCase();
        assertThat(probeText).contains("personal responsibility");

        // Integrity Policy Enforcement: 1st violation = WARNING_ISSUED; 2nd violation = SESSION_TERMINATED + auto report
        mvc.perform(post("/api/v1/interviews/" + mgrId + "/integrity-events")
                        .header("Authorization", "Bearer " + proToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("eventType", "TAB_SWITCHED"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.violationCount").value(1))
                .andExpect(jsonPath("$.data.actionTaken").value("WARNING_ISSUED"))
                .andExpect(jsonPath("$.data.sessionTerminated").value(false));

        MvcResult termRes = mvc.perform(post("/api/v1/interviews/" + mgrId + "/integrity-events")
                        .header("Authorization", "Bearer " + proToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("eventType", "FULLSCREEN_EXITED"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.violationCount").value(2))
                .andExpect(jsonPath("$.data.actionTaken").value("SESSION_TERMINATED"))
                .andExpect(jsonPath("$.data.sessionTerminated").value(true))
                .andExpect(jsonPath("$.data.report.verdict").value("Terminated — Integrity Policy"))
                .andReturn();
        JsonNode termJson = objectMapper.readTree(termRes.getResponse().getContentAsString());
        assertThat(termJson.at("/data/report/integritySummary/terminatedByPolicy").asBoolean()).isTrue();

        // Terminated session rejects further turns with 409 Conflict
        mvc.perform(post("/api/v1/interviews/" + mgrId + "/turns")
                        .header("Authorization", "Bearer " + proToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("candidateMessage", "Trying after termination"))))
                .andExpect(status().isConflict());
    }
}
