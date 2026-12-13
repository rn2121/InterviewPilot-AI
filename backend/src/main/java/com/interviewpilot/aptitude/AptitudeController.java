package com.interviewpilot.aptitude;

import com.interviewpilot.aptitude.AptitudeDtos.*;
import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.security.SecurityUtils;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/aptitude")
public class AptitudeController {

    private final AptitudeService service;

    public AptitudeController(AptitudeService service) {
        this.service = service;
    }

    @GetMapping("/categories")
    public ResponseEntity<ApiResponse<List<CategoryView>>> categories() {
        return ResponseEntity.ok(ApiResponse.ok(service.listCategories(), CryptoAndJsonUtils.correlationId()));
    }

    @GetMapping("/topics")
    public ResponseEntity<ApiResponse<List<TopicView>>> topics(@RequestParam(required = false) String categoryId) {
        return ResponseEntity.ok(ApiResponse.ok(service.listTopics(categoryId), CryptoAndJsonUtils.correlationId()));
    }

    @GetMapping("/tests")
    public ResponseEntity<ApiResponse<List<TestSummaryView>>> tests(
            @RequestParam(required = false) String categoryId,
            @RequestParam(required = false) String topicId,
            @RequestParam(required = false) String difficulty
    ) {
        UUID uid = SecurityUtils.currentUserId();
        return ResponseEntity.ok(ApiResponse.ok(
                service.listTests(uid, categoryId, topicId, difficulty),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/tests/{testId}")
    public ResponseEntity<ApiResponse<TestSummaryView>> testDetail(@PathVariable String testId) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.getTestSummary(SecurityUtils.currentUserId(), testId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/tests/{testId}/access")
    public ResponseEntity<ApiResponse<Map<String, Object>>> verifyTestAccess(@PathVariable String testId) {
        TestSummaryView summary = service.getTestSummary(SecurityUtils.currentUserId(), testId);
        return ResponseEntity.ok(ApiResponse.ok(Map.of(
                "testId", summary.id(),
                "isFree", summary.isFree(),
                "priceInr", summary.priceInr(),
                "unlocked", summary.unlocked(),
                "accessStatus", summary.accessStatus()
        ), CryptoAndJsonUtils.correlationId()));
    }

    @PostMapping("/tests/{testId}/attempts")
    public ResponseEntity<ApiResponse<AttemptSessionResponse>> beginAttempt(@PathVariable String testId) {
        AttemptSessionResponse session = service.startOrResumeAttempt(SecurityUtils.currentUserId(), testId);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok(session, CryptoAndJsonUtils.correlationId()));
    }

    @PutMapping("/attempts/{attemptId}/answers")
    public ResponseEntity<ApiResponse<Map<String, Object>>> saveAnswer(
            @PathVariable UUID attemptId,
            @Valid @RequestBody SaveAnswerRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.autosaveAnswer(SecurityUtils.currentUserId(), attemptId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/attempts/{attemptId}/submit")
    public ResponseEntity<ApiResponse<AttemptResultResponse>> submitAttempt(
            @PathVariable UUID attemptId,
            @RequestBody(required = false) SubmitAttemptRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.submitAttempt(SecurityUtils.currentUserId(), attemptId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/attempts/{attemptId}")
    public ResponseEntity<ApiResponse<AttemptResultResponse>> getResult(@PathVariable UUID attemptId) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.getAttemptResult(SecurityUtils.currentUserId(), attemptId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/attempts")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> history() {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listUserAttempts(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
