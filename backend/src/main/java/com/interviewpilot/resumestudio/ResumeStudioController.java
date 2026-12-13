package com.interviewpilot.resumestudio;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.resumestudio.ResumeExportService.ExportedDocument;
import com.interviewpilot.resumestudio.ResumeStudioDtos.*;
import com.interviewpilot.security.SecurityUtils;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/**
 * Authenticated REST API for InterviewPilot AI Resume Studio.
 * Every endpoint strictly enforces JWT authentication and per-user resource ownership.
 */
@RestController
@RequestMapping("/api/v1/resume-studio")
public class ResumeStudioController {

    private final ResumeStudioService studioService;
    private final ResumeTemplateService templateService;

    public ResumeStudioController(
            ResumeStudioService studioService,
            ResumeTemplateService templateService
    ) {
        this.studioService = studioService;
        this.templateService = templateService;
    }

    @GetMapping("/dashboard")
    public ResponseEntity<ApiResponse<ResumeStudioDashboardView>> dashboard() {
        return ResponseEntity.ok(ApiResponse.ok(
                studioService.getDashboard(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/templates")
    public ResponseEntity<ApiResponse<List<ResumeTemplateView>>> listTemplates(
            @RequestParam(required = false) String filter
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                templateService.listTemplates(SecurityUtils.currentUserId(), filter),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/resumes")
    public ResponseEntity<ApiResponse<List<ResumeSummaryCard>>> listResumes() {
        return ResponseEntity.ok(ApiResponse.ok(
                studioService.listResumes(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/resumes")
    public ResponseEntity<ApiResponse<ResumeDetailView>> createResume(
            @Valid @RequestBody CreateResumeRequest req
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                studioService.createResume(SecurityUtils.currentUserId(), req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping(value = "/resumes/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<ResumeUploadParseResponse>> uploadResume(
            @RequestPart("file") MultipartFile file,
            @RequestParam(required = false) String targetRole
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                studioService.uploadAndParseResume(SecurityUtils.currentUserId(), file, targetRole),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/resumes/compare")
    public ResponseEntity<ApiResponse<ResumeVersionComparisonView>> compareResumes(
            @RequestParam UUID leftId,
            @RequestParam UUID rightId
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                studioService.compareVersions(SecurityUtils.currentUserId(), leftId, rightId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/resumes/{resumeId}")
    public ResponseEntity<ApiResponse<ResumeDetailView>> getResume(@PathVariable UUID resumeId) {
        return ResponseEntity.ok(ApiResponse.ok(
                studioService.getResume(SecurityUtils.currentUserId(), resumeId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/resumes/{resumeId}")
    public ResponseEntity<ApiResponse<ResumeDetailView>> updateResume(
            @PathVariable UUID resumeId,
            @Valid @RequestBody UpdateResumeRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                studioService.updateResume(SecurityUtils.currentUserId(), resumeId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/resumes/{resumeId}/duplicate")
    public ResponseEntity<ApiResponse<ResumeDetailView>> duplicateResume(
            @PathVariable UUID resumeId,
            @RequestBody(required = false) DuplicateResumeRequest req
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                studioService.duplicateResume(SecurityUtils.currentUserId(), resumeId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @DeleteMapping("/resumes/{resumeId}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> deleteResume(@PathVariable UUID resumeId) {
        studioService.deleteResume(SecurityUtils.currentUserId(), resumeId);
        return ResponseEntity.ok(ApiResponse.ok(
                Map.of("deleted", true, "resumeId", resumeId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/resumes/{resumeId}/analyze")
    public ResponseEntity<ApiResponse<ResumeAnalysisView>> analyzeResume(@PathVariable UUID resumeId) {
        return ResponseEntity.ok(ApiResponse.ok(
                studioService.analyzeResume(SecurityUtils.currentUserId(), resumeId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/resumes/{resumeId}/analyses")
    public ResponseEntity<ApiResponse<List<ResumeAnalysisView>>> listAnalyses(@PathVariable UUID resumeId) {
        return ResponseEntity.ok(ApiResponse.ok(
                studioService.listAnalyses(SecurityUtils.currentUserId(), resumeId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PatchMapping("/resumes/{resumeId}/suggestions/{suggestionId}")
    public ResponseEntity<ApiResponse<SectionSuggestionView>> updateSuggestion(
            @PathVariable UUID resumeId,
            @PathVariable UUID suggestionId,
            @Valid @RequestBody UpdateSuggestionRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                studioService.updateSuggestion(SecurityUtils.currentUserId(), resumeId, suggestionId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/resumes/{resumeId}/jd-match")
    public ResponseEntity<ApiResponse<JdMatchView>> matchJobDescription(
            @PathVariable UUID resumeId,
            @Valid @RequestBody JdMatchRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                studioService.matchJobDescription(SecurityUtils.currentUserId(), resumeId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/resumes/{resumeId}/jd-matches")
    public ResponseEntity<ApiResponse<List<JdMatchView>>> listJdMatches(@PathVariable UUID resumeId) {
        return ResponseEntity.ok(ApiResponse.ok(
                studioService.listJdMatches(SecurityUtils.currentUserId(), resumeId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/resumes/{resumeId}/ai-rewrite")
    public ResponseEntity<ApiResponse<AiRewriteResponse>> aiRewrite(
            @PathVariable UUID resumeId,
            @Valid @RequestBody AiRewriteRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                studioService.aiRewriteSection(SecurityUtils.currentUserId(), resumeId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/resumes/{resumeId}/export/pdf")
    public ResponseEntity<byte[]> exportPdf(@PathVariable UUID resumeId) {
        ExportedDocument doc = studioService.exportResume(SecurityUtils.currentUserId(), resumeId, "PDF");
        return buildDownloadResponse(doc);
    }

    @GetMapping("/resumes/{resumeId}/export/docx")
    public ResponseEntity<byte[]> exportDocx(@PathVariable UUID resumeId) {
        ExportedDocument doc = studioService.exportResume(SecurityUtils.currentUserId(), resumeId, "DOCX");
        return buildDownloadResponse(doc);
    }

    private ResponseEntity<byte[]> buildDownloadResponse(ExportedDocument doc) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType(doc.contentType()));
        headers.setContentDisposition(ContentDisposition.attachment().filename(doc.filename()).build());
        headers.setCacheControl("no-store, private");
        headers.add("X-Resume-Text-Verified", String.valueOf(doc.textVerified()));
        return new ResponseEntity<>(doc.bytes(), headers, HttpStatus.OK);
    }
}
