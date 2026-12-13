package com.interviewpilot.interview;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.interview.InterviewOrchestratorService.*;
import com.interviewpilot.interview.RoundIsolatedInterviewerEngine.RoundDefinition;
import com.interviewpilot.interview.UnifiedInterviewResumeService.UnifiedConfirmResumeRequest;
import com.interviewpilot.interview.managerial.ManagerialDtos.ResumeSummaryResponse;
import com.interviewpilot.security.SecurityUtils;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/interviews")
public class InterviewController {

    private final InterviewOrchestratorService orchestrator;
    private final UnifiedInterviewResumeService resumeService;

    public InterviewController(
            InterviewOrchestratorService orchestrator,
            UnifiedInterviewResumeService resumeService
    ) {
        this.orchestrator = orchestrator;
        this.resumeService = resumeService;
    }

    // -------------------------------------------------------------------------
    // 1. Unified Entry State & Resume Pipeline (College Student & Pro Parity)
    // -------------------------------------------------------------------------

    @GetMapping("/entry-state")
    public ResponseEntity<ApiResponse<Map<String, Object>>> entryState() {
        return ResponseEntity.ok(ApiResponse.ok(
                orchestrator.getUnifiedEntryState(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/rounds")
    public ResponseEntity<ApiResponse<List<RoundDefinition>>> listRounds() {
        return ResponseEntity.ok(ApiResponse.ok(
                orchestrator.listStandardizedRoundsForUser(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/resume")
    public ResponseEntity<ApiResponse<ResumeSummaryResponse>> getCurrentResume() {
        return ResponseEntity.ok(ApiResponse.ok(
                resumeService.getCurrentResume(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping(value = "/resume", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<ResumeSummaryResponse>> uploadResume(
            @RequestPart("file") MultipartFile file
    ) {
        ResumeSummaryResponse uploaded = resumeService.uploadAndAnalyzeResume(SecurityUtils.currentUserId(), file);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok(uploaded, CryptoAndJsonUtils.correlationId()));
    }

    @PutMapping("/resume/{resumeId}/confirm")
    public ResponseEntity<ApiResponse<ResumeSummaryResponse>> confirmResume(
            @PathVariable UUID resumeId,
            @RequestBody(required = false) UnifiedConfirmResumeRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                resumeService.confirmResumeProfile(SecurityUtils.currentUserId(), resumeId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @DeleteMapping("/resume/{resumeId}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> deleteResume(@PathVariable UUID resumeId) {
        resumeService.deleteResume(SecurityUtils.currentUserId(), resumeId);
        return ResponseEntity.ok(ApiResponse.ok(
                Map.of("deleted", true, "resumeId", resumeId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    // -------------------------------------------------------------------------
    // 2. Unified Session Lifecycle (Resume-Enforced, Round-Isolated)
    // -------------------------------------------------------------------------

    @PostMapping("/sessions")
    public ResponseEntity<ApiResponse<Map<String, Object>>> createUnifiedSession(
            @Valid @RequestBody CreateUnifiedSessionRequest req
    ) {
        Map<String, Object> created = orchestrator.createUnifiedSession(SecurityUtils.currentUserId(), req);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok(created, CryptoAndJsonUtils.correlationId()));
    }

    @PostMapping("/{interviewId}/start")
    public ResponseEntity<ApiResponse<Map<String, Object>>> startAfterPreCheck(
            @PathVariable UUID interviewId,
            @Valid @RequestBody PreCheckStartRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                orchestrator.startAfterPreCheck(SecurityUtils.currentUserId(), interviewId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/{interviewId}/pause")
    public ResponseEntity<ApiResponse<Map<String, Object>>> pause(@PathVariable UUID interviewId) {
        return ResponseEntity.ok(ApiResponse.ok(
                orchestrator.transitionSessionState(SecurityUtils.currentUserId(), interviewId, "PAUSED"),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/{interviewId}/resume")
    public ResponseEntity<ApiResponse<Map<String, Object>>> resume(@PathVariable UUID interviewId) {
        return ResponseEntity.ok(ApiResponse.ok(
                orchestrator.transitionSessionState(SecurityUtils.currentUserId(), interviewId, "IN_PROGRESS"),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/{interviewId}/abandon")
    public ResponseEntity<ApiResponse<Map<String, Object>>> abandon(@PathVariable UUID interviewId) {
        return ResponseEntity.ok(ApiResponse.ok(
                orchestrator.transitionSessionState(SecurityUtils.currentUserId(), interviewId, "CANCELLED"),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    // -------------------------------------------------------------------------
    // 3. Conversation Turns, Live Workspace Artifacts & Integrity Events
    // -------------------------------------------------------------------------

    @PostMapping
    public ResponseEntity<ApiResponse<Map<String, Object>>> create(
            @Valid @RequestBody CreateInterviewRequest req
    ) {
        Map<String, Object> created = orchestrator.createAndStartInterview(SecurityUtils.currentUserId(), req);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok(created, CryptoAndJsonUtils.correlationId()));
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> list() {
        return ResponseEntity.ok(ApiResponse.ok(
                orchestrator.listUserInterviews(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/{interviewId}")
    public ResponseEntity<ApiResponse<InterviewSessionOverview>> get(@PathVariable UUID interviewId) {
        return ResponseEntity.ok(ApiResponse.ok(
                orchestrator.getInterview(SecurityUtils.currentUserId(), interviewId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/{interviewId}/turns")
    public ResponseEntity<ApiResponse<InterviewTurnResponse>> submitTurn(
            @PathVariable UUID interviewId,
            @Valid @RequestBody SubmitTurnRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                orchestrator.submitTurn(SecurityUtils.currentUserId(), interviewId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/{interviewId}/workspace-artifact")
    public ResponseEntity<ApiResponse<Map<String, Object>>> saveWorkspaceArtifact(
            @PathVariable UUID interviewId,
            @Valid @RequestBody WorkspaceArtifactRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                orchestrator.saveWorkspaceArtifact(SecurityUtils.currentUserId(), interviewId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/{interviewId}/integrity-events")
    public ResponseEntity<ApiResponse<Map<String, Object>>> recordIntegrityEvent(
            @PathVariable UUID interviewId,
            @Valid @RequestBody IntegrityEventRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                orchestrator.recordIntegrityEvent(SecurityUtils.currentUserId(), interviewId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/{interviewId}/integrity-events")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> listIntegrityEvents(
            @PathVariable UUID interviewId
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                orchestrator.listIntegrityEvents(SecurityUtils.currentUserId(), interviewId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/turn")
    public ResponseEntity<Map<String, Object>> statelessTurn(@RequestBody Map<String, Object> payload) {
        SecurityUtils.currentUserId();
        return ResponseEntity.ok(orchestrator.generateStatelessBoundedTurn(payload));
    }

    @PostMapping("/{interviewId}/code-events")
    public ResponseEntity<ApiResponse<Map<String, Object>>> codeEvent(
            @PathVariable UUID interviewId,
            @Valid @RequestBody CodeEventRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                orchestrator.recordCodeEvent(SecurityUtils.currentUserId(), interviewId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/{interviewId}/complete")
    public ResponseEntity<ApiResponse<Map<String, Object>>> complete(
            @PathVariable UUID interviewId,
            @Valid @RequestBody(required = false) CompleteInterviewRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                orchestrator.completeInterview(SecurityUtils.currentUserId(), interviewId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/{interviewId}/report")
    public ResponseEntity<ApiResponse<Map<String, Object>>> report(@PathVariable UUID interviewId) {
        return ResponseEntity.ok(ApiResponse.ok(
                orchestrator.getReportByInterviewId(SecurityUtils.currentUserId(), interviewId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/reports/{reportId}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> reportById(@PathVariable UUID reportId) {
        return ResponseEntity.ok(ApiResponse.ok(
                orchestrator.getReportById(SecurityUtils.currentUserId(), reportId),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
