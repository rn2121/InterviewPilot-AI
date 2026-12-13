package com.interviewpilot.admin;

import com.interviewpilot.admin.AdminDtos.*;
import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.PageResponse;
import com.interviewpilot.security.SecurityUtils;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping({"/api/v1/admin", "/api/admin"})
public class AdminController {

        private final AdminService adminService;

        public AdminController(AdminService adminService) {
                this.adminService = adminService;
        }

        @GetMapping("/users")
        @PreAuthorize("hasAuthority('USER_READ')")
        public ResponseEntity<ApiResponse<PageResponse<AdminUserView>>> listUsers(
                        @RequestParam(defaultValue = "0") int page,
                        @RequestParam(defaultValue = "25") int size) {
                return ResponseEntity.ok(
                                ApiResponse.ok(adminService.listUsers(page, size), CryptoAndJsonUtils.correlationId()));
        }

        @PatchMapping("/users/{userId}/status")
        @PreAuthorize("hasAuthority('USER_SUSPEND')")
        public ResponseEntity<ApiResponse<AdminUserView>> updateStatus(
                        @PathVariable UUID userId,
                        @Valid @RequestBody UpdateUserStatusRequest req,
                        HttpServletRequest httpReq) {
                return ResponseEntity.ok(ApiResponse.ok(
                                adminService.updateUserStatus(SecurityUtils.currentUserId(), userId, req.status(),
                                                httpReq.getRemoteAddr()),
                                CryptoAndJsonUtils.correlationId()));
        }

        @PutMapping("/users/{userId}/roles")
        @PreAuthorize("hasAuthority('ADMIN_MANAGE')")
        public ResponseEntity<ApiResponse<AdminUserView>> updateRoles(
                        @PathVariable UUID userId,
                        @Valid @RequestBody UpdateUserRolesRequest req,
                        HttpServletRequest httpReq) {
                return ResponseEntity.ok(ApiResponse.ok(
                                adminService.updateUserRoles(SecurityUtils.currentUserId(), userId, req.roles(),
                                                httpReq.getRemoteAddr()),
                                CryptoAndJsonUtils.correlationId()));
        }

        @PostMapping("/plans")
        @PreAuthorize("hasAuthority('PAYMENT_MANAGE')")
        public ResponseEntity<ApiResponse<Map<String, Object>>> upsertPlan(
                        @Valid @RequestBody UpsertPlanRequest req,
                        HttpServletRequest httpReq) {
                return ResponseEntity.ok(ApiResponse.ok(
                                adminService.upsertPlan(SecurityUtils.currentUserId(), req, httpReq.getRemoteAddr()),
                                CryptoAndJsonUtils.correlationId()));
        }

        @PostMapping("/coupons")
        @PreAuthorize("hasAuthority('COUPON_MANAGE')")
        public ResponseEntity<ApiResponse<Map<String, Object>>> upsertCoupon(
                        @Valid @RequestBody UpsertCouponRequest req,
                        HttpServletRequest httpReq) {
                return ResponseEntity.ok(ApiResponse.ok(
                                adminService.upsertCoupon(SecurityUtils.currentUserId(), req, httpReq.getRemoteAddr()),
                                CryptoAndJsonUtils.correlationId()));
        }

