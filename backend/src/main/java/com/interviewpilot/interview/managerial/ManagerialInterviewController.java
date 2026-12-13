package com.interviewpilot.interview.managerial;

import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.interview.managerial.ManagerialDtos.ConfirmResumeRequest;
import com.interviewpilot.interview.managerial.ManagerialDtos.EligibilityResponse;
import com.interviewpilot.interview.managerial.ManagerialDtos.ManagerialReportListItem;
import com.interviewpilot.interview.managerial.ManagerialDtos.ManagerialReportResponse;
import com.interviewpilot.interview.managerial.ManagerialDtos.ManagerialSessionResponse;
import com.interviewpilot.interview.managerial.ManagerialDtos.ManagerialTurnResponse;
import com.interviewpilot.interview.managerial.ManagerialDtos.ResumeSummaryResponse;
import com.interviewpilot.interview.managerial.ManagerialDtos.StartManagerialSessionRequest;
import com.interviewpilot.interview.managerial.ManagerialDtos.SubmitManagerialTurnRequest;
import com.interviewpilot.security.SecurityUtils;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/interviews/managerial")
public class ManagerialInterviewController {

    private final ManagerialInterviewService managerialService;

    public ManagerialInterviewController(ManagerialInterviewService managerialService) {
        this.managerialService = managerialService;
    }

    @GetMapping("/eligibility")
    public ResponseEntity<ApiResponse<EligibilityResponse>> eligibility() {
        return ResponseEntity.ok(ApiResponse.ok(
                managerialService.getEligibility(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping(value = "/resumes", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<ResumeSummaryResponse>> uploadResume(
            @RequestParam("file") MultipartFile file
    ) {
        ResumeSummaryResponse uploaded = managerialService.uploadAndAnalyzeResume(SecurityUtils.currentUserId(), file);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok(uploaded, CryptoAndJsonUtils.correlationId()));
    }

    @GetMapping("/resumes/current")
    public ResponseEntity<ApiResponse<ResumeSummaryResponse>> currentResume() {
        return ResponseEntity.ok(ApiResponse.ok(
                managerialService.getCurrentResume(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/resumes/{resumeId}/confirm")
    public ResponseEntity<ApiResponse<ResumeSummaryResponse>> confirmResume(
            @PathVariable UUID resumeId,
            @Valid @RequestBody ConfirmResumeRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                managerialService.confirmResumeProfile(SecurityUtils.currentUserId(), resumeId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @DeleteMapping("/resumes/{resumeId}")
    public ResponseEntity<ApiResponse<Map<String, Object>>> deleteResume(@PathVariable UUID resumeId) {
        return ResponseEntity.ok(ApiResponse.ok(
                managerialService.deleteResume(SecurityUtils.currentUserId(), resumeId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/sessions")
    public ResponseEntity<ApiResponse<ManagerialSessionResponse>> startSession(
            @Valid @RequestBody StartManagerialSessionRequest req
    ) {
        ManagerialSessionResponse created = managerialService.startSession(SecurityUtils.currentUserId(), req);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok(created, CryptoAndJsonUtils.correlationId()));
    }

    @GetMapping("/sessions/{interviewId}")
    public ResponseEntity<ApiResponse<ManagerialSessionResponse>> getSession(@PathVariable UUID interviewId) {
        return ResponseEntity.ok(ApiResponse.ok(
                managerialService.getSession(SecurityUtils.currentUserId(), interviewId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/sessions/{interviewId}/turns")
    public ResponseEntity<ApiResponse<ManagerialTurnResponse>> submitTurn(
            @PathVariable UUID interviewId,
            @Valid @RequestBody SubmitManagerialTurnRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                managerialService.submitTurn(SecurityUtils.currentUserId(), interviewId, req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/sessions/{interviewId}/complete")
    public ResponseEntity<ApiResponse<ManagerialReportResponse>> completeSession(@PathVariable UUID interviewId) {
        return ResponseEntity.ok(ApiResponse.ok(
                managerialService.completeSession(SecurityUtils.currentUserId(), interviewId),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/reports")
    public ResponseEntity<ApiResponse<List<ManagerialReportListItem>>> listReports() {
        return ResponseEntity.ok(ApiResponse.ok(
                managerialService.listReports(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/reports/{reportId}")
    public ResponseEntity<ApiResponse<ManagerialReportResponse>> getReport(@PathVariable UUID reportId) {
        return ResponseEntity.ok(ApiResponse.ok(
                managerialService.getReport(SecurityUtils.currentUserId(), reportId),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
