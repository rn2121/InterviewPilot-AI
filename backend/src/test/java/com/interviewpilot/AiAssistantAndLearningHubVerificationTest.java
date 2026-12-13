package com.interviewpilot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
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
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AiAssistantAndLearningHubVerificationTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private JdbcTemplate jdbc;

    private String signupAndOnboard(String prefix, String profileType, String experienceBand, String targetRole) throws Exception {
        String email = prefix + "-" + UUID.randomUUID() + "@interviewpilot.test";
        MvcResult res = mvc.perform(post("/api/v1/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "fullName", "Learner " + prefix,
                                "email", email,
                                "password", "AssistantTest@2026!"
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
                                "designation", "College Student".equals(profileType) ? "B.Tech CS Student" : "Backend Engineer",
                                "preferredLanguage", "Java",
                                "targetRole", targetRole,
                                "collegeOrCompany", "College Student".equals(profileType) ? "IIT Demo" : "TechCorp",
                                "learningGoals", "Master interviews"
                        ))))
                .andExpect(status().isOk());
        return token;
    }

    private byte[] createRealPdfResume(List<String> lines) throws Exception {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            doc.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 11);
                cs.setLeading(14.5f);
                cs.newLineAtOffset(48, 740);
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

    private byte[] createRealDocxResume(List<String> paragraphs) throws Exception {
        StringBuilder xml = new StringBuilder();
        xml.append("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>");
        xml.append("<w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:body>");
        for (String p : paragraphs) {
            String escaped = p.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
            xml.append("<w:p><w:r><w:t>").append(escaped).append("</w:t></w:r></w:p>");
        }
        xml.append("</w:body></w:document>");

        try (ByteArrayOutputStream baos = new ByteArrayOutputStream();
             ZipOutputStream zos = new ZipOutputStream(baos, StandardCharsets.UTF_8)) {
            zos.putNextEntry(new ZipEntry("[Content_Types].xml"));
            zos.write("<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"/>".getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();

            zos.putNextEntry(new ZipEntry("word/document.xml"));
            zos.write(xml.toString().getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
            zos.finish();
            return baos.toByteArray();
        }
    }

    // =========================================================================
    // 1. Learning Hub 15-Section Enriched Content + Progress Preservation
    // =========================================================================
    @Test
    void learningHubEnrichedLessonsHaveStructuredSectionsDiagramsQuizzesAndPersistProgress() throws Exception {
        String token = signupAndOnboard("lhub", "College Student", "Fresher", "SDE-1");

        // Verify all 15 seeded lessons exist in DB with full structured JSON
        Integer totalSeededLessons = jdbc.queryForObject(
                "SELECT COUNT(*) FROM learning_lessons WHERE LENGTH(sections_json) > 1500",
                Integer.class
        );
        assertThat(totalSeededLessons).isGreaterThanOrEqualTo(15);

        MvcResult coursesRes = mvc.perform(get("/api/v1/learning/courses")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andReturn();

        JsonNode courses = objectMapper.readTree(coursesRes.getResponse().getContentAsString()).path("data");
        assertThat(courses.isArray()).isTrue();
        assertThat(courses.size()).isGreaterThanOrEqualTo(6);

        int unlockedEnrichedCount = 0;
        boolean foundApiGateway = false;
        boolean foundHashMap = false;
        boolean foundOs = false;
        boolean foundNetworks = false;
        boolean foundDbms = false;
        boolean foundOop = false;

        for (JsonNode course : courses) {
            for (JsonNode lesson : course.path("lessons")) {
                String id = lesson.path("id").asText();
                JsonNode sections = lesson.path("sections");
                if (sections.isArray() && sections.size() >= 14) {
                    unlockedEnrichedCount++;
                }
                if ("be-api-gateway".equals(id)) {
                    foundApiGateway = true;
                    String jsonStr = lesson.toString();
                    assertThat(jsonStr).contains("single entry point");
                    assertThat(jsonStr).contains("\"diagram\"");
                    assertThat(jsonStr).contains("\"quiz\"");
                    assertThat(jsonStr).contains("\"qa\"");
                }
                if ("lesson-java-hashmap".equals(id)) foundHashMap = true;
                if ("os-processes-deadlocks".equals(id)) foundOs = true;
                if ("cn-http-tcp-dns".equals(id)) foundNetworks = true;
                if ("db-indexing-acid".equals(id)) foundDbms = true;
                if ("oop-pillars-solid".equals(id)) foundOop = true;
            }
        }

        // All 10 free lessons have full 14 sections + keyTakeaways unlocked immediately (5 premium remain gated)
        assertThat(unlockedEnrichedCount).isGreaterThanOrEqualTo(10);
        assertThat(foundApiGateway).isTrue();
        assertThat(foundHashMap).isTrue();
        assertThat(foundOs).isTrue();
        assertThat(foundNetworks).isTrue();
        assertThat(foundDbms).isTrue();
        assertThat(foundOop).isTrue();

        // Mark enriched lesson completed and verify persistence
        mvc.perform(post("/api/v1/learning/lessons/be-api-gateway/progress")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "completed", true,
                                "progressPercent", 100
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.completed").value(true));
    }

    // =========================================================================
    // 2. Conversational AI Chat Endpoints Are Temporarily Removed for Launch
    // =========================================================================
    @Test
    void removedAiRevolutionHelpChatEndpointsAreNotExposedWhileStatusWorks() throws Exception {
        String token = signupAndOnboard("statusOnly", "Working Professional", "2-4 Years", "Backend Engineer");

        mvc.perform(get("/api/v1/assistant/status").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.liveAiAvailable").value(false))
                .andExpect(jsonPath("$.data.profileType").value("Working Professional"));

        mvc.perform(post("/api/v1/assistant/chat")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("message", "Hello"))))
                .andExpect(status().isNotFound());

        mvc.perform(get("/api/v1/assistant/conversations")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNotFound());
    }

    // =========================================================================
    // 3. AI DSA Solution & Debugging Modes + Hidden Test Case Protection
    // =========================================================================
    @Test
    void dsaAssistantSupportsAllFourModesAndNeverLeaksHiddenTestCases() throws Exception {
        String token = signupAndOnboard("dsaAi", "College Student", "Fresher", "SDE-1");

        // Grab hidden test case inputs from dsa-1 to assert they are NEVER leaked
        List<String> hiddenInputs = jdbc.queryForList(
                "SELECT input_data FROM dsa_test_cases WHERE problem_id = 'dsa-1' AND is_hidden = true",
                String.class
        );

        // Mode 1: HINT (no full code leaked)
        MvcResult hintRes = mvc.perform(post("/api/v1/assistant/dsa-help")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "mode", "HINT",
                                "problemId", "dsa-1",
                                "language", "Java"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.mode").value("HINT"))
                .andExpect(jsonPath("$.data.hints.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)))
                .andExpect(jsonPath("$.data.verificationDisclaimer").isNotEmpty())
                .andReturn();
        String hintBody = hintRes.getResponse().getContentAsString();
        assertThat(objectMapper.readTree(hintBody).path("data").path("codeSnippet").asText("")).isBlank();

        // Mode 2: APPROACH
        mvc.perform(post("/api/v1/assistant/dsa-help")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "mode", "APPROACH",
                                "problemId", "dsa-1",
                                "language", "Python"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.mode").value("APPROACH"))
                .andExpect(jsonPath("$.data.timeComplexity").isNotEmpty())
                .andExpect(jsonPath("$.data.spaceComplexity").isNotEmpty())
                .andExpect(jsonPath("$.data.edgeCases.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)));

        // Mode 3: FULL_SOLUTION
        MvcResult solRes = mvc.perform(post("/api/v1/assistant/dsa-help")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "mode", "FULL_SOLUTION",
                                "problemId", "dsa-1",
                                "language", "Java"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.mode").value("FULL_SOLUTION"))
                .andExpect(jsonPath("$.data.codeSnippet").isNotEmpty())
                .andExpect(jsonPath("$.data.verificationDisclaimer").value(org.hamcrest.Matchers.containsString("Run")))
                .andReturn();
        String solBody = solRes.getResponse().getContentAsString();
        for (String hidden : hiddenInputs) {
            if (hidden != null && hidden.length() > 6) {
                assertThat(solBody).doesNotContain(hidden);
            }
        }

        // Mode 4: DEBUG with compiler/runtime error context
        mvc.perform(post("/api/v1/assistant/dsa-help")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "mode", "DEBUG",
                                "problemId", "dsa-1",
                                "language", "Java",
                                "userCode", "public class Solution { public static String solve(String in) { int[] a = null; return String.valueOf(a.length); } }",
                                "compilerOutput", "java.lang.NullPointerException: Cannot read the array length because \"a\" is null",
                                "executionStatus", "Runtime Error"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.mode").value("DEBUG"))
                .andExpect(jsonPath("$.data.debugDiagnosis").isNotEmpty());
    }

    // =========================================================================
    // 4. Resume Upload (PDF & DOCX), Validation, Ownership, Confirm & Q&A
    // =========================================================================
    @Test
    void resumeAssistantSupportsPdfDocxValidationOwnershipAndGroundedQuestions() throws Exception {
        String tokenA = signupAndOnboard("resA", "Working Professional", "2-4 Years", "Senior Java Backend Engineer");
        String tokenB = signupAndOnboard("resB", "College Student", "Fresher", "SDE-1");

        // Reject unsupported file extension (.txt)
        MockMultipartFile badTxt = new MockMultipartFile(
                "file", "resume.txt", "text/plain",
                "John Doe Java Spring Boot developer with 4 years experience building distributed APIs.".getBytes(StandardCharsets.UTF_8)
        );
        mvc.perform(multipart("/api/v1/assistant/resume/upload")
                        .file(badTxt)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isBadRequest());

        // Reject oversized PDF (> 5 MB)
        byte[] oversized = new byte[5 * 1024 * 1024 + 1024];
        oversized[0] = '%'; oversized[1] = 'P'; oversized[2] = 'D'; oversized[3] = 'F'; oversized[4] = '-';
        MockMultipartFile bigPdf = new MockMultipartFile("file", "huge.pdf", "application/pdf", oversized);
        mvc.perform(multipart("/api/v1/assistant/resume/upload")
                        .file(bigPdf)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isBadRequest());

        // Upload genuine valid PDF resume
        byte[] pdfBytes = createRealPdfResume(List.of(
                "Ananya Sharma - Backend Software Engineer (3.5 years experience)",
                "Skills: Java, Spring Boot, PostgreSQL, Redis, Kafka, Docker, Kubernetes",
                "Experience: Software Engineer at FinPay Labs (2022 - Present)",
                "Built an idempotent payment settlement ledger handling 1200 requests per second with 99.95% uptime.",
                "Project: Distributed Rate Limiter using Redis Lua scripts and Spring Boot API Gateway."
        ));
        MockMultipartFile pdfFile = new MockMultipartFile("file", "ananya-resume.pdf", "application/pdf", pdfBytes);

        MvcResult pdfUpload = mvc.perform(multipart("/api/v1/assistant/resume/upload")
                        .file(pdfFile)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.filename").value("ananya-resume.pdf"))
                .andExpect(jsonPath("$.data.extractedFacts.languages").isArray())
                .andExpect(jsonPath("$.data.strengths.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)))
                .andExpect(jsonPath("$.data.improvementSuggestions.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)))
                .andExpect(jsonPath("$.data.suggestedTargetRoles.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)))
                .andReturn();

        String pdfResumeId = objectMapper.readTree(pdfUpload.getResponse().getContentAsString())
                .path("data").path("resumeId").asText();
        assertThat(pdfResumeId).isNotBlank();

        // Cross-user isolation: User B cannot confirm or delete User A's resume
        mvc.perform(put("/api/v1/assistant/resume/" + pdfResumeId + "/confirm")
                        .header("Authorization", "Bearer " + tokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("currentRole", "Hacked"))))
                .andExpect(status().isNotFound());

        mvc.perform(delete("/api/v1/assistant/resume/" + pdfResumeId)
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());

        // Upload genuine valid DOCX resume (replaces active resume)
        byte[] docxBytes = createRealDocxResume(List.of(
                "Ananya Sharma - Senior Java & React Engineer (4 years experience)",
                "Technical Skills: Java, Spring Boot, TypeScript, React, PostgreSQL, AWS, Docker",
                "Project: Real-Time Order Tracking System with WebSockets, Kafka, and PostgreSQL partitioning.",
                "Reduced p95 checkout latency by 42% by introducing Redis cache-aside and composite database indexes."
        ));
        MockMultipartFile docxFile = new MockMultipartFile(
                "file", "ananya-updated.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                docxBytes
        );

        MvcResult docxUpload = mvc.perform(multipart("/api/v1/assistant/resume/upload")
                        .file(docxFile)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.filename").value("ananya-updated.docx"))
                .andReturn();
        String docxResumeId = objectMapper.readTree(docxUpload.getResponse().getContentAsString())
                .path("data").path("resumeId").asText();

        // User reviews & confirms corrected profile facts
        mvc.perform(put("/api/v1/assistant/resume/" + docxResumeId + "/confirm")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "currentRole", "Senior Java Backend Engineer",
                                "totalExperience", "4 years",
                                "languages", List.of("Java", "TypeScript"),
                                "frameworks", List.of("Spring Boot", "React")
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("CONFIRMED"))
                .andExpect(jsonPath("$.data.extractedFacts.currentRole").value("Senior Java Backend Engineer"));

        // Generate resume-grounded Technical interview questions (does NOT force managerial round)
        mvc.perform(post("/api/v1/assistant/resume/interview-questions")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("focusRound", "TECHNICAL"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.questions.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(3)))
                .andExpect(jsonPath("$.data.questions[0].groundedFact").isNotEmpty());

        // Delete resume cleanly
        mvc.perform(delete("/api/v1/assistant/resume/" + docxResumeId)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.deleted").value(true));
    }

    // =========================================================================
    // 5. Personalized AI Career Roadmap (Student vs Pro + Progress Preservation)
    // =========================================================================
    @Test
    void personalizedCareerRoadmapAdaptsToProfileAndPreservesCompletedProgressOnRegenerate() throws Exception {
        String studentToken = signupAndOnboard("rmStudent", "College Student", "Fresher", "Campus SDE-1");
        String proToken = signupAndOnboard("rmPro", "Working Professional", "6+ Years", "Staff Backend Engineer");

        // Student roadmap focuses on campus fundamentals, DSA, Aptitude & Core CS
        MvcResult studentRm = mvc.perform(post("/api/v1/assistant/roadmap/generate")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "targetRole", "Campus Software Engineer",
                                "primaryLanguage", "Java",
                                "weeklyHours", 15
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.profileType").value("College Student"))
                .andExpect(jsonPath("$.data.stages.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(5)))
                .andReturn();

        JsonNode studentData = objectMapper.readTree(studentRm.getResponse().getContentAsString()).path("data");
        String firstStageId = studentData.path("stages").get(0).path("id").asText();
        String secondStageId = studentData.path("stages").get(1).path("id").asText();
        assertThat(studentData.toString().toLowerCase()).contains("aptitude");

        // Mark first stage complete
        mvc.perform(post("/api/v1/assistant/roadmap/stages/" + firstStageId + "/toggle")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("completed", true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.completedStages").value(1));

        // Reorder stages (swap first two)
        List<String> reordered = new ArrayList<>();
        reordered.add(secondStageId);
        reordered.add(firstStageId);
        for (int i = 2; i < studentData.path("stages").size(); i++) {
            reordered.add(studentData.path("stages").get(i).path("id").asText());
        }
        mvc.perform(put("/api/v1/assistant/roadmap/reorder")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("orderedStageIds", reordered))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.stages[0].id").value(secondStageId))
                .andExpect(jsonPath("$.data.completedStages").value(1));

        // Regenerate roadmap with updated goals -> MUST PRESERVE previously completed stage!
        mvc.perform(post("/api/v1/assistant/roadmap/generate")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "targetRole", "Java Backend SDE-1",
                                "focusGoals", List.of("Spring Boot microservice project"),
                                "weeklyHours", 20
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.completedStages").value(1));

        // Working Professional (6+ Years) roadmap focuses on LLD, HLD & Architecture/Leadership
        MvcResult proRm = mvc.perform(post("/api/v1/assistant/roadmap/generate")
                        .header("Authorization", "Bearer " + proToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "targetRole", "Staff Backend Engineer",
                                "primaryLanguage", "Java",
                                "weeklyHours", 10
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.profileType").value("Working Professional"))
                .andReturn();

        String proBody = proRm.getResponse().getContentAsString().toLowerCase();
        assertThat(proBody).contains("low-level design");
        assertThat(proBody).contains("high-level system design");
        assertThat(proBody).contains("managerial");
    }

}