        @PostMapping("/content/aptitude/questions")
        @PreAuthorize("hasAnyRole('ADMIN', 'CONTENT_MANAGER')")
        public ResponseEntity<ApiResponse<Map<String, Object>>> createAptitudeQuestion(
                        @Valid @RequestBody CreateAptitudeQuestionRequest req,
                        HttpServletRequest httpReq) {
                return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                                adminService.createAptitudeQuestion(SecurityUtils.currentUserId(), req,
                                                httpReq.getRemoteAddr()),
                                CryptoAndJsonUtils.correlationId()));
        }

        @PostMapping("/content/subjects/topics")
        @PreAuthorize("hasAnyRole('ADMIN', 'CONTENT_MANAGER')")
        public ResponseEntity<ApiResponse<Map<String, Object>>> createSubjectTopic(
                        @Valid @RequestBody CreateSubjectTopicRequest req,
                        HttpServletRequest httpReq) {
                return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                                adminService.createSubjectTopic(SecurityUtils.currentUserId(), req,
                                                httpReq.getRemoteAddr()),
                                CryptoAndJsonUtils.correlationId()));
        }

        @PostMapping("/content/dsa/problems")
        @PreAuthorize("hasAnyRole('ADMIN', 'CONTENT_MANAGER')")
        public ResponseEntity<ApiResponse<Map<String, Object>>> createDsaProblem(
                        @Valid @RequestBody CreateDsaProblemRequest req,
                        HttpServletRequest httpReq) {
                return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                                adminService.createDsaProblem(SecurityUtils.currentUserId(), req,
                                                httpReq.getRemoteAddr()),
                                CryptoAndJsonUtils.correlationId()));
        }

        @PostMapping("/content/system-design/topics")
        @PreAuthorize("hasAnyRole('ADMIN', 'CONTENT_MANAGER')")
        public ResponseEntity<ApiResponse<Map<String, Object>>> createSystemDesignTopic(
                        @Valid @RequestBody CreateSystemDesignTopicRequest req,
                        HttpServletRequest httpReq) {
                return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                                adminService.createSystemDesignTopic(SecurityUtils.currentUserId(), req,
                                                httpReq.getRemoteAddr()),
                                CryptoAndJsonUtils.correlationId()));
        }

        @PostMapping("/content/system-design/problems")
        @PreAuthorize("hasAnyRole('ADMIN', 'CONTENT_MANAGER')")
        public ResponseEntity<ApiResponse<Map<String, Object>>> createSystemDesignProblem(
                        @Valid @RequestBody CreateSystemDesignProblemRequest req,
                        HttpServletRequest httpReq) {
                return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                                adminService.createSystemDesignProblem(SecurityUtils.currentUserId(), req,
                                                httpReq.getRemoteAddr()),
                                CryptoAndJsonUtils.correlationId()));
        }

        @PostMapping("/content/learning/lessons")
        @PreAuthorize("hasAnyRole('ADMIN', 'CONTENT_MANAGER')")
        public ResponseEntity<ApiResponse<Map<String, Object>>> createLearningLesson(
                        @Valid @RequestBody CreateLearningLessonRequest req,
                        HttpServletRequest httpReq) {
                return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                                adminService.createLearningLesson(SecurityUtils.currentUserId(), req,
                                                httpReq.getRemoteAddr()),
                                CryptoAndJsonUtils.correlationId()));
        }

        @PostMapping("/content/import")
        @PreAuthorize("hasAnyRole('ADMIN', 'CONTENT_MANAGER')")
        public ResponseEntity<ApiResponse<Map<String, Object>>> bulkImport(
                        @Valid @RequestBody BulkImportRequest req,
                        HttpServletRequest httpReq) {
                return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                                adminService.recordBulkImportJob(SecurityUtils.currentUserId(), req,
                                                httpReq.getRemoteAddr()),
                                CryptoAndJsonUtils.correlationId()));
        }

        @PostMapping(value = "/content/import/file", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
        @PreAuthorize("hasAnyRole('ADMIN', 'CONTENT_MANAGER')")
        public ResponseEntity<ApiResponse<Map<String, Object>>> bulkImportFile(
                        @RequestParam("domain") String domain,
                        @RequestPart("file") MultipartFile file,
                        HttpServletRequest httpReq) {
                return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                                adminService.processBulkImportFile(SecurityUtils.currentUserId(), domain, file,
                                                httpReq.getRemoteAddr()),
                                CryptoAndJsonUtils.correlationId()));
        }

        @GetMapping("/content/imports")
        @PreAuthorize("hasAnyRole('ADMIN', 'CONTENT_MANAGER')")
        public ResponseEntity<ApiResponse<List<Map<String, Object>>>> listImportJobs(
                        @RequestParam(defaultValue = "25") int limit) {
                return ResponseEntity.ok(ApiResponse.ok(
                                adminService.listImportJobs(limit),
                                CryptoAndJsonUtils.correlationId()));
        }

        @GetMapping("/payments")
        @PreAuthorize("hasAuthority('PAYMENT_READ')")
        public ResponseEntity<ApiResponse<List<Map<String, Object>>>> payments(
                        @RequestParam(defaultValue = "50") int limit) {
                return ResponseEntity.ok(ApiResponse.ok(adminService.listRecentPayments(limit),
                                CryptoAndJsonUtils.correlationId()));
        }

        @GetMapping("/subscriptions")
        @PreAuthorize("hasAuthority('PAYMENT_READ')")
        public ResponseEntity<ApiResponse<List<Map<String, Object>>>> subscriptions(
                        @RequestParam(defaultValue = "50") int limit) {
                return ResponseEntity.ok(ApiResponse.ok(adminService.listSubscriptions(limit),
                                CryptoAndJsonUtils.correlationId()));
        }

        @GetMapping("/analytics/overview")
        @PreAuthorize("hasAuthority('REPORT_READ')")
        public ResponseEntity<ApiResponse<Map<String, Object>>> analytics() {
                return ResponseEntity.ok(ApiResponse.ok(adminService.platformAnalyticsOverview(),
                                CryptoAndJsonUtils.correlationId()));
        }

        @GetMapping("/audit-logs")
        @PreAuthorize("hasAuthority('AUDIT_READ')")
        public ResponseEntity<ApiResponse<List<AuditLogView>>> auditLogs(
                        @RequestParam(defaultValue = "50") int limit) {
                return ResponseEntity.ok(
                                ApiResponse.ok(adminService.listAuditLogs(limit), CryptoAndJsonUtils.correlationId()));
        }
}
