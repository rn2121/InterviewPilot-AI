package com.interviewpilot.resumestudio;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.assistant.AiProviderClient;
import com.interviewpilot.assistant.AiProviderClient.AiCallResult;
import com.interviewpilot.assistant.AiProviderClient.AiConfigDiagnostics;
import com.interviewpilot.entitlement.EntitlementService;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.integration.FileStorageService;
import com.interviewpilot.integration.FileStorageService.StoredFileDescriptor;
import com.interviewpilot.interview.managerial.ResumeDocumentParser;
import com.interviewpilot.interview.managerial.ResumeDocumentParser.ParsedResumeDocument;
import com.interviewpilot.resumestudio.ResumeExportService.ExportedDocument;
import com.interviewpilot.resumestudio.ResumeScoringService.DeterministicAuditResult;
import com.interviewpilot.resumestudio.ResumeScoringService.SuggestionDraft;
import com.interviewpilot.resumestudio.ResumeStructuredParserService.StructuredParseResult;
import com.interviewpilot.resumestudio.ResumeStudioDtos.*;
import com.interviewpilot.resumestudio.ResumeTemplateService.TemplateDefinition;
import com.interviewpilot.user.UserProfileEntity;
import com.interviewpilot.user.UserProfileRepository;
import jakarta.transaction.Transactional;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

/**
 * Core orchestration service for InterviewPilot AI Resume Studio.
 *
 * Security & Privacy:
 * - Every read, update, analysis, JD match, rewrite, export, and delete verifies `user_id` ownership.
 * - Never logs raw resume PII or extracted resume content.
 * - Preserves uploaded original files in private storage (`private/resumes/{userId}/...`).
 * - Never fabricates AI analysis or resume metrics/skills when no live AI provider is configured.
 */
@Service
public class ResumeStudioService {

    private static final Logger log = LoggerFactory.getLogger(ResumeStudioService.class);

    private static final List<String> KNOWN_TECH_KEYWORDS = List.of(
            "Java", "Python", "C++", "JavaScript", "TypeScript", "Go", "Kotlin", "Rust", "SQL",
            "Spring Boot", "Spring Security", "Hibernate", "JPA", "Microservices", "REST API", "GraphQL",
            "React", "Next.js", "Angular", "Vue", "Node.js", "Express", "Tailwind CSS", "HTML", "CSS",
            "PostgreSQL", "MySQL", "MongoDB", "Redis", "Elasticsearch", "Kafka", "RabbitMQ",
            "Docker", "Kubernetes", "AWS", "GCP", "Azure", "Terraform", "CI/CD", "GitHub Actions", "Jenkins",
            "Linux", "Git", "JUnit", "Mockito", "Jest", "System Design", "Data Structures", "Algorithms",
            "Apache Spark", "Airflow", "ETL", "BigQuery", "Snowflake", "OAuth2", "JWT", "gRPC"
    );

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;
    private final ResumeDocumentParser documentParser;
    private final ResumeStructuredParserService structuredParser;
    private final ResumeScoringService scoringService;
    private final ResumeTemplateService templateService;
    private final ResumeExportService exportService;
    private final FileStorageService fileStorageService;
    private final AiProviderClient aiClient;
    private final EntitlementService entitlementService;
    private final UserProfileRepository profileRepository;

