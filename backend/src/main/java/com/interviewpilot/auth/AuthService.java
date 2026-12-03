package com.interviewpilot.auth;

import com.interviewpilot.activity.ActivityService;
import com.interviewpilot.auth.AuthDtos.ActionStatusResponse;
import com.interviewpilot.auth.AuthDtos.AuthTokenResponse;
import com.interviewpilot.auth.AuthDtos.AuthUserView;
import com.interviewpilot.auth.AuthDtos.ForgotPasswordRequest;
import com.interviewpilot.auth.AuthDtos.GoogleAuthRequest;
import com.interviewpilot.auth.AuthDtos.LoginRequest;
import com.interviewpilot.auth.AuthDtos.RefreshTokenRequest;
import com.interviewpilot.auth.AuthDtos.ResetPasswordRequest;
import com.interviewpilot.auth.AuthDtos.SignupRequest;
import com.interviewpilot.auth.AuthDtos.VerifyEmailRequest;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.common.ErrorCode;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.integration.EmailService;
import com.interviewpilot.security.JwtService;
import com.interviewpilot.user.RoleEntity;
import com.interviewpilot.user.RoleRepository;
import com.interviewpilot.user.UserEntity;
import com.interviewpilot.user.UserPreferencesEntity;
import com.interviewpilot.user.UserPreferencesRepository;
import com.interviewpilot.user.UserProfileEntity;
import com.interviewpilot.user.UserProfileRepository;
import com.interviewpilot.user.UserRepository;
import jakarta.transaction.Transactional;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
public class AuthService {

    private static final int MAX_FAILED_LOGINS = 5;
    private static final long LOCKOUT_SECONDS = 900; // 15 minutes
    private final SecureRandom secureRandom = new SecureRandom();

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final UserProfileRepository profileRepository;
    private final UserPreferencesRepository preferencesRepository;
    private final UserSessionRepository sessionRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final EmailVerificationTokenRepository emailVerifRepository;
    private final PasswordResetTokenRepository passwordResetRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final GoogleTokenVerifier googleTokenVerifier;
    private final EmailService emailService;
    private final ActivityService activityService;
    private final AppProperties properties;

    public AuthService(
            UserRepository userRepository,
            RoleRepository roleRepository,
            UserProfileRepository profileRepository,
            UserPreferencesRepository preferencesRepository,
            UserSessionRepository sessionRepository,
            RefreshTokenRepository refreshTokenRepository,
            EmailVerificationTokenRepository emailVerifRepository,
            PasswordResetTokenRepository passwordResetRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            GoogleTokenVerifier googleTokenVerifier,
            EmailService emailService,
            ActivityService activityService,
            AppProperties properties
    ) {
        this.userRepository = userRepository;
        this.roleRepository = roleRepository;
        this.profileRepository = profileRepository;
        this.preferencesRepository = preferencesRepository;
        this.sessionRepository = sessionRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.emailVerifRepository = emailVerifRepository;
        this.passwordResetRepository = passwordResetRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.googleTokenVerifier = googleTokenVerifier;
        this.emailService = emailService;
        this.activityService = activityService;
        this.properties = properties;
    }

    @Transactional
    public AuthTokenResponse signup(SignupRequest req, String userAgent, String ipAddress) {
        String normalizedEmail = req.email().trim().toLowerCase();
        validatePasswordStrength(req.password());

        if (userRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw ApiException.conflict("An account with this email already exists");
        }

        RoleEntity userRole = roleRepository.findByName("USER")
                .orElseThrow(() -> new IllegalStateException("Default USER role missing from database"));

        UUID userId = UUID.randomUUID();
        UserEntity user = new UserEntity();
        user.setId(userId);
        user.setEmail(normalizedEmail);
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        user.setAuthProvider("EMAIL");
        user.setStatus("ACTIVE");
        user.setEmailVerified(false);
        user.setInterviewCredits(1);
        user.setRoles(Set.of(userRole));
        user.setLastLoginAt(Instant.now());
        userRepository.save(user);

        UserProfileEntity profile = new UserProfileEntity();
        profile.setUserId(userId);
        profile.setFullName(req.fullName().trim());
        profile.setOnboardingCompleted(false);
        profileRepository.save(profile);

        UserPreferencesEntity prefs = new UserPreferencesEntity();
        prefs.setUserId(userId);
        preferencesRepository.save(prefs);

        String rawVerifToken = generateOpaqueToken();
        EmailVerificationTokenEntity verif = new EmailVerificationTokenEntity();
        verif.setId(UUID.randomUUID());
        verif.setUserId(userId);
        verif.setTokenHash(CryptoAndJsonUtils.sha256Hex(rawVerifToken));
        verif.setExpiresAt(Instant.now().plusSeconds(86400));
        emailVerifRepository.save(verif);

        emailService.sendVerificationEmail(normalizedEmail, "/verify-email?token=" + rawVerifToken);

        return issueSessionAndTokens(user, profile, true, userAgent, ipAddress);
    }

