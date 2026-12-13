package com.interviewpilot.interview;

import com.fasterxml.jackson.core.type.TypeReference;
import com.interviewpilot.ai.LlmInterviewerProvider;
import com.interviewpilot.ai.LlmInterviewerProvider.StructuredAiTurnDirective;
import com.interviewpilot.ai.LlmInterviewerProvider.TurnHistoryItem;
import com.interviewpilot.avatar.OpenAiVoiceProvider;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.entitlement.EntitlementService;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.integration.EmailService;
import com.interviewpilot.interview.RoundIsolatedInterviewerEngine.RoundDefinition;
import com.interviewpilot.interview.RoundIsolatedInterviewerEngine.RoundEvaluationResult;
import com.interviewpilot.interview.RoundIsolatedInterviewerEngine.RoundProblemSpec;
import com.interviewpilot.interview.UnifiedInterviewResumeService.ConfirmedResumeContext;
import com.interviewpilot.interview.managerial.ManagerialDtos.ResumeProfileData;
import com.interviewpilot.interview.managerial.ManagerialDtos.ResumeSummaryResponse;
import com.interviewpilot.interview.managerial.ManagerialEligibilityService;
import com.interviewpilot.user.UserEntity;
import com.interviewpilot.user.UserProfileEntity;
import com.interviewpilot.user.UserProfileRepository;
import com.interviewpilot.user.UserRepository;
import jakarta.transaction.Transactional;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class InterviewOrchestratorService {

    private static final Set<String> ACTIVE_LIFECYCLE_STATES = Set.of(
            "PRE_INTERVIEW_CHECK", "READY", "IN_PROGRESS", "PAUSED"
    );

    private static final Set<String> ALLOWED_INTEGRITY_EVENTS = Set.of(
            "TAB_SWITCHED", "WINDOW_BLURRED", "FULLSCREEN_EXITED",
            "SCREEN_SHARE_STOPPED", "PERMISSION_LOST",
            "NETWORK_DISCONNECTED", "NETWORK_RECONNECTED", "PRE_CHECK_PASSED"
    );

    public record CreateInterviewRequest(
            @NotBlank @Size(max = 100) String role,
            @NotBlank @Size(max = 40) String experience,
            @NotBlank @Size(max = 50) String type,
            @NotBlank @Size(max = 20) String difficulty,
            @Min(15) @Max(90) int durationMinutes,
            @NotBlank @Size(max = 30) String language,
            List<String> topics,
            String avatarGender,
            String problemId
    ) {}

    public record CreateUnifiedSessionRequest(
            @NotBlank @Size(max = 30) String roundType, // DSA | LLD | HLD | MANAGERIAL
            UUID resumeId,
            @Size(max = 100) String role,
            @Size(max = 20) String difficulty,
            @Min(15) @Max(90) Integer durationMinutes,
            @Size(max = 30) String language,
            String avatarGender,
            @Min(1) @Max(10) Integer maxViolations,
            Boolean abandonExisting
    ) {}

    public record PreCheckStartRequest(
            boolean rulesAcknowledged,
            boolean screenShareActive,
            boolean fullscreenActive,
            String micPermission,
            String cameraPermission,
            Boolean mandatoryScreenShare
    ) {}

    public record SubmitTurnRequest(
            @NotBlank @Size(max = 8000) String candidateMessage,
            @Size(max = 160) String idempotencyKey,
            @Size(max = 32768) String codeSnippet,
            Map<String, Object> workspaceArtifact
    ) {}

    public record WorkspaceArtifactRequest(
            String language,
            @Size(max = 32768) String sourceCode,
            String designNotes,
            List<Map<String, Object>> nodes,
            List<Map<String, Object>> edges,
            Boolean incrementHints,
            Boolean incrementExecutions
    ) {}

    public record IntegrityEventRequest(
            @NotBlank @Size(max = 60) String eventType,
            Map<String, Object> details,
            Boolean strictScreenShareTermination
    ) {}

    public record CodeEventRequest(
            @NotBlank String language,
            @NotBlank @Size(max = 32768) String sourceCode,
            @NotBlank String action, // SNAPSHOT | RUN | SUBMIT
            String executionStatus
    ) {}

    public record CompleteInterviewRequest(
            Integer durationSpentMinutes,
            String finalLanguage,
            @Size(max = 32768) String finalCode,
            Map<String, Object> finalWorkspaceArtifact
    ) {}

    public record InterviewTurnResponse(
            UUID interviewId,
            UUID turnId,
            int turnNumber,
            boolean duplicateIgnored,
            StructuredAiTurnDirective directive
    ) {}

    public record InterviewSessionOverview(
            UUID id,
            String role,
            String experience,
            String type,
            String roundType,
            String difficulty,
            String currentDifficulty,
            String language,
            int durationMinutes,
            String avatarGender,
            String interviewerName,
            List<String> topics,
            String currentStage,
            String status,
            String lifecycleState,
            UUID resumeId,
            int violationCount,
            int maxViolations,
            String terminationReason,
            int hintsRequested,
            int codeExecutionsCount,
            Map<String, Object> preCheck,
            Map<String, Object> workspaceArtifact,
            RoundProblemSpec activeProblem,
            Instant startedAt,
            Instant completedAt,
            List<Map<String, Object>> messages
    ) {}

    private final JdbcTemplate jdbc;
    private final EntitlementService entitlementService;
    private final LlmInterviewerProvider llmProvider;
    private final RoundIsolatedInterviewerEngine roundEngine;
    private final UnifiedInterviewResumeService resumeService;
    private final OpenAiVoiceProvider voiceProvider;
    private final AppProperties properties;
    private final UserRepository userRepository;
    private final UserProfileRepository profileRepository;
    private final EmailService emailService;
    private final CryptoAndJsonUtils jsonUtils;
    private final ManagerialEligibilityService managerialEligibilityService;

    public InterviewOrchestratorService(
            JdbcTemplate jdbc,
            EntitlementService entitlementService,
            LlmInterviewerProvider llmProvider,
            RoundIsolatedInterviewerEngine roundEngine,
            UnifiedInterviewResumeService resumeService,
            OpenAiVoiceProvider voiceProvider,
            AppProperties properties,
            UserRepository userRepository,
            UserProfileRepository profileRepository,
            EmailService emailService,
            CryptoAndJsonUtils jsonUtils,
            ManagerialEligibilityService managerialEligibilityService
    ) {
        this.jdbc = jdbc;
        this.entitlementService = entitlementService;
        this.llmProvider = llmProvider;
        this.roundEngine = roundEngine;
        this.resumeService = resumeService;
        this.voiceProvider = voiceProvider;
        this.properties = properties;
        this.userRepository = userRepository;
        this.profileRepository = profileRepository;
        this.emailService = emailService;
        this.jsonUtils = jsonUtils;
        this.managerialEligibilityService = managerialEligibilityService;
    }

    // =========================================================================
    // 1. Unified Entry State (Resume + 4 Standardized Rounds + Active Session)
    // =========================================================================

    public Map<String, Object> getUnifiedEntryState(UUID userId) {
        UserProfileEntity profile = profileRepository.findById(userId).orElse(null);
        boolean isStudent = isStudentProfile(profile);
        ResumeSummaryResponse resume = resumeService.getCurrentResume(userId);
        List<RoundDefinition> rounds = roundEngine.listStandardizedRounds(isStudent);
        Map<String, Object> activeSession = findActiveSessionSummary(userId);

        String entryStep = resume == null
                ? "RESUME_PENDING"
                : (!"CONFIRMED".equalsIgnoreCase(resume.status()) ? "RESUME_CONFIRMATION" : "ROUND_SELECTION");

        boolean tavusConfigured = properties.getAvatar().getTavusApiKey() != null
                && !properties.getAvatar().getTavusApiKey().isBlank();

        Map<String, Object> providerStatus = new LinkedHashMap<>();
        providerStatus.put("llmConfigured", roundEngine.isLiveLlmConfigured());
        providerStatus.put("llmEngineMode", roundEngine.activeEngineMode());
        providerStatus.put("llmProviderLabel", roundEngine.activeProviderLabel());
        providerStatus.put("backendVoiceConfigured", voiceProvider.isConfigured());
        providerStatus.put("avatarConfigured", tavusConfigured);
        providerStatus.put("avatarProviderLabel", tavusConfigured ? "Tavus CVI Real-Time WebRTC" : "Labelled Audio-Synchronized Fallback (Tavus Unconfigured)");

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("entryStep", entryStep);
        out.put("profileType", profile != null && profile.getProfileType() != null ? profile.getProfileType() : "College Student");
        out.put("experienceBand", profile != null && profile.getExperienceBand() != null ? profile.getExperienceBand() : "Fresher");
        out.put("targetRole", profile != null && profile.getTargetRole() != null ? profile.getTargetRole() : "Software Engineer");
        out.put("preferredLanguage", profile != null && profile.getPreferredLanguage() != null ? profile.getPreferredLanguage() : "Java");
        out.put("resume", resume);
        out.put("resumeConfirmed", resume != null && "CONFIRMED".equalsIgnoreCase(resume.status()));
        out.put("rounds", rounds);
        out.put("activeSession", activeSession);
        out.put("providerStatus", providerStatus);
        out.put("recentReports", listUserReports(userId));
        return out;
    }

    public List<RoundDefinition> listStandardizedRoundsForUser(UUID userId) {
        UserProfileEntity profile = profileRepository.findById(userId).orElse(null);
        return roundEngine.listStandardizedRounds(isStudentProfile(profile));
    }

    // =========================================================================
    // 2. Unified Session Creation (Strict Resume + Round + Single-Active Guards)
    // =========================================================================

    @Transactional
    public Map<String, Object> createUnifiedSession(UUID userId, CreateUnifiedSessionRequest req) {
        // Guard 1: Valid explicit round selection
        String roundType = roundEngine.normalizeRoundType(req.roundType());
        if (roundType == null || !RoundIsolatedInterviewerEngine.VALID_ROUNDS.contains(roundType)) {
            throw ApiException.badRequest("Please select a valid interview round: DSA, LLD, HLD, or MANAGERIAL.");
        }

        // Guard 2: Confirmed resume strictly required for BOTH College Students and Working Professionals
        ConfirmedResumeContext resumeCtx = resumeService.requireConfirmedResume(userId, req.resumeId());

        // Guard 3: Entitlement check (preserves existing free credit / Pro subscription rules)
        entitlementService.requireAccess(userId, "ai-mock-interview-session", "mock_interview_session", false);

        // Guard 4: Prevent accidental duplicate active sessions
        Map<String, Object> existingActive = findActiveSessionSummary(userId);
        if (existingActive != null) {
            if (Boolean.TRUE.equals(req.abandonExisting())) {
                UUID oldId = (UUID) existingActive.get("id");
                jdbc.update(
                        "UPDATE interviews SET status = 'CANCELLED', lifecycle_state = 'CANCELLED', completed_at = ? WHERE id = ? AND user_id = ?",
                        Timestamp.from(Instant.now()), oldId, userId
                );
            } else {
                throw ApiException.conflict(
                        "You already have an active interview session (" + existingActive.get("roundType")
                                + "). Resume it or explicitly abandon it before starting a new session."
                );
            }
        }

        UserProfileEntity profile = profileRepository.findById(userId).orElse(null);
        boolean isStudent = isStudentProfile(profile);
        String roleTitle = (req.role() != null && !req.role().isBlank())
                ? req.role().trim()
                : (profile != null && profile.getTargetRole() != null && !profile.getTargetRole().isBlank()
                        ? profile.getTargetRole()
                        : (isStudent ? "Software Engineer (SDE-1)" : "Senior Software Engineer"));
        String experienceBand = profile != null && profile.getExperienceBand() != null
                ? profile.getExperienceBand()
                : (isStudent ? "Fresher" : "2-4 years");
        String difficulty = (req.difficulty() != null && !req.difficulty().isBlank())
                ? req.difficulty().trim()
                : (isStudent ? "Medium" : "Medium");
        int durationMinutes = req.durationMinutes() != null
                ? req.durationMinutes()
                : ("MANAGERIAL".equals(roundType) ? 35 : 45);
        String language = (req.language() != null && !req.language().isBlank())
                ? req.language().trim()
                : (profile != null && profile.getPreferredLanguage() != null ? profile.getPreferredLanguage() : "Java");
        String gender = "male".equalsIgnoreCase(req.avatarGender()) ? "male" : "female";
        String interviewerName = "male".equals(gender) ? "Arjun Rao" : "Ananya Verma";
        int maxViolations = req.maxViolations() != null ? req.maxViolations() : 3;

        Integer priorCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM interviews WHERE user_id = ? AND round_type = ?",
                Integer.class, userId, roundType
        );
        int seedIdx = priorCount != null ? priorCount : 0;
        RoundProblemSpec problem = roundEngine.selectRoundProblem(roundType, isStudent, difficulty, seedIdx);

        UUID interviewId = UUID.randomUUID();
        Instant now = Instant.now();

        Map<String, Object> initialArtifact = new LinkedHashMap<>();
        if ("DSA".equals(roundType)) {
            String starter = problem.starterCode().getOrDefault(language, problem.starterCode().getOrDefault("Java", ""));
            initialArtifact.put("language", language);
            initialArtifact.put("sourceCode", starter);
        } else if ("LLD".equals(roundType) || "HLD".equals(roundType)) {
            initialArtifact.put("designNotes", "");
            initialArtifact.put("nodes", List.of());
            initialArtifact.put("edges", List.of());
        } else {
            initialArtifact.put("starNotes", "");
        }

        jdbc.update("""
                INSERT INTO interviews
                (id, user_id, role_title, experience_band, interview_type, round_type, resume_id,
                 difficulty, current_difficulty, programming_language, duration_minutes,
                 avatar_gender, interviewer_name, topics_json, problem_id,
                 current_stage, status, lifecycle_state, pre_check_json, workspace_artifact_json,
                 active_problem_json, violation_count, max_violations, started_at, last_heartbeat_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                interviewId, userId, roleTitle, experienceBand, roundType, roundType, resumeCtx.resumeId(),
                difficulty, difficulty, language, durationMinutes,
                gender, interviewerName, jsonUtils.toJson(List.of(roundType, problem.title())), problem.id(),
                "PRE_INTERVIEW_CHECK", "PRE_INTERVIEW_CHECK", "PRE_INTERVIEW_CHECK",
                "{}", jsonUtils.toJson(initialArtifact), jsonUtils.toJson(problem),
                0, maxViolations, Timestamp.from(now), Timestamp.from(now)
        );

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("interviewId", interviewId);
        out.put("roundType", roundType);
        out.put("lifecycleState", "PRE_INTERVIEW_CHECK");
        out.put("interviewerName", interviewerName);
        out.put("avatarGender", gender);
        out.put("durationMinutes", durationMinutes);
        out.put("maxViolations", maxViolations);
        out.put("problem", problem);
        out.put("resumeId", resumeCtx.resumeId());
        return out;
    }

    /**
     * Completes the Pre-Interview Device & Integrity Check and transitions the session
     * cleanly from PRE_INTERVIEW_CHECK -> IN_PROGRESS with the round-isolated opening prompt.
     */
    @Transactional
    public Map<String, Object> startAfterPreCheck(UUID userId, UUID interviewId, PreCheckStartRequest req) {
        Map<String, Object> interview = requireOwnedInterview(userId, interviewId);
        String lifecycle = String.valueOf(interview.get("lifecycle_state"));
        if ("COMPLETED".equals(lifecycle) || "TERMINATED".equals(lifecycle) || "CANCELLED".equals(lifecycle)) {
            throw ApiException.conflict("This interview session has already ended (" + lifecycle + ").");
        }
        if (req == null || !req.rulesAcknowledged()) {
            throw ApiException.badRequest("You must acknowledge the interview rules and integrity notice before starting.");
        }

        // Idempotent resume if already IN_PROGRESS
        if ("IN_PROGRESS".equals(lifecycle)) {
            return Map.of(
                    "interviewId", interviewId,
                    "lifecycleState", "IN_PROGRESS",
                    "alreadyStarted", true,
                    "session", getInterview(userId, interviewId)
            );
        }

        String roundType = resolveRoundType(interview);
        UserProfileEntity profile = profileRepository.findById(userId).orElse(null);
        boolean isStudent = isStudentProfile(profile);
        String candidateName = profile != null && profile.getFullName() != null ? profile.getFullName() : "Candidate";
        String interviewerName = String.valueOf(interview.get("interviewer_name"));
        String roleTitle = String.valueOf(interview.get("role_title"));

        RoundProblemSpec problem = parseProblem(interview);
        ConfirmedResumeContext resumeCtx = resumeService.findConfirmedResumeOptional(userId);
        ResumeProfileData resumeData = resumeCtx != null ? resumeCtx.profile() : null;

        StructuredAiTurnDirective opening = roundEngine.generateOpening(
                roundType, candidateName, interviewerName, roleTitle, isStudent, resumeData, problem
        );

        Instant now = Instant.now();
        Map<String, Object> preCheckMap = new LinkedHashMap<>();
        preCheckMap.put("rulesAcknowledged", true);
        preCheckMap.put("screenShareActive", req.screenShareActive());
        preCheckMap.put("fullscreenActive", req.fullscreenActive());
        preCheckMap.put("micPermission", req.micPermission() != null ? req.micPermission() : "unknown");
        preCheckMap.put("cameraPermission", req.cameraPermission() != null ? req.cameraPermission() : "unknown");
        preCheckMap.put("mandatoryScreenShare", Boolean.TRUE.equals(req.mandatoryScreenShare()));
        preCheckMap.put("verifiedAt", now.toString());

        jdbc.update("""
                UPDATE interviews
                SET status = 'IN_PROGRESS', lifecycle_state = 'IN_PROGRESS',
                    current_stage = ?, pre_check_json = ?, started_at = ?, last_heartbeat_at = ?
                WHERE id = ?
                """,
                opening.interviewStage(), jsonUtils.toJson(preCheckMap),
                Timestamp.from(now), Timestamp.from(now), interviewId
        );

        UUID turnId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO interview_turns
                (id, interview_id, turn_number, idempotency_key, candidate_message, interviewer_spoken_text,
                 intent, emotion, expression, interview_stage, follow_up_reason, expected_response_type, evaluation_metadata_json)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                turnId, interviewId, 1, "open_" + interviewId, null, opening.spokenText(),
                opening.intent(), opening.emotion(), opening.expression(), opening.interviewStage(),
                opening.followUpReason(), opening.expectedResponseType(), jsonUtils.toJson(opening.evaluationMetadata())
        );

        jdbc.update("""
                INSERT INTO interview_messages (id, interview_id, sender, stage, content, question_type, topic, difficulty)
                VALUES (?,?,?,?,?,?,?,?)
                """,
                UUID.randomUUID(), interviewId, "AI", opening.interviewStage(), opening.spokenText(),
                "opening", roundType, String.valueOf(interview.get("difficulty"))
        );

        jdbc.update("INSERT INTO interview_stage_history (id, interview_id, from_stage, to_stage) VALUES (?,?,?,?)",
                UUID.randomUUID(), interviewId, "PRE_INTERVIEW_CHECK", opening.interviewStage());

        jdbc.update("""
                INSERT INTO interview_integrity_events
                (id, interview_id, user_id, event_type, severity, details_json, violation_number, action_taken)
                VALUES (?,?,?,?,?,?,?,?)
                """,
                UUID.randomUUID(), interviewId, userId, "PRE_CHECK_PASSED", "INFO",
                jsonUtils.toJson(preCheckMap), 0, "LOGGED"
        );

        jdbc.update("INSERT INTO user_activity (id, user_id, activity_type, title, subtitle, metric, href) VALUES (?,?,?,?,?,?,?)",
                UUID.randomUUID(), userId, "interview",
                "Started " + roundType + " AI Mock Interview",
                roleTitle + " · " + interviewerName, "Live", "/mock-interview/live/" + interviewId);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("interviewId", interviewId);
        out.put("lifecycleState", "IN_PROGRESS");
        out.put("alreadyStarted", false);
        out.put("openingTurn", new InterviewTurnResponse(interviewId, turnId, 1, false, opening));
        out.put("session", getInterview(userId, interviewId));
        return out;
    }

    // =========================================================================
    // 3. Legacy Create Flow (Backward Compatible with Existing API Clients/Tests)
    // =========================================================================

    @Transactional
    public Map<String, Object> createAndStartInterview(UUID userId, CreateInterviewRequest req) {
        if (req.type() != null && req.type().trim().toLowerCase().contains("managerial")) {
            managerialEligibilityService.requireEligibleWorkingProfessional(userId);
            throw ApiException.badRequest("Please start the Managerial Interview Round via the unified resume-first AI Mock Interview flow.");
        }
        entitlementService.requireAccess(userId, "ai-mock-interview-session", "mock_interview_session", false);

        String gender = "male".equalsIgnoreCase(req.avatarGender()) ? "male" : "female";
        String interviewerName = "male".equals(gender) ? "Arjun Rao" : "Ananya Verma";
        String candidateName = profileRepository.findById(userId)
                .map(UserProfileEntity::getFullName)
                .orElse("Candidate");

        UUID interviewId = UUID.randomUUID();
        Instant now = Instant.now();
        List<String> topics = req.topics() != null ? req.topics() : List.of(req.type());

        jdbc.update("""
                INSERT INTO interviews
                (id, user_id, role_title, experience_band, interview_type, difficulty, current_difficulty,
                 programming_language, duration_minutes, avatar_gender, interviewer_name, topics_json,
                 problem_id, current_stage, status, lifecycle_state, started_at, last_heartbeat_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                interviewId, userId, req.role().trim(), req.experience().trim(), req.type().trim(),
                req.difficulty().trim(), req.difficulty().trim(), req.language().trim(),
                req.durationMinutes(), gender, interviewerName, jsonUtils.toJson(topics),
                req.problemId(), "WELCOME", "IN_PROGRESS", "IN_PROGRESS",
                Timestamp.from(now), Timestamp.from(now)
        );

        StructuredAiTurnDirective opening = llmProvider.generateOpening(
                candidateName, interviewerName, req.role().trim(), req.type().trim(), req.difficulty().trim()
        );

        UUID turnId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO interview_turns
                (id, interview_id, turn_number, idempotency_key, candidate_message, interviewer_spoken_text,
                 intent, emotion, expression, interview_stage, follow_up_reason, expected_response_type, evaluation_metadata_json)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                turnId, interviewId, 1, "open_" + interviewId, null, opening.spokenText(),
                opening.intent(), opening.emotion(), opening.expression(), opening.interviewStage(),
                opening.followUpReason(), opening.expectedResponseType(), jsonUtils.toJson(opening.evaluationMetadata())
        );

        jdbc.update("""
                INSERT INTO interview_messages (id, interview_id, sender, stage, content, question_type, topic, difficulty)
                VALUES (?,?,?,?,?,?,?,?)
                """,
                UUID.randomUUID(), interviewId, "AI", "WELCOME", opening.spokenText(),
                "opening", req.type(), req.difficulty()
        );

        jdbc.update("INSERT INTO interview_stage_history (id, interview_id, from_stage, to_stage) VALUES (?,?,?,?)",
                UUID.randomUUID(), interviewId, null, "WELCOME");

        jdbc.update("INSERT INTO user_activity (id, user_id, activity_type, title, subtitle, metric, href) VALUES (?,?,?,?,?,?,?)",
                UUID.randomUUID(), userId, "interview", "Started " + req.role() + " AI Mock",
                req.type() + " · " + interviewerName, "Live", "/mock-interview");

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("interviewId", interviewId);
        out.put("interviewerName", interviewerName);
        out.put("avatarGender", gender);
        out.put("status", "IN_PROGRESS");
        out.put("openingTurn", new InterviewTurnResponse(interviewId, turnId, 1, false, opening));
        return out;
    }

    // =========================================================================
    // 4. Conversational Turn Submission (Round-Isolated + Exact-Once Idempotent)
    // =========================================================================

    @Transactional
    public InterviewTurnResponse submitTurn(UUID userId, UUID interviewId, SubmitTurnRequest req) {
        Map<String, Object> interview = requireOwnedInterview(userId, interviewId);
        String status = String.valueOf(interview.get("status"));
        if ("COMPLETED".equals(status) || "TERMINATED".equals(status) || "CANCELLED".equals(status)) {
            throw ApiException.conflict("Interview is already ended (" + status + ")");
        }

        // Exact-once idempotency guard
        if (req.idempotencyKey() != null && !req.idempotencyKey().isBlank()) {
            List<Map<String, Object>> dup = jdbc.queryForList(
                    "SELECT id, turn_number, interviewer_spoken_text, intent, emotion, expression, interview_stage, follow_up_reason, expected_response_type, evaluation_metadata_json FROM interview_turns WHERE idempotency_key = ?",
                    req.idempotencyKey().trim()
            );
            if (!dup.isEmpty()) {
                Map<String, Object> row = dup.getFirst();
                StructuredAiTurnDirective dir = new StructuredAiTurnDirective(
                        String.valueOf(row.get("interviewer_spoken_text")),
                        String.valueOf(row.get("intent")),
                        String.valueOf(row.get("emotion")),
                        String.valueOf(row.get("expression")),
                        String.valueOf(row.get("interview_stage")),
                        (String) row.get("follow_up_reason"),
                        (String) row.get("expected_response_type"),
                        jsonUtils.fromJson((String) row.get("evaluation_metadata_json"), new TypeReference<>() {}, Map.of()),
                        roundEngine.activeEngineMode()
                );
                return new InterviewTurnResponse(
                        interviewId, (UUID) row.get("id"), ((Number) row.get("turn_number")).intValue(), true, dir
                );
            }
        }

        String currentStage = String.valueOf(interview.get("current_stage"));
        String currentDiff = String.valueOf(interview.get("current_difficulty"));
        String roleTitle = String.valueOf(interview.get("role_title"));
        String intType = String.valueOf(interview.get("interview_type"));
        String roundType = interview.get("round_type") != null ? String.valueOf(interview.get("round_type")) : null;
        String interviewerName = String.valueOf(interview.get("interviewer_name"));

        // Persist latest workspace artifact if sent alongside the turn
        Map<String, Object> mergedArtifact = jsonUtils.fromJson(
                (String) interview.get("workspace_artifact_json"), new TypeReference<>() {}, new LinkedHashMap<>()
        );
        if (req.workspaceArtifact() != null && !req.workspaceArtifact().isEmpty()) {
            mergedArtifact.putAll(req.workspaceArtifact());
            jdbc.update("UPDATE interviews SET workspace_artifact_json = ? WHERE id = ?",
                    jsonUtils.toJson(mergedArtifact), interviewId);
        }

        jdbc.update("""
                INSERT INTO interview_messages (id, interview_id, sender, stage, content)
                VALUES (?,?,?,?,?)
                """,
                UUID.randomUUID(), interviewId, "CANDIDATE", currentStage, req.candidateMessage().trim()
        );

        Integer prevTurns = jdbc.queryForObject(
                "SELECT COUNT(*) FROM interview_turns WHERE interview_id = ?", Integer.class, interviewId);
        int nextTurnNum = (prevTurns != null ? prevTurns : 0) + 1;

        List<TurnHistoryItem> history = jdbc.query(
                "SELECT sender, stage, content FROM interview_messages WHERE interview_id = ? ORDER BY created_at ASC",
                (rs, idx) -> new TurnHistoryItem(rs.getString("sender"), rs.getString("stage"), rs.getString("content")),
                interviewId
        );

        StructuredAiTurnDirective directive;
        if (roundType != null && RoundIsolatedInterviewerEngine.VALID_ROUNDS.contains(roundType)) {
            UserProfileEntity profile = profileRepository.findById(userId).orElse(null);
            boolean isStudent = isStudentProfile(profile);
            ConfirmedResumeContext resumeCtx = resumeService.findConfirmedResumeOptional(userId);
            RoundProblemSpec problem = parseProblem(interview);
            String effectiveCode = (req.codeSnippet() != null && !req.codeSnippet().isBlank())
                    ? req.codeSnippet()
                    : (mergedArtifact.get("sourceCode") != null ? String.valueOf(mergedArtifact.get("sourceCode")) : null);

            directive = roundEngine.generateNextTurn(
                    roundType, interviewerName, roleTitle, isStudent, currentDiff, currentStage,
                    nextTurnNum, req.candidateMessage().trim(), history, effectiveCode,
                    mergedArtifact, resumeCtx != null ? resumeCtx.profile() : null, problem
            );
        } else {
            directive = llmProvider.generateNextTurn(
                    interviewerName, roleTitle, intType, currentDiff, currentStage,
                    nextTurnNum, req.candidateMessage().trim(), history, req.codeSnippet()
            );
        }

        Object accObj = directive.evaluationMetadata().get("technicalAccuracy");
        int acc = accObj instanceof Number n ? n.intValue() : 75;
        String nextDiff = acc >= 85 && "Easy".equalsIgnoreCase(currentDiff) ? "Medium"
                : (acc >= 88 && "Medium".equalsIgnoreCase(currentDiff) ? "Hard"
                : (acc <= 50 && "Hard".equalsIgnoreCase(currentDiff) ? "Medium" : currentDiff));

        UUID turnId = UUID.randomUUID();
        String idem = (req.idempotencyKey() != null && !req.idempotencyKey().isBlank())
                ? req.idempotencyKey().trim()
                : "turn_" + interviewId + "_" + nextTurnNum + "_" + UUID.randomUUID();

        jdbc.update("""
                INSERT INTO interview_turns
                (id, interview_id, turn_number, idempotency_key, candidate_message, interviewer_spoken_text,
                 intent, emotion, expression, interview_stage, follow_up_reason, expected_response_type, evaluation_metadata_json)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                turnId, interviewId, nextTurnNum, idem, req.candidateMessage().trim(),
                directive.spokenText(), directive.intent(), directive.emotion(), directive.expression(),
                directive.interviewStage(), directive.followUpReason(), directive.expectedResponseType(),
                jsonUtils.toJson(directive.evaluationMetadata())
        );

        jdbc.update("""
                INSERT INTO interview_messages (id, interview_id, sender, stage, content, question_type, topic, difficulty)
                VALUES (?,?,?,?,?,?,?,?)
                """,
                UUID.randomUUID(), interviewId, "AI", directive.interviewStage(),
                directive.spokenText(), directive.intent(), roundType != null ? roundType : intType, nextDiff
        );

        if (!currentStage.equals(directive.interviewStage())) {
            jdbc.update("INSERT INTO interview_stage_history (id, interview_id, from_stage, to_stage) VALUES (?,?,?,?)",
                    UUID.randomUUID(), interviewId, currentStage, directive.interviewStage());
        }

        jdbc.update("UPDATE interviews SET current_stage = ?, current_difficulty = ?, last_heartbeat_at = ? WHERE id = ?",
                directive.interviewStage(), nextDiff, Timestamp.from(Instant.now()), interviewId);

        return new InterviewTurnResponse(interviewId, turnId, nextTurnNum, false, directive);
    }

    // =========================================================================
    // 5. Workspace Artifacts, Code Events & Transparent Integrity Monitoring
    // =========================================================================

    @Transactional
    public Map<String, Object> saveWorkspaceArtifact(UUID userId, UUID interviewId, WorkspaceArtifactRequest req) {
        Map<String, Object> interview = requireOwnedInterview(userId, interviewId);
        Map<String, Object> cur = jsonUtils.fromJson(
                (String) interview.get("workspace_artifact_json"), new TypeReference<>() {}, new LinkedHashMap<>()
        );
        if (req.language() != null) cur.put("language", req.language());
        if (req.sourceCode() != null) cur.put("sourceCode", req.sourceCode());
        if (req.designNotes() != null) cur.put("designNotes", req.designNotes());
        if (req.nodes() != null) cur.put("nodes", req.nodes());
        if (req.edges() != null) cur.put("edges", req.edges());

        int hintsInc = Boolean.TRUE.equals(req.incrementHints()) ? 1 : 0;
        int execInc = Boolean.TRUE.equals(req.incrementExecutions()) ? 1 : 0;

        jdbc.update("""
                UPDATE interviews
                SET workspace_artifact_json = ?,
                    hints_requested = hints_requested + ?,
                    code_executions_count = code_executions_count + ?,
                    last_heartbeat_at = ?
                WHERE id = ?
                """,
                jsonUtils.toJson(cur), hintsInc, execInc, Timestamp.from(Instant.now()), interviewId
        );

        return Map.of("saved", true, "interviewId", interviewId, "workspaceArtifact", cur);
    }

    @Transactional
    public Map<String, Object> recordIntegrityEvent(UUID userId, UUID interviewId, IntegrityEventRequest req) {
        Map<String, Object> interview = requireOwnedInterview(userId, interviewId);
        String eventType = req.eventType().trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_INTEGRITY_EVENTS.contains(eventType)) {
            throw ApiException.badRequest("Unsupported integrity eventType: " + eventType);
        }

        String status = String.valueOf(interview.get("status"));
        int currentViolations = interview.get("violation_count") instanceof Number n ? n.intValue() : 0;
        int maxViolations = interview.get("max_violations") instanceof Number n ? n.intValue() : 3;

        boolean isInformational = "NETWORK_DISCONNECTED".equals(eventType)
                || "NETWORK_RECONNECTED".equals(eventType)
                || "PRE_CHECK_PASSED".equals(eventType);

        if ("COMPLETED".equals(status) || "TERMINATED".equals(status)) {
            return Map.of(
                    "interviewId", interviewId,
                    "eventType", eventType,
                    "violationCount", currentViolations,
                    "maxViolations", maxViolations,
                    "actionTaken", "SESSION_ALREADY_ENDED",
                    "sessionTerminated", "TERMINATED".equals(status)
            );
        }

        int nextViolations = isInformational ? currentViolations : currentViolations + 1;
        boolean strictScreenShare = "SCREEN_SHARE_STOPPED".equals(eventType) && Boolean.TRUE.equals(req.strictScreenShareTermination());
        boolean shouldTerminate = !isInformational && (strictScreenShare || nextViolations >= maxViolations);

        String severity = isInformational ? "INFO"
                : ("SCREEN_SHARE_STOPPED".equals(eventType) || shouldTerminate ? "CRITICAL" : "WARNING");
        String actionTaken = isInformational ? "LOGGED"
                : (shouldTerminate ? "SESSION_TERMINATED" : "WARNING_ISSUED");

        UUID eventId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO interview_integrity_events
                (id, interview_id, user_id, event_type, severity, details_json, violation_number, action_taken)
                VALUES (?,?,?,?,?,?,?,?)
                """,
                eventId, interviewId, userId, eventType, severity,
                jsonUtils.toJson(req.details() != null ? req.details() : Map.of()),
                isInformational ? 0 : nextViolations, actionTaken
        );

        String terminationReason = null;
        Map<String, Object> generatedReport = null;
        if (!isInformational) {
            if (shouldTerminate) {
                terminationReason = strictScreenShare
                        ? "Mandatory screen sharing was stopped during the interview."
                        : "Exceeded configured interview integrity warning threshold (" + nextViolations + "/" + maxViolations + " violations; last event: " + eventType + ").";
                jdbc.update("""
                        UPDATE interviews
                        SET violation_count = ?, status = 'TERMINATED', lifecycle_state = 'TERMINATED',
                            termination_reason = ?, completed_at = ?
                        WHERE id = ?
                        """,
                        nextViolations, terminationReason, Timestamp.from(Instant.now()), interviewId
                );
                generatedReport = completeInterviewInternal(userId, interviewId, null, true, terminationReason);
            } else {
                jdbc.update("UPDATE interviews SET violation_count = ?, last_heartbeat_at = ? WHERE id = ?",
                        nextViolations, Timestamp.from(Instant.now()), interviewId);
            }
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("eventId", eventId);
        out.put("interviewId", interviewId);
        out.put("eventType", eventType);
        out.put("severity", severity);
        out.put("violationCount", nextViolations);
        out.put("maxViolations", maxViolations);
        out.put("remainingWarnings", Math.max(0, maxViolations - nextViolations));
        out.put("actionTaken", actionTaken);
        out.put("sessionTerminated", shouldTerminate);
        if (terminationReason != null) out.put("terminationReason", terminationReason);
        if (generatedReport != null) out.put("report", generatedReport);
        return out;
    }

    public List<Map<String, Object>> listIntegrityEvents(UUID userId, UUID interviewId) {
        requireOwnedInterview(userId, interviewId);
        return jdbc.queryForList("""
                SELECT id, event_type, severity, details_json, violation_number, action_taken, created_at
                FROM interview_integrity_events
                WHERE interview_id = ?
                ORDER BY created_at ASC
                """, interviewId);
    }

    @Transactional
    public Map<String, Object> transitionSessionState(UUID userId, UUID interviewId, String targetState) {
        Map<String, Object> interview = requireOwnedInterview(userId, interviewId);
        String current = String.valueOf(interview.get("lifecycle_state"));
        if ("COMPLETED".equals(current) || "TERMINATED".equals(current)) {
            throw ApiException.conflict("Cannot transition an already ended session (" + current + ").");
        }
        String norm = targetState.toUpperCase(Locale.ROOT);
        if ("PAUSED".equals(norm)) {
            jdbc.update("UPDATE interviews SET status = 'PAUSED', lifecycle_state = 'PAUSED', last_heartbeat_at = ? WHERE id = ?",
                    Timestamp.from(Instant.now()), interviewId);
        } else if ("IN_PROGRESS".equals(norm)) {
            jdbc.update("UPDATE interviews SET status = 'IN_PROGRESS', lifecycle_state = 'IN_PROGRESS', last_heartbeat_at = ? WHERE id = ?",
                    Timestamp.from(Instant.now()), interviewId);
        } else if ("CANCELLED".equals(norm)) {
            jdbc.update("UPDATE interviews SET status = 'CANCELLED', lifecycle_state = 'CANCELLED', completed_at = ? WHERE id = ?",
                    Timestamp.from(Instant.now()), interviewId);
        } else {
            throw ApiException.badRequest("Unsupported target state: " + targetState);
        }
        return Map.of("interviewId", interviewId, "lifecycleState", norm);
    }

    @Transactional
    public Map<String, Object> recordCodeEvent(UUID userId, UUID interviewId, CodeEventRequest req) {
        requireOwnedInterview(userId, interviewId);
        UUID snapId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO interview_code_snapshots (id, interview_id, language, source_code, action, execution_status)
                VALUES (?,?,?,?,?,?)
                """,
                snapId, interviewId, req.language().trim(), req.sourceCode(), req.action().toUpperCase(), req.executionStatus()
        );
        if ("RUN".equalsIgnoreCase(req.action()) || "SUBMIT".equalsIgnoreCase(req.action())) {
            jdbc.update("UPDATE interviews SET code_executions_count = code_executions_count + 1, last_heartbeat_at = ? WHERE id = ?",
                    Timestamp.from(Instant.now()), interviewId);
        }
        return Map.of("snapshotId", snapId, "recorded", true);
    }

    // =========================================================================
    // 6. Evidence-Based Round-Specific Completion & Reports
    // =========================================================================

    @Transactional
    public Map<String, Object> completeInterview(UUID userId, UUID interviewId, CompleteInterviewRequest req) {
        return completeInterviewInternal(userId, interviewId, req, false, null);
    }

    private Map<String, Object> completeInterviewInternal(
            UUID userId,
            UUID interviewId,
            CompleteInterviewRequest req,
            boolean alreadyTerminated,
            String terminationReason
    ) {
        Map<String, Object> interview = requireOwnedInterview(userId, interviewId);
        List<Map<String, Object>> existingRep = jdbc.queryForList(
                "SELECT id FROM interview_reports WHERE interview_id = ?", interviewId);
        if (!existingRep.isEmpty()) {
            return getReportById(userId, (UUID) existingRep.getFirst().get("id"));
        }

        if (req != null && req.finalCode() != null && !req.finalCode().isBlank()) {
            jdbc.update("""
                    INSERT INTO interview_code_snapshots (id, interview_id, language, source_code, action, execution_status)
                    VALUES (?,?,?,?, 'FINAL', 'SUBMITTED')
                    """,
                    UUID.randomUUID(), interviewId,
                    req.finalLanguage() != null ? req.finalLanguage() : String.valueOf(interview.get("programming_language")),
                    req.finalCode()
            );
        }

        Map<String, Object> workspaceArtifact = jsonUtils.fromJson(
                (String) interview.get("workspace_artifact_json"), new TypeReference<>() {}, new LinkedHashMap<>()
        );
        if (req != null && req.finalWorkspaceArtifact() != null) {
            workspaceArtifact.putAll(req.finalWorkspaceArtifact());
            jdbc.update("UPDATE interviews SET workspace_artifact_json = ? WHERE id = ?",
                    jsonUtils.toJson(workspaceArtifact), interviewId);
        }
        if (req != null && req.finalCode() != null && !req.finalCode().isBlank()) {
            workspaceArtifact.put("finalCode", req.finalCode());
            workspaceArtifact.put("finalLanguage", req.finalLanguage() != null ? req.finalLanguage() : String.valueOf(interview.get("programming_language")));
        }

        List<Map<String, Object>> candidateMsgs = jdbc.queryForList(
                "SELECT content, stage FROM interview_messages WHERE interview_id = ? AND sender = 'CANDIDATE' ORDER BY created_at ASC",
                interviewId
        );
        List<Map<String, Object>> turns = jdbc.queryForList(
                "SELECT evaluation_metadata_json FROM interview_turns WHERE interview_id = ? AND candidate_message IS NOT NULL",
                interviewId
        );
        Integer codeSnapCount = jdbc.queryForObject(
                "SELECT COUNT(*) FROM interview_code_snapshots WHERE interview_id = ?", Integer.class, interviewId);
        boolean hasCode = (codeSnapCount != null && codeSnapCount > 0)
                || (workspaceArtifact.get("sourceCode") != null && String.valueOf(workspaceArtifact.get("sourceCode")).trim().length() > 60);

        String roundType = resolveRoundType(interview);
        int violationCount = interview.get("violation_count") instanceof Number n ? n.intValue() : 0;
        String effectiveTermReason = terminationReason != null
                ? terminationReason
                : (interview.get("termination_reason") != null ? String.valueOf(interview.get("termination_reason")) : null);

        RoundEvaluationResult eval = roundEngine.evaluateRoundSession(
                roundType,
                String.valueOf(interview.get("role_title")),
                candidateMsgs,
                turns,
                hasCode,
                workspaceArtifact,
                violationCount,
                effectiveTermReason
        );

        List<Map<String, Object>> integrityEvents = jdbc.queryForList(
                "SELECT event_type, severity, violation_number, action_taken, created_at FROM interview_integrity_events WHERE interview_id = ? ORDER BY created_at ASC",
                interviewId
        );
        Map<String, Object> integritySummary = new LinkedHashMap<>();
        integritySummary.put("violationCount", violationCount);
        integritySummary.put("maxViolations", interview.get("max_violations") instanceof Number n ? n.intValue() : 3);
        integritySummary.put("terminatedByPolicy", alreadyTerminated || effectiveTermReason != null);
        integritySummary.put("terminationReason", effectiveTermReason);
        integritySummary.put("events", integrityEvents);

        // Compute server-side elapsed duration honestly
        Instant startedAt = toInstant(interview.get("started_at"));
        Instant now = Instant.now();
        int serverMinutes = startedAt != null
                ? Math.max(1, (int) Math.round(java.time.Duration.between(startedAt, now).toSeconds() / 60.0))
                : 1;
        int durationSpent = req != null && req.durationSpentMinutes() != null
                ? Math.max(1, Math.min(180, req.durationSpentMinutes()))
                : serverMinutes;

        UUID reportId = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO interview_reports
                (id, interview_id, user_id, round_type, duration_spent_minutes, overall_score, technical_knowledge,
                 problem_solving, coding_quality, communication, conceptual_clarity, complexity_analysis,
                 practical_experience, system_design_understanding, verdict, overall_confidence, engine_mode,
                 transcript_count, code_submitted, strengths_json, weaknesses_json, improvements_json,
                 missed_opportunities_json, suggested_topics_json, integrity_summary_json, workspace_snapshot_json,
                 observed_evidence_json, dimension_scores_json, ai_assessment_summary, completed_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                reportId, interviewId, userId, roundType, durationSpent, eval.overallScore(), eval.technicalKnowledge(),
                eval.problemSolving(), eval.codingQuality(), eval.communication(), eval.conceptualClarity(), eval.complexityAnalysis(),
                eval.practicalExperience(), eval.systemDesignUnderstanding(), eval.verdict(), eval.confidence(), eval.engineMode(),
                candidateMsgs.size(), hasCode,
                jsonUtils.toJson(eval.strengths()), jsonUtils.toJson(eval.weaknesses()), jsonUtils.toJson(eval.improvements()),
                jsonUtils.toJson(eval.missedOpportunities()), jsonUtils.toJson(eval.suggestedTopics()),
                jsonUtils.toJson(integritySummary), jsonUtils.toJson(workspaceArtifact),
                jsonUtils.toJson(eval.observedEvidence()), jsonUtils.toJson(eval.dimensionScores()), eval.summary(),
                Timestamp.from(now)
        );

        for (Map<String, Object> dim : eval.dimensionScores()) {
            jdbc.update("""
                    INSERT INTO interview_evaluations (id, report_id, dimension_key, dimension_label, score, confidence, evidence_note)
                    VALUES (?,?,?,?,?,?,?)
                    """,
                    UUID.randomUUID(), reportId, dim.get("key"), dim.get("label"),
                    dim.get("score"), dim.get("confidence"), dim.get("evidenceNote")
            );
        }

        if (!alreadyTerminated) {
            jdbc.update("UPDATE interviews SET status = 'COMPLETED', lifecycle_state = 'COMPLETED', current_stage = 'INTERVIEW_CLOSING', completed_at = ? WHERE id = ?",
                    Timestamp.from(now), interviewId);
        }

        if (!entitlementService.hasActiveProSubscription(userId)) {
            userRepository.findById(userId).ifPresent(u -> {
                u.setInterviewCredits(Math.max(0, u.getInterviewCredits() - 1));
                userRepository.save(u);
            });
        }

        jdbc.update("INSERT INTO user_activity (id, user_id, activity_type, title, subtitle, metric, duration_sec, href) VALUES (?,?,?,?,?,?,?,?)",
                UUID.randomUUID(), userId, "interview",
                "Completed " + roundType + " AI Mock Interview",
                "Verdict: " + eval.verdict() + " · " + durationSpent + " min",
                eval.overallScore() + "/100", durationSpent * 60, "/mock-interview/report/" + reportId
        );

        jdbc.update("INSERT INTO notifications (id, user_id, category, title, message, href) VALUES (?,?,?,?,?,?)",
                UUID.randomUUID(), userId, "interview", roundType + " AI Mock Scorecard Ready",
                interview.get("role_title") + " (" + roundType + ") evaluated at " + eval.overallScore() + "/100 (" + eval.verdict() + ").",
                "/mock-interview/report/" + reportId
        );

        userRepository.findById(userId).map(UserEntity::getEmail).ifPresent(email ->
                emailService.sendInterviewReportReady(email, String.valueOf(interview.get("role_title")), eval.overallScore())
        );

        return getReportById(userId, reportId);
    }

    // =========================================================================
    // 7. Read APIs (Sessions, Reports, Stateless Turn Adapter)
    // =========================================================================

    public InterviewSessionOverview getInterview(UUID userId, UUID interviewId) {
        Map<String, Object> r = requireOwnedInterview(userId, interviewId);
        List<Map<String, Object>> msgs = jdbc.queryForList(
                "SELECT id, sender, stage, content, question_type, topic, difficulty, created_at FROM interview_messages WHERE interview_id = ? ORDER BY created_at ASC",
                interviewId
        );
        return new InterviewSessionOverview(
                interviewId,
                String.valueOf(r.get("role_title")),
                String.valueOf(r.get("experience_band")),
                String.valueOf(r.get("interview_type")),
                resolveRoundType(r),
                String.valueOf(r.get("difficulty")),
                String.valueOf(r.get("current_difficulty")),
                String.valueOf(r.get("programming_language")),
                ((Number) r.get("duration_minutes")).intValue(),
                String.valueOf(r.get("avatar_gender")),
                String.valueOf(r.get("interviewer_name")),
                jsonUtils.fromJson((String) r.get("topics_json"), new TypeReference<>() {}, List.of()),
                String.valueOf(r.get("current_stage")),
                String.valueOf(r.get("status")),
                r.get("lifecycle_state") != null ? String.valueOf(r.get("lifecycle_state")) : String.valueOf(r.get("status")),
                r.get("resume_id") instanceof UUID u ? u : (r.get("resume_id") != null ? UUID.fromString(String.valueOf(r.get("resume_id"))) : null),
                r.get("violation_count") instanceof Number n ? n.intValue() : 0,
                r.get("max_violations") instanceof Number n ? n.intValue() : 3,
                r.get("termination_reason") != null ? String.valueOf(r.get("termination_reason")) : null,
                r.get("hints_requested") instanceof Number n ? n.intValue() : 0,
                r.get("code_executions_count") instanceof Number n ? n.intValue() : 0,
                jsonUtils.fromJson((String) r.get("pre_check_json"), new TypeReference<>() {}, Map.of()),
                jsonUtils.fromJson((String) r.get("workspace_artifact_json"), new TypeReference<>() {}, Map.of()),
                parseProblem(r),
                toInstant(r.get("started_at")),
                toInstant(r.get("completed_at")),
                msgs
        );
    }

    public List<Map<String, Object>> listUserInterviews(UUID userId) {
        return jdbc.queryForList(
                "SELECT id, role_title, interview_type, round_type, difficulty, status, lifecycle_state, current_stage, violation_count, started_at, completed_at FROM interviews WHERE user_id = ? ORDER BY started_at DESC",
                userId
        );
    }

    public Map<String, Object> getReportById(UUID userId, UUID reportId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT r.*, i.role_title, i.experience_band, i.interview_type, i.round_type AS i_round_type, i.difficulty, i.programming_language, i.duration_minutes, i.avatar_gender, i.topics_json "
                        + "FROM interview_reports r JOIN interviews i ON i.id = r.interview_id WHERE r.id = ? AND r.user_id = ?",
                reportId, userId
        );
        if (rows.isEmpty()) {
            throw ApiException.notFound("Interview report not found");
        }
        return formatReportRow(rows.getFirst(), true);
    }

    public Map<String, Object> getReportByInterviewId(UUID userId, UUID interviewId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT r.*, i.role_title, i.experience_band, i.interview_type, i.round_type AS i_round_type, i.difficulty, i.programming_language, i.duration_minutes, i.avatar_gender, i.topics_json "
                        + "FROM interview_reports r JOIN interviews i ON i.id = r.interview_id WHERE r.interview_id = ? AND r.user_id = ?",
                interviewId, userId
        );
        if (rows.isEmpty()) {
            throw ApiException.notFound("Interview report not found for this interview");
        }
        return formatReportRow(rows.getFirst(), true);
    }

    public List<Map<String, Object>> listUserReports(UUID userId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT r.*, i.role_title, i.experience_band, i.interview_type, i.round_type AS i_round_type, i.difficulty, i.programming_language, i.duration_minutes, i.avatar_gender, i.topics_json "
                        + "FROM interview_reports r JOIN interviews i ON i.id = r.interview_id WHERE r.user_id = ? ORDER BY r.completed_at DESC",
                userId
        );
        return rows.stream().map(row -> formatReportRow(row, false)).toList();
    }

    public Map<String, Object> generateStatelessBoundedTurn(Map<String, Object> payload) {
        String eventType = String.valueOf(payload.getOrDefault("eventType", "candidate_answer"));
        String candidateMessage = payload.get("candidateMessage") != null ? String.valueOf(payload.get("candidateMessage")) : "";
        @SuppressWarnings("unchecked")
        Map<String, Object> bounded = payload.get("boundedContext") instanceof Map<?, ?> m
                ? (Map<String, Object>) m : Map.of();
        @SuppressWarnings("unchecked")
        Map<String, Object> codeCtx = payload.get("codeContext") instanceof Map<?, ?> m
                ? (Map<String, Object>) m : null;

        String candidateName = String.valueOf(bounded.getOrDefault("candidateName", "Candidate"));
        String interviewerName = String.valueOf(bounded.getOrDefault("interviewerName", "Ananya Verma"));
        String role = String.valueOf(bounded.getOrDefault("role", "Software Engineer"));
        String category = String.valueOf(bounded.getOrDefault("category", "Backend"));
        String diff = String.valueOf(bounded.getOrDefault("currentDifficulty", "Medium"));
        String stage = String.valueOf(bounded.getOrDefault("currentStage", "WELCOME"));

        List<TurnHistoryItem> history = new ArrayList<>();
        if (bounded.get("recentTurns") instanceof List<?> turns) {
            for (Object t : turns) {
                if (t instanceof Map<?, ?> tm) {
                    history.add(new TurnHistoryItem("AI", stage, String.valueOf(tm.get("question"))));
                    history.add(new TurnHistoryItem("CANDIDATE", stage, String.valueOf(tm.get("answer"))));
                }
            }
        }

        String codeSnippet = codeCtx != null && codeCtx.get("sourceCode") != null
                ? String.valueOf(codeCtx.get("sourceCode")) : null;

        StructuredAiTurnDirective dir = "opening".equalsIgnoreCase(eventType)
                ? llmProvider.generateOpening(candidateName, interviewerName, role, category, diff)
                : llmProvider.generateNextTurn(
                        interviewerName, role, category, diff, stage,
                        Math.max(1, history.size() / 2 + 1), candidateMessage, history, codeSnippet
                );

        boolean isDemo = !"real_ai_backend".equals(dir.engineMode());
        String verdict = String.valueOf(dir.evaluationMetadata().getOrDefault("verdict", "partial"));
        String mappedVerdict = switch (verdict) {
            case "strong", "incorrect", "unclear" -> verdict;
            case "opening" -> "not_applicable";
            default -> "partial";
        };

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("interviewerMessage", dir.spokenText());
        out.put("question", dir.spokenText());
        out.put("questionType", "greeting".equals(dir.intent()) ? "opening" : "farewell".equals(dir.intent()) ? "wrap_up" : "follow_up");
        out.put("topic", String.valueOf(bounded.getOrDefault("activeTopic", category)));
        out.put("difficulty", diff);
        out.put("expectedConcepts", List.of("Technical correctness", "Trade-offs", "Edge cases"));
        out.put("followUpReason", dir.followUpReason());
        out.put("candidateAnswerAssessment", Map.of(
                "verdict", mappedVerdict,
                "technicalAccuracyNote", dir.followUpReason(),
                "conceptsDemonstrated", List.of(),
                "missingOrMisunderstoodConcepts", List.of(),
                "confidence", "medium"
        ));
        out.put("nextInterviewStage", dir.interviewStage());
        out.put("requiresCandidateResponse", !"INTERVIEW_CLOSING".equals(dir.interviewStage()));
        out.put("conversationState", "greeting".equals(dir.intent()) ? "greeting" : "farewell".equals(dir.intent()) ? "wrapping_up" : "probing");
        out.put("expressionDirective", Map.of(
                "spoken_text", dir.spokenText(),
                "conversational_intent", dir.intent(),
                "emotion", dir.emotion(),
                "expression", dir.expression(),
                "speaking_style", "professional_and_natural",
                "response_context", dir.followUpReason(),
                "next_interview_stage", dir.interviewStage()
        ));
        out.put("isDemoMode", isDemo);
        return out;
    }

    public Map<String, Object> requireOwnedInterview(UUID userId, UUID interviewId) {
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM interviews WHERE id = ?", interviewId);
        if (rows.isEmpty()) {
            throw ApiException.notFound("Interview not found");
        }
        Map<String, Object> row = rows.getFirst();
        UUID ownerId = row.get("user_id") instanceof UUID u ? u : UUID.fromString(String.valueOf(row.get("user_id")));
        if (!ownerId.equals(userId)) {
            throw ApiException.forbidden("You do not have access to another user's interview session");
        }
        return row;
    }

    private Map<String, Object> findActiveSessionSummary(UUID userId) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT id, round_type, interview_type, role_title, lifecycle_state, status, started_at
                FROM interviews
                WHERE user_id = ? AND round_type IS NOT NULL
                  AND lifecycle_state IN ('PRE_INTERVIEW_CHECK', 'READY', 'IN_PROGRESS', 'PAUSED')
                ORDER BY started_at DESC
                LIMIT 1
                """, userId);
        if (rows.isEmpty()) return null;
        Map<String, Object> r = rows.getFirst();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", r.get("id"));
        out.put("roundType", resolveRoundType(r));
        out.put("roleTitle", r.get("role_title"));
        out.put("lifecycleState", r.get("lifecycle_state"));
        out.put("startedAt", toInstant(r.get("started_at")));
        return out;
    }

    private boolean isStudentProfile(UserProfileEntity profile) {
        if (profile == null) return true;
        String pt = profile.getProfileType() != null ? profile.getProfileType().toLowerCase(Locale.ROOT) : "";
        String exp = profile.getExperienceBand() != null ? profile.getExperienceBand().toLowerCase(Locale.ROOT) : "";
        return pt.contains("college") || pt.contains("student") || exp.equals("fresher");
    }

    private String resolveRoundType(Map<String, Object> row) {
        if (row.get("round_type") != null && !String.valueOf(row.get("round_type")).isBlank()) {
            return String.valueOf(row.get("round_type"));
        }
        String norm = roundEngine.normalizeRoundType(String.valueOf(row.get("interview_type")));
        return norm != null ? norm : "DSA";
    }

    private RoundProblemSpec parseProblem(Map<String, Object> row) {
        String json = (String) row.get("active_problem_json");
        if (json == null || json.isBlank()) return null;
        return jsonUtils.fromJson(json, new TypeReference<>() {}, null);
    }

    private Map<String, Object> formatReportRow(Map<String, Object> r, boolean includeTranscript) {
        String roundType = r.get("round_type") != null
                ? String.valueOf(r.get("round_type"))
                : (r.get("i_round_type") != null ? String.valueOf(r.get("i_round_type")) : String.valueOf(r.get("interview_type")));

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", r.get("id"));
        out.put("interviewId", r.get("interview_id"));
        out.put("roundType", roundType);
        out.put("config", Map.of(
                "role", r.get("role_title"),
                "experience", r.get("experience_band"),
                "type", r.get("interview_type"),
                "difficulty", r.get("difficulty"),
                "durationMinutes", r.get("duration_minutes"),
                "language", r.get("programming_language"),
                "avatarGender", r.get("avatar_gender"),
                "topics", jsonUtils.fromJson((String) r.get("topics_json"), new TypeReference<>() {}, List.of())
        ));
        out.put("completedAt", toInstant(r.get("completed_at")));
        out.put("durationSpentMinutes", r.get("duration_spent_minutes"));
        out.put("overallScore", r.get("overall_score"));
        out.put("technicalKnowledge", r.get("technical_knowledge"));
        out.put("problemSolving", r.get("problem_solving"));
        out.put("codingQuality", r.get("coding_quality"));
        out.put("communication", r.get("communication"));
        out.put("conceptualClarity", r.get("conceptual_clarity"));
        out.put("complexityAnalysis", r.get("complexity_analysis"));
        out.put("practicalExperience", r.get("practical_experience"));
        out.put("systemDesignUnderstanding", r.get("system_design_understanding"));
        out.put("verdict", r.get("verdict"));
        out.put("overallConfidence", r.get("overall_confidence"));
        out.put("engineMode", r.get("engine_mode"));
        out.put("isSimulated", !"real_ai_backend".equals(r.get("engine_mode")));
        out.put("aiGeneratedDisclaimer", RoundIsolatedInterviewerEngine.AI_ASSESSMENT_DISCLAIMER);
        out.put("transcriptCount", r.get("transcript_count"));
        out.put("codeSubmitted", r.get("code_submitted"));
        out.put("strengths", jsonUtils.fromJson((String) r.get("strengths_json"), new TypeReference<>() {}, List.of()));
        out.put("weaknesses", jsonUtils.fromJson((String) r.get("weaknesses_json"), new TypeReference<>() {}, List.of()));
        out.put("recommendedImprovements", jsonUtils.fromJson((String) r.get("improvements_json"), new TypeReference<>() {}, List.of()));
        out.put("missedOpportunities", jsonUtils.fromJson((String) r.get("missed_opportunities_json"), new TypeReference<>() {}, List.of()));
        out.put("suggestedTopics", jsonUtils.fromJson((String) r.get("suggested_topics_json"), new TypeReference<>() {}, List.of()));
        out.put("integritySummary", jsonUtils.fromJson((String) r.get("integrity_summary_json"), new TypeReference<>() {}, Map.of()));
        out.put("workspaceSnapshot", jsonUtils.fromJson((String) r.get("workspace_snapshot_json"), new TypeReference<>() {}, Map.of()));
        out.put("observedEvidence", jsonUtils.fromJson((String) r.get("observed_evidence_json"), new TypeReference<>() {}, List.of()));
        out.put("dimensionScores", jsonUtils.fromJson((String) r.get("dimension_scores_json"), new TypeReference<>() {}, List.of()));
        out.put("aiAssessmentSummary", r.get("ai_assessment_summary"));

        if (includeTranscript && r.get("interview_id") != null) {
            UUID intId = r.get("interview_id") instanceof UUID u ? u : UUID.fromString(String.valueOf(r.get("interview_id")));
            List<Map<String, Object>> msgs = jdbc.queryForList(
                    "SELECT id, sender, stage, content, question_type, topic, created_at FROM interview_messages WHERE interview_id = ? ORDER BY created_at ASC",
                    intId
            );
            out.put("transcript", msgs);
        }
        return out;
    }

    private Instant toInstant(Object val) {
        if (val == null) return null;
        if (val instanceof Instant i) return i;
        if (val instanceof Timestamp ts) return ts.toInstant();
        if (val instanceof java.time.OffsetDateTime odt) return odt.toInstant();
        return Instant.parse(String.valueOf(val));
    }
}
