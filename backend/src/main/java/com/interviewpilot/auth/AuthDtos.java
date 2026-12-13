package com.interviewpilot.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

public final class AuthDtos {
    private AuthDtos() {}

    public record SignupRequest(
            @NotBlank @Size(min = 2, max = 120) String fullName,
            @NotBlank @Email @Size(max = 255) String email,
            @NotBlank @Size(min = 8, max = 128) String password
    ) {}

    public record LoginRequest(
            @NotBlank @Email String email,
            @NotBlank @Size(min = 6, max = 128) String password,
            Boolean rememberMe
    ) {}

    public record GoogleAuthRequest(
            String idToken,
            String accessToken
    ) {}

    public record RefreshTokenRequest(
            @NotBlank String refreshToken
    ) {}

    public record LogoutRequest(
            String refreshToken
    ) {}

    public record VerifyEmailRequest(
            @NotBlank String token
    ) {}

    public record ForgotPasswordRequest(
            @NotBlank @Email String email
    ) {}

    public record ResetPasswordRequest(
            @NotBlank String token,
            @NotBlank @Size(min = 8, max = 128) String newPassword
    ) {}

    public record AuthUserView(
            UUID id,
            String fullName,
            String email,
            String authProvider,
            boolean emailVerified,
            boolean onboardingCompleted,
            String profileType,
            String experienceBand,
            String designation,
            String targetRole,
            String preferredLanguage,
            String collegeOrCompany,
            int dailyGoalMinutes,
            int interviewCredits,
            String avatarUrl,
            Set<String> roles,
            Set<String> permissions,
            List<String> availablePortals,
            Instant joinedAt
    ) {}

    public record AuthTokenResponse(
            String accessToken,
            String refreshToken,
            String tokenType,
            long expiresInSeconds,
            UUID sessionId,
            boolean isNewUser,
            AuthUserView user
    ) {}

    public record ActionStatusResponse(
            String message,
            String emailDeliveryMode,
            String devTokenHint
    ) {}

    public record AdminMfaVerifyRequest(
            @NotBlank String challengeToken,
            String code,
            String recoveryCode
    ) {}

    public record MfaCodeRequest(
            String code,
            String recoveryCode
    ) {}

    public record MfaEnrollmentSetupView(
            String secret,
            String otpauthUri,
            String issuer,
            String accountName
    ) {}

    public record MfaStatusView(
            boolean enabled,
            boolean policyRequired,
            Instant enrolledAt,
            int remainingRecoveryCodes
    ) {}

    public record MfaRecoveryCodesView(
            List<String> recoveryCodes
    ) {}

    public record AdminLoginResponse(
            boolean mfaRequired,
            boolean mfaSetupRequired,
            String challengeToken,
            long challengeExpiresInSeconds,
            MfaEnrollmentSetupView enrollment,
            AuthTokenResponse auth,
            List<String> recoveryCodes
    ) {}
}
