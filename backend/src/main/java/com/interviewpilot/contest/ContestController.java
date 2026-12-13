package com.interviewpilot.contest;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.contest.ContestDtos.*;
import com.interviewpilot.dsa.DsaDtos.CodeExecutionResponse;
import com.interviewpilot.security.SecurityUtils;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
public class ContestController {

    private final ContestService contestService;
    private final ContestNotificationService contestNotificationService;

    public ContestController(
            ContestService contestService,
            ContestNotificationService contestNotificationService
    ) {
        this.contestService = contestService;
        this.contestNotificationService = contestNotificationService;
    }

    // --- User Endpoints ---

    @GetMapping("/api/v1/contests")
    public ResponseEntity<ApiResponse<List<ContestSummaryView>>> listContests() {
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.listContests(SecurityUtils.currentUserId(), false),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/api/v1/contests/schedule")
    public ResponseEntity<ApiResponse<RecurringScheduleOverview>> recurringSchedule() {
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.getRecurringScheduleOverview(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/api/v1/contests/notification-preferences")
    public ResponseEntity<ApiResponse<ContestNotificationPrefsView>> getNotificationPreferences() {
        return ResponseEntity.ok(ApiResponse.ok(
                contestNotificationService.getPreferences(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/api/v1/contests/notification-preferences")
    public ResponseEntity<ApiResponse<ContestNotificationPrefsView>> updateNotificationPreferences(
            @RequestBody UpdateContestNotificationPrefsRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                contestNotificationService.updatePreferences(SecurityUtils.currentUserId(), req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/api/v1/contests/{contestId}")
    public ResponseEntity<ApiResponse<ContestDetailView>> getContest(@PathVariable String contestId) {
        boolean isAdmin = SecurityUtils.isAdmin();
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.getContestDetail(SecurityUtils.currentUserId(), contestId, isAdmin),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/api/v1/contests/{contestId}/register")
    public ResponseEntity<ApiResponse<ContestRegistrationView>> register(@PathVariable String contestId) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                contestService.register(SecurityUtils.currentUserId(), contestId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/api/v1/contests/{contestId}/problems/{problemOrder}/run")
    public ResponseEntity<ApiResponse<CodeExecutionResponse>> runProblem(
            @PathVariable String contestId,
            @PathVariable int problemOrder,
            @Valid @RequestBody ContestSubmitRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.runContestProblem(SecurityUtils.currentUserId(), contestId, problemOrder, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/api/v1/contests/{contestId}/problems/{problemOrder}/submit")
    public ResponseEntity<ApiResponse<ContestSubmissionView>> submitProblem(
            @PathVariable String contestId,
            @PathVariable int problemOrder,
            @Valid @RequestBody ContestSubmitRequest req
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                contestService.submitContestProblem(SecurityUtils.currentUserId(), contestId, problemOrder, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/api/v1/contests/{contestId}/integrity-events")
    public ResponseEntity<ApiResponse<ContestIntegrityEventView>> recordIntegrityEvent(
            @PathVariable String contestId,
            @Valid @RequestBody ContestIntegrityEventRequest req
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                contestService.recordIntegrityEvent(SecurityUtils.currentUserId(), contestId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/api/v1/contests/{contestId}/integrity-events")
    public ResponseEntity<ApiResponse<List<ContestIntegrityEventView>>> listIntegrityEvents(
            @PathVariable String contestId
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.listIntegrityEvents(SecurityUtils.currentUserId(), contestId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/api/v1/contests/{contestId}/drafts")
    public ResponseEntity<ApiResponse<List<ContestDraftView>>> listDrafts(@PathVariable String contestId) {
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.listDrafts(SecurityUtils.currentUserId(), contestId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/api/v1/contests/{contestId}/drafts")
    public ResponseEntity<ApiResponse<ContestDraftView>> saveDraft(
            @PathVariable String contestId,
            @Valid @RequestBody ContestDraftRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.saveDraft(SecurityUtils.currentUserId(), contestId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/api/v1/contests/{contestId}/leaderboard")
    public ResponseEntity<ApiResponse<List<LeaderboardEntryView>>> leaderboard(@PathVariable String contestId) {
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.getLeaderboard(SecurityUtils.currentUserId(), contestId, SecurityUtils.isAdmin()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/api/v1/contests/{contestId}/my-submissions")
    public ResponseEntity<ApiResponse<List<ContestSubmissionView>>> mySubmissions(@PathVariable String contestId) {
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.mySubmissions(SecurityUtils.currentUserId(), contestId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/api/v1/contests/{contestId}/summary")
    public ResponseEntity<ApiResponse<ContestPostSummaryView>> contestSummary(@PathVariable String contestId) {
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.getContestSummary(SecurityUtils.currentUserId(), contestId, SecurityUtils.isAdmin()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/api/v1/contests/my-history")
    public ResponseEntity<ApiResponse<List<UserContestHistoryView>>> myHistory() {
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.myContestHistory(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    // --- Admin RBAC Endpoints ---

    @GetMapping("/api/v1/admin/contests")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<List<ContestSummaryView>>> adminListContests() {
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.listContests(SecurityUtils.currentUserId(), true),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/api/v1/admin/contests")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<ContestDetailView>> createContest(
            @Valid @RequestBody AdminContestRequest req,
            HttpServletRequest httpReq
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                contestService.createContest(SecurityUtils.currentUserId(), req, httpReq.getRemoteAddr()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/api/v1/admin/contests/{contestId}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<ContestDetailView>> updateContest(
            @PathVariable String contestId,
            @Valid @RequestBody AdminContestRequest req,
            HttpServletRequest httpReq
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.updateContest(SecurityUtils.currentUserId(), contestId, req, httpReq.getRemoteAddr()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/api/v1/admin/contests/{contestId}/problems")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<ContestDetailView>> replaceProblems(
            @PathVariable String contestId,
            @Valid @RequestBody AdminReplaceProblemsRequest req,
            HttpServletRequest httpReq
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.adminReplaceProblems(SecurityUtils.currentUserId(), contestId, req.problemIds(), httpReq.getRemoteAddr()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/api/v1/admin/contests/{contestId}/violation-policy")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<ContestSummaryView>> updateViolationPolicy(
            @PathVariable String contestId,
            @RequestBody ViolationPolicyConfig policy,
            HttpServletRequest httpReq
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.adminUpdateViolationPolicy(SecurityUtils.currentUserId(), contestId, policy, httpReq.getRemoteAddr()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/api/v1/admin/contests/sync-recurring")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<AdminSyncRecurringResponse>> syncRecurring(HttpServletRequest httpReq) {
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.adminSyncRecurring(SecurityUtils.currentUserId(), httpReq.getRemoteAddr()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PatchMapping("/api/v1/admin/contests/{contestId}/publish")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<ContestSummaryView>> togglePublish(
            @PathVariable String contestId,
            @RequestParam boolean published,
            HttpServletRequest httpReq
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.setPublished(SecurityUtils.currentUserId(), contestId, published, httpReq.getRemoteAddr()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/api/v1/admin/contests/{contestId}/participants")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> participants(@PathVariable String contestId) {
        return ResponseEntity.ok(ApiResponse.ok(
                contestService.listParticipants(contestId),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
