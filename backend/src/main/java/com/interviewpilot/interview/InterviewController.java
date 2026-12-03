package com.interviewpilot.interview;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.interview.InterviewOrchestratorService.*;
import com.interviewpilot.security.SecurityUtils;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/interviews")
public class InterviewController {

    private final InterviewOrchestratorService orchestrator;

    public InterviewController(InterviewOrchestratorService orchestrator) {
        this.orchestrator = orchestrator;
    }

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

    /**
     * Stateless bounded-context turn endpoint used by the frontend `BackendLLMInterviewerService` adapter.
     */
    @PostMapping("/turn")
    public ResponseEntity<Map<String, Object>> statelessTurn(@RequestBody Map<String, Object> payload) {
        SecurityUtils.currentUserId(); // Require authenticated principal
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
}
