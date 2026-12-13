package com.interviewpilot.admin;

import com.interviewpilot.auth.AuthDtos.ActionStatusResponse;
import com.interviewpilot.auth.AuthDtos.AdminLoginResponse;
import com.interviewpilot.auth.AuthDtos.AdminMfaVerifyRequest;
import com.interviewpilot.auth.AuthDtos.LoginRequest;
import com.interviewpilot.auth.AuthDtos.MfaCodeRequest;
import com.interviewpilot.auth.AuthDtos.MfaEnrollmentSetupView;
import com.interviewpilot.auth.AuthDtos.MfaRecoveryCodesView;
import com.interviewpilot.auth.AuthDtos.MfaStatusView;
import com.interviewpilot.auth.AuthService;
import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.security.SecurityUtils;
import com.interviewpilot.security.TotpMfaService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Dedicated Administrator Authentication & TOTP MFA Management Endpoints.
 *
 * Reuses the shared {@link AuthService} credential validation, account lockout, and JWT session
 * issuance pipeline while enforcing strict administrative role verification and optional/mandatory TOTP MFA.
 */
@RestController
@RequestMapping({"/api/v1/admin/auth", "/api/admin/auth"})
public class AdminAuthController {

    private final AuthService authService;
    private final TotpMfaService totpMfaService;

    public AdminAuthController(AuthService authService, TotpMfaService totpMfaService) {
        this.authService = authService;
        this.totpMfaService = totpMfaService;
    }

    @PostMapping("/login")
    public ResponseEntity<ApiResponse<AdminLoginResponse>> adminLogin(
            @Valid @RequestBody LoginRequest req,
            HttpServletRequest httpReq
    ) {
        AdminLoginResponse res = authService.adminLogin(
                req, httpReq.getHeader("User-Agent"), httpReq.getRemoteAddr()
        );
        return ResponseEntity.ok(ApiResponse.ok(res, CryptoAndJsonUtils.correlationId()));
    }

    @PostMapping("/mfa/verify")
    public ResponseEntity<ApiResponse<AdminLoginResponse>> verifyAdminMfa(
            @Valid @RequestBody AdminMfaVerifyRequest req,
            HttpServletRequest httpReq
    ) {
        AdminLoginResponse res = authService.verifyAdminMfa(
                req, httpReq.getHeader("User-Agent"), httpReq.getRemoteAddr()
        );
        return ResponseEntity.ok(ApiResponse.ok(res, CryptoAndJsonUtils.correlationId()));
    }

    @GetMapping("/mfa/status")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER', 'SUPPORT')")
    public ResponseEntity<ApiResponse<MfaStatusView>> mfaStatus() {
        return ResponseEntity.ok(ApiResponse.ok(
                totpMfaService.getMfaStatus(SecurityUtils.currentUserId()),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/mfa/enroll")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER', 'SUPPORT')")
    public ResponseEntity<ApiResponse<MfaEnrollmentSetupView>> beginMfaEnrollment() {
        return ResponseEntity.ok(ApiResponse.ok(
                totpMfaService.beginEnrollment(
                        SecurityUtils.currentUserId(),
                        SecurityUtils.currentPrincipal().email()
                ),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/mfa/confirm")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER', 'SUPPORT')")
    public ResponseEntity<ApiResponse<MfaRecoveryCodesView>> confirmMfaEnrollment(
            @Valid @RequestBody MfaCodeRequest req,
            HttpServletRequest httpReq
    ) {
        List<String> codes = totpMfaService.confirmEnrollment(
                SecurityUtils.currentUserId(), req.code(), httpReq.getRemoteAddr()
        );
        return ResponseEntity.ok(ApiResponse.ok(
                new MfaRecoveryCodesView(codes),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/mfa/disable")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER', 'SUPPORT')")
    public ResponseEntity<ApiResponse<ActionStatusResponse>> disableMfa(
            @Valid @RequestBody MfaCodeRequest req,
            HttpServletRequest httpReq
    ) {
        totpMfaService.disableMfa(
                SecurityUtils.currentUserId(), req.code(), req.recoveryCode(), httpReq.getRemoteAddr()
        );
        return ResponseEntity.ok(ApiResponse.ok(
                new ActionStatusResponse("Two-factor authentication has been disabled for your admin account.", null, null),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/mfa/recovery-codes/regenerate")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER', 'SUPPORT')")
    public ResponseEntity<ApiResponse<MfaRecoveryCodesView>> regenerateRecoveryCodes(
            @Valid @RequestBody MfaCodeRequest req,
            HttpServletRequest httpReq
    ) {
        List<String> codes = totpMfaService.regenerateRecoveryCodes(
                SecurityUtils.currentUserId(), req.code(), httpReq.getRemoteAddr()
        );
        return ResponseEntity.ok(ApiResponse.ok(
                new MfaRecoveryCodesView(codes),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
