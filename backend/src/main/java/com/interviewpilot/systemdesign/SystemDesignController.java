package com.interviewpilot.systemdesign;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.PageResponse;
import com.interviewpilot.security.SecurityUtils;
import com.interviewpilot.systemdesign.SystemDesignDtos.*;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/system-design")
public class SystemDesignController {

    private final SystemDesignService service;

    public SystemDesignController(SystemDesignService service) {
        this.service = service;
    }

    @GetMapping("/categories")
    public ResponseEntity<ApiResponse<List<CategoryView>>> categories() {
        return ResponseEntity.ok(ApiResponse.ok(service.listCategories(), CryptoAndJsonUtils.correlationId()));
    }

    @GetMapping("/topics")
    public ResponseEntity<ApiResponse<PageResponse<TopicSummaryView>>> listTopics(
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String difficulty,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "30") int size
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listTopics(SecurityUtils.currentUserId(), category, difficulty, page, size),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/topics/{topicId}")
    public ResponseEntity<ApiResponse<TopicDetailView>> getTopic(@PathVariable String topicId) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.getTopicDetail(SecurityUtils.currentUserId(), topicId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/problems")
    public ResponseEntity<ApiResponse<PageResponse<ProblemSummaryView>>> listProblems(
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String difficulty,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "30") int size
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listProblems(SecurityUtils.currentUserId(), category, difficulty, page, size),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/problems/{problemId}")
    public ResponseEntity<ApiResponse<ProblemDetailView>> getProblem(@PathVariable String problemId) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.getProblemDetail(SecurityUtils.currentUserId(), problemId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/items/{itemId}/progress")
    public ResponseEntity<ApiResponse<ProgressUpdateResponse>> updateProgress(
            @PathVariable String itemId,
            @Valid @RequestBody(required = false) ProgressUpdateRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.updateProgress(SecurityUtils.currentUserId(), itemId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/problems/{problemId}/submissions")
    public ResponseEntity<ApiResponse<PracticeSubmissionView>> submitDesign(
            @PathVariable String problemId,
            @Valid @RequestBody PracticeSubmissionRequest req
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                service.submitPracticeDesign(SecurityUtils.currentUserId(), problemId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/problems/{problemId}/submissions")
    public ResponseEntity<ApiResponse<List<PracticeSubmissionView>>> listSubmissions(@PathVariable String problemId) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listPracticeSubmissions(SecurityUtils.currentUserId(), problemId),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