    @Transactional
    public ActionStatusResponse verifyEmail(VerifyEmailRequest req) {
        String hash = CryptoAndJsonUtils.sha256Hex(req.token().trim());
        EmailVerificationTokenEntity token = emailVerifRepository.findByTokenHash(hash)
                .orElseThrow(() -> ApiException.badRequest("Invalid or unknown email verification token"));

        if (token.getUsedAt() != null) {
            throw ApiException.badRequest("Email verification token has already been used");
        }
        if (Instant.now().isAfter(token.getExpiresAt())) {
            throw ApiException.unauthorized(ErrorCode.TOKEN_EXPIRED, "Email verification token has expired");
        }

        UserEntity user = userRepository.findById(token.getUserId())
                .orElseThrow(() -> ApiException.notFound("User account not found"));
        user.setEmailVerified(true);
        userRepository.save(user);

        token.setUsedAt(Instant.now());
        emailVerifRepository.save(token);

        return new ActionStatusResponse("Email address verified successfully.", null, null);
    }

    @Transactional(dontRollbackOn = ApiException.class)
    public AuthTokenResponse login(LoginRequest req, String userAgent, String ipAddress) {
        String email = req.email().trim().toLowerCase();
        UserEntity user = userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> ApiException.unauthorized(ErrorCode.INVALID_CREDENTIALS, "Invalid email or password"));

        if (!"ACTIVE".equals(user.getStatus())) {
            throw ApiException.forbidden("Your account is currently " + user.getStatus().toLowerCase());
        }
        if (user.getLockedUntil() != null && Instant.now().isBefore(user.getLockedUntil())) {
            throw ApiException.unauthorized(ErrorCode.INVALID_CREDENTIALS, "Account temporarily locked due to repeated failed sign-in attempts");
        }
        if (user.getPasswordHash() == null || !passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            int failures = user.getFailedLoginCount() + 1;
            user.setFailedLoginCount(failures);
            if (failures >= MAX_FAILED_LOGINS) {
                user.setLockedUntil(Instant.now().plusSeconds(LOCKOUT_SECONDS));
            }
            userRepository.save(user);
            throw ApiException.unauthorized(ErrorCode.INVALID_CREDENTIALS, "Invalid email or password");
        }
        if (properties.getAuth().isRequireEmailVerification() && !user.isEmailVerified()) {
            throw ApiException.unauthorized(ErrorCode.EMAIL_NOT_VERIFIED, "Please verify your email address before signing in");
        }

        user.setFailedLoginCount(0);
        user.setLockedUntil(null);
        user.setLastLoginAt(Instant.now());
        userRepository.save(user);

        activityService.record(
                user.getId(), "login", "Signed in to InterviewPilot AI",
                "Email authentication", "Session Active", 0, "/dashboard"
        );

