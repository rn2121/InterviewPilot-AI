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
import com.interviewpilot.config.AppProperties;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.encryption.AccessPermission;
import org.apache.pdfbox.pdmodel.encryption.StandardProtectionPolicy;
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

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ManagerialInterviewVerificationTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private AppProperties appProperties;

    private String signupAndOnboard(String prefix, String profileType, String experienceBand) throws Exception {
        String email = prefix + "-" + UUID.randomUUID() + "@interviewpilot.test";
        MvcResult res = mvc.perform(post("/api/v1/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "fullName", "Test Candidate " + prefix,
                                "email", email,
                                "password", "ManagerialTest@2026!"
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
                                "designation", "Software Engineer",
                                "preferredLanguage", "Java",
                                "targetRole", "Senior Backend Engineer",
                                "collegeOrCompany", "Acme Corp",
                                "learningGoals", "Prepare for managerial interviews"
                        ))))
                .andExpect(status().isOk());
        return token;
    }

    private byte[] createRealPdfResume(List<String> lines, boolean passwordProtected) throws Exception {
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
            if (passwordProtected) {
                AccessPermission ap = new AccessPermission();
                StandardProtectionPolicy spp = new StandardProtectionPolicy("owner-secret", "user-secret", ap);
                spp.setEncryptionKeyLength(128);
                doc.protect(spp);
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

    @Test
    void collegeStudentIsStrictlyBlockedAcrossAllManagerialEndpointsAndRoundListing() throws Exception {
        String studentToken = signupAndOnboard("student", "College Student", "Fresher");

        // 1. Unified round listing exposes all 4 standardized rounds (DSA, LLD, HLD, MANAGERIAL) for parity
        MvcResult roundsRes = mvc.perform(get("/api/v1/interviews/rounds")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isOk())
                .andReturn();
        String roundsBody = roundsRes.getResponse().getContentAsString();
        assertThat(roundsBody).contains("\"DSA\"").contains("\"LLD\"").contains("\"HLD\"").contains("\"MANAGERIAL\"");

        // 2. Eligibility returns eligible=false
        mvc.perform(get("/api/v1/interviews/managerial/eligibility")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.eligible").value(false));

        // 3. Direct resume upload -> 403 Forbidden
        byte[] pdfBytes = createRealPdfResume(List.of("Senior Software Engineer at FinPay", "Built Payment Gateway with Java Spring Boot PostgreSQL Redis"), false);
        MockMultipartFile pdf = new MockMultipartFile("file", "resume.pdf", "application/pdf", pdfBytes);
        mvc.perform(multipart("/api/v1/interviews/managerial/resumes")
                        .file(pdf)
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isForbidden());

        // 4. Direct current resume, session creation, turns, complete, reports -> all 403 Forbidden
        mvc.perform(get("/api/v1/interviews/managerial/resumes/current")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isForbidden());

        mvc.perform(post("/api/v1/interviews/managerial/sessions")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "resumeId", UUID.randomUUID().toString(),
                                "difficulty", "Moderate",
                                "durationMinutes", 30,
                                "targetRole", "Senior Software Engineer"
                        ))))
                .andExpect(status().isForbidden());

        mvc.perform(post("/api/v1/interviews/managerial/sessions/" + UUID.randomUUID() + "/turns")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("answer", "Test answer"))))
                .andExpect(status().isForbidden());

        mvc.perform(post("/api/v1/interviews/managerial/sessions/" + UUID.randomUUID() + "/complete")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isForbidden());

        mvc.perform(get("/api/v1/interviews/managerial/reports")
                        .header("Authorization", "Bearer " + studentToken))
                .andExpect(status().isForbidden());

        // 5. Attempting to start a Managerial round via generic /api/v1/interviews -> 403 Forbidden
        mvc.perform(post("/api/v1/interviews")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "role", "SDE",
                                "experience", "Fresher",
                                "type", "Managerial",
                                "difficulty", "Medium",
                                "durationMinutes", 30,
                                "language", "Java"
                        ))))
                .andExpect(status().isForbidden());

        // 6. Existing DSA round still works cleanly for College Students (zero regression!)
        mvc.perform(post("/api/v1/interviews")
                        .header("Authorization", "Bearer " + studentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "role", "Software Engineer",
                                "experience", "Fresher",
                                "type", "DSA",
                                "difficulty", "Medium",
                                "durationMinutes", 30,
                                "language", "Java"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.interviewId").isNotEmpty());
    }

    @Test
    void resumeValidationRejectsInvalidCorruptedEmptyAndPasswordProtectedFiles() throws Exception {
        String proToken = signupAndOnboard("val-pro", "Working Professional", "2–4 years");

        // 1. Unsupported extension (.txt)
        MockMultipartFile txt = new MockMultipartFile("file", "resume.txt", "text/plain",
                "Senior Software Engineer with 4 years of Java experience".getBytes(StandardCharsets.UTF_8));
        mvc.perform(multipart("/api/v1/interviews/managerial/resumes")
                        .file(txt)
                        .header("Authorization", "Bearer " + proToken))
                .andExpect(status().isBadRequest());

        // 2. Fake PDF magic bytes
        MockMultipartFile fakePdf = new MockMultipartFile("file", "fake.pdf", "application/pdf",
                "This is plain text pretending to be a PDF file".getBytes(StandardCharsets.UTF_8));
        mvc.perform(multipart("/api/v1/interviews/managerial/resumes")
                        .file(fakePdf)
                        .header("Authorization", "Bearer " + proToken))
                .andExpect(status().isBadRequest());

        // 3. Corrupted PDF
        MockMultipartFile corruptPdf = new MockMultipartFile("file", "corrupt.pdf", "application/pdf",
                "%PDF-1.7\nGARBAGE_CORRUPTED_BINARY_STREAM".getBytes(StandardCharsets.UTF_8));
        mvc.perform(multipart("/api/v1/interviews/managerial/resumes")
                        .file(corruptPdf)
                        .header("Authorization", "Bearer " + proToken))
                .andExpect(status().isBadRequest());

        // 4. Password-protected PDF
        byte[] lockedPdf = createRealPdfResume(List.of("Senior Backend Engineer at CloudScale", "Owned Billing Engine"), true);
        MockMultipartFile protectedFile = new MockMultipartFile("file", "locked.pdf", "application/pdf", lockedPdf);
        mvc.perform(multipart("/api/v1/interviews/managerial/resumes")
                        .file(protectedFile)
                        .header("Authorization", "Bearer " + proToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.message").value(org.hamcrest.Matchers.containsStringIgnoringCase("password")));

        // 5. Empty / unreadable PDF (almost no text)
        byte[] blankPdf = createRealPdfResume(List.of("Hi"), false);
        MockMultipartFile blankFile = new MockMultipartFile("file", "blank.pdf", "application/pdf", blankPdf);
        mvc.perform(multipart("/api/v1/interviews/managerial/resumes")
                        .file(blankFile)
                        .header("Authorization", "Bearer " + proToken))
                .andExpect(status().isBadRequest());

        // 6. Encrypted / OLE2 DOCX header
        byte[] ole2 = new byte[]{(byte) 0xD0, (byte) 0xCF, 0x11, (byte) 0xE0, (byte) 0xA1, (byte) 0xB1, 0x1A, (byte) 0xE1, 0, 0};
        MockMultipartFile encryptedDocx = new MockMultipartFile("file", "encrypted.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ole2);
        mvc.perform(multipart("/api/v1/interviews/managerial/resumes")
                        .file(encryptedDocx)
                        .header("Authorization", "Bearer " + proToken))
                .andExpect(status().isBadRequest());
    }

    @Test
    void fullWorkingProfessionalPdfAndDocxFlowWithProbingReportPersistenceAndIsolation() throws Exception {
        String proA = signupAndOnboard("pro-a", "Working Professional", "2–4 years");
        String proB = signupAndOnboard("pro-b", "Working Professional", "6+ years");
        String proJunior = signupAndOnboard("pro-jr", "Working Professional", "1–2 years");

        // All three Working Professional tiers are eligible and see Managerial in /rounds
        for (String tok : List.of(proA, proB, proJunior)) {
            mvc.perform(get("/api/v1/interviews/managerial/eligibility").header("Authorization", "Bearer " + tok))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.eligible").value(true));
            MvcResult rounds = mvc.perform(get("/api/v1/interviews/rounds").header("Authorization", "Bearer " + tok))
                    .andExpect(status().isOk())
                    .andReturn();
            assertThat(rounds.getResponse().getContentAsString()).contains("Managerial Round");
        }

        // 1. Upload real DOCX first for User B to verify DOCX parsing works cleanly
        byte[] docxBytes = createRealDocxResume(List.of(
                "Aarav Mehta - Staff Software Engineer at PayLedger",
                "EXPERIENCE",
                "Staff Software Engineer | PayLedger (2020 - Present)",
                "- Architected Ledger Settlement Engine in Go, PostgreSQL, and Kafka handling 15k requests per second.",
                "- Mentored 4 backend engineers and led on-call incident postmortems across AWS EKS.",
                "PROJECTS",
                "Realtime Fraud Pipeline",
                "- Reduced payment fraud false positives by 35% using Redis feature caching and Spring Boot rules."
        ));
        MockMultipartFile docxFile = new MockMultipartFile("file", "aarav_resume.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document", docxBytes);
        MvcResult docxRes = mvc.perform(multipart("/api/v1/interviews/managerial/resumes")
                        .file(docxFile)
                        .header("Authorization", "Bearer " + proB))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.fileExtension").value(".docx"))
                .andExpect(jsonPath("$.data.parsedProfile.technicalBackground.databases").isArray())
                .andReturn();
        String docxBody = docxRes.getResponse().getContentAsString();
        assertThat(docxBody).contains("PostgreSQL").contains("Kafka").contains("Realtime Fraud Pipeline");
        assertThat(docxBody).doesNotContain("publicUrl").doesNotContain("private/resumes/");

        // 2. Upload real PDF for User A
        byte[] pdfBytes = createRealPdfResume(List.of(
                "Priya Sharma",
                "Senior Backend Engineer at FinStream (2022 - Present)",
                "4 years of professional software engineering experience",
                "EXPERIENCE",
                "Senior Backend Engineer - FinStream | 2022 - Present",
                "- Owned Order Checkout Platform built with Java, Spring Boot, PostgreSQL, Redis, and AWS.",
                "- Improved API performance by 40% during peak sale events and handled production on-call incidents.",
                "- Collaborated with product managers and mentored 2 junior engineers through code reviews.",
                "PROJECTS",
                "Distributed Checkout Platform",
                "- Designed idempotent payment retry queue with Kafka and reduced timeout errors by 55%."
        ), false);
        MockMultipartFile pdfFile = new MockMultipartFile("file", "priya_resume.pdf", "application/pdf", pdfBytes);
        MvcResult uploadRes = mvc.perform(multipart("/api/v1/interviews/managerial/resumes")
                        .file(pdfFile)
                        .header("Authorization", "Bearer " + proA))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.fileExtension").value(".pdf"))
                .andExpect(jsonPath("$.data.status").value("PARSED"))
                .andReturn();

        JsonNode uploadedData = objectMapper.readTree(uploadRes.getResponse().getContentAsString()).path("data");
        String resumeId = uploadedData.path("id").asText();
        JsonNode parsedProfile = uploadedData.path("parsedProfile");
        assertThat(parsedProfile.path("technicalBackground").path("languages").toString()).contains("Java");
        assertThat(parsedProfile.path("technicalBackground").path("frameworks").toString()).contains("Spring Boot");
        assertThat(parsedProfile.path("ownershipLeadership").path("hasPeopleManagementSignals").asBoolean()).isFalse();
        assertThat(parsedProfile.path("explicitFacts").size()).isGreaterThan(0);
        assertThat(parsedProfile.path("missingInformation").size()).isGreaterThan(0);

        // 3. Cross-user isolation: User B cannot confirm or delete User A's resume (403)
        mvc.perform(put("/api/v1/interviews/managerial/resumes/" + resumeId + "/confirm")
                        .header("Authorization", "Bearer " + proB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("confirmedProfile", parsedProfile))))
                .andExpect(status().isForbidden());

        mvc.perform(delete("/api/v1/interviews/managerial/resumes/" + resumeId)
                        .header("Authorization", "Bearer " + proB))
                .andExpect(status().isForbidden());

        // 4. User A confirms edited profile
        mvc.perform(put("/api/v1/interviews/managerial/resumes/" + resumeId + "/confirm")
                        .header("Authorization", "Bearer " + proA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("confirmedProfile", parsedProfile))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.confirmed").value(true))
                .andExpect(jsonPath("$.data.status").value("CONFIRMED"));

        // 5. Start Managerial Session
        MvcResult startRes = mvc.perform(post("/api/v1/interviews/managerial/sessions")
                        .header("Authorization", "Bearer " + proA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "resumeId", resumeId,
                                "difficulty", "Advanced",
                                "durationMinutes", 30,
                                "targetRole", "Senior Backend Engineer",
                                "avatarGender", "female"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.currentCategory").value("Professional Introduction"))
                .andExpect(jsonPath("$.data.verifiedExperienceBand").value("Working Professional — 2–4 Years"))
                .andExpect(jsonPath("$.data.currentQuestion").isNotEmpty())
                .andReturn();

        JsonNode sessionData = objectMapper.readTree(startRes.getResponse().getContentAsString()).path("data");
        String interviewId = sessionData.path("interviewId").asText();
        assertThat(sessionData.path("currentQuestion").asText()).contains("Senior Backend Engineer");

        // Cross-user isolation on session
        mvc.perform(get("/api/v1/interviews/managerial/sessions/" + interviewId)
                        .header("Authorization", "Bearer " + proB))
                .andExpect(status().isForbidden());

        // 6. Submit Answer #1 with an unverified metric claim -> should trigger metric probing!
        MvcResult turn1 = mvc.perform(post("/api/v1/interviews/managerial/sessions/" + interviewId + "/turns")
                        .header("Authorization", "Bearer " + proA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "answer", "I worked as a Senior Backend Engineer at FinStream on the Distributed Checkout Platform where I improved API performance by 40% for our customers."
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.probingMetricOrClaim").value(true))
                .andReturn();
        String probeQuestion = objectMapper.readTree(turn1.getResponse().getContentAsString())
                .path("data").path("question").asText();
        assertThat(probeQuestion.toLowerCase()).containsAnyOf("baseline", "bottleneck", "measure", "40%");

        // 7. Submit Answer #2 with detailed baseline, measurement & trade-off -> advances category
        MvcResult turn2 = mvc.perform(post("/api/v1/interviews/managerial/sessions/" + interviewId + "/turns")
                        .header("Authorization", "Bearer " + proA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "answer", "Before my optimization, p95 checkout latency was 820ms measured via Prometheus and Grafana dashboards. I profiled PostgreSQL queries, identified N+1 locks, and introduced Redis caching with explicit cache invalidation. The trade-off was handling brief stale inventory reads, which I mitigated with an idempotent DB check on final payment capture. As a result, p95 dropped to 490ms."
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.probingMetricOrClaim").value(false))
                .andReturn();
        String nextCat = objectMapper.readTree(turn2.getResponse().getContentAsString())
                .path("data").path("currentCategory").asText();
        assertThat(nextCat).isNotEqualTo("Professional Introduction");

        // 8. Submit Answer #3
        mvc.perform(post("/api/v1/interviews/managerial/sessions/" + interviewId + "/turns")
                        .header("Authorization", "Bearer " + proA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "answer", "When we faced a production checkout outage during a flash sale, I owned the incident bridge, rolled back the faulty release within 8 minutes, coordinated with product stakeholders, and wrote the postmortem adding circuit breakers and load-test gates."
                        ))))
                .andExpect(status().isOk());

        // 9. Complete session and verify full persisted Managerial Report
        MvcResult completeRes = mvc.perform(post("/api/v1/interviews/managerial/sessions/" + interviewId + "/complete")
                        .header("Authorization", "Bearer " + proA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.reportId").isNotEmpty())
                .andExpect(jsonPath("$.data.overallScore").isNumber())
                .andExpect(jsonPath("$.data.report.overallPerformance.evaluationBasisNote").isNotEmpty())
                .andExpect(jsonPath("$.data.report.categoryEvaluations.length()").value(7))
                .andExpect(jsonPath("$.data.report.strengths.length()").isNotEmpty())
                .andExpect(jsonPath("$.data.report.resumeBasedFindings.length()").isNotEmpty())
                .andExpect(jsonPath("$.data.report.suggestedBetterAnswers.length()").isNotEmpty())
                .andExpect(jsonPath("$.data.report.preparationPlan.actionableNextSteps.length()").isNotEmpty())
                .andReturn();

        String reportId = objectMapper.readTree(completeRes.getResponse().getContentAsString())
                .path("data").path("reportId").asText();

        // 10. Report persists across fresh GET & appears in user's report list; User B is blocked (403)
        mvc.perform(get("/api/v1/interviews/managerial/reports/" + reportId)
                        .header("Authorization", "Bearer " + proA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.reportId").value(reportId));

        mvc.perform(get("/api/v1/interviews/managerial/reports")
                        .header("Authorization", "Bearer " + proA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].reportId").value(reportId));

        mvc.perform(get("/api/v1/interviews/managerial/reports/" + reportId)
                        .header("Authorization", "Bearer " + proB))
                .andExpect(status().isForbidden());

        // 11. User A can permanently delete their resume
        mvc.perform(delete("/api/v1/interviews/managerial/resumes/" + resumeId)
                        .header("Authorization", "Bearer " + proA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.deleted").value(true));
    }

    @Test
    void whenLiveAiProviderIsRequiredWithoutCredentialsReturns503HonestyError() throws Exception {
        String proToken = signupAndOnboard("ai-honest", "Working Professional", "2–4 years");
        byte[] pdfBytes = createRealPdfResume(List.of(
                "Backend Software Engineer at DataFlow Inc (2021 - Present)",
                "Built streaming ingestion pipelines in Java, Spring Boot, Kafka, and PostgreSQL."
        ), false);
        MockMultipartFile pdfFile = new MockMultipartFile("file", "resume.pdf", "application/pdf", pdfBytes);
        MvcResult up = mvc.perform(multipart("/api/v1/interviews/managerial/resumes")
                        .file(pdfFile)
                        .header("Authorization", "Bearer " + proToken))
                .andExpect(status().isCreated())
                .andReturn();
        String resumeId = objectMapper.readTree(up.getResponse().getContentAsString()).path("data").path("id").asText();

        boolean originalRequireLive = appProperties.getAi().isManagerialRequireLiveProvider();
        try {
            appProperties.getAi().setManagerialRequireLiveProvider(true);
            mvc.perform(post("/api/v1/interviews/managerial/sessions")
                            .header("Authorization", "Bearer " + proToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "resumeId", resumeId,
                                    "difficulty", "Moderate",
                                    "durationMinutes", 30,
                                    "targetRole", "Backend Software Engineer"
                            ))))
                    .andExpect(status().isServiceUnavailable())
                    .andExpect(jsonPath("$.error.code").value("AI_PROVIDER_UNAVAILABLE"));
        } finally {
            appProperties.getAi().setManagerialRequireLiveProvider(originalRequireLive);
        }
    }
}
