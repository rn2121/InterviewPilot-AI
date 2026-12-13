package com.interviewpilot.dsa;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.PageResponse;
import com.interviewpilot.dsa.DsaDtos.*;
import com.interviewpilot.security.SecurityUtils;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/dsa")
public class DsaController {

        private final DsaService dsaService;

        public DsaController(DsaService dsaService) {
                this.dsaService = dsaService;
        }

        @GetMapping("/topics")
        public ResponseEntity<ApiResponse<List<DsaTopicView>>> topics() {
                return ResponseEntity.ok(ApiResponse.ok(
                                dsaService.listTopics(SecurityUtils.currentUserId()),
                                CryptoAndJsonUtils.correlationId()));
        }

        @GetMapping("/problems")
        public ResponseEntity<ApiResponse<PageResponse<DsaProblemSummaryView>>> listProblems(
                        @RequestParam(required = false) String difficulty,
                        @RequestParam(required = false) String topic,
                        @RequestParam(required = false) String search,
                        @RequestParam(required = false) String status,
                        @RequestParam(required = false) Boolean bookmarked,
                        @RequestParam(defaultValue = "0") int page,
                        @RequestParam(defaultValue = "25") int size) {
                return ResponseEntity.ok(ApiResponse.ok(
                                dsaService.listProblems(SecurityUtils.currentUserId(), difficulty, topic, search,
                                                status, bookmarked, page, size),
                                CryptoAndJsonUtils.correlationId()));
        }

        @GetMapping("/problems/{problemId}")
        public ResponseEntity<ApiResponse<DsaProblemDetailView>> getProblem(
                        @PathVariable String problemId,
                        @RequestParam(defaultValue = "false") boolean revealEditorial) {
                return ResponseEntity.ok(ApiResponse.ok(
                                dsaService.getProblemDetail(SecurityUtils.currentUserId(), problemId, revealEditorial),
                                CryptoAndJsonUtils.correlationId()));
        }

        @PostMapping("/problems/{problemId}/run")
        public ResponseEntity<ApiResponse<CodeExecutionResponse>> runCode(
                        @PathVariable String problemId,
                        @Valid @RequestBody CodeExecutionRequest req) {
                return ResponseEntity.ok(ApiResponse.ok(
                                dsaService.runOrSubmit(SecurityUtils.currentUserId(), problemId, "RUN", req),
                                CryptoAndJsonUtils.correlationId()));
        }

        @PostMapping("/problems/{problemId}/submit")
        public ResponseEntity<ApiResponse<CodeExecutionResponse>> submitCode(
                        @PathVariable String problemId,
                        @Valid @RequestBody CodeExecutionRequest req) {
                return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                                dsaService.runOrSubmit(SecurityUtils.currentUserId(), problemId, "SUBMIT", req),
                                CryptoAndJsonUtils.correlationId()));
        }

        @GetMapping("/submissions")
        public ResponseEntity<ApiResponse<PageResponse<DsaSubmissionView>>> submissions(
                        @RequestParam(required = false) String problemId,
                        @RequestParam(defaultValue = "0") int page,
                        @RequestParam(defaultValue = "20") int size) {
                return ResponseEntity.ok(ApiResponse.ok(
                                dsaService.listSubmissions(SecurityUtils.currentUserId(), problemId, page, size),
                                CryptoAndJsonUtils.correlationId()));
        }

        @PostMapping("/problems/{problemId}/snapshots")
        public ResponseEntity<ApiResponse<CodeSnapshotView>> saveSnapshot(
                        @PathVariable String problemId,
                        @Valid @RequestBody SaveSnapshotRequest req) {
                return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                                dsaService.saveSnapshot(SecurityUtils.currentUserId(), problemId, req),
                                CryptoAndJsonUtils.correlationId()));
        }

        @GetMapping("/problems/{problemId}/snapshots")
        public ResponseEntity<ApiResponse<List<CodeSnapshotView>>> listSnapshots(@PathVariable String problemId) {
                return ResponseEntity.ok(ApiResponse.ok(
                                dsaService.listSnapshots(SecurityUtils.currentUserId(), problemId),
                                CryptoAndJsonUtils.correlationId()));
        }
}