        final UserEntity existingUser = user;
        UserProfileEntity profile = profileRepository.findById(existingUser.getId())
                .orElseGet(() -> createDefaultProfile(existingUser));
        return issueSessionAndTokens(user, profile, false, userAgent, ipAddress);
    }

    @Transactional
    public AuthTokenResponse googleLogin(GoogleAuthRequest req, String userAgent, String ipAddress) {
        GoogleTokenVerifier.VerifiedGoogleProfile verified =
                googleTokenVerifier.verify(req.idToken(), req.accessToken());

        UserEntity user = userRepository.findByEmailIgnoreCase(verified.email()).orElse(null);
        boolean isNewUser = false;

        if (user == null) {
            isNewUser = true;
            RoleEntity userRole = roleRepository.findByName("USER")
                    .orElseThrow(() -> new IllegalStateException("Default USER role missing"));
            user = new UserEntity();
            user.setId(UUID.randomUUID());
            user.setEmail(verified.email());
            user.setAuthProvider("GOOGLE");
            user.setProviderSubjectId(verified.subjectId());
            user.setStatus("ACTIVE");
            user.setEmailVerified(verified.emailVerified());
            user.setInterviewCredits(1);
            user.setRoles(Set.of(userRole));
            user.setLastLoginAt(Instant.now());
            userRepository.save(user);

            UserProfileEntity profile = new UserProfileEntity();
            profile.setUserId(user.getId());
            profile.setFullName(verified.fullName());
            profile.setAvatarUrl(verified.avatarUrl());
            profile.setOnboardingCompleted(false);
            profileRepository.save(profile);

            UserPreferencesEntity prefs = new UserPreferencesEntity();
            prefs.setUserId(user.getId());
            preferencesRepository.save(prefs);

            return issueSessionAndTokens(user, profile, true, userAgent, ipAddress);
        }

        if (!"ACTIVE".equals(user.getStatus())) {
            throw ApiException.forbidden("Your account is currently " + user.getStatus().toLowerCase());
        }
        user.setEmailVerified(true);
        user.setLastLoginAt(Instant.now());
        if (user.getProviderSubjectId() == null) {
            user.setProviderSubjectId(verified.subjectId());
        }
        userRepository.save(user);

        final UserEntity existingUser = user;
        UserProfileEntity profile = profileRepository.findById(existingUser.getId())
                .orElseGet(() -> createDefaultProfile(existingUser));
        if (verified.avatarUrl() != null && (profile.getAvatarUrl() == null || profile.getAvatarUrl().isBlank())) {
            profile.setAvatarUrl(verified.avatarUrl());
            profileRepository.save(profile);
        }
        return issueSessionAndTokens(user, profile, isNewUser, userAgent, ipAddress);
    }

    /**
     * Secure Refresh-Token Rotation with Reuse Detection.
     * Replaying a previously used or revoked refresh token immediately revokes the entire token family!
     */
    @Transactional(dontRollbackOn = ApiException.class)
    public AuthTokenResponse refresh(RefreshTokenRequest req, String userAgent, String ipAddress) {
        String hash = CryptoAndJsonUtils.sha256Hex(req.refreshToken().trim());
        RefreshTokenEntity existing = refreshTokenRepository.findByTokenHash(hash)
                .orElseThrow(() -> ApiException.unauthorized(ErrorCode.TOKEN_EXPIRED, "Invalid refresh token"));

        if (existing.isRevoked() || existing.getUsedAt() != null) {
            // Replay / theft detection: immediately revoke entire token family & session!
            refreshTokenRepository.revokeByTokenFamilyId(existing.getTokenFamilyId());
            sessionRepository.revokeByTokenFamilyId(existing.getTokenFamilyId(), "REFRESH_TOKEN_REUSE_DETECTED");
            throw ApiException.unauthorized(ErrorCode.TOKEN_EXPIRED, "Refresh token reuse detected — session revoked for security");
        }

        if (Instant.now().isAfter(existing.getExpiresAt())) {
            existing.setRevoked(true);
            refreshTokenRepository.save(existing);
            throw ApiException.unauthorized(ErrorCode.TOKEN_EXPIRED, "Refresh token has expired");
        }

        UserSessionEntity session = sessionRepository.findById(existing.getSessionId())
                .orElseThrow(() -> ApiException.unauthorized(ErrorCode.TOKEN_EXPIRED, "Session no longer active"));
        if (session.isRevoked()) {
            throw ApiException.unauthorized(ErrorCode.TOKEN_EXPIRED, "Session has been revoked");
        }

        UserEntity user = userRepository.findById(existing.getUserId())
                .orElseThrow(() -> ApiException.unauthorized(ErrorCode.AUTH_REQUIRED, "User account not found"));
        if (!"ACTIVE".equals(user.getStatus())) {
            throw ApiException.forbidden("Account is not active");
        }

        // Rotate token atomically inside the same family
        String newRawRefresh = generateOpaqueToken();
        UUID newTokenId = UUID.randomUUID();
        Instant newExpiry = Instant.now().plusSeconds(properties.getJwt().getRefreshTokenTtlSeconds());

        existing.setUsedAt(Instant.now());
        existing.setReplacedById(newTokenId);
        refreshTokenRepository.save(existing);

        RefreshTokenEntity replacement = new RefreshTokenEntity();
        replacement.setId(newTokenId);
        replacement.setUserId(user.getId());
        replacement.setSessionId(session.getId());
        replacement.setTokenFamilyId(existing.getTokenFamilyId());
        replacement.setTokenHash(CryptoAndJsonUtils.sha256Hex(newRawRefresh));
        replacement.setExpiresAt(newExpiry);
        refreshTokenRepository.save(replacement);

        session.setLastActiveAt(Instant.now());
        session.setExpiresAt(newExpiry);
        if (userAgent != null) session.setUserAgent(truncate(userAgent, 300));
        if (ipAddress != null) session.setIpAddress(truncate(ipAddress, 64));
        sessionRepository.save(session);

        final UserEntity existingUser = user;
        UserProfileEntity profile = profileRepository.findById(existingUser.getId())
                .orElseGet(() -> createDefaultProfile(existingUser));
        Set<String> roleNames = extractRoleNames(user);
        String accessToken = jwtService.generateAccessToken(user.getId(), user.getEmail(), roleNames, session.getId());

        return new AuthTokenResponse(
                accessToken,
                newRawRefresh,
                "Bearer",
                jwtService.getAccessTokenTtlSeconds(),
                session.getId(),
                false,
                toAuthUserView(user, profile, roleNames)
        );
    }

    @Transactional
    public void logout(UUID currentSessionId, String rawRefreshToken) {
        if (rawRefreshToken != null && !rawRefreshToken.isBlank()) {
            String hash = CryptoAndJsonUtils.sha256Hex(rawRefreshToken.trim());
            refreshTokenRepository.findByTokenHash(hash).ifPresent(tok -> {
                refreshTokenRepository.revokeByTokenFamilyId(tok.getTokenFamilyId());
                sessionRepository.revokeByTokenFamilyId(tok.getTokenFamilyId(), "USER_LOGOUT");
            });
        }
        if (currentSessionId != null) {
            sessionRepository.findById(currentSessionId).ifPresent(sess -> {
                refreshTokenRepository.revokeByTokenFamilyId(sess.getTokenFamilyId());
                sess.setRevoked(true);
                sess.setRevokedReason("USER_LOGOUT");
                sessionRepository.save(sess);
            });
        }
    }

    @Transactional
    public ActionStatusResponse forgotPassword(ForgotPasswordRequest req) {
        String email = req.email().trim().toLowerCase();
        String deliveryMode = "LOCAL_LOG_ONLY";

        UserEntity user = userRepository.findByEmailIgnoreCase(email).orElse(null);
        if (user != null && "ACTIVE".equals(user.getStatus())) {
            String rawToken = generateOpaqueToken();
            PasswordResetTokenEntity resetToken = new PasswordResetTokenEntity();
            resetToken.setId(UUID.randomUUID());
            resetToken.setUserId(user.getId());
            resetToken.setTokenHash(CryptoAndJsonUtils.sha256Hex(rawToken));
            resetToken.setExpiresAt(Instant.now().plusSeconds(1800)); // 30 minutes
            passwordResetRepository.save(resetToken);

            EmailService.EmailDispatchResult dispatch =
                    emailService.sendPasswordResetEmail(email, "/reset-password?token=" + rawToken);
            deliveryMode = dispatch.deliveryMode();
        }

        // Uniform response prevents account enumeration
        return new ActionStatusResponse(
                "If an account exists for that email address, password reset instructions have been processed.",
                deliveryMode,
                null
        );
    }

    @Transactional
    public ActionStatusResponse resetPassword(ResetPasswordRequest req) {
        validatePasswordStrength(req.newPassword());
        String hash = CryptoAndJsonUtils.sha256Hex(req.token().trim());
        PasswordResetTokenEntity token = passwordResetRepository.findByTokenHash(hash)
                .orElseThrow(() -> ApiException.badRequest("Invalid password reset token"));

        if (token.getUsedAt() != null) {
            throw ApiException.badRequest("Password reset token has already been used");
        }
        if (Instant.now().isAfter(token.getExpiresAt())) {
            throw ApiException.unauthorized(ErrorCode.TOKEN_EXPIRED, "Password reset token has expired");
        }

        UserEntity user = userRepository.findById(token.getUserId())
                .orElseThrow(() -> ApiException.notFound("User account not found"));
        user.setPasswordHash(passwordEncoder.encode(req.newPassword()));
        user.setFailedLoginCount(0);
        user.setLockedUntil(null);
        userRepository.save(user);

        token.setUsedAt(Instant.now());
        passwordResetRepository.save(token);

        // Invalidate ALL active sessions & refresh tokens after password reset
        refreshTokenRepository.revokeAllForUser(user.getId());
        sessionRepository.revokeAllForUser(user.getId(), "PASSWORD_RESET");

        return new ActionStatusResponse("Password updated successfully. All prior sessions have been signed out.", null, null);
    }

    public AuthUserView buildUserView(UserEntity user, UserProfileEntity profile) {
        return toAuthUserView(user, profile, extractRoleNames(user));
    }

    private AuthTokenResponse issueSessionAndTokens(
            UserEntity user,
            UserProfileEntity profile,
            boolean isNewUser,
            String userAgent,
            String ipAddress
    ) {
        UUID sessionId = UUID.randomUUID();
        UUID familyId = UUID.randomUUID();
        Instant refreshExp = Instant.now().plusSeconds(properties.getJwt().getRefreshTokenTtlSeconds());

        UserSessionEntity session = new UserSessionEntity();
        session.setId(sessionId);
        session.setUserId(user.getId());
        session.setTokenFamilyId(familyId);
        session.setUserAgent(truncate(userAgent, 300));
        session.setIpAddress(truncate(ipAddress, 64));
        session.setExpiresAt(refreshExp);
        sessionRepository.save(session);

        String rawRefresh = generateOpaqueToken();
        RefreshTokenEntity rt = new RefreshTokenEntity();
        rt.setId(UUID.randomUUID());
        rt.setUserId(user.getId());
        rt.setSessionId(sessionId);
        rt.setTokenFamilyId(familyId);
        rt.setTokenHash(CryptoAndJsonUtils.sha256Hex(rawRefresh));
        rt.setExpiresAt(refreshExp);
        refreshTokenRepository.save(rt);

        Set<String> roles = extractRoleNames(user);
        String accessToken = jwtService.generateAccessToken(user.getId(), user.getEmail(), roles, sessionId);

        return new AuthTokenResponse(
                accessToken,
                rawRefresh,
                "Bearer",
                jwtService.getAccessTokenTtlSeconds(),
                sessionId,
                isNewUser,
                toAuthUserView(user, profile, roles)
        );
    }

    private void validatePasswordStrength(String password) {
        if (password == null || password.length() < 8) {
            throw ApiException.badRequest("Password must be at least 8 characters long");
        }
        boolean hasLetter = password.chars().anyMatch(Character::isLetter);
        boolean hasDigit = password.chars().anyMatch(Character::isDigit);
        if (!hasLetter || !hasDigit) {
            throw ApiException.badRequest("Password must contain at least one letter and one number");
        }
    }

    private String generateOpaqueToken() {
        byte[] bytes = new byte[32];
        secureRandom.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private Set<String> extractRoleNames(UserEntity user) {
        return user.getRoles().stream().map(RoleEntity::getName).collect(Collectors.toUnmodifiableSet());
    }

    private UserProfileEntity createDefaultProfile(UserEntity user) {
        UserProfileEntity p = new UserProfileEntity();
        p.setUserId(user.getId());
        p.setFullName(user.getEmail().split("@")[0]);
        return profileRepository.save(p);
    }

    private AuthUserView toAuthUserView(UserEntity user, UserProfileEntity p, Set<String> roles) {
        return new AuthUserView(
                user.getId(),
                p.getFullName(),
                user.getEmail(),
                user.getAuthProvider().toLowerCase(),
                user.isEmailVerified(),
                p.isOnboardingCompleted(),
                p.getProfileType(),
                p.getExperienceBand(),
                p.getDesignation(),
                p.getTargetRole(),
                p.getPreferredLanguage(),
                p.getCollegeOrCompany(),
                p.getDailyGoalMinutes(),
                user.getInterviewCredits(),
                p.getAvatarUrl(),
                roles,
                user.getCreatedAt()
        );
    }

    private String truncate(String s, int max) {
        if (s == null) return null;
        return s.length() <= max ? s : s.substring(0, max);
    }
}
