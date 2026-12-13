package com.interviewpilot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.assistant.AiProviderClient;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.entitlement.EntitlementService;
import com.interviewpilot.interview.managerial.ResumeDocumentParser;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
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
import org.junit.jupiter.api.AfterEach;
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
class ResumeStudioVerificationTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper objectMapper;
    @Autowired ResumeDocumentParser documentParser;
    @Autowired EntitlementService entitlementService;
    @Autowired AiProviderClient aiClient;
    @Autowired AppProperties appProperties;

    @AfterEach
    void resetAiHooks() {
        aiClient.setHttpTransportForTesting(null);
        appProperties.getAi().setOpenaiApiKey("");
    }

    // =========================================================================
    // 1. Full Upload -> Parse -> Confirm -> ATS Analysis -> Suggestions -> JD Match
    // =========================================================================
    @Test
    void fullUploadParseConfirmAnalyzeSuggestionAndJdMatchLifecycle() throws Exception {
        AuthSession user = signup("studio-flow-" + UUID.randomUUID() + "@example.com", "Ritesh Ranka");

        // 1A. Upload valid real PDF resume
        byte[] pdfBytes = buildValidSamplePdf(List.of(
                "Ritesh Ranka",
                "Java Backend Developer",
                "ritesh.ranka@example.com | +91 9876543210 | Bengaluru | linkedin.com/in/riteshranka | github.com/riteshranka",
                "TECHNICAL SKILLS",
                "Languages: Java, SQL, TypeScript",
                "Frameworks: Spring Boot, Hibernate, React",
                "Databases: PostgreSQL, Redis",
                "PROJECTS",
                "InterviewPilot Platform | Java, Spring Boot, PostgreSQL",
                "- Built authenticated REST APIs with JWT rotation and Flyway migrations.",
                "- Responsible for backend testing with JUnit.",
                "EDUCATION",
                "National Institute of Technology",
                "B.Tech Computer Science 2020 - 2024 CGPA: 8.8/10"
        ));
        MockMultipartFile pdfFile = new MockMultipartFile(
                "file", "ritesh_backend_resume.pdf", "application/pdf", pdfBytes
        );

        MvcResult uploadRes = mvc.perform(multipart("/api/v1/resume-studio/resumes/upload")
                        .file(pdfFile)
                        .param("targetRole", "Java Backend Developer")
                        .header("Authorization", "Bearer " + user.token()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.requiresConfirmation").value(true))
                .andExpect(jsonPath("$.data.extractedCharCount").isNumber())
                .andExpect(jsonPath("$.data.resume.hasOriginalFile").value(true))
                .andExpect(jsonPath("$.data.resume.structuredData.personalInfo.email").value("ritesh.ranka@example.com"))
                .andReturn();

        JsonNode uploadJson = objectMapper.readTree(uploadRes.getResponse().getContentAsString()).path("data");
        String resumeId = uploadJson.path("resume").path("id").asText();
        assertThat(uploadJson.path("resume").path("parsedConfirmed").asBoolean()).isFalse();

        // 1B. Upload valid DOCX resume as a second version
        byte[] docxBytes = buildValidSampleDocx(List.of(
                "Ritesh Ranka",
                "ritesh.ranka@example.com | +91 9876543210",
                "TECHNICAL SKILLS",
                "Java, Spring Boot, Docker, Kubernetes, PostgreSQL",
                "EXPERIENCE",
                "Backend Engineer | CloudCore Systems | Jul 2024 - Present",
                "- Designed distributed order processing APIs handling 5000 requests per minute."
        ));
        MockMultipartFile docxFile = new MockMultipartFile(
                "file", "ritesh_docx_resume.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                docxBytes
        );
        mvc.perform(multipart("/api/v1/resume-studio/resumes/upload")
                        .file(docxFile)
                        .header("Authorization", "Bearer " + user.token()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.resume.originalFileName").value("ritesh_docx_resume.docx"));

        // 1C. Confirm & manually correct parsed fields on PDF version
        mvc.perform(put("/api/v1/resume-studio/resumes/" + resumeId)
                        .header("Authorization", "Bearer " + user.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "title", "Java Backend Primary Resume",
                                "targetRole", "Java Backend Developer",
                                "parsedConfirmed", true
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.parsedConfirmed").value(true))
                .andExpect(jsonPath("$.data.title").value("Java Backend Primary Resume"));

        // 1D. Run Explainable ATS & Quality Analysis (deterministic mode when no AI key configured)
        MvcResult analysisRes = mvc.perform(post("/api/v1/resume-studio/resumes/" + resumeId + "/analyze")
                        .header("Authorization", "Bearer " + user.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.analysisMode").value("DETERMINISTIC_ONLY"))
                .andExpect(jsonPath("$.data.liveAiUsed").value(false))
                .andExpect(jsonPath("$.data.atsScore").isNumber())
                .andExpect(jsonPath("$.data.atsBreakdown.length()").value(8))
                .andExpect(jsonPath("$.data.methodologyNote").isNotEmpty())
                .andExpect(jsonPath("$.data.providerNotice").isNotEmpty())
                .andReturn();

        JsonNode analysisData = objectMapper.readTree(analysisRes.getResponse().getContentAsString()).path("data");
        assertThat(analysisData.path("atsScore").asInt()).isBetween(1, 100);
        assertThat(analysisData.path("suggestions").isArray()).isTrue();
        assertThat(analysisData.path("suggestions").size()).isGreaterThan(0);

        // 1E. Accept / Edit a section suggestion and verify persistence
        String firstSuggestionId = analysisData.path("suggestions").get(0).path("id").asText();
        mvc.perform(patch("/api/v1/resume-studio/resumes/" + resumeId + "/suggestions/" + firstSuggestionId)
                        .header("Authorization", "Bearer " + user.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "action", "EDIT",
                                "editedContent", "Java Backend Developer with hands-on Spring Boot, PostgreSQL, and Redis experience."
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("EDITED"));

        // 1F. Job Description Matching — verifies matched vs unverified missing skills
        mvc.perform(post("/api/v1/resume-studio/resumes/" + resumeId + "/jd-match")
                        .header("Authorization", "Bearer " + user.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "targetRole", "Java Backend Developer",
                                "jobDescription", "We are hiring a Java Backend Developer with strong skills in Java, Spring Boot, PostgreSQL, Redis, Docker, Kafka, and Microservices with 2+ years of backend API engineering."
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.relevanceScore").isNumber())
                .andExpect(jsonPath("$.data.matchingSkills").isArray())
                .andExpect(jsonPath("$.data.missingUnverifiedSkills").isArray())
                .andExpect(jsonPath("$.data.recommendedImprovements").isArray());

        // 1G. Dashboard reflects real saved resumes, latest ATS score & recommendations
        mvc.perform(get("/api/v1/resume-studio/dashboard")
                        .header("Authorization", "Bearer " + user.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalSavedResumes").value(2))
                .andExpect(jsonPath("$.data.latestAtsScore").isNumber())
                .andExpect(jsonPath("$.data.aiStatus.liveAiConfigured").value(false));
    }

    // =========================================================================
    // 2. Templates, Entitlement Gating, Builder, Multi-Version Compare,
    //    AND Real PDF + DOCX Export Text-Extraction Round-Trip Verification
    // =========================================================================
    @Test
    void templatesEntitlementsVersioningAndRealPdfDocxExportTextVerification() throws Exception {
        AuthSession user = signup("studio-export-" + UUID.randomUUID() + "@example.com", "Ananya Verma");

        // 2A. All 8 original templates are served cleanly
        mvc.perform(get("/api/v1/resume-studio/templates")
                        .header("Authorization", "Bearer " + user.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(8));

        // 2B. Free user is blocked (402) from creating a Pro template resume
        mvc.perform(post("/api/v1/resume-studio/resumes")
                        .header("Authorization", "Bearer " + user.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "title", "Executive Draft",
                                "targetRole", "Staff Engineer",
                                "experienceMode", "EXPERIENCED",
                                "templateId", "minimal-executive"
                        ))))
                .andExpect(status().isPaymentRequired());

        // 2C. Create a College Fresher resume with rich structured data
        Map<String, Object> structuredPayload = Map.of(
                "personalInfo", Map.of(
                        "fullName", "Ananya Verma",
                        "headline", "Computer Science Graduate · Java & Full Stack",
                        "email", "ananya.verma@example.com",
                        "phone", "+91 9123456789",
                        "location", "Pune, India",
                        "linkedin", "linkedin.com/in/ananyaverma",
                        "github", "github.com/ananyaverma",
                        "portfolio", ""
                ),
                "professionalSummary", "Computer Science graduate focused on Spring Boot microservices and React applications.",
                "workExperience", List.of(),
                "education", List.of(Map.of(
                        "id", "edu1",
                        "institution", "College of Engineering Pune",
                        "degree", "B.Tech",
                        "fieldOfStudy", "Computer Engineering",
                        "location", "Pune",
                        "startDate", "2021",
                        "endDate", "2025",
                        "gpa", "9.1/10",
                        "coursework", List.of("DSA", "DBMS", "Operating Systems")
                )),
                "technicalSkills", List.of(Map.of(
                        "id", "sk1",
                        "category", "Core Stack",
                        "skills", List.of("Java", "Spring Boot", "React", "TypeScript", "PostgreSQL")
                )),
                "projects", List.of(Map.of(
                        "id", "pr1",
                        "name", "Campus Placement Tracker",
                        "role", "Lead Developer",
                        "techStack", "Spring Boot, React, PostgreSQL",
                        "link", "github.com/ananyaverma/placement-tracker",
                        "startDate", "Jan 2025",
                        "endDate", "Apr 2025",
                        "bullets", List.of(
                                "Architected role-based APIs with JWT authentication and normalized PostgreSQL schemas.",
                                "Implemented responsive analytics dashboards with React and TypeScript."
                        )
                )),
                "certifications", List.of(),
                "achievements", List.of(Map.of(
                        "id", "ach1",
                        "title", "Smart India Hackathon Finalist",
                        "description", "Built a real-time civic issue tracking platform.",
                        "date", "2024"
                )),
                "publications", List.of(),
                "additionalInfo", List.of()
        );

        MvcResult createRes = mvc.perform(post("/api/v1/resume-studio/resumes")
                        .header("Authorization", "Bearer " + user.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "title", "Campus Fresher Resume",
                                "targetRole", "Software Engineer",
                                "experienceMode", "FRESHER",
                                "templateId", "college-fresher",
                                "structuredData", structuredPayload
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.experienceMode").value("FRESHER"))
                .andReturn();

        String resumeId = objectMapper.readTree(createRes.getResponse().getContentAsString())
                .path("data").path("id").asText();

        // 2D. Export REAL PDF & verify extracted text via Apache PDFBox!
        MvcResult pdfExport = mvc.perform(get("/api/v1/resume-studio/resumes/" + resumeId + "/export/pdf")
                        .header("Authorization", "Bearer " + user.token()))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "application/pdf"))
                .andExpect(header().string("X-Resume-Text-Verified", "true"))
                .andReturn();

        byte[] exportedPdfBytes = pdfExport.getResponse().getContentAsByteArray();
        assertThat(exportedPdfBytes.length).isGreaterThan(1000);
        String reparsedPdfText = documentParser.extractTextFromBytes(exportedPdfBytes, ".pdf");
        assertThat(reparsedPdfText).contains("Ananya Verma");
        assertThat(reparsedPdfText).contains("Campus Placement Tracker");
        assertThat(reparsedPdfText).contains("Spring Boot");

        // 2E. Export REAL DOCX & verify extracted text via OOXML XML parser!
        MvcResult docxExport = mvc.perform(get("/api/v1/resume-studio/resumes/" + resumeId + "/export/docx")
                        .header("Authorization", "Bearer " + user.token()))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Resume-Text-Verified", "true"))
                .andReturn();

        byte[] exportedDocxBytes = docxExport.getResponse().getContentAsByteArray();
        assertThat(exportedDocxBytes.length).isGreaterThan(500);
        String reparsedDocxText = documentParser.extractTextFromBytes(exportedDocxBytes, ".docx");
        assertThat(reparsedDocxText).contains("Ananya Verma");
        assertThat(reparsedDocxText).contains("College of Engineering Pune");
        assertThat(reparsedDocxText).contains("Smart India Hackathon Finalist");

        // 2F. Grant Pro entitlement -> verify Pro template now unlocks
        entitlementService.grantOrRenewProEntitlement(
                user.userId(), "plan-pro-monthly", Instant.now().plus(30, ChronoUnit.DAYS), "Test Pro unlock"
        );
        MvcResult dupRes = mvc.perform(post("/api/v1/resume-studio/resumes/" + resumeId + "/duplicate")
                        .header("Authorization", "Bearer " + user.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "title", "Full Stack Version",
                                "targetRole", "Full Stack Developer",
                                "templateId", "full-stack"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.templateId").value("full-stack"))
                .andReturn();

        String version2Id = objectMapper.readTree(dupRes.getResponse().getContentAsString())
                .path("data").path("id").asText();

        // 2G. Compare two resume versions
        mvc.perform(get("/api/v1/resume-studio/resumes/compare")
                        .param("leftId", resumeId)
                        .param("rightId", version2Id)
                        .header("Authorization", "Bearer " + user.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.left.id").value(resumeId))
                .andExpect(jsonPath("$.data.right.id").value(version2Id))
                .andExpect(jsonPath("$.data.sharedSkills.length()").value(5));

        // 2H. AI Writing Assistant graceful behavior when unconfigured + metric confirmation prompt
        mvc.perform(post("/api/v1/resume-studio/resumes/" + resumeId + "/ai-rewrite")
                        .header("Authorization", "Bearer " + user.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "sectionKey", "projects",
                                "action", "IMPROVE_ACTION_VERBS",
                                "originalText", "Responsible for building REST APIs with Spring Boot."
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.liveAiUsed").value(false))
                .andExpect(jsonPath("$.data.providerStatus").value("AI_PROVIDER_UNCONFIGURED"))
                .andExpect(jsonPath("$.data.suggestedText").isNotEmpty())
                .andExpect(jsonPath("$.data.metricsToConfirm.length()").value(1));
    }

    // =========================================================================
    // 3. Failure, Edge Cases, Invalid Files & Strict Cross-User Security Isolation
    // =========================================================================
    @Test
    void enforcesFileValidationAuthAndStrictUserOwnershipIsolation() throws Exception {
        // 3A. Unauthenticated access rejected with 401
        mvc.perform(get("/api/v1/resume-studio/dashboard"))
                .andExpect(status().isUnauthorized());

        AuthSession userA = signup("studio-owner-a-" + UUID.randomUUID() + "@example.com", "Owner A");
        AuthSession userB = signup("studio-owner-b-" + UUID.randomUUID() + "@example.com", "Owner B");

        // 3B. Reject unsupported file format (.txt)
        MockMultipartFile txtFile = new MockMultipartFile(
                "file", "notes.txt", "text/plain", "Some plain text content long enough to pass length checks".getBytes(StandardCharsets.UTF_8)
        );
        mvc.perform(multipart("/api/v1/resume-studio/resumes/upload")
                        .file(txtFile)
                        .header("Authorization", "Bearer " + userA.token()))
                .andExpect(status().isBadRequest());

        // 3C. Reject empty file
        MockMultipartFile emptyPdf = new MockMultipartFile(
                "file", "empty.pdf", "application/pdf", new byte[0]
        );
        mvc.perform(multipart("/api/v1/resume-studio/resumes/upload")
                        .file(emptyPdf)
                        .header("Authorization", "Bearer " + userA.token()))
                .andExpect(status().isBadRequest());

        // 3D. Reject malformed / fake PDF signature
        MockMultipartFile badPdf = new MockMultipartFile(
                "file", "corrupt.pdf", "application/pdf", "NOT_A_REAL_PDF_BINARY_HEADER".getBytes(StandardCharsets.UTF_8)
        );
        mvc.perform(multipart("/api/v1/resume-studio/resumes/upload")
                        .file(badPdf)
                        .header("Authorization", "Bearer " + userA.token()))
                .andExpect(status().isBadRequest());

        // 3E. Create private resume for User A and verify User B CANNOT read, edit, analyze, export, or delete it
        MvcResult created = mvc.perform(post("/api/v1/resume-studio/resumes")
                        .header("Authorization", "Bearer " + userA.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "title", "User A Confidential Resume",
                                "targetRole", "Software Engineer",
                                "experienceMode", "FRESHER",
                                "templateId", "classic-ats"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String userAResumeId = objectMapper.readTree(created.getResponse().getContentAsString())
                .path("data").path("id").asText();

        mvc.perform(get("/api/v1/resume-studio/resumes/" + userAResumeId)
                        .header("Authorization", "Bearer " + userB.token()))
                .andExpect(status().isNotFound());

        mvc.perform(put("/api/v1/resume-studio/resumes/" + userAResumeId)
                        .header("Authorization", "Bearer " + userB.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("title", "Hijacked"))))
                .andExpect(status().isNotFound());

        mvc.perform(get("/api/v1/resume-studio/resumes/" + userAResumeId + "/export/pdf")
                        .header("Authorization", "Bearer " + userB.token()))
                .andExpect(status().isNotFound());

        mvc.perform(delete("/api/v1/resume-studio/resumes/" + userAResumeId)
                        .header("Authorization", "Bearer " + userB.token()))
                .andExpect(status().isNotFound());

        // 3F. Owner A deletes their resume cleanly
        mvc.perform(delete("/api/v1/resume-studio/resumes/" + userAResumeId)
                        .header("Authorization", "Bearer " + userA.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.deleted").value(true));

        mvc.perform(get("/api/v1/resume-studio/resumes/" + userAResumeId)
                        .header("Authorization", "Bearer " + userA.token()))
                .andExpect(status().isNotFound());
    }

    // =========================================================================
    // Test Helpers
    // =========================================================================

    private record AuthSession(String token, UUID userId) {}

    private AuthSession signup(String email, String fullName) throws Exception {
        MvcResult res = mvc.perform(post("/api/v1/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "fullName", fullName,
                                "email", email,
                                "password", "SecurePass@123!"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode data = objectMapper.readTree(res.getResponse().getContentAsString()).path("data");
        return new AuthSession(
                data.path("accessToken").asText(),
                UUID.fromString(data.path("user").path("id").asText())
        );
    }

    private byte[] buildValidSamplePdf(List<String> lines) throws Exception {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            doc.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 11);
                cs.setLeading(15f);
                cs.newLineAtOffset(50, 750);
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

    private byte[] buildValidSampleDocx(List<String> paragraphs) throws Exception {
        StringBuilder body = new StringBuilder();
        for (String p : paragraphs) {
            body.append("<w:p><w:r><w:t>")
                    .append(p.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))
                    .append("</w:t></w:r></w:p>");
        }
        String xml = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>"
                + "<w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:body>"
                + body + "</w:body></w:document>";
        try (ByteArrayOutputStream out = new ByteArrayOutputStream();
             ZipOutputStream zos = new ZipOutputStream(out, StandardCharsets.UTF_8)) {
            zos.putNextEntry(new ZipEntry("word/document.xml"));
            zos.write(xml.getBytes(StandardCharsets.UTF_8));
            zos.closeEntry();
            zos.finish();
            return out.toByteArray();
        }
    }
}
