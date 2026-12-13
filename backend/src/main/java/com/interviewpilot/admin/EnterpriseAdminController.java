package com.interviewpilot.admin;

import com.interviewpilot.admin.EnterpriseAdminDtos.*;
import com.interviewpilot.admin.FounderAnalyticsService.*;
import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.PageResponse;
import com.interviewpilot.security.SecurityUtils;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

/**
 * Permission-enforced Enterprise Admin REST API.
 * Mapped to both `/api/v1/admin` and `/api/admin` for full API convention coverage.
 * Every endpoint independently verifies granular Spring Security authorities (`@PreAuthorize`).
 */
@RestController
@RequestMapping({"/api/v1/admin", "/api/admin"})
public class EnterpriseAdminController {

    private final EnterpriseAdminService service;
    private final FounderAnalyticsService founderAnalytics;

    public EnterpriseAdminController(
            EnterpriseAdminService service,
            FounderAnalyticsService founderAnalytics
    ) {
        this.service = service;
        this.founderAnalytics = founderAnalytics;
    }

    // --- 1. Dashboard & Analytics ---

    @GetMapping("/dashboard")
    @PreAuthorize("hasAuthority('REPORT_READ')")
    public ResponseEntity<ApiResponse<AdminDashboardResponse>> dashboard(
            @RequestParam(defaultValue = "30d") String range,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.getDashboard(range, from, to), CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/dashboard/overview")
    @PreAuthorize("hasAuthority('REPORT_READ')")
    public ResponseEntity<ApiResponse<FounderOverviewResponse>> founderOverview(
            @RequestParam(defaultValue = "30d") String range,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                founderAnalytics.getOverview(range, from, to), CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/dashboard/user-growth")
    @PreAuthorize("hasAuthority('REPORT_READ')")
    public ResponseEntity<ApiResponse<UserGrowthResponse>> founderUserGrowth(
            @RequestParam(defaultValue = "30d") String range,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                founderAnalytics.getUserGrowth(range, from, to), CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/dashboard/revenue")
    @PreAuthorize("hasAuthority('PAYMENT_READ')")
    public ResponseEntity<ApiResponse<RevenueAnalyticsResponse>> founderRevenue(
            @RequestParam(defaultValue = "30d") String range,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                founderAnalytics.getRevenueAnalytics(range, from, to), CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/dashboard/engagement")
    @PreAuthorize("hasAuthority('REPORT_READ')")
    public ResponseEntity<ApiResponse<ProductEngagementResponse>> founderEngagement(
            @RequestParam(defaultValue = "30d") String range,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                founderAnalytics.getProductEngagement(range, from, to), CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/dashboard/payment-summary")
    @PreAuthorize("hasAuthority('PAYMENT_READ')")
    public ResponseEntity<ApiResponse<PaymentSummaryResponse>> founderPaymentSummary(
            @RequestParam(defaultValue = "50") int limit
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                founderAnalytics.getPaymentSummary(limit), CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping({"/dashboard/system-health", "/system-health"})
    @PreAuthorize("hasAnyAuthority('SETTINGS_MANAGE', 'AUDIT_READ')")
    public ResponseEntity<ApiResponse<SystemHealthResponse>> founderSystemHealth() {
        return ResponseEntity.ok(ApiResponse.ok(
                founderAnalytics.getSystemHealth(), CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/users/export.csv")
    @PreAuthorize("hasAuthority('USER_READ') and hasAuthority('REPORT_READ')")
    public ResponseEntity<byte[]> exportUsersCsv() {
        String csv = founderAnalytics.exportUsersCsv();
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("text/csv"));
        headers.setContentDisposition(ContentDisposition.attachment().filename("interviewpilot-users.csv").build());
        return new ResponseEntity<>(csv.getBytes(StandardCharsets.UTF_8), headers, HttpStatus.OK);
    }

    @GetMapping("/analytics/reports")
    @PreAuthorize("hasAuthority('REPORT_READ')")
    public ResponseEntity<ApiResponse<AdminAnalyticsReportView>> analyticsReport(
            @RequestParam(defaultValue = "30d") String range,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.getAnalyticsReport(range, from, to), CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/analytics/export.csv")
    @PreAuthorize("hasAuthority('REPORT_READ')")
    public ResponseEntity<byte[]> exportAnalyticsCsv(
            @RequestParam(defaultValue = "30d") String range,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to
    ) {
        String csv = service.exportAnalyticsCsv(range, from, to);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("text/csv"));
        headers.setContentDisposition(ContentDisposition.attachment().filename("interviewpilot-analytics.csv").build());
        return new ResponseEntity<>(csv.getBytes(StandardCharsets.UTF_8), headers, HttpStatus.OK);
    }

    // --- 2. User Management & Staff Provisioning ---

    @GetMapping("/users/search")
    @PreAuthorize("hasAuthority('USER_READ')")
    public ResponseEntity<ApiResponse<PageResponse<AdminUserRow>>> searchUsers(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String role,
            @RequestParam(required = false) String userType,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String subscription,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.searchUsers(q, role, userType, status, subscription, page, size),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/users/{userId}")
    @PreAuthorize("hasAuthority('USER_READ')")
    public ResponseEntity<ApiResponse<AdminUserDetailView>> getUserDetail(@PathVariable UUID userId) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.getUserDetail(userId), CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/users/staff")
    @PreAuthorize("hasAuthority('ADMIN_MANAGE')")
    public ResponseEntity<ApiResponse<AdminUserRow>> createStaffAccount(
            @Valid @RequestBody CreateStaffUserRequest req,
            HttpServletRequest httpReq
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                service.createStaffAccount(SecurityUtils.currentUserId(), req, httpReq.getRemoteAddr()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/users/{userId}/delete-workflow")
    @PreAuthorize("hasAuthority('USER_DELETE')")
    public ResponseEntity<ApiResponse<Map<String, Object>>> deleteUserWorkflow(
            @PathVariable UUID userId,
            @Valid @RequestBody DeleteUserWorkflowRequest req,
            HttpServletRequest httpReq
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.executeAuthorizedDeletionWorkflow(SecurityUtils.currentUserId(), userId, req, httpReq.getRemoteAddr()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    // --- 3. Roles & Permissions ---

    @GetMapping("/roles")
    @PreAuthorize("hasAuthority('ADMIN_MANAGE')")
    public ResponseEntity<ApiResponse<List<RoleWithPermissionsView>>> listRoles() {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listRolesWithPermissions(), CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/permissions")
    @PreAuthorize("hasAuthority('ADMIN_MANAGE')")
    public ResponseEntity<ApiResponse<List<PermissionView>>> listPermissions() {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listPermissions(), CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/roles/{roleId}/permissions")
    @PreAuthorize("hasAuthority('ADMIN_MANAGE')")
    public ResponseEntity<ApiResponse<RoleWithPermissionsView>> updateRolePermissions(
            @PathVariable UUID roleId,
            @Valid @RequestBody UpdateRolePermissionsRequest req,
            HttpServletRequest httpReq
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.updateRolePermissions(SecurityUtils.currentUserId(), roleId, req.permissionIds(), httpReq.getRemoteAddr()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    // --- 4. Content Management ---

    @GetMapping("/content/summary")
    @PreAuthorize("hasAuthority('CONTENT_UPDATE')")
    public ResponseEntity<ApiResponse<Map<String, Object>>> contentSummary() {
        return ResponseEntity.ok(ApiResponse.ok(
                service.getContentOverview(), CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/content/{domain}")
    @PreAuthorize("hasAuthority('CONTENT_UPDATE')")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> listContent(@PathVariable String domain) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listContentByDomain(domain), CryptoAndJsonUtils.correlationId()
        ));
    }

    @PatchMapping("/content/{domain}/{itemId}/status")
    @PreAuthorize("hasAuthority('CONTENT_PUBLISH')")
    public ResponseEntity<ApiResponse<Map<String, Object>>> updateContentStatus(
            @PathVariable String domain,
            @PathVariable String itemId,
            @Valid @RequestBody UpdateContentStatusRequest req,
            HttpServletRequest httpReq
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.updateContentStatus(SecurityUtils.currentUserId(), domain, itemId, req.status(), httpReq.getRemoteAddr()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PatchMapping("/content/resume-templates/{templateId}")
    @PreAuthorize("hasAuthority('CONTENT_UPDATE')")
    public ResponseEntity<ApiResponse<Map<String, Object>>> updateResumeTemplate(
            @PathVariable String templateId,
            @RequestBody UpdateResumeTemplateAdminRequest req,
            HttpServletRequest httpReq
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.updateResumeTemplate(SecurityUtils.currentUserId(), templateId, req, httpReq.getRemoteAddr()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    // --- 5. Weekly Contest Administration ---

    @GetMapping("/contests/overview")
    @PreAuthorize("hasAuthority('CONTEST_UPDATE')")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> listContests() {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listContestsAdmin(), CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/contests/schedule")
    @PreAuthorize("hasAuthority('CONTEST_CREATE')")
    public ResponseEntity<ApiResponse<Map<String, Object>>> createContest(
            @Valid @RequestBody AdminContestRequest req,
            HttpServletRequest httpReq
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                service.createContestAdmin(SecurityUtils.currentUserId(), req, httpReq.getRemoteAddr()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/contests/{contestId}/cancel")
    @PreAuthorize("hasAuthority('CONTEST_UPDATE')")
    public ResponseEntity<ApiResponse<Map<String, Object>>> cancelContest(
            @PathVariable String contestId,
            @Valid @RequestBody CancelContestRequest req,
            HttpServletRequest httpReq
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.cancelContestAdmin(SecurityUtils.currentUserId(), contestId, req, httpReq.getRemoteAddr()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    // --- 6. Plans & Coupons Administration ---

    @GetMapping("/plans")
    @PreAuthorize("hasAuthority('PAYMENT_READ')")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> listPlans() {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listPlansAdmin(), CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/coupons")
    @PreAuthorize("hasAuthority('PAYMENT_READ')")
    public ResponseEntity<ApiResponse<List<Map<String, Object>>>> listCoupons() {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listCouponsAdmin(), CryptoAndJsonUtils.correlationId()
        ));
    }

    @PatchMapping("/coupons/{couponId}/toggle")
    @PreAuthorize("hasAuthority('COUPON_MANAGE')")
    public ResponseEntity<ApiResponse<Map<String, Object>>> toggleCoupon(
            @PathVariable UUID couponId,
            @RequestParam boolean active,
            HttpServletRequest httpReq
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.toggleCouponActive(SecurityUtils.currentUserId(), couponId, active, httpReq.getRemoteAddr()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    // --- 7. Support Desk ---

    @GetMapping("/support/tickets")
    @PreAuthorize("hasAuthority('SUPPORT_MANAGE')")
    public ResponseEntity<ApiResponse<List<SupportTicketView>>> listSupportTickets(
            @RequestParam(required = false) String status
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listTicketsAdmin(status), CryptoAndJsonUtils.correlationId()
        ));
    }

    @PatchMapping("/support/tickets/{ticketId}")
    @PreAuthorize("hasAuthority('SUPPORT_MANAGE')")
    public ResponseEntity<ApiResponse<SupportTicketView>> updateSupportTicket(
            @PathVariable UUID ticketId,
            @RequestBody UpdateSupportTicketRequest req,
            HttpServletRequest httpReq
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.updateTicketAdmin(SecurityUtils.currentUserId(), ticketId, req, httpReq.getRemoteAddr()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/support/tickets/{ticketId}/notes")
    @PreAuthorize("hasAuthority('SUPPORT_MANAGE')")
    public ResponseEntity<ApiResponse<SupportTicketView>> addSupportNote(
            @PathVariable UUID ticketId,
            @Valid @RequestBody AddSupportNoteRequest req,
            HttpServletRequest httpReq
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(
                service.addTicketNoteAdmin(SecurityUtils.currentUserId(), ticketId, req, httpReq.getRemoteAddr()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    // --- 8. Audit Logs, Settings & Notifications ---

    @GetMapping("/audit-logs/search")
    @PreAuthorize("hasAuthority('AUDIT_READ')")
    public ResponseEntity<ApiResponse<List<AdminAuditLogItem>>> searchAuditLogs(
            @RequestParam(required = false) String action,
            @RequestParam(required = false) String targetType,
            @RequestParam(defaultValue = "80") int limit
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.searchAuditLogs(action, targetType, limit), CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/settings")
    @PreAuthorize("hasAuthority('SETTINGS_MANAGE')")
    public ResponseEntity<ApiResponse<List<PlatformSettingView>>> listSettings() {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listSettings(), CryptoAndJsonUtils.correlationId()
        ));
    }

    @PutMapping("/settings/{key}")
    @PreAuthorize("hasAuthority('SETTINGS_MANAGE')")
    public ResponseEntity<ApiResponse<PlatformSettingView>> updateSetting(
            @PathVariable String key,
            @Valid @RequestBody UpdatePlatformSettingRequest req,
            HttpServletRequest httpReq
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.updateSetting(SecurityUtils.currentUserId(), key, req.value(), httpReq.getRemoteAddr()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @GetMapping("/notifications")
    @PreAuthorize("hasAuthority('REPORT_READ')")
    public ResponseEntity<ApiResponse<List<AdminNotificationView>>> listNotifications(
            @RequestParam(defaultValue = "30") int limit
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                service.listNotifications(limit), CryptoAndJsonUtils.correlationId()
        ));
    }

    @PatchMapping("/notifications/{id}/read")
    @PreAuthorize("hasAuthority('REPORT_READ')")
    public ResponseEntity<ApiResponse<Map<String, Object>>> markNotificationRead(@PathVariable UUID id) {
        service.markNotificationRead(id);
        return ResponseEntity.ok(ApiResponse.ok(Map.of("read", true), CryptoAndJsonUtils.correlationId()));
    }
}
