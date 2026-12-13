package com.interviewpilot.interview.managerial;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.integration.FileStorageService;
import com.interviewpilot.integration.FileStorageService.StoredFileDescriptor;
import com.interviewpilot.interview.managerial.ManagerialAiInterviewerService.EngineResolution;
import com.interviewpilot.interview.managerial.ManagerialAiInterviewerService.InterviewState;
import com.interviewpilot.interview.managerial.ManagerialAiInterviewerService.NextTurnResult;
import com.interviewpilot.interview.managerial.ManagerialAiInterviewerService.OpeningResult;
import com.interviewpilot.interview.managerial.ManagerialDtos.ConfirmResumeRequest;
import com.interviewpilot.interview.managerial.ManagerialDtos.EligibilityResponse;
import com.interviewpilot.interview.managerial.ManagerialDtos.ManagerialMessageDto;
import com.interviewpilot.interview.managerial.ManagerialDtos.ManagerialReportListItem;
import com.interviewpilot.interview.managerial.ManagerialDtos.ManagerialReportPayload;
import com.interviewpilot.interview.managerial.ManagerialDtos.ManagerialReportResponse;
import com.interviewpilot.interview.managerial.ManagerialDtos.ManagerialSessionResponse;
import com.interviewpilot.interview.managerial.ManagerialDtos.ManagerialTurnResponse;
import com.interviewpilot.interview.managerial.ManagerialDtos.OverallPerformanceMetrics;
import com.interviewpilot.interview.managerial.ManagerialDtos.ResumeProfileData;
import com.interviewpilot.interview.managerial.ManagerialDtos.ResumeSummaryResponse;
import com.interviewpilot.interview.managerial.ManagerialDtos.StartManagerialSessionRequest;
import com.interviewpilot.interview.managerial.ManagerialDtos.SubmitManagerialTurnRequest;
import com.interviewpilot.interview.managerial.ResumeAnalyzerService.AnalysisResult;
import com.interviewpilot.interview.managerial.ResumeDocumentParser.ParsedResumeDocument;
import jakarta.transaction.Transactional;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
public class ManagerialInterviewService {

    private static final Logger log = LoggerFactory.getLogger(ManagerialInterviewService.class);

    private static final String PRIVACY_NOTICE =
            "Stored privately in encrypted/restricted backend storage for interview personalization only. Never publicly accessible or saved in browser localStorage. You may replace or permanently delete your resume at any time.";

    private final ManagerialEligibilityService eligibilityService;
    private final ResumeDocumentParser documentParser;
    private final ResumeAnalyzerService analyzerService;
    private final ManagerialAiInterviewerService aiInterviewerService;
    private final FileStorageService fileStorageService;
    private final UserResumeRepository resumeRepository;
    private final ManagerialSessionRepository sessionRepository;
    private final ManagerialReportRepository reportRepository;
    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;
    private final CryptoAndJsonUtils jsonUtils;
    private final AppProperties properties;

    public ManagerialInterviewService(
            ManagerialEligibilityService eligibilityService,
            ResumeDocumentParser documentParser,
            ResumeAnalyzerService analyzerService,
            ManagerialAiInterviewerService aiInterviewerService,
            FileStorageService fileStorageService,
            UserResumeRepository resumeRepository,
            ManagerialSessionRepository sessionRepository,
            ManagerialReportRepository reportRepository,
            JdbcTemplate jdbc,
            ObjectMapper objectMapper,
            CryptoAndJsonUtils jsonUtils,
            AppProperties properties
    ) {
        this.eligibilityService = eligibilityService;
        this.documentParser = documentParser;
        this.analyzerService = analyzerService;
        this.aiInterviewerService = aiInterviewerService;
        this.fileStorageService = fileStorageService;
        this.resumeRepository = resumeRepository;
        this.sessionRepository = sessionRepository;
        this.reportRepository = reportRepository;
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
        this.jsonUtils = jsonUtils;
        this.properties = properties;
    }

    // -------------------------------------------------------------------------
    // 1. Eligibility
    // -------------------------------------------------------------------------

    public EligibilityResponse getEligibility(UUID userId) {
        return eligibilityService.evaluateEligibility(userId);
    }

    // -------------------------------------------------------------------------
    // 2. Resume Upload, Analysis, Confirmation, and Deletion
    // -------------------------------------------------------------------------

