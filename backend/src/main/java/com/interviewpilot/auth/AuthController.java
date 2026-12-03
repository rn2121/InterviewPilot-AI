package com.interviewpilot.auth;

import com.interviewpilot.auth.AuthDtos.ActionStatusResponse;
import com.interviewpilot.auth.AuthDtos.AuthTokenResponse;
import com.interviewpilot.auth.AuthDtos.ForgotPasswordRequest;
import com.interviewpilot.auth.AuthDtos.GoogleAuthRequest;
import com.interviewpilot.auth.AuthDtos.LoginRequest;
import com.interviewpilot.auth.AuthDtos.LogoutRequest;
import com.interviewpilot.auth.AuthDtos.RefreshTokenRequest;
import com.interviewpilot.auth.AuthDtos.ResetPasswordRequest;
import com.interviewpilot.auth.AuthDtos.SignupRequest;
import com.interviewpilot.auth.AuthDtos.VerifyEmailRequest;
import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.security.AuthenticatedPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/signup")
    public ResponseEntity<ApiResponse<AuthTokenResponse>> signup(
            @Valid @RequestBody SignupRequest req,
            HttpServletRequest httpReq
    ) {
        AuthTokenResponse res = authService.signup(req, httpReq.getHeader("User-Agent"), httpReq.getRemoteAddr());
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok(res, CryptoAndJsonUtils.correlationId()));
    }

    @PostMapping("/login")
    public ResponseEntity<ApiResponse<AuthTokenResponse>> login(
            @Valid @RequestBody LoginRequest req,
            HttpServletRequest httpReq
    ) {
        AuthTokenResponse res = authService.login(req, httpReq.getHeader("User-Agent"), httpReq.getRemoteAddr());
        return ResponseEntity.ok(ApiResponse.ok(res, CryptoAndJsonUtils.correlationId()));
    }

    @PostMapping("/google")
    public ResponseEntity<ApiResponse<AuthTokenResponse>> googleLogin(
            @Valid @RequestBody GoogleAuthRequest req,
            HttpServletRequest httpReq
    ) {
        AuthTokenResponse res = authService.googleLogin(req, httpReq.getHeader("User-Agent"), httpReq.getRemoteAddr());
        return ResponseEntity.ok(ApiResponse.ok(res, CryptoAndJsonUtils.correlationId()));
    }

    @PostMapping("/refresh")
    public ResponseEntity<ApiResponse<AuthTokenResponse>> refresh(
            @Valid @RequestBody RefreshTokenRequest req,
            HttpServletRequest httpReq
    ) {
        AuthTokenResponse res = authService.refresh(req, httpReq.getHeader("User-Agent"), httpReq.getRemoteAddr());
        return ResponseEntity.ok(ApiResponse.ok(res, CryptoAndJsonUtils.correlationId()));
    }

    @PostMapping("/logout")
    public ResponseEntity<ApiResponse<ActionStatusResponse>> logout(
            @RequestBody(required = false) LogoutRequest req
    ) {
        UUID sid = null;
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthenticatedPrincipal p) {
            sid = p.sessionId();
        }
        authService.logout(sid, req != null ? req.refreshToken() : null);
        return ResponseEntity.ok(ApiResponse.ok(
                new ActionStatusResponse("Signed out cleanly.", null, null),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/verify-email")
    public ResponseEntity<ApiResponse<ActionStatusResponse>> verifyEmail(
            @Valid @RequestBody VerifyEmailRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                authService.verifyEmail(req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<ApiResponse<ActionStatusResponse>> forgotPassword(
            @Valid @RequestBody ForgotPasswordRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                authService.forgotPassword(req),
                CryptoAndJsonUtils.correlationId()
        ));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<ApiResponse<ActionStatusResponse>> resetPassword(
            @Valid @RequestBody ResetPasswordRequest req
    ) {
        return ResponseEntity.ok(ApiResponse.ok(
                authService.resetPassword(req),
                CryptoAndJsonUtils.correlationId()
        ));
    }
}