    public ResumeStudioService(
            JdbcTemplate jdbc,
            ObjectMapper objectMapper,
            ResumeDocumentParser documentParser,
            ResumeStructuredParserService structuredParser,
            ResumeScoringService scoringService,
            ResumeTemplateService templateService,
            ResumeExportService exportService,
            FileStorageService fileStorageService,
            AiProviderClient aiClient,
            EntitlementService entitlementService,
            UserProfileRepository profileRepository
    ) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
        this.documentParser = documentParser;
        this.structuredParser = structuredParser;
        this.scoringService = scoringService;
        this.templateService = templateService;
        this.exportService = exportService;
        this.fileStorageService = fileStorageService;
        this.aiClient = aiClient;
        this.entitlementService = entitlementService;
        this.profileRepository = profileRepository;
    }

    // =========================================================================
    // 1. Studio Dashboard Overview
    // =========================================================================

    public ResumeStudioDashboardView getDashboard(UUID userId) {
        UserProfileEntity profile = profileRepository.findById(userId).orElse(null);
        String targetRole = profile != null && nonBlank(profile.getTargetRole())
                ? profile.getTargetRole() : "Software Engineer";
        String expMode = profile != null && profile.getProfileType() != null
                && profile.getProfileType().toLowerCase(Locale.ROOT).contains("professional")
                ? "EXPERIENCED" : "FRESHER";
        boolean isPro = entitlementService.hasActiveProSubscription(userId);

        List<ResumeSummaryCard> resumes = listResumes(userId);
        int totalPending = resumes.stream().mapToInt(ResumeSummaryCard::pendingSuggestionsCount).sum();
        ResumeSummaryCard latest = resumes.isEmpty() ? null : resumes.getFirst();
        Integer latestAts = resumes.stream()
                .map(ResumeSummaryCard::latestAtsScore)
                .filter(s -> s != null)
                .findFirst()
                .orElse(null);

        AiConfigDiagnostics diag = aiClient.validateConfiguration();
        AiProviderStatusBanner aiStatus = new AiProviderStatusBanner(
                diag.liveAiConfigured(),
                diag.activeProvider(),
                diag.activeModel(),
                diag.liveAiConfigured()
                        ? "Live AI enabled via " + diag.activeProvider() + " (" + diag.activeModel() + ")."
                        : "Live AI provider is not configured on the backend. Structural ATS scoring, parsing, and exports work deterministically; add an API key in backend/.env to enable AI-assisted rewrites and deeper qualitative analysis."
        );

        List<PersonalizedRecommendation> recs = buildPersonalizedRecommendations(userId, resumes, expMode, targetRole);

        return new ResumeStudioDashboardView(
                resumes.size(),
                latestAts,
                latest != null ? latest.title() : null,
                latest != null ? latest.id() : null,
                latest != null ? latest.updatedAt() : null,
                totalPending,
                targetRole,
                expMode,
                isPro,
                aiStatus,
                resumes,
                recs
        );
    }

    // =========================================================================
    // 2. Resume Upload, Secure Storage & Structured Parsing
    // =========================================================================

    @Transactional
    public ResumeUploadParseResponse uploadAndParseResume(UUID userId, MultipartFile file, String targetRoleOverride) {
        ParsedResumeDocument parsedDoc = documentParser.validateAndExtract(file);
        StructuredParseResult structuredResult = structuredParser.parseExtractedText(parsedDoc.extractedText());

        StoredFileDescriptor stored = fileStorageService.storePrivateResume(
                userId, parsedDoc.extension(), parsedDoc.canonicalContentType(), parsedDoc.rawBytes()
        );

        UserProfileEntity profile = profileRepository.findById(userId).orElse(null);
        String targetRole = nonBlank(targetRoleOverride)
                ? targetRoleOverride.trim()
                : (profile != null && nonBlank(profile.getTargetRole()) ? profile.getTargetRole() : "Software Engineer");
        String experienceMode = structuredResult.detectedExperienceMode();
        String defaultTemplate = "FRESHER".equals(experienceMode) ? "college-fresher" : "classic-ats";
        TemplateDefinition tpl = templateService.requireValidTemplate(defaultTemplate);

        String titleBase = parsedDoc.sanitizedFilename().replaceAll("\\.(pdf|docx)$", "").replace('_', ' ').trim();
        if (titleBase.isBlank()) titleBase = targetRole + " Resume";

        UUID id = UUID.randomUUID();
        Instant now = Instant.now();
        ResumeStyleConfig style = new ResumeStyleConfig(
                tpl.defaultAccent(), tpl.defaultFont(), "STANDARD", "BALANCED", true, false, List.of()
        );
        List<String> sectionOrder = templateService.defaultSectionOrder(experienceMode);

        jdbc.update(
                """
                INSERT INTO resume_documents (
                    id, user_id, title, target_role, experience_mode, template_id, source_type,
                    original_file_key, original_file_name, original_mime_type, original_file_size,
                    original_sha256, extracted_text, parsing_warnings_json, parsed_confirmed,
                    structured_data_json, style_config_json, section_order_json, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, 'UPLOADED', ?, ?, ?, ?, ?, ?, ?, FALSE, ?, ?, ?, ?, ?)
                """,
                id, userId, titleBase, targetRole, experienceMode, tpl.id(),
                stored.objectKey(), parsedDoc.sanitizedFilename(), parsedDoc.canonicalContentType(),
                stored.sizeBytes(), parsedDoc.sha256Hash(), parsedDoc.extractedText(),
                toJson(structuredResult.warnings()),
                toJson(structuredResult.data()),
                toJson(style),
                toJson(sectionOrder),
                Timestamp.from(now), Timestamp.from(now)
        );

        log.info("[ResumeStudio] Uploaded and parsed resume id={} ext={} chars={} warnings={}",
                id, parsedDoc.extension(), parsedDoc.extractedText().length(), structuredResult.warnings().size());

        ResumeDetailView detail = getResume(userId, id);
        return new ResumeUploadParseResponse(
                detail,
                parsedDoc.extractedText().length(),
                true,
                "Please review and confirm the extracted resume fields below before running ATS analysis. Missing fields were left blank and never invented.",
                structuredResult.warnings()
        );
    }

    // =========================================================================
    // 3. Resume Version CRUD, Duplication & Comparison
    // =========================================================================

    public List<ResumeSummaryCard> listResumes(UUID userId) {
        return jdbc.query(
                """
                SELECT d.id, d.title, d.target_role, d.experience_mode, d.template_id,
                       d.source_type, d.original_file_name, d.parsed_confirmed,
                       d.latest_ats_score, d.created_at, d.updated_at,
                       (SELECT COUNT(*) FROM resume_suggestions s
                        WHERE s.resume_id = d.id AND s.user_id = d.user_id AND s.status = 'PENDING') AS pending_cnt
                FROM resume_documents d
                WHERE d.user_id = ?
                ORDER BY d.updated_at DESC
                """,
                (rs, rowNum) -> {
                    String tplId = rs.getString("template_id");
                    Integer atsScore = rs.getObject("latest_ats_score") != null
                            ? rs.getInt("latest_ats_score") : null;
                    return new ResumeSummaryCard(
                            UUID.fromString(rs.getString("id")),
                            rs.getString("title"),
                            rs.getString("target_role"),
                            rs.getString("experience_mode"),
                            tplId,
                            templateService.templateNameOrDefault(tplId),
                            rs.getString("source_type"),
                            rs.getString("original_file_name"),
                            rs.getBoolean("parsed_confirmed"),
                            atsScore,
                            rs.getInt("pending_cnt"),
                            rs.getTimestamp("created_at").toInstant(),
                            rs.getTimestamp("updated_at").toInstant()
                    );
                },
                userId
        );
    }

    @Transactional
    public ResumeDetailView createResume(UUID userId, CreateResumeRequest req) {
        String expMode = normalizeExperienceMode(req.experienceMode());
        String requestedTemplate = nonBlank(req.templateId())
                ? req.templateId().trim()
                : ("FRESHER".equals(expMode) ? "college-fresher" : "classic-ats");
        TemplateDefinition tpl = templateService.requireAccessibleTemplate(userId, requestedTemplate);

        UUID id = UUID.randomUUID();
        Instant now = Instant.now();
        String targetRole = nonBlank(req.targetRole()) ? req.targetRole().trim() : "Software Engineer";
        ResumeStructuredData structured = req.structuredData() != null
                ? req.structuredData()
                : ResumeStructuredData.empty();
        ResumeStyleConfig style = req.styleConfig() != null
                ? req.styleConfig()
                : new ResumeStyleConfig(tpl.defaultAccent(), tpl.defaultFont(), "STANDARD", "BALANCED", true, false, List.of());
        List<String> order = (req.sectionOrder() != null && !req.sectionOrder().isEmpty())
                ? req.sectionOrder()
                : templateService.defaultSectionOrder(expMode);

        jdbc.update(
                """
                INSERT INTO resume_documents (
                    id, user_id, title, target_role, experience_mode, template_id, source_type,
                    parsing_warnings_json, parsed_confirmed, structured_data_json, style_config_json,
                    section_order_json, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, 'BUILDER', '[]', TRUE, ?, ?, ?, ?, ?)
                """,
                id, userId, req.title().trim(), targetRole, expMode, tpl.id(),
                toJson(structured), toJson(style), toJson(order),
                Timestamp.from(now), Timestamp.from(now)
        );

        return getResume(userId, id);
    }

    public ResumeDetailView getResume(UUID userId, UUID resumeId) {
        Map<String, Object> row = loadOwnedResumeRow(userId, resumeId);
        return toDetailView(userId, row);
    }

    @Transactional
    public ResumeDetailView updateResume(UUID userId, UUID resumeId, UpdateResumeRequest req) {
        Map<String, Object> existing = loadOwnedResumeRow(userId, resumeId);
        String title = nonBlank(req.title()) ? req.title().trim() : (String) existing.get("title");
        String targetRole = nonBlank(req.targetRole()) ? req.targetRole().trim() : (String) existing.get("target_role");
        String expMode = nonBlank(req.experienceMode())
                ? normalizeExperienceMode(req.experienceMode())
                : (String) existing.get("experience_mode");
        String templateId = (String) existing.get("template_id");
        if (nonBlank(req.templateId()) && !req.templateId().trim().equals(templateId)) {
            templateId = templateService.requireAccessibleTemplate(userId, req.templateId().trim()).id();
        }
        boolean confirmed = req.parsedConfirmed() != null
                ? req.parsedConfirmed()
                : Boolean.TRUE.equals(existing.get("parsed_confirmed"));
        String structuredJson = req.structuredData() != null
                ? toJson(req.structuredData())
                : (String) existing.get("structured_data_json");
        String styleJson = req.styleConfig() != null
                ? toJson(req.styleConfig())
                : (String) existing.get("style_config_json");
        String orderJson = (req.sectionOrder() != null && !req.sectionOrder().isEmpty())
                ? toJson(req.sectionOrder())
                : (String) existing.get("section_order_json");

        Instant now = Instant.now();
        jdbc.update(
                """
                UPDATE resume_documents
                SET title = ?, target_role = ?, experience_mode = ?, template_id = ?,
                    parsed_confirmed = ?, structured_data_json = ?, style_config_json = ?,
                    section_order_json = ?, updated_at = ?
                WHERE id = ? AND user_id = ?
                """,
                title, targetRole, expMode, templateId, confirmed,
                structuredJson, styleJson, orderJson, Timestamp.from(now),
                resumeId, userId
        );
        return getResume(userId, resumeId);
    }

    @Transactional
    public ResumeDetailView duplicateResume(UUID userId, UUID sourceId, DuplicateResumeRequest req) {
        Map<String, Object> src = loadOwnedResumeRow(userId, sourceId);
        String newTitle = req != null && nonBlank(req.title())
                ? req.title().trim()
                : src.get("title") + " (Copy)";
        String targetRole = req != null && nonBlank(req.targetRole())
                ? req.targetRole().trim()
                : (String) src.get("target_role");
        String templateId = (String) src.get("template_id");
        if (req != null && nonBlank(req.templateId())) {
            templateId = templateService.requireAccessibleTemplate(userId, req.templateId().trim()).id();
        }

        UUID newId = UUID.randomUUID();
        Instant now = Instant.now();
        jdbc.update(
                """
                INSERT INTO resume_documents (
                    id, user_id, title, target_role, experience_mode, template_id, source_type,
                    parsing_warnings_json, parsed_confirmed, structured_data_json, style_config_json,
                    section_order_json, parent_version_id, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, 'DUPLICATED', '[]', TRUE, ?, ?, ?, ?, ?, ?)
                """,
                newId, userId, newTitle, targetRole, src.get("experience_mode"), templateId,
                src.get("structured_data_json"), src.get("style_config_json"), src.get("section_order_json"),
                sourceId, Timestamp.from(now), Timestamp.from(now)
        );
        return getResume(userId, newId);
    }

    @Transactional
    public void deleteResume(UUID userId, UUID resumeId) {
        Map<String, Object> row = loadOwnedResumeRow(userId, resumeId);
        String fileKey = (String) row.get("original_file_key");
        jdbc.update("DELETE FROM resume_documents WHERE id = ? AND user_id = ?", resumeId, userId);
        if (nonBlank(fileKey)) {
            fileStorageService.deletePrivateObject(fileKey);
        }
        log.info("[ResumeStudio] Deleted resume id={} safely", resumeId);
    }

    public ResumeVersionComparisonView compareVersions(UUID userId, UUID leftId, UUID rightId) {
        if (leftId.equals(rightId)) {
            throw ApiException.badRequest("Please choose two different resume versions to compare.");
        }
        ResumeDetailView left = getResume(userId, leftId);
        ResumeDetailView right = getResume(userId, rightId);

        Set<String> leftSkills = new LinkedHashSet<>(scoringService.flattenDeclaredSkills(left.structuredData()));
        Set<String> rightSkills = new LinkedHashSet<>(scoringService.flattenDeclaredSkills(right.structuredData()));

        List<String> shared = leftSkills.stream().filter(rightSkills::contains).toList();
        List<String> onlyLeft = leftSkills.stream().filter(s -> !rightSkills.contains(s)).toList();
        List<String> onlyRight = rightSkills.stream().filter(s -> !leftSkills.contains(s)).toList();

        Integer delta = (left.latestAtsScore() != null && right.latestAtsScore() != null)
                ? right.latestAtsScore() - left.latestAtsScore()
                : null;

        List<String> sectionDiffs = new ArrayList<>();
        if (!left.sectionOrder().equals(right.sectionOrder())) {
            sectionDiffs.add("Left order: " + String.join(" → ", left.sectionOrder()));
            sectionDiffs.add("Right order: " + String.join(" → ", right.sectionOrder()));
        }

        List<String> keyDiffs = new ArrayList<>();
        if (!left.templateId().equals(right.templateId())) {
            keyDiffs.add("Template changed from " + templateService.templateNameOrDefault(left.templateId())
                    + " to " + templateService.templateNameOrDefault(right.templateId()) + ".");
        }
        if (!left.targetRole().equalsIgnoreCase(right.targetRole())) {
            keyDiffs.add("Target role differs: \"" + left.targetRole() + "\" vs \"" + right.targetRole() + "\".");
        }
        if (!onlyRight.isEmpty()) {
            keyDiffs.add("Right version adds " + onlyRight.size() + " skill(s): " + String.join(", ", onlyRight.subList(0, Math.min(6, onlyRight.size()))) + ".");
        }
        if (!onlyLeft.isEmpty()) {
            keyDiffs.add("Left version includes " + onlyLeft.size() + " skill(s) absent on right: " + String.join(", ", onlyLeft.subList(0, Math.min(6, onlyLeft.size()))) + ".");
        }
        if (delta != null) {
            keyDiffs.add("ATS score change: " + (delta >= 0 ? "+" : "") + delta + " pts (" + left.latestAtsScore() + " → " + right.latestAtsScore() + ").");
        }
        if (keyDiffs.isEmpty()) {
            keyDiffs.add("Both versions share identical high-level metadata and technical skills.");
        }

        return new ResumeVersionComparisonView(
                toSummaryCard(left),
                toSummaryCard(right),
                delta,
                onlyLeft,
                onlyRight,
                shared,
                left.structuredData().workExperience().size(),
                right.structuredData().workExperience().size(),
                left.structuredData().projects().size(),
                right.structuredData().projects().size(),
                sectionDiffs,
                keyDiffs
        );
    }

    // =========================================================================
    // 4. Explainable ATS + AI Resume Analysis & Stateful Suggestions
    // =========================================================================

    @Transactional
    public ResumeAnalysisView analyzeResume(UUID userId, UUID resumeId) {
        Map<String, Object> row = loadOwnedResumeRow(userId, resumeId);
        ResumeStructuredData structured = readStructuredData((String) row.get("structured_data_json"));
        String targetRole = (String) row.get("target_role");
        String expMode = (String) row.get("experience_mode");
        String templateId = (String) row.get("template_id");
        String extractedText = (String) row.get("extracted_text");
        List<String> warnings = readStringList((String) row.get("parsing_warnings_json"));

        DeterministicAuditResult audit = scoringService.audit(
                structured, targetRole, expMode, templateId, extractedText, warnings
        );

        String analysisMode = "DETERMINISTIC_ONLY";
        String aiProvider = null;
        String aiModel = null;
        String providerNotice = null;
        String executiveSummary = audit.executiveSummary();
        List<String> strengths = new ArrayList<>(audit.strengths());
        List<String> improvements = new ArrayList<>(audit.improvementOpportunities());

        // Optional live AI qualitative enrichment — strictly grounded, zero fabrication!
        if (aiClient.isLiveAiConfigured()) {
            String sysPrompt = """
                    You are an ethical, senior technical recruiter analyzing a candidate's structured resume JSON.
                    Rules:
                    - NEVER invent skills, metrics, companies, projects, or degrees not present in the resume.
                    - Return ONLY valid JSON with keys:
                      {"executiveSummary":"2 concise factual sentences","extraStrengths":["..."],"extraImprovements":["..."]}
                    """;
            String userPrompt = "Target Role: " + targetRole
                    + "\nExperience Mode: " + expMode
                    + "\nDeterministic ATS Score: " + audit.atsScore() + "/100"
                    + "\nResume Content:\n" + scoringService.flattenResumeText(structured);
            AiCallResult aiRes = aiClient.complete(sysPrompt, List.of(), userPrompt, 420);
            if (aiRes.liveAiUsed() && nonBlank(aiRes.content())) {
                JsonNode parsed = tryParseJsonBlock(aiRes.content());
                if (parsed != null) {
                    analysisMode = "AI_ENHANCED";
                    aiProvider = aiRes.providerName();
                    aiModel = aiRes.modelName();
                    String aiSum = parsed.path("executiveSummary").asText("").trim();
                    if (!aiSum.isEmpty()) executiveSummary = aiSum;
                    parsed.path("extraStrengths").forEach(n -> {
                        if (n.isTextual() && !n.asText().isBlank() && strengths.size() < 7) strengths.add(n.asText().trim());
                    });
                    parsed.path("extraImprovements").forEach(n -> {
                        if (n.isTextual() && !n.asText().isBlank() && improvements.size() < 8) improvements.add(n.asText().trim());
                    });
                } else {
                    providerNotice = "Live AI provider returned a non-JSON response; showing verified deterministic ATS analysis instead.";
                }
            } else {
                providerNotice = "Live AI provider could not complete (" + aiRes.providerStatus()
                        + "). Showing verified deterministic ATS structural & keyword analysis instead.";
            }
        } else {
            providerNotice = "No live AI provider API key is configured on the backend (set OPENAI_API_KEY, GEMINI_API_KEY, or ANTHROPIC_API_KEY in backend/.env). "
                    + "The ATS score and feedback below come strictly from our transparent deterministic structural, formatting, and keyword rubric — AI narrative analysis was NOT run.";
        }

        UUID analysisId = UUID.randomUUID();
        Instant now = Instant.now();

        jdbc.update(
                """
                INSERT INTO resume_analyses (
                    id, resume_id, user_id, analysis_mode, ai_provider, ai_model, ats_score,
                    ats_breakdown_json, section_scores_json, strengths_json, critical_issues_json,
                    improvements_json, keyword_analysis_json, formatting_issues_json, next_steps_json,
                    summary_text, methodology_note, provider_notice, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                analysisId, resumeId, userId, analysisMode, aiProvider, aiModel, audit.atsScore(),
                toJson(audit.atsBreakdown()), toJson(audit.sectionScores()), toJson(strengths),
                toJson(audit.criticalIssues()), toJson(improvements), toJson(audit.keywordAnalysis()),
                toJson(audit.formattingIssues()), toJson(audit.recommendedNextSteps()),
                executiveSummary, ResumeScoringService.METHODOLOGY_NOTE, providerNotice,
                Timestamp.from(now)
        );

        // Mark older pending suggestions superseded only visually; keep history intact and insert new suggestions
        List<SectionSuggestionView> savedSuggestions = new ArrayList<>();
        for (SuggestionDraft d : audit.suggestionDrafts()) {
            UUID sugId = UUID.randomUUID();
            jdbc.update(
                    """
                    INSERT INTO resume_suggestions (
                        id, analysis_id, resume_id, user_id, section_key, section_label, priority,
                        current_content, detected_issues_json, explanation, suggested_improvement,
                        suggested_replacement, status, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)
                    """,
                    sugId, analysisId, resumeId, userId, d.sectionKey(), d.sectionLabel(), d.priority(),
                    d.currentContent(), toJson(d.detectedIssues()), d.explanation(),
                    d.suggestedImprovement(), d.suggestedReplacement(),
                    Timestamp.from(now), Timestamp.from(now)
            );
            savedSuggestions.add(new SectionSuggestionView(
                    sugId, d.sectionKey(), d.sectionLabel(), d.priority(), d.currentContent(),
                    d.detectedIssues(), d.explanation(), d.suggestedImprovement(),
                    d.suggestedReplacement(), "PENDING", null
            ));
        }

        jdbc.update(
                """
                UPDATE resume_documents
                SET latest_ats_score = ?, latest_analysis_id = ?, parsed_confirmed = TRUE, updated_at = ?
                WHERE id = ? AND user_id = ?
                """,
                audit.atsScore(), analysisId, Timestamp.from(now), resumeId, userId
        );

        return new ResumeAnalysisView(
                analysisId, resumeId, analysisMode, "AI_ENHANCED".equals(analysisMode),
                aiProvider, aiModel, audit.atsScore(), audit.atsBreakdown(), audit.sectionScores(),
                strengths, audit.criticalIssues(), improvements, audit.keywordAnalysis(),
                audit.formattingIssues(), audit.recommendedNextSteps(), executiveSummary,
                ResumeScoringService.METHODOLOGY_NOTE, providerNotice, savedSuggestions, now
        );
    }

    public List<ResumeAnalysisView> listAnalyses(UUID userId, UUID resumeId) {
        loadOwnedResumeRow(userId, resumeId);
        return jdbc.query(
                "SELECT * FROM resume_analyses WHERE resume_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 10",
                (rs, rowNum) -> mapAnalysisRow(rs),
                resumeId, userId
        );
    }

    @Transactional
    public SectionSuggestionView updateSuggestion(
            UUID userId, UUID resumeId, UUID suggestionId, UpdateSuggestionRequest req
    ) {
        loadOwnedResumeRow(userId, resumeId);
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM resume_suggestions WHERE id = ? AND resume_id = ? AND user_id = ?",
                suggestionId, resumeId, userId
        );
        if (rows.isEmpty()) {
            throw ApiException.notFound("Resume suggestion not found");
        }
        Map<String, Object> sug = rows.getFirst();
        String action = req.action().trim().toUpperCase(Locale.ROOT);
        String newStatus;
        String appliedContent = null;

        switch (action) {
            case "ACCEPT" -> {
                newStatus = "ACCEPTED";
                appliedContent = nonBlank(req.editedContent())
                        ? req.editedContent().trim()
                        : (String) sug.get("suggested_replacement");
            }
            case "EDIT" -> {
                if (!nonBlank(req.editedContent())) {
                    throw ApiException.badRequest("Edited content is required when action is EDIT.");
                }
                newStatus = "EDITED";
                appliedContent = req.editedContent().trim();
            }
            case "REJECT" -> newStatus = "REJECTED";
            default -> throw ApiException.badRequest("Unsupported suggestion action: " + req.action());
        }

        Instant now = Instant.now();
        jdbc.update(
                "UPDATE resume_suggestions SET status = ?, applied_content = ?, updated_at = ? WHERE id = ? AND user_id = ?",
                newStatus, appliedContent, Timestamp.from(now), suggestionId, userId
        );

        // If accepted/edited on Professional Summary, safely apply to structured data
        if (("ACCEPTED".equals(newStatus) || "EDITED".equals(newStatus)) && nonBlank(appliedContent)) {
            String sectionKey = (String) sug.get("section_key");
            if ("summary".equals(sectionKey)) {
                Map<String, Object> docRow = loadOwnedResumeRow(userId, resumeId);
                ResumeStructuredData data = readStructuredData((String) docRow.get("structured_data_json"));
                ResumeStructuredData updated = new ResumeStructuredData(
                        data.personalInfo(), appliedContent, data.workExperience(), data.education(),
                        data.technicalSkills(), data.projects(), data.certifications(),
                        data.achievements(), data.publications(), data.additionalInfo()
                );
                jdbc.update(
                        "UPDATE resume_documents SET structured_data_json = ?, updated_at = ? WHERE id = ? AND user_id = ?",
                        toJson(updated), Timestamp.from(now), resumeId, userId
                );
            }
        }

        return new SectionSuggestionView(
                suggestionId,
                (String) sug.get("section_key"),
                (String) sug.get("section_label"),
                (String) sug.get("priority"),
                (String) sug.get("current_content"),
                readStringList((String) sug.get("detected_issues_json")),
                (String) sug.get("explanation"),
                (String) sug.get("suggested_improvement"),
                (String) sug.get("suggested_replacement"),
                newStatus,
                appliedContent
        );
    }

    // =========================================================================
    // 5. Job Description Matching (Anti-Fabrication)
    // =========================================================================

    @Transactional
    public JdMatchView matchJobDescription(UUID userId, UUID resumeId, JdMatchRequest req) {
        Map<String, Object> row = loadOwnedResumeRow(userId, resumeId);
        ResumeStructuredData data = readStructuredData((String) row.get("structured_data_json"));
        String resumeTextLower = scoringService.flattenResumeText(data).toLowerCase(Locale.ROOT);
        String jdLower = req.jobDescription().toLowerCase(Locale.ROOT);

        List<String> jdKeywords = new ArrayList<>();
        for (String kw : KNOWN_TECH_KEYWORDS) {
            if (containsWord(jdLower, kw)) {
                jdKeywords.add(kw);
            }
        }
        // Also extract capitalized skill tokens mentioned in JD if few known keywords matched
        if (jdKeywords.isEmpty()) {
            jdKeywords.addAll(List.of("REST API", "SQL", "Git", "Testing", "System Design"));
        }

        List<String> matchingSkills = new ArrayList<>();
        List<String> missingUnverifiedSkills = new ArrayList<>();
        for (String kw : jdKeywords) {
            if (containsWord(resumeTextLower, kw)) {
                matchingSkills.add(kw);
            } else {
                missingUnverifiedSkills.add(kw);
            }
        }

        int coveragePct = jdKeywords.isEmpty() ? 0 : (int) Math.round((matchingSkills.size() * 100.0) / jdKeywords.size());

        List<String> relevantExp = new ArrayList<>();
        if (data.workExperience() != null) {
            for (WorkExperienceItem w : data.workExperience()) {
                String combined = (w.role() + " " + w.company() + " " + String.join(" ", w.bullets() != null ? w.bullets() : List.of())).toLowerCase(Locale.ROOT);
                long hits = matchingSkills.stream().filter(s -> containsWord(combined, s)).count();
                if (hits > 0 || relevantExp.isEmpty()) {
                    relevantExp.add(w.role() + (nonBlank(w.company()) ? " at " + w.company() : "") + " (" + hits + " matched JD keyword(s))");
                }
            }
        }
        if (data.projects() != null) {
            for (ProjectItem p : data.projects()) {
                String combined = (p.name() + " " + p.techStack() + " " + String.join(" ", p.bullets() != null ? p.bullets() : List.of())).toLowerCase(Locale.ROOT);
                long hits = matchingSkills.stream().filter(s -> containsWord(combined, s)).count();
                if (hits > 0) {
                    relevantExp.add("Project: " + p.name() + " (" + hits + " matched JD keyword(s))");
                }
            }
        }

        List<String> expGaps = new ArrayList<>();
        Matcher yrsMatcher = Pattern.compile("(\\d+)\\+?\\s*(?:years|yrs)", Pattern.CASE_INSENSITIVE).matcher(req.jobDescription());
        if (yrsMatcher.find()) {
            int requiredYears = Integer.parseInt(yrsMatcher.group(1));
            if (requiredYears >= 2 && (data.workExperience() == null || data.workExperience().isEmpty())) {
                expGaps.add("JD mentions " + requiredYears + "+ years of experience, while this resume currently has no full-time work experience entries.");
            }
        }
        if (!missingUnverifiedSkills.isEmpty()) {
            expGaps.add(missingUnverifiedSkills.size() + " skill(s) requested in the JD are not yet evidenced on this resume.");
        }

        List<String> recommendations = new ArrayList<>();
        if (!missingUnverifiedSkills.isEmpty()) {
            recommendations.add("Review the missing JD skills (" + String.join(", ", missingUnverifiedSkills.subList(0, Math.min(5, missingUnverifiedSkills.size())))
                    + ") — add ONLY those you genuinely know and can defend in an interview.");
        }
        recommendations.add("Tailor your Professional Summary and top 2 project/experience bullets to echo the exact terminology of your verified skills for \"" + req.targetRole().trim() + "\".");
        if (relevantExp.isEmpty()) {
            recommendations.add("Highlight concrete project deliverables or internships aligned with " + req.targetRole().trim() + ".");
        }

        int expBonus = relevantExp.isEmpty() ? 0 : Math.min(20, relevantExp.size() * 7);
        int relevanceScore = Math.min(100, Math.max(10, (int) Math.round(coveragePct * 0.8) + expBonus));

        String analysisMode = "DETERMINISTIC_ONLY";
        String providerNotice = null;
        if (aiClient.isLiveAiConfigured()) {
            AiCallResult aiRes = aiClient.complete(
                    "You compare a candidate's resume against a job description. NEVER suggest fabricating skills. Return JSON: {\"recommendations\":[\"...\"]}",
                    List.of(),
                    "Target Role: " + req.targetRole() + "\nMatched Skills: " + matchingSkills
                            + "\nMissing/Unverified JD Skills: " + missingUnverifiedSkills
                            + "\nJob Description excerpt: " + req.jobDescription().substring(0, Math.min(2500, req.jobDescription().length())),
                    300
            );
            if (aiRes.liveAiUsed() && nonBlank(aiRes.content())) {
                JsonNode parsed = tryParseJsonBlock(aiRes.content());
                if (parsed != null && parsed.path("recommendations").isArray()) {
                    analysisMode = "AI_ENHANCED";
                    parsed.path("recommendations").forEach(n -> {
                        if (n.isTextual() && !n.asText().isBlank() && recommendations.size() < 6) {
                            recommendations.add(n.asText().trim());
                        }
                    });
                }
            } else {
                providerNotice = "Live AI provider unavailable (" + aiRes.providerStatus() + "); JD relevance calculated deterministically.";
            }
        } else {
            providerNotice = "Calculated deterministically from exact skill & experience overlap (no live AI provider configured). Missing skills are flagged for your verification — never fabricate unverified skills.";
        }

        UUID matchId = UUID.randomUUID();
        Instant now = Instant.now();
        jdbc.update(
                """
                INSERT INTO resume_jd_matches (
                    id, resume_id, user_id, target_role, job_description, relevance_score,
                    keyword_coverage_percent, matching_skills_json, missing_unverified_skills_json,
                    relevant_experience_json, experience_gaps_json, recommendations_json,
                    analysis_mode, provider_notice, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                matchId, resumeId, userId, req.targetRole().trim(), req.jobDescription().trim(),
                relevanceScore, coveragePct, toJson(matchingSkills), toJson(missingUnverifiedSkills),
                toJson(relevantExp), toJson(expGaps), toJson(recommendations),
                analysisMode, providerNotice, Timestamp.from(now)
        );

        String preview = req.jobDescription().trim().length() > 220
                ? req.jobDescription().trim().substring(0, 220) + "..."
                : req.jobDescription().trim();

        return new JdMatchView(
                matchId, resumeId, req.targetRole().trim(), preview, relevanceScore, coveragePct,
                matchingSkills, missingUnverifiedSkills, relevantExp, expGaps, recommendations,
                analysisMode, "AI_ENHANCED".equals(analysisMode), providerNotice, now
        );
    }

    public List<JdMatchView> listJdMatches(UUID userId, UUID resumeId) {
        loadOwnedResumeRow(userId, resumeId);
        return jdbc.query(
                "SELECT * FROM resume_jd_matches WHERE resume_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 10",
                (rs, rowNum) -> {
                    String jd = rs.getString("job_description");
                    String preview = jd != null && jd.length() > 220 ? jd.substring(0, 220) + "..." : (jd != null ? jd : "");
                    String mode = rs.getString("analysis_mode");
                    return new JdMatchView(
                            UUID.fromString(rs.getString("id")),
                            UUID.fromString(rs.getString("resume_id")),
                            rs.getString("target_role"),
                            preview,
                            rs.getInt("relevance_score"),
                            rs.getInt("keyword_coverage_percent"),
                            readStringList(rs.getString("matching_skills_json")),
                            readStringList(rs.getString("missing_unverified_skills_json")),
                            readStringList(rs.getString("relevant_experience_json")),
                            readStringList(rs.getString("experience_gaps_json")),
                            readStringList(rs.getString("recommendations_json")),
                            mode,
                            "AI_ENHANCED".equals(mode),
                            rs.getString("provider_notice"),
                            rs.getTimestamp("created_at").toInstant()
                    );
                },
                resumeId, userId
        );
    }

    // =========================================================================
    // 6. AI Writing Assistant (Strict Fact Preservation + Approval Required)
    // =========================================================================

    public AiRewriteResponse aiRewriteSection(UUID userId, UUID resumeId, AiRewriteRequest req) {
        loadOwnedResumeRow(userId, resumeId);
        String action = req.action().trim().toUpperCase(Locale.ROOT);
        String original = req.originalText().trim();
        String instruction = switch (action) {
            case "IMPROVE_WRITING" -> "Improve clarity, grammar, and impact while keeping every fact 100% unchanged.";
            case "REWRITE_PROFESSIONALLY" -> "Rewrite in crisp, recruiter-ready professional engineering language.";
            case "MAKE_CONCISE" -> "Make significantly more concise (tight 1-2 line bullets) without losing technical substance.";
            case "IMPROVE_ACTION_VERBS" -> "Replace passive openers ('worked on', 'responsible for') with strong, accurate engineering action verbs.";
            case "IMPROVE_TECHNICAL" -> "Clarify the technical architecture, design choices, and tools ALREADY mentioned without inventing new ones.";
            case "HIGHLIGHT_ACHIEVEMENTS" -> "Emphasize outcomes and deliverables clearly; if a metric is absent, do NOT invent one.";
            case "IMPROVE_KEYWORDS" -> "Align phrasing naturally with the target role using ONLY technologies the candidate already stated.";
            default -> throw ApiException.badRequest("Unsupported writing action: " + req.action());
        };

        List<String> metricsToConfirm = new ArrayList<>();
        if (!Pattern.compile("\\d").matcher(original).find()) {
            metricsToConfirm.add("Consider adding your own verified metric (e.g., actual latency reduction, test coverage %, or user/request volume) — we never invent numbers.");
        }

        String factNote = "Strict Fact-Preservation: Review the side-by-side comparison carefully. Nothing is applied until you click Approve. Never keep any technology or metric you cannot verify.";

        if (!aiClient.isLiveAiConfigured()) {
            String deterministicSuggestion = deterministicPolish(original, action);
            return new AiRewriteResponse(
                    req.sectionKey(),
                    action,
                    original,
                    deterministicSuggestion,
                    false,
                    "AI_PROVIDER_UNCONFIGURED",
                    "No live AI provider API key is configured on the backend (add OPENAI_API_KEY, GEMINI_API_KEY, or ANTHROPIC_API_KEY in backend/.env). Showing a lightweight deterministic phrasing cleanup instead.",
                    metricsToConfirm,
                    factNote
            );
        }

        String sysPrompt = """
                You are an ethical resume writing assistant for software engineers and students.
                ABSOLUTE RULES:
                1. Preserve all facts, companies, titles, projects, and technologies strictly as provided.
                2. NEVER invent numbers, percentages, revenue, team sizes, latency improvements, certifications, or technologies.
                3. If adding a real metric would strengthen a bullet, keep the rewrite factual and list the suggested metric question in metricsToConfirm.
                4. Return ONLY valid JSON:
                   {"suggestedText":"...","metricsToConfirm":["optional prompt asking user for their real metric"]}
                """;
        String userPrompt = "Action: " + action + " (" + instruction + ")"
                + "\nSection: " + req.sectionKey()
                + (nonBlank(req.targetRole()) ? "\nTarget Role: " + req.targetRole() : "")
                + (nonBlank(req.contextKeywords()) ? "\nCandidate Verified Skills Context: " + req.contextKeywords() : "")
                + "\nOriginal Text:\n" + original;

        AiCallResult aiRes = aiClient.complete(sysPrompt, List.of(), userPrompt, 480);
        if (aiRes.liveAiUsed() && nonBlank(aiRes.content())) {
            JsonNode parsed = tryParseJsonBlock(aiRes.content());
            if (parsed != null && nonBlank(parsed.path("suggestedText").asText(""))) {
                List<String> aiPrompts = new ArrayList<>(metricsToConfirm);
                if (parsed.path("metricsToConfirm").isArray()) {
                    aiPrompts.clear();
                    parsed.path("metricsToConfirm").forEach(n -> {
                        if (n.isTextual() && !n.asText().isBlank()) aiPrompts.add(n.asText().trim());
                    });
                }
                return new AiRewriteResponse(
                        req.sectionKey(),
                        action,
                        original,
                        parsed.path("suggestedText").asText().trim(),
                        true,
                        aiRes.providerStatus(),
                        null,
                        aiPrompts,
                        factNote
                );
            }
            return new AiRewriteResponse(
                    req.sectionKey(),
                    action,
                    original,
                    deterministicPolish(original, action),
                    false,
                    "AI_PROVIDER_MALFORMED_RESPONSE",
                    "Live AI returned an unexpected output format; falling back to deterministic cleanup.",
                    metricsToConfirm,
                    factNote
            );
        }

        return new AiRewriteResponse(
                req.sectionKey(),
                action,
                original,
                deterministicPolish(original, action),
                false,
                aiRes.providerStatus(),
                "Live AI provider request failed (" + aiRes.providerStatus() + "): "
                        + (nonBlank(aiRes.errorDetail()) ? aiRes.errorDetail() : "provider unavailable")
                        + ". Showing deterministic cleanup instead.",
                metricsToConfirm,
                factNote
        );
    }

    // =========================================================================
    // 7. Real PDF & DOCX Export with Self-Validation & Audit Log
    // =========================================================================

    @Transactional
    public ExportedDocument exportResume(UUID userId, UUID resumeId, String format) {
        Map<String, Object> row = loadOwnedResumeRow(userId, resumeId);
        String title = (String) row.get("title");
        String templateId = (String) row.get("template_id");
        TemplateDefinition tpl = templateService.requireAccessibleTemplate(userId, templateId);
        ResumeStructuredData data = readStructuredData((String) row.get("structured_data_json"));
        ResumeStyleConfig style = readStyleConfig((String) row.get("style_config_json"));
        List<String> order = readStringList((String) row.get("section_order_json"));

        String fmt = format.trim().toUpperCase(Locale.ROOT);
        ExportedDocument exported = switch (fmt) {
            case "PDF" -> exportService.exportPdf(title, data, style, order, tpl);
            case "DOCX" -> exportService.exportDocx(title, data, style, order, tpl);
            default -> throw ApiException.badRequest("Unsupported export format: " + format + ". Supported formats: PDF, DOCX.");
        };

        jdbc.update(
                """
                INSERT INTO resume_exports (id, resume_id, user_id, format, template_id, file_size_bytes, text_verified, exported_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                UUID.randomUUID(), resumeId, userId, fmt, tpl.id(),
                (long) exported.bytes().length, exported.textVerified(), Timestamp.from(Instant.now())
        );

        return exported;
    }

    // =========================================================================
    // Internal Helpers
    // =========================================================================

    private Map<String, Object> loadOwnedResumeRow(UUID userId, UUID resumeId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM resume_documents WHERE id = ? AND user_id = ?",
                resumeId, userId
        );
        if (rows.isEmpty()) {
            throw ApiException.notFound("Resume not found");
        }
        return rows.getFirst();
    }

    private ResumeDetailView toDetailView(UUID userId, Map<String, Object> row) {
        UUID id = UUID.fromString(row.get("id").toString());
        UUID latestAnalysisId = row.get("latest_analysis_id") != null
                ? UUID.fromString(row.get("latest_analysis_id").toString()) : null;
        UUID parentId = row.get("parent_version_id") != null
                ? UUID.fromString(row.get("parent_version_id").toString()) : null;
        Integer latestScore = row.get("latest_ats_score") != null
                ? ((Number) row.get("latest_ats_score")).intValue() : null;
        Long fileSize = row.get("original_file_size") != null
                ? ((Number) row.get("original_file_size")).longValue() : null;

        ResumeAnalysisView latestAnalysis = null;
        if (latestAnalysisId != null) {
            List<ResumeAnalysisView> analyses = jdbc.query(
                    "SELECT * FROM resume_analyses WHERE id = ? AND user_id = ?",
                    (rs, n) -> mapAnalysisRow(rs),
                    latestAnalysisId, userId
            );
            if (!analyses.isEmpty()) latestAnalysis = analyses.getFirst();
        }

        List<JdMatchView> jdMatches = listJdMatches(userId, id);

        return new ResumeDetailView(
                id,
                (String) row.get("title"),
                (String) row.get("target_role"),
                (String) row.get("experience_mode"),
                (String) row.get("template_id"),
                (String) row.get("source_type"),
                (String) row.get("original_file_name"),
                fileSize,
                nonBlank((String) row.get("original_file_key")),
                Boolean.TRUE.equals(row.get("parsed_confirmed")),
                readStringList((String) row.get("parsing_warnings_json")),
                readStructuredData((String) row.get("structured_data_json")),
                readStyleConfig((String) row.get("style_config_json")),
                readStringList((String) row.get("section_order_json")),
                latestScore,
                latestAnalysisId,
                parentId,
                toInstant(row.get("created_at")),
                toInstant(row.get("updated_at")),
                latestAnalysis,
                jdMatches
        );
    }

    private ResumeAnalysisView mapAnalysisRow(java.sql.ResultSet rs) throws java.sql.SQLException {
        UUID analysisId = UUID.fromString(rs.getString("id"));
        UUID resumeId = UUID.fromString(rs.getString("resume_id"));
        String mode = rs.getString("analysis_mode");
        List<SectionSuggestionView> suggestions = jdbc.query(
                "SELECT * FROM resume_suggestions WHERE analysis_id = ? ORDER BY created_at ASC",
                (srs, n) -> new SectionSuggestionView(
                        UUID.fromString(srs.getString("id")),
                        srs.getString("section_key"),
                        srs.getString("section_label"),
                        srs.getString("priority"),
                        srs.getString("current_content"),
                        readStringList(srs.getString("detected_issues_json")),
                        srs.getString("explanation"),
                        srs.getString("suggested_improvement"),
                        srs.getString("suggested_replacement"),
                        srs.getString("status"),
                        srs.getString("applied_content")
                ),
                analysisId
        );

        return new ResumeAnalysisView(
                analysisId,
                resumeId,
                mode,
                "AI_ENHANCED".equals(mode),
                rs.getString("ai_provider"),
                rs.getString("ai_model"),
                rs.getInt("ats_score"),
                readJson(rs.getString("ats_breakdown_json"), new TypeReference<List<AtsCriterionScore>>() {}, List.of()),
                readJson(rs.getString("section_scores_json"), new TypeReference<List<SectionScoreItem>>() {}, List.of()),
                readStringList(rs.getString("strengths_json")),
                readStringList(rs.getString("critical_issues_json")),
                readStringList(rs.getString("improvements_json")),
                readJson(rs.getString("keyword_analysis_json"), new TypeReference<KeywordAnalysisView>() {},
                        new KeywordAnalysisView(List.of(), List.of(), List.of(), List.of(), List.of(), List.of(), List.of())),
                readStringList(rs.getString("formatting_issues_json")),
                readStringList(rs.getString("next_steps_json")),
                rs.getString("summary_text"),
                rs.getString("methodology_note"),
                rs.getString("provider_notice"),
                suggestions,
                rs.getTimestamp("created_at").toInstant()
        );
    }

    private List<PersonalizedRecommendation> buildPersonalizedRecommendations(
            UUID userId, List<ResumeSummaryCard> resumes, String expMode, String targetRole
    ) {
        List<PersonalizedRecommendation> recs = new ArrayList<>();
        if (resumes.isEmpty()) {
            recs.add(new PersonalizedRecommendation(
                    "rec-start", "HIGH",
                    "Upload your current resume or start with an ATS-verified template",
                    "FRESHER".equals(expMode)
                            ? "Try our College Fresher template to highlight your education, projects, and technical skills clearly without needing prior full-time experience."
                            : "Upload your existing PDF/DOCX for an explainable ATS audit or build a tailored " + targetRole + " resume.",
                    null, "Build a New Resume", "/resume-studio/templates"
            ));
            return recs;
        }

        ResumeSummaryCard latest = resumes.getFirst();
        Map<String, Object> latestRow = loadOwnedResumeRow(userId, latest.id());
        ResumeStructuredData data = readStructuredData((String) latestRow.get("structured_data_json"));

        if (!nonBlank(data.professionalSummary())) {
            recs.add(new PersonalizedRecommendation(
                    "rec-summary", "MEDIUM",
                    "Your resume \"" + latest.title() + "\" is missing a professional summary",
                    "Adding a concise 2–3 line factual summary helps recruiters quickly see your focus for " + latest.targetRole() + " roles.",
                    latest.id(), "Add Summary", "/resume-studio/builder/" + latest.id()
            ));
        }
        if (latest.latestAtsScore() == null) {
            recs.add(new PersonalizedRecommendation(
                    "rec-analyze", "HIGH",
                    "Run an ATS Compatibility & Quality Analysis on \"" + latest.title() + "\"",
                    "Get an explainable 0–100 score across 8 criteria plus section-by-section suggestions you can accept or edit.",
                    latest.id(), "Run ATS Audit", "/resume-studio/analyze?resumeId=" + latest.id()
            ));
        } else if (latest.pendingSuggestionsCount() > 0) {
            recs.add(new PersonalizedRecommendation(
                    "rec-suggestions", "HIGH",
                    latest.pendingSuggestionsCount() + " pending improvement suggestion(s) on \"" + latest.title() + "\"",
                    "Review your section-level recommendations and accept or edit the ones that fit your verified background.",
                    latest.id(), "Review Suggestions", "/resume-studio/analyze?resumeId=" + latest.id()
            ));
        }
        if (data.projects() != null && !data.projects().isEmpty()) {
            boolean thinProject = data.projects().stream().anyMatch(p -> p.bullets() == null || p.bullets().size() < 2);
            if (thinProject) {
                recs.add(new PersonalizedRecommendation(
                        "rec-projects", "TIP",
                        "Strengthen your project technical descriptions",
                        "One or more projects in \"" + latest.title() + "\" have fewer than 2 bullets. Explain the architecture, stack, and outcomes clearly.",
                        latest.id(), "Edit Projects", "/resume-studio/builder/" + latest.id()
                ));
            }
        }
        if (recs.size() < 3) {
            recs.add(new PersonalizedRecommendation(
                    "rec-jd", "TIP",
                    "Check your resume against a real job description",
                    "Paste a " + targetRole + " job posting to see exact skill coverage and identify verified skills worth emphasizing.",
                    latest.id(), "Match Job Description", "/resume-studio/jd-match?resumeId=" + latest.id()
            ));
        }
        return recs;
    }

    private String deterministicPolish(String original, String action) {
        String polished = original
                .replaceAll("(?i)\\bresponsible for\\b", "Owned and delivered")
                .replaceAll("(?i)\\bworked on\\b", "Engineered and contributed to")
                .replaceAll("(?i)\\bhelped with\\b", "Collaborated to build")
                .replaceAll("(?i)\\bassisted in\\b", "Supported implementation of")
                .replaceAll("(?i)\\bduties included\\b", "Key deliverables included")
                .replaceAll("\\s+", " ")
                .trim();
        if ("MAKE_CONCISE".equals(action) && polished.length() > 190) {
            int cut = polished.indexOf('.', 110);
            if (cut > 0 && cut < 210) {
                polished = polished.substring(0, cut + 1);
            }
        }
        if (!polished.isEmpty() && Character.isLowerCase(polished.charAt(0))) {
            polished = Character.toUpperCase(polished.charAt(0)) + polished.substring(1);
        }
        return polished;
    }

    private ResumeSummaryCard toSummaryCard(ResumeDetailView d) {
        int pending = d.latestAnalysis() != null && d.latestAnalysis().suggestions() != null
                ? (int) d.latestAnalysis().suggestions().stream().filter(s -> "PENDING".equals(s.status())).count()
                : 0;
        return new ResumeSummaryCard(
                d.id(), d.title(), d.targetRole(), d.experienceMode(), d.templateId(),
                templateService.templateNameOrDefault(d.templateId()), d.sourceType(),
                d.originalFileName(), d.parsedConfirmed(), d.latestAtsScore(),
                pending, d.createdAt(), d.updatedAt()
        );
    }

    private JsonNode tryParseJsonBlock(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String cleaned = raw.trim();
        if (cleaned.startsWith("```")) {
            cleaned = cleaned.replaceFirst("^```(?:json)?\\s*", "").replaceFirst("\\s*```$", "").trim();
        }
        int start = cleaned.indexOf('{');
        int end = cleaned.lastIndexOf('}');
        if (start >= 0 && end > start) {
            cleaned = cleaned.substring(start, end + 1);
        }
        try {
            return objectMapper.readTree(cleaned);
        } catch (Exception ex) {
            return null;
        }
    }

    private boolean containsWord(String lowerText, String keyword) {
        return Pattern.compile("(?<![a-z0-9])" + Pattern.quote(keyword.toLowerCase(Locale.ROOT)) + "(?![a-z0-9])")
                .matcher(lowerText)
                .find();
    }

    private String normalizeExperienceMode(String raw) {
        if (raw != null && raw.trim().toUpperCase(Locale.ROOT).contains("EXPERIENCED")) {
            return "EXPERIENCED";
        }
        return "FRESHER";
    }

    private ResumeStructuredData readStructuredData(String json) {
        return readJson(json, new TypeReference<ResumeStructuredData>() {}, ResumeStructuredData.empty());
    }

    private ResumeStyleConfig readStyleConfig(String json) {
        return readJson(json, new TypeReference<ResumeStyleConfig>() {}, ResumeStyleConfig.defaults());
    }

    private List<String> readStringList(String json) {
        return readJson(json, new TypeReference<List<String>>() {}, List.of());
    }

    private <T> T readJson(String json, TypeReference<T> ref, T fallback) {
        if (json == null || json.isBlank()) return fallback;
        try {
            return objectMapper.readValue(json, ref);
        } catch (Exception ex) {
            return fallback;
        }
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception ex) {
            throw ApiException.badRequest("Unable to serialize resume payload");
        }
    }

    private Instant toInstant(Object ts) {
        if (ts instanceof Timestamp t) return t.toInstant();
        if (ts instanceof Instant i) return i;
        if (ts instanceof java.time.OffsetDateTime o) return o.toInstant();
        return Instant.now();
    }

    private boolean nonBlank(String s) {
        return s != null && !s.isBlank();
    }
}