    @Transactional
    public ResumeSummaryResponse uploadAndAnalyzeResume(UUID userId, MultipartFile file) {
        eligibilityService.requireEligibleWorkingProfessional(userId);

        ParsedResumeDocument parsed = documentParser.validateAndExtract(file);
        AnalysisResult analysis = analyzerService.analyzeResumeText(parsed.extractedText());

        StoredFileDescriptor stored = fileStorageService.storePrivateResume(
                userId, parsed.extension(), parsed.canonicalContentType(), parsed.rawBytes()
        );

        // Retire previous active resumes and remove their stored files
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        List<UserResumeEntity> priorActive = resumeRepository.findByUserIdAndActiveTrue(userId);
        for (UserResumeEntity old : priorActive) {
            old.setActive(false);
            old.setStatus("DELETED");
            old.setDeletedAt(now);
            old.setUpdatedAt(now);
            old.setExtractedTextSummary(null);
            resumeRepository.save(old);
            fileStorageService.deletePrivateObject(old.getStorageKey());
        }

        int retentionDays = Math.max(1, properties.getStorage().getResumeRetentionDays());
        UserResumeEntity entity = new UserResumeEntity();
        entity.setId(UUID.randomUUID());
        entity.setUserId(userId);
        entity.setOriginalFilename(parsed.sanitizedFilename());
        entity.setContentType(parsed.canonicalContentType());
        entity.setFileExtension(parsed.extension());
        entity.setFileSizeBytes(stored.sizeBytes());
        entity.setSha256Hash(parsed.sha256Hash());
        entity.setStorageProvider(stored.storageProvider());
        entity.setStorageKey(stored.objectKey());
        entity.setExtractedCharCount(parsed.extractedText().length());
        entity.setExtractedTextSummary(analysis.analysisSource());
        entity.setParsedProfileJson(writeJson(analysis.profile()));
        entity.setConfirmedProfileJson(null);
        entity.setStatus("PARSED");
        entity.setActive(true);
        entity.setExpiresAt(now.plusDays(retentionDays));
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);
        resumeRepository.save(entity);

        // Log only non-PII operational telemetry
        log.info("[ManagerialResume] Uploaded & analyzed resumeId={} userId={} ext={} bytes={} chars={} source={}",
                entity.getId(), userId, entity.getFileExtension(), entity.getFileSizeBytes(),
                entity.getExtractedCharCount(), analysis.analysisSource());

