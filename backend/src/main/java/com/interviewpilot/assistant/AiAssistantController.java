package com.interviewpilot.assistant;

import com.interviewpilot.assistant.AiAssistantDtos.*;
import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.interview.UnifiedInterviewResumeService;
import com.interviewpilot.interview.UnifiedInterviewResumeService.UnifiedConfirmResumeRequest;
import com.interviewpilot.interview.managerial.ManagerialDtos.ResumeSummaryResponse;
import com.interviewpilot.security.SecurityUtils;
import com.interviewpilot.user.UserProfileEntity;
import com.interviewpilot.user.UserProfileRepository;
import jakarta.validation.Valid;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/**
 * Workspace productivity endpoints for DSA Helper, Resume Analysis, and Personalized Roadmaps.
 * (General conversational AI chat / AI Revolution Help is temporarily disabled for launch.)
 */
@RestController
@RequestMapping("/api/v1/assistant")
public class AiAssistantController {

    private final AiProviderClient aiClient;
    private final AiAssistantService assistantService;
    private final AiResumeReportService resumeReportService;
    private final PersonalizedRoadmapService personalizedRoadmapService;
    private final UnifiedInterviewResumeService unifiedResumeService;
    private final UserProfileRepository profileRepository;

    public AiAssistantController(
            AiProviderClient aiClient,
            AiAssistantService assistantService,
            AiResumeReportService resumeReportService,
            PersonalizedRoadmapService personalizedRoadmapService,
            UnifiedInterviewResumeService unifiedResumeService,
            UserProfileRepository profileRepository
    ) {
        this.aiClient = aiClient;
        this.assistantService = assistantService;
        this.resumeReportService = resumeReportService;
        this.personalizedRoadmapService = personalizedRoadmapService;
        this.unifiedResumeService = unifiedResumeService;
        this.profileRepository = profileRepository;
    }

    @GetMapping("/status")
    public ResponseEntity<ApiResponse<AssistantStatusView>> status() {
        UUID userId = SecurityUtils.currentUserId();
        UserProfileEntity profile = profileRepository.findById(userId).orElse(null);
        ResumeSummaryResponse resume = unifiedResumeService.getCurrentResume(userId);
        boolean hasRoadmap = personalizedRoadmapService.getCurrentRoadmap(userId) != null;

        var aiDiag = aiClient.validateConfiguration();
        return ResponseEntity.ok(ApiResponse.ok(new AssistantStatusView(
                aiDiag.liveAiConfigured(),
                aiDiag.activeProvider(),
                aiDiag.activeModel(),
                aiDiag.configuredProviders(),
                aiDiag.warningMessage(),
                resume != null,
                resume != null ? resume.originalFilename() : null,
                hasRoadmap,
                profile != null ? profile.getProfileType() : "College Student",
                profile != null ? profile.getTargetRole() : "Software Engineer",
                profile != null ? profile.getExperienceBand() : "Fresher",
                profile != null ? profile.getPreferredLanguage() : "Java"
        ), CryptoAndJsonUtils.correlationId()));
    }

    // --- DSA Progressive Learning & Debugging Helper ---

    @PostMapping("/dsa-help")
    public ResponseEntity<ApiResponse<DsaHelpResponse>> dsaHelp(@Valid @RequestBody DsaHelpRequest req) {
        return ResponseEntity.ok(ApiResponse.ok(
                assistantService.dsaHelp(SecurityUtils.currentUserId(), req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    // --- Secure Resume Upload, Analysis Report & Resume-Based Interview Questions ---

    @GetMapping("/resume/analysis")
    public ResponseEntity<ApiResponse<ResumeAnalysisReportView>> getResumeAnalysis() {
        return ResponseEntity.ok(ApiResponse.ok(
                resumeReportService.getCurrentReport(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping(value = "/resume/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<ResumeAnalysisReportView>> uploadResume(@RequestPart("file") MultipartFile file) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                resumeReportService.uploadAndGenerateReport(SecurityUtils.currentUserId(), file),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/resume/{resumeId}/confirm")
    public ResponseEntity<ApiResponse<ResumeAnalysisReportView>> confirmResume(
            @PathVariable UUID resumeId,
            @RequestBody(required = false) UnifiedConfirmResumeRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                resumeReportService.confirmAndRefreshReport(SecurityUtils.currentUserId(), resumeId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @DeleteMapping("/resume/{resumeId}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> deleteResume(@PathVariable UUID resumeId) {
        resumeReportService.deleteResume(SecurityUtils.currentUserId(), resumeId);
        return ResponseEntity.ok(ApiResponse.ok(
                Map.of("deleted", true, "resumeId", resumeId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/resume/interview-questions")
    public ResponseEntity<ApiResponse<ResumeInterviewQuestionsResponse>> resumeInterviewQuestions(
            @RequestBody(required = false) ResumeInterviewQuestionsRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                resumeReportService.generateInterviewQuestions(SecurityUtils.currentUserId(), req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    // --- Personalized Career Roadmap ---

    @GetMapping("/roadmap")
    public ResponseEntity<ApiResponse<PersonalizedRoadmapView>> getPersonalizedRoadmap() {
        return ResponseEntity.ok(ApiResponse.ok(
                personalizedRoadmapService.getCurrentRoadmap(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/roadmap/generate")
    public ResponseEntity<ApiResponse<PersonalizedRoadmapView>> generateRoadmap(
            @RequestBody(required = false) GeneratePersonalizedRoadmapRequest req
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                personalizedRoadmapService.generateOrUpdateRoadmap(SecurityUtils.currentUserId(), req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/roadmap/stages/{stageId}/toggle")
    public ResponseEntity<ApiResponse<PersonalizedRoadmapView>> toggleStage(
            @PathVariable String stageId,
            @RequestBody ToggleStageRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                personalizedRoadmapService.toggleStage(SecurityUtils.currentUserId(), stageId, req.completed()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/roadmap/reorder")
    public ResponseEntity<ApiResponse<PersonalizedRoadmapView>> reorderStages(
            @Valid @RequestBody ReorderStagesRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                personalizedRoadmapService.reorderStages(SecurityUtils.currentUserId(), req.orderedStageIds()),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
