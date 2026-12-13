package com.interviewpilot.lld;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.PageResponse;
import com.interviewpilot.lld.LldDtos.*;
import com.interviewpilot.security.SecurityUtils;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/lld")
public class LldController {

    private final LldService service;

    public LldController(LldService service) {
        this.service = service;
    }

    @GetMapping("/overview")
    public ResponseEntity<ApiResponse<LldOverviewView>> overview() {
        return ResponseEntity.ok(ApiResponse.ok(
                service.getOverview(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/curriculum")
    public ResponseEntity<ApiResponse<List<LldTopicWithConceptsView>>> curriculum() {
        return ResponseEntity.ok(ApiResponse.ok(
                service.getCurriculum(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/concepts/{conceptId}")
    public ResponseEntity<ApiResponse<LldConceptDetailView>> conceptDetail(@PathVariable String conceptId) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.getConceptDetail(SecurityUtils.currentUserId(), conceptId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/concepts/{conceptId}/progress")
    public ResponseEntity<ApiResponse<ConceptProgressResponse>> saveConceptProgress(
            @PathVariable String conceptId,
            @Valid @RequestBody(required = false) ConceptProgressRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.saveConceptProgress(SecurityUtils.currentUserId(), conceptId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/interview-questions")
    public ResponseEntity<ApiResponse<InterviewQuestionCatalogResponse>> interviewQuestions(
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String difficulty,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) Boolean bookmarked,
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listInterviewQuestions(
                        SecurityUtils.currentUserId(), category, difficulty, status, bookmarked, search, page, size),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/interview-questions/{questionId}")
    public ResponseEntity<ApiResponse<InterviewQuestionDetailView>> interviewQuestionDetail(
            @PathVariable String questionId
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.getInterviewQuestionDetail(SecurityUtils.currentUserId(), questionId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/interview-questions/{questionId}/progress")
    public ResponseEntity<ApiResponse<QuestionProgressResponse>> saveQuestionProgress(
            @PathVariable String questionId,
            @Valid @RequestBody(required = false) QuestionProgressRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.saveQuestionProgress(SecurityUtils.currentUserId(), questionId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/design-examples")
    public ResponseEntity<ApiResponse<List<DesignExampleSummaryView>>> designExamples() {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listDesignExamples(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/design-examples/{exampleId}")
    public ResponseEntity<ApiResponse<DesignExampleDetailView>> designExampleDetail(
            @PathVariable String exampleId
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.getDesignExampleDetail(SecurityUtils.currentUserId(), exampleId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/design-examples/{exampleId}/progress")
    public ResponseEntity<ApiResponse<ExampleProgressResponse>> saveExampleProgress(
            @PathVariable String exampleId,
            @Valid @RequestBody(required = false) ExampleProgressRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.saveExampleProgress(SecurityUtils.currentUserId(), exampleId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/practice/exercises")
    public ResponseEntity<ApiResponse<PageResponse<PracticeExerciseView>>> practiceExercises(
            @RequestParam(required = false) String type,
            @RequestParam(required = false) String topic,
            @RequestParam(required = false) String difficulty,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listPracticeExercises(SecurityUtils.currentUserId(), type, topic, difficulty, page, size),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/practice/exercises/{exerciseId}/submit")
    public ResponseEntity<ApiResponse<PracticeSubmitResponse>> submitPractice(
            @PathVariable String exerciseId,
            @Valid @RequestBody PracticeSubmitRequest req
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                service.submitPractice(SecurityUtils.currentUserId(), exerciseId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/practice/history")
    public ResponseEntity<ApiResponse<List<PracticeAttemptHistoryItem>>> practiceHistory() {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listPracticeHistory(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/bookmarks/toggle")
    public ResponseEntity<ApiResponse<LldBookmarkView>> toggleBookmark(
            @Valid @RequestBody LldBookmarkToggleRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.toggleBookmark(SecurityUtils.currentUserId(), req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/bookmarks")
    public ResponseEntity<ApiResponse<List<LldBookmarkView>>> bookmarks() {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listBookmarks(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