        return toResumeResponse(entity, analysis.profile(), null);
    }

    public ResumeSummaryResponse getCurrentResume(UUID userId) {
        eligibilityService.requireEligibleWorkingProfessional(userId);
        return resumeRepository.findFirstByUserIdAndActiveTrueOrderByCreatedAtDesc(userId)
                .map(this::mapResumeEntity)
                .orElse(null);
    }

    @Transactional
    public ResumeSummaryResponse confirmResumeProfile(UUID userId, UUID resumeId, ConfirmResumeRequest req) {
        eligibilityService.requireEligibleWorkingProfessional(userId);
        UserResumeEntity entity = requireOwnedActiveResume(userId, resumeId);

        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        entity.setConfirmedProfileJson(writeJson(req.confirmedProfile()));
        entity.setStatus("CONFIRMED");
        entity.setConfirmedAt(now);
        entity.setUpdatedAt(now);
        resumeRepository.save(entity);

        return mapResumeEntity(entity);
    }

    @Transactional
    public Map<String, Object> deleteResume(UUID userId, UUID resumeId) {
        eligibilityService.requireEligibleWorkingProfessional(userId);
        UserResumeEntity entity = requireOwnedResume(userId, resumeId);

        fileStorageService.deletePrivateObject(entity.getStorageKey());
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        entity.setActive(false);
        entity.setStatus("DELETED");
        entity.setDeletedAt(now);
        entity.setUpdatedAt(now);
        entity.setExtractedTextSummary(null);
        resumeRepository.save(entity);

        log.info("[ManagerialResume] Permanently deleted resumeId={} userId={}", resumeId, userId);
        return Map.of("resumeId", resumeId, "deleted", true);
    }

    // -------------------------------------------------------------------------
    // 3. Session Start, Retrieval, Turns, Completion & Persisted Reports
    // -------------------------------------------------------------------------

    @Transactional
    public ManagerialSessionResponse startSession(UUID userId, StartManagerialSessionRequest req) {
        EligibilityResponse eligibility = eligibilityService.requireEligibleWorkingProfessional(userId);
        UserResumeEntity resume = requireOwnedActiveResume(userId, req.resumeId());

        ResumeProfileData profile = resolveEffectiveProfile(resume);
        String difficulty = normalizeDifficulty(req.difficulty());
        int duration = normalizeDuration(req.durationMinutes());
        String targetRole = req.targetRole().trim();
        String gender = "male".equalsIgnoreCase(req.avatarGender()) ? "male" : "female";
        String interviewerName = (req.interviewerName() != null && !req.interviewerName().isBlank())
                ? req.interviewerName().trim()
                : ("male".equals(gender) ? "Vikram Deshmukh" : "Meera Nair");

        // Validate AI provider & generate opening question BEFORE committing DB state
        OpeningResult opening = aiInterviewerService.generateOpeningQuestion(
                profile,
                targetRole,
                eligibility.normalizedExperienceTier(),
                difficulty,
                interviewerName
        );

        UUID interviewId = UUID.randomUUID();
        Instant now = Instant.now();
        OffsetDateTime nowOffset = OffsetDateTime.ofInstant(now, ZoneOffset.UTC);

        // 1. Reuse core `interviews` table
        jdbc.update("""
                INSERT INTO interviews
                (id, user_id, role_title, experience_band, interview_type, difficulty, current_difficulty,
                 programming_language, duration_minutes, avatar_gender, interviewer_name, topics_json,
                 problem_id, current_stage, status, started_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                interviewId, userId, targetRole, eligibility.normalizedExperienceTier(), "Managerial",
                difficulty, difficulty, "N/A", duration, gender, interviewerName,
                jsonUtils.toJson(ManagerialAiInterviewerService.MANAGERIAL_CATEGORIES),
                null, opening.category(), "IN_PROGRESS", Timestamp.from(now)
        );

        // 2. Reuse `interview_turns`, `interview_messages`, and `interview_stage_history`
        jdbc.update("""
                INSERT INTO interview_turns
                (id, interview_id, turn_number, idempotency_key, candidate_message, interviewer_spoken_text,
                 intent, emotion, expression, interview_stage, follow_up_reason, expected_response_type, evaluation_metadata_json)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                UUID.randomUUID(), interviewId, 1, "mgr_open_" + interviewId, null, opening.question(),
                "MANAGERIAL_OPENING", "warm", "attentive", opening.category(),
                "Resume-grounded opening introduction", "behavioral_narrative",
                jsonUtils.toJson(Map.of("category", opening.category(), "engineMode", opening.engine().engineMode()))
        );

        jdbc.update("""
                INSERT INTO interview_messages (id, interview_id, sender, stage, content, question_type, topic, difficulty)
                VALUES (?,?,?,?,?,?,?,?)
                """,
                UUID.randomUUID(), interviewId, "INTERVIEWER", opening.category(), opening.question(),
                "MANAGERIAL", opening.category(), difficulty
        );

        jdbc.update("""
                INSERT INTO interview_stage_history (id, interview_id, from_stage, to_stage)
                VALUES (?,?,?,?)
                """,
                UUID.randomUUID(), interviewId, "PREP", opening.category()
        );

        // 3. Persist Managerial extension session
        boolean hasPeopleMgmt = profile.ownershipLeadership() != null
                && profile.ownershipLeadership().hasPeopleManagementSignals();
        ManagerialSessionEntity session = new ManagerialSessionEntity();
        session.setInterviewId(interviewId);
        session.setUserId(userId);
        session.setResumeId(resume.getId());
        session.setVerifiedProfileType(eligibility.profileType());
        session.setVerifiedExperienceBand(eligibility.normalizedExperienceTier());
        session.setTargetRole(targetRole);
        session.setDifficulty(difficulty);
        session.setDurationMinutes(duration);
        session.setHasPeopleManagementSignals(hasPeopleMgmt);
        session.setEngineMode(opening.engine().engineMode());
        session.setAiProviderLabel(opening.engine().providerLabel());
        session.setConfirmedProfileSnapshot(writeJson(profile));
        session.setInterviewStateJson(writeJson(opening.state()));
        session.setCurrentCategory(opening.category());
        session.setQuestionsAsked(1);
        session.setCreatedAt(nowOffset);
        session.setUpdatedAt(nowOffset);
        sessionRepository.save(session);

        log.info("[ManagerialSession] Started interviewId={} userId={} tier={} difficulty={} engine={}",
                interviewId, userId, eligibility.normalizedExperienceTier(), difficulty, opening.engine().engineMode());

        return buildSessionResponse(session, opening.engine());
    }

    public ManagerialSessionResponse getSession(UUID userId, UUID interviewId) {
        eligibilityService.requireEligibleWorkingProfessional(userId);
        ManagerialSessionEntity session = requireOwnedSession(userId, interviewId);
        EngineResolution engine = describeStoredEngine(session);
        return buildSessionResponse(session, engine);
    }

    @Transactional
    public ManagerialTurnResponse submitTurn(UUID userId, UUID interviewId, SubmitManagerialTurnRequest req) {
        eligibilityService.requireEligibleWorkingProfessional(userId);
        ManagerialSessionEntity session = requireOwnedSession(userId, interviewId);

        Map<String, Object> coreInterview = requireCoreInterview(userId, interviewId);
        if (!"IN_PROGRESS".equalsIgnoreCase(String.valueOf(coreInterview.get("status")))) {
            throw ApiException.conflict("This managerial interview session is already completed.");
        }

        String candidateAnswer = req.answer().trim();
        String previousCategory = session.getCurrentCategory();
        ResumeProfileData profile = readJson(session.getConfirmedProfileSnapshot(), ResumeProfileData.class);
        InterviewState state = readJson(session.getInterviewStateJson(), InterviewState.class);
        List<ManagerialMessageDto> transcript = loadTranscript(interviewId);

        String interviewerName = String.valueOf(coreInterview.get("interviewer_name"));

        NextTurnResult next = aiInterviewerService.generateNextTurn(
                profile,
                session.getTargetRole(),
                session.getVerifiedExperienceBand(),
                session.getDifficulty(),
                interviewerName,
                session.getDurationMinutes(),
                previousCategory,
                state,
                transcript,
                candidateAnswer
        );

        int nextTurnNumber = session.getQuestionsAsked() + 1;
        String combinedInterviewerText = next.reaction() != null && !next.reaction().isBlank()
                ? next.reaction() + "\n\n" + next.nextQuestion()
                : next.nextQuestion();

        // Persist candidate message
        jdbc.update("""
                INSERT INTO interview_messages (id, interview_id, sender, stage, content, question_type, topic, difficulty)
                VALUES (?,?,?,?,?,?,?,?)
                """,
                UUID.randomUUID(), interviewId, "CANDIDATE", previousCategory, candidateAnswer,
                "CANDIDATE_ANSWER", previousCategory, session.getDifficulty()
        );

        // Persist interviewer turn & message
        jdbc.update("""
                INSERT INTO interview_turns
                (id, interview_id, turn_number, idempotency_key, candidate_message, interviewer_spoken_text,
                 intent, emotion, expression, interview_stage, follow_up_reason, expected_response_type, evaluation_metadata_json)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                UUID.randomUUID(), interviewId, nextTurnNumber, "mgr_turn_" + interviewId + "_" + nextTurnNumber,
                candidateAnswer, combinedInterviewerText,
                next.probingMetricOrClaim() ? "PROBE_CLAIM" : "NEXT_CATEGORY",
                "professional", "attentive", next.nextCategory(),
                next.probingMetricOrClaim() ? "Probing claim/metric specifics" : "Advancing managerial rubric",
                "behavioral_narrative",
                jsonUtils.toJson(Map.of(
                        "previousCategory", previousCategory,
                        "nextCategory", next.nextCategory(),
                        "probing", next.probingMetricOrClaim(),
                        "engineMode", next.engine().engineMode()
                ))
        );

        jdbc.update("""
                INSERT INTO interview_messages (id, interview_id, sender, stage, content, question_type, topic, difficulty)
                VALUES (?,?,?,?,?,?,?,?)
                """,
                UUID.randomUUID(), interviewId, "INTERVIEWER", next.nextCategory(), combinedInterviewerText,
                next.probingMetricOrClaim() ? "MANAGERIAL_PROBE" : "MANAGERIAL_QUESTION",
                next.nextCategory(), session.getDifficulty()
        );

        if (!previousCategory.equals(next.nextCategory())) {
            jdbc.update("""
                    INSERT INTO interview_stage_history (id, interview_id, from_stage, to_stage)
                    VALUES (?,?,?,?)
                    """,
                    UUID.randomUUID(), interviewId, previousCategory, next.nextCategory()
            );
        }

        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        session.setCurrentCategory(next.nextCategory());
        session.setQuestionsAsked(nextTurnNumber);
        session.setInterviewStateJson(writeJson(next.updatedState()));
        session.setEngineMode(next.engine().engineMode());
        session.setAiProviderLabel(next.engine().providerLabel());
        session.setUpdatedAt(now);
        sessionRepository.save(session);

        jdbc.update("UPDATE interviews SET current_stage = ? WHERE id = ?", next.nextCategory(), interviewId);

        int maxQ = aiInterviewerService.recommendedMaxQuestions(session.getDurationMinutes());
        boolean readyToComplete = nextTurnNumber >= maxQ
                || next.updatedState().categoriesCovered().size() >= ManagerialAiInterviewerService.MANAGERIAL_CATEGORIES.size();

        return new ManagerialTurnResponse(
                interviewId,
                nextTurnNumber,
                previousCategory,
                next.nextCategory(),
                next.nextQuestion(),
                next.reaction(),
                next.probingMetricOrClaim(),
                nextTurnNumber,
                maxQ,
                readyToComplete,
                next.engine().engineMode(),
                next.engine().liveAiActive()
        );
    }

    @Transactional
    public ManagerialReportResponse completeSession(UUID userId, UUID interviewId) {
        eligibilityService.requireEligibleWorkingProfessional(userId);
        ManagerialSessionEntity session = requireOwnedSession(userId, interviewId);

        // Idempotent: return existing persisted report if already completed
        var existing = reportRepository.findByInterviewId(interviewId);
        if (existing.isPresent()) {
            return buildReportResponse(existing.get(), session);
        }

        ResumeProfileData profile = readJson(session.getConfirmedProfileSnapshot(), ResumeProfileData.class);
        List<ManagerialMessageDto> transcript = loadTranscript(interviewId);
        EngineResolution engine = describeStoredEngine(session);

        ManagerialReportPayload payload = aiInterviewerService.generateFinalReport(
                profile,
                session.getTargetRole(),
                session.getVerifiedExperienceBand(),
                session.getDifficulty(),
                transcript,
                engine
        );

        UUID reportId = UUID.randomUUID();
        Instant now = Instant.now();
        OffsetDateTime nowOffset = OffsetDateTime.ofInstant(now, ZoneOffset.UTC);
        OverallPerformanceMetrics op = payload.overallPerformance();

        int candidateTurnCount = (int) transcript.stream()
                .filter(m -> "CANDIDATE".equalsIgnoreCase(m.sender()))
                .count();
        String verdict = candidateTurnCount == 0
                ? "Insufficient Evidence"
                : (op.overallScore() >= 84 ? "Strong Hire"
                        : op.overallScore() >= 72 ? "Hire"
                        : op.overallScore() >= 60 ? "Lean Hire" : "Needs Improvement");
        String confidence = candidateTurnCount == 0 ? "insufficient_evidence"
                : (candidateTurnCount >= 4 ? "high" : "medium");

        List<String> strengthTitles = payload.strengths().stream().map(s -> s.title() + ": " + s.evidenceFromInterview()).toList();
        List<String> weaknessTitles = payload.areasOfImprovement().stream().map(a -> a.area() + ": " + a.observation()).toList();
        List<String> improvementSteps = payload.preparationPlan().actionableNextSteps();

        List<Map<String, Object>> dimensionRows = List.of(
                Map.of("key", "communication", "label", "Communication", "score", op.communicationScore(), "confidence", confidence, "evidenceNote", "Derived from managerial transcript"),
                Map.of("key", "clarity", "label", "Clarity & Structured Thinking", "score", op.structuredThinkingScore(), "confidence", confidence, "evidenceNote", "STAR structure & directness"),
                Map.of("key", "ownership", "label", "Ownership & Accountability", "score", op.ownershipScore(), "confidence", confidence, "evidenceNote", "Individual ownership articulation"),
                Map.of("key", "problemSolving", "label", "Problem Solving", "score", op.problemSolvingScore(), "confidence", confidence, "evidenceNote", "Root-cause & trade-off depth"),
                Map.of("key", "leadership", "label", "Leadership & Collaboration", "score", op.leadershipCollaborationScore(), "confidence", confidence, "evidenceNote", "Stakeholder & team collaboration"),
                Map.of("key", "decisionMaking", "label", "Decision Making", "score", op.decisionMakingScore(), "confidence", confidence, "evidenceNote", "Prioritization & risk trade-offs")
        );

        // 1. Persist in shared `interview_reports` & `interview_evaluations`
        jdbc.update("""
                INSERT INTO interview_reports
                (id, interview_id, user_id, duration_spent_minutes, overall_score, technical_knowledge,
                 problem_solving, coding_quality, communication, conceptual_clarity, complexity_analysis,
                 practical_experience, system_design_understanding, verdict, overall_confidence, engine_mode,
                 transcript_count, code_submitted, strengths_json, weaknesses_json, improvements_json,
                 observed_evidence_json, dimension_scores_json, ai_assessment_summary, completed_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                reportId, interviewId, userId, Math.max(1, session.getDurationMinutes()),
                op.overallScore(), op.decisionMakingScore(), op.problemSolvingScore(), 0,
                op.communicationScore(), op.clarityScore(), op.structuredThinkingScore(),
                op.ownershipScore(), op.leadershipCollaborationScore(),
                verdict, confidence, session.getEngineMode(),
                candidateTurnCount, false,
                jsonUtils.toJson(strengthTitles), jsonUtils.toJson(weaknessTitles), jsonUtils.toJson(improvementSteps),
                jsonUtils.toJson(payload.resumeBasedFindings()), jsonUtils.toJson(dimensionRows),
                op.summary(), Timestamp.from(now)
        );

        for (Map<String, Object> dim : dimensionRows) {
            jdbc.update("""
                    INSERT INTO interview_evaluations (id, report_id, dimension_key, dimension_label, score, confidence, evidence_note)
                    VALUES (?,?,?,?,?,?,?)
                    """,
                    UUID.randomUUID(), reportId, dim.get("key"), dim.get("label"),
                    dim.get("score"), dim.get("confidence"), dim.get("evidenceNote")
            );
        }

        // 2. Persist full Managerial Report payload
        ManagerialReportEntity reportEntity = new ManagerialReportEntity();
        reportEntity.setReportId(reportId);
        reportEntity.setInterviewId(interviewId);
        reportEntity.setUserId(userId);
        reportEntity.setResumeId(session.getResumeId());
        reportEntity.setOverallScore(op.overallScore());
        reportEntity.setEngineMode(session.getEngineMode());
        reportEntity.setReportPayloadJson(writeJson(payload));
        reportEntity.setCreatedAt(nowOffset);
        reportRepository.save(reportEntity);

        // 3. Mark interview completed + log activity/notification
        jdbc.update("UPDATE interviews SET status = 'COMPLETED', current_stage = 'COMPLETED', completed_at = ? WHERE id = ?",
                Timestamp.from(now), interviewId);

        jdbc.update("INSERT INTO user_activity (id, user_id, activity_type, title, subtitle, metric, duration_sec, href) VALUES (?,?,?,?,?,?,?,?)",
                UUID.randomUUID(), userId, "interview",
                "Completed Managerial Interview (" + session.getTargetRole() + ")",
                "Verdict: " + verdict + " · " + session.getVerifiedExperienceBand(),
                op.overallScore() + "/100", session.getDurationMinutes() * 60,
                "/mock-interview/managerial/report/" + reportId
        );

        jdbc.update("INSERT INTO notifications (id, user_id, category, title, message, href) VALUES (?,?,?,?,?,?)",
                UUID.randomUUID(), userId, "interview", "Managerial Interview Report Ready",
                session.getTargetRole() + " Managerial Round scored " + op.overallScore() + "/100 (" + verdict + ").",
                "/mock-interview/managerial/report/" + reportId
        );

        return buildReportResponse(reportEntity, session);
    }

    public List<ManagerialReportListItem> listReports(UUID userId) {
        eligibilityService.requireEligibleWorkingProfessional(userId);
        List<ManagerialReportEntity> entities = reportRepository.findByUserIdOrderByCreatedAtDesc(userId);
        List<ManagerialReportListItem> items = new ArrayList<>();
        for (ManagerialReportEntity rep : entities) {
            ManagerialSessionEntity session = sessionRepository.findById(rep.getInterviewId()).orElse(null);
            ManagerialReportPayload payload = readJson(rep.getReportPayloadJson(), ManagerialReportPayload.class);
            items.add(new ManagerialReportListItem(
                    rep.getReportId(),
                    rep.getInterviewId(),
                    session != null ? session.getTargetRole() : "Managerial Round",
                    session != null ? session.getVerifiedExperienceBand() : "Working Professional",
                    session != null ? session.getDifficulty() : "Moderate",
                    rep.getOverallScore(),
                    payload != null && payload.overallPerformance() != null ? payload.overallPerformance().summary() : "",
                    rep.getCreatedAt().toString()
            ));
        }
        return items;
    }

    public ManagerialReportResponse getReport(UUID userId, UUID reportOrInterviewId) {
        eligibilityService.requireEligibleWorkingProfessional(userId);
        ManagerialReportEntity entity = reportRepository.findById(reportOrInterviewId)
                .or(() -> reportRepository.findByInterviewId(reportOrInterviewId))
                .orElseThrow(() -> ApiException.notFound("Managerial interview report not found"));
        if (!entity.getUserId().equals(userId)) {
            throw ApiException.forbidden("You do not have access to this managerial interview report.");
        }
        ManagerialSessionEntity session = sessionRepository.findById(entity.getInterviewId())
                .orElseThrow(() -> ApiException.notFound("Associated managerial session not found"));
        return buildReportResponse(entity, session);
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------

    private UserResumeEntity requireOwnedActiveResume(UUID userId, UUID resumeId) {
        UserResumeEntity entity = requireOwnedResume(userId, resumeId);
        if (!entity.isActive() || "DELETED".equalsIgnoreCase(entity.getStatus())) {
            throw ApiException.badRequest("This resume is no longer active. Please upload a resume to continue.");
        }
        return entity;
    }

    private UserResumeEntity requireOwnedResume(UUID userId, UUID resumeId) {
        UserResumeEntity entity = resumeRepository.findById(resumeId)
                .orElseThrow(() -> ApiException.notFound("Resume not found"));
        if (!entity.getUserId().equals(userId)) {
            throw ApiException.forbidden("You do not have permission to access this resume.");
        }
        return entity;
    }

    private ManagerialSessionEntity requireOwnedSession(UUID userId, UUID interviewId) {
        ManagerialSessionEntity session = sessionRepository.findById(interviewId)
                .orElseThrow(() -> ApiException.notFound("Managerial interview session not found"));
        if (!session.getUserId().equals(userId)) {
            throw ApiException.forbidden("You do not have access to this managerial interview session.");
        }
        return session;
    }

    private Map<String, Object> requireCoreInterview(UUID userId, UUID interviewId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT * FROM interviews WHERE id = ? AND user_id = ?", interviewId, userId);
        if (rows.isEmpty()) {
            throw ApiException.notFound("Interview session not found");
        }
        return rows.get(0);
    }

    private List<ManagerialMessageDto> loadTranscript(UUID interviewId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT sender, stage, content, created_at FROM interview_messages WHERE interview_id = ? ORDER BY created_at ASC, id ASC",
                interviewId
        );
        List<ManagerialMessageDto> list = new ArrayList<>();
        int idx = 1;
        for (Map<String, Object> r : rows) {
            list.add(new ManagerialMessageDto(
                    idx++,
                    String.valueOf(r.get("sender")),
                    String.valueOf(r.get("stage")),
                    String.valueOf(r.get("content")),
                    r.get("created_at") != null ? r.get("created_at").toString() : ""
            ));
        }
        return list;
    }

    private ManagerialSessionResponse buildSessionResponse(ManagerialSessionEntity session, EngineResolution engine) {
        Map<String, Object> core = requireCoreInterview(session.getUserId(), session.getInterviewId());
        List<ManagerialMessageDto> transcript = loadTranscript(session.getInterviewId());
        InterviewState state = readJson(session.getInterviewStateJson(), InterviewState.class);
        ResumeProfileData profile = readJson(session.getConfirmedProfileSnapshot(), ResumeProfileData.class);
        String resumeExp = profile != null && profile.professionalProfile() != null
                ? profile.professionalProfile().totalExperience()
                : "From uploaded resume";

        String latestQuestion = "";
        for (int i = transcript.size() - 1; i >= 0; i--) {
            if ("INTERVIEWER".equalsIgnoreCase(transcript.get(i).sender())) {
                latestQuestion = transcript.get(i).messageText();
                break;
            }
        }

        return new ManagerialSessionResponse(
                session.getInterviewId(),
                session.getResumeId(),
                String.valueOf(core.get("status")),
                session.getDifficulty(),
                session.getDurationMinutes(),
                session.getTargetRole(),
                session.getVerifiedExperienceBand(),
                resumeExp,
                String.valueOf(core.get("avatar_gender")),
                String.valueOf(core.get("interviewer_name")),
                session.getCurrentCategory(),
                session.getQuestionsAsked(),
                aiInterviewerService.recommendedMaxQuestions(session.getDurationMinutes()),
                session.isHasPeopleManagementSignals(),
                session.getEngineMode(),
                engine.liveAiActive(),
                engine.providerNotice(),
                core.get("started_at") != null ? core.get("started_at").toString() : null,
                core.get("completed_at") != null ? core.get("completed_at").toString() : null,
                latestQuestion,
                state != null ? state.categoriesCovered() : List.of(session.getCurrentCategory()),
                transcript
        );
    }

    private ManagerialReportResponse buildReportResponse(ManagerialReportEntity report, ManagerialSessionEntity session) {
        ManagerialReportPayload payload = readJson(report.getReportPayloadJson(), ManagerialReportPayload.class);
        List<ManagerialMessageDto> transcript = loadTranscript(session.getInterviewId());
        Map<String, Object> core = requireCoreInterview(session.getUserId(), session.getInterviewId());
        return new ManagerialReportResponse(
                report.getReportId(),
                report.getInterviewId(),
                report.getResumeId(),
                session.getTargetRole(),
                session.getVerifiedExperienceBand(),
                session.getDifficulty(),
                session.getDurationMinutes(),
                report.getOverallScore(),
                report.getEngineMode(),
                "real_ai_backend".equalsIgnoreCase(report.getEngineMode()),
                core.get("completed_at") != null ? core.get("completed_at").toString() : report.getCreatedAt().toString(),
                report.getCreatedAt().toString(),
                payload,
                transcript
        );
    }

    private ResumeSummaryResponse mapResumeEntity(UserResumeEntity entity) {
        ResumeProfileData parsed = readJson(entity.getParsedProfileJson(), ResumeProfileData.class);
        ResumeProfileData confirmed = entity.getConfirmedProfileJson() != null
                ? readJson(entity.getConfirmedProfileJson(), ResumeProfileData.class)
                : null;
        return toResumeResponse(entity, parsed, confirmed);
    }

    private ResumeSummaryResponse toResumeResponse(
            UserResumeEntity entity,
            ResumeProfileData parsed,
            ResumeProfileData confirmed
    ) {
        return new ResumeSummaryResponse(
                entity.getId(),
                entity.getOriginalFilename(),
                entity.getFileExtension(),
                entity.getFileSizeBytes(),
                entity.getStatus(),
                "CONFIRMED".equalsIgnoreCase(entity.getStatus()),
                entity.getExtractedCharCount(),
                entity.getCreatedAt() != null ? entity.getCreatedAt().toString() : null,
                entity.getConfirmedAt() != null ? entity.getConfirmedAt().toString() : null,
                entity.getExpiresAt() != null ? entity.getExpiresAt().toString() : null,
                parsed,
                confirmed,
                entity.getExtractedTextSummary() != null ? entity.getExtractedTextSummary() : "deterministic_text_parser",
                PRIVACY_NOTICE
        );
    }

    private ResumeProfileData resolveEffectiveProfile(UserResumeEntity entity) {
        if (entity.getConfirmedProfileJson() != null && !entity.getConfirmedProfileJson().isBlank()) {
            return readJson(entity.getConfirmedProfileJson(), ResumeProfileData.class);
        }
        return readJson(entity.getParsedProfileJson(), ResumeProfileData.class);
    }

    private EngineResolution describeStoredEngine(ManagerialSessionEntity session) {
        boolean live = "real_ai_backend".equalsIgnoreCase(session.getEngineMode());
        String notice = live
                ? "Powered by live AI Hiring Manager backend (" + session.getAiProviderLabel() + ")."
                : "Running in Resume-Grounded Local Practice Mode (no live LLM API key configured). Questions and evaluation are dynamically grounded in your uploaded resume and interview answers.";
        return new EngineResolution(session.getEngineMode(), session.getAiProviderLabel(), live, notice);
    }

    private String normalizeDifficulty(String raw) {
        if (raw != null && raw.trim().equalsIgnoreCase("Advanced")) {
            return "Advanced";
        }
        return "Moderate";
    }

    private int normalizeDuration(Integer raw) {
        if (raw == null) return 30;
        if (raw <= 20) return 20;
        if (raw >= 45) return 45;
        return 30;
    }

    private String writeJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to serialize JSON", ex);
        }
    }

    private <T> T readJson(String json, Class<T> type) {
        try {
            return objectMapper.readValue(json, type);
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to deserialize JSON into " + type.getSimpleName(), ex);
        }
    }
}
