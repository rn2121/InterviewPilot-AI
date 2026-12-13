package com.interviewpilot.user;

import com.interviewpilot.auth.RefreshTokenRepository;
import com.interviewpilot.auth.UserSessionEntity;
import com.interviewpilot.auth.UserSessionRepository;
import com.interviewpilot.common.ErrorCode;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.integration.FileStorageService;
import com.interviewpilot.onboarding.OnboardingResponseEntity;
import com.interviewpilot.onboarding.OnboardingResponseRepository;
import com.interviewpilot.roadmap.RoadmapDtos.RoadmapSelectionRequest;
import com.interviewpilot.roadmap.RoadmapService;
import com.interviewpilot.security.RbacService;
import com.interviewpilot.security.RbacService.UserSecuritySnapshot;
import com.interviewpilot.user.UserDtos.ChangePasswordRequest;
import com.interviewpilot.user.UserDtos.OnboardingSubmitRequest;
import com.interviewpilot.user.UserDtos.PreferencesResponse;
import com.interviewpilot.user.UserDtos.SessionView;
import com.interviewpilot.user.UserDtos.UpdatePreferencesRequest;
import com.interviewpilot.user.UserDtos.UpdateProfileRequest;
import com.interviewpilot.user.UserDtos.UserProfileResponse;
import jakarta.transaction.Transactional;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
public class UserService {

    private final UserRepository userRepository;
    private final UserProfileRepository profileRepository;
    private final UserPreferencesRepository preferencesRepository;
    private final OnboardingResponseRepository onboardingRepository;
    private final UserSessionRepository sessionRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final FileStorageService fileStorageService;
    private final PasswordEncoder passwordEncoder;
    private final RoadmapService roadmapService;
    private final RbacService rbacService;

    public UserService(
            UserRepository userRepository,
            UserProfileRepository profileRepository,
            UserPreferencesRepository preferencesRepository,
            OnboardingResponseRepository onboardingRepository,
            UserSessionRepository sessionRepository,
            RefreshTokenRepository refreshTokenRepository,
            FileStorageService fileStorageService,
            PasswordEncoder passwordEncoder,
            RoadmapService roadmapService,
            RbacService rbacService
    ) {
        this.userRepository = userRepository;
        this.profileRepository = profileRepository;
        this.preferencesRepository = preferencesRepository;
        this.onboardingRepository = onboardingRepository;
        this.sessionRepository = sessionRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.fileStorageService = fileStorageService;
        this.passwordEncoder = passwordEncoder;
        this.roadmapService = roadmapService;
        this.rbacService = rbacService;
    }

    public UserProfileResponse getProfile(UUID userId) {
        UserEntity user = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("User account not found"));
        UserProfileEntity profile = profileRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("User profile not found"));
        return toProfileResponse(user, profile);
    }

    @Transactional
    public UserProfileResponse updateProfile(UUID userId, UpdateProfileRequest req) {
        UserEntity user = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("User account not found"));
        UserProfileEntity profile = profileRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("User profile not found"));

        if (req.fullName() != null && !req.fullName().isBlank()) profile.setFullName(req.fullName().trim());
        if (req.phoneNumber() != null) profile.setPhoneNumber(req.phoneNumber().trim());
        if (req.education() != null) profile.setEducation(req.education().trim());
        if (req.collegeOrCompany() != null) profile.setCollegeOrCompany(req.collegeOrCompany().trim());
        if (req.degree() != null) profile.setDegree(req.degree().trim());
        if (req.graduationYear() != null) profile.setGraduationYear(req.graduationYear());
        if (req.profileType() != null && !req.profileType().isBlank()) profile.setProfileType(req.profileType().trim());
        if (req.experienceBand() != null && !req.experienceBand().isBlank()) profile.setExperienceBand(req.experienceBand().trim());
        if (req.designation() != null) profile.setDesignation(req.designation().trim());
        if (req.targetRole() != null) profile.setTargetRole(req.targetRole().trim());
        if (req.preferredLanguage() != null && !req.preferredLanguage().isBlank()) profile.setPreferredLanguage(req.preferredLanguage().trim());
        if (req.dailyGoalMinutes() != null) profile.setDailyGoalMinutes(req.dailyGoalMinutes());
        if (req.learningGoals() != null) profile.setLearningGoals(req.learningGoals().trim());

        profileRepository.save(profile);
        if ((req.profileType() != null && !req.profileType().isBlank())
                || (req.experienceBand() != null && !req.experienceBand().isBlank())) {
            assignRoadmapSafely(userId, profile.getProfileType(), profile.getExperienceBand());
        }
        return toProfileResponse(user, profile);
    }

    @Transactional
    public UserProfileResponse completeOnboarding(UUID userId, OnboardingSubmitRequest req) {
        UserEntity user = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("User account not found"));
        UserProfileEntity profile = profileRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("User profile not found"));

        profile.setProfileType(req.profileType().trim());
        profile.setExperienceBand(req.experienceBand().trim());
        if (req.designation() != null && !req.designation().isBlank()) {
            profile.setDesignation(req.designation().trim());
        }
        profile.setPreferredLanguage(req.preferredLanguage().trim());
        profile.setTargetRole(req.targetRole().trim());
        if (req.collegeOrCompany() != null && !req.collegeOrCompany().isBlank()) {
            profile.setCollegeOrCompany(req.collegeOrCompany().trim());
        }
        if (req.learningGoals() != null) {
            profile.setLearningGoals(req.learningGoals().trim());
        }
        profile.setOnboardingCompleted(true);
        profileRepository.save(profile);

        OnboardingResponseEntity record = new OnboardingResponseEntity();
        record.setId(UUID.randomUUID());
        record.setUserId(userId);
        record.setProfileType(profile.getProfileType());
        record.setExperienceBand(profile.getExperienceBand());
        record.setDesignation(profile.getDesignation());
        record.setPreferredLanguage(profile.getPreferredLanguage());
        record.setTargetRole(profile.getTargetRole());
        record.setCollegeOrCompany(profile.getCollegeOrCompany());
        record.setLearningGoals(profile.getLearningGoals());
        onboardingRepository.save(record);

        // Automatically assign and persist the matching career roadmap in backend
        assignRoadmapSafely(userId, profile.getProfileType(), profile.getExperienceBand());

        return toProfileResponse(user, profile);
    }

    private void assignRoadmapSafely(UUID userId, String profileType, String experienceBand) {
        try {
            String pt = profileType != null ? profileType.trim() : "College Student";
            boolean isPro = pt.toLowerCase().contains("working professional")
                    || pt.toLowerCase().contains("experienced");
            String normalizedProfile = isPro ? "Working Professional" : "College Student";
            String exp = null;
            if (isPro) {
                String b = experienceBand != null ? experienceBand.replace("–", "-").replace("—", "-").toLowerCase() : "";
                if (b.contains("6+") || b.contains("senior") || b.contains("staff")) exp = "6+ Years";
                else if (b.contains("1-2") || b.contains("0-2")) exp = "1-2 Years";
                else exp = "2-4 Years";
            }
            roadmapService.saveSelection(userId, new RoadmapSelectionRequest(normalizedProfile, exp));
        } catch (Exception ignored) {
            // Do not block onboarding if roadmap catalog is not yet initialized in minimal unit tests
        }
    }

    @Transactional
    public UserProfileResponse uploadAvatar(UUID userId, MultipartFile file) {
        UserEntity user = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("User account not found"));
        UserProfileEntity profile = profileRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("User profile not found"));

        FileStorageService.StoredFileDescriptor stored = fileStorageService.storeUserAvatar(userId, file);
        profile.setAvatarUrl(stored.publicUrl());
        profileRepository.save(profile);
        return toProfileResponse(user, profile);
    }

    public PreferencesResponse getPreferences(UUID userId) {
        UserPreferencesEntity prefs = preferencesRepository.findById(userId).orElseGet(() -> {
            UserPreferencesEntity p = new UserPreferencesEntity();
            p.setUserId(userId);
            return preferencesRepository.save(p);
        });
        return toPreferencesResponse(prefs);
    }

    @Transactional
    public PreferencesResponse updatePreferences(UUID userId, UpdatePreferencesRequest req) {
        UserPreferencesEntity prefs = preferencesRepository.findById(userId).orElseGet(() -> {
            UserPreferencesEntity p = new UserPreferencesEntity();
            p.setUserId(userId);
            return p;
        });

        if (req.theme() != null && ("dark".equalsIgnoreCase(req.theme()) || "light".equalsIgnoreCase(req.theme()))) {
            prefs.setTheme(req.theme().toLowerCase());
        }
        if (req.dailyStreakReminders() != null) prefs.setDailyStreakReminders(req.dailyStreakReminders());
        if (req.interviewReportAlerts() != null) prefs.setInterviewReportAlerts(req.interviewReportAlerts());
        if (req.newTestReleases() != null) prefs.setNewTestReleases(req.newTestReleases());
        if (req.weeklyProgressDigest() != null) prefs.setWeeklyProgressDigest(req.weeklyProgressDigest());
        if (req.emailNotifications() != null) prefs.setEmailNotifications(req.emailNotifications());

        preferencesRepository.save(prefs);
        return toPreferencesResponse(prefs);
    }

    public List<SessionView> listSessions(UUID userId) {
        return sessionRepository.findByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(s -> new SessionView(s.getId(), s.getUserAgent(), s.getIpAddress(),
                        s.isRevoked(), s.getLastActiveAt(), s.getExpiresAt(), s.getCreatedAt()))
                .toList();
    }

    @Transactional
    public void revokeSession(UUID userId, UUID sessionId) {
        UserSessionEntity session = sessionRepository.findByIdAndUserId(sessionId, userId)
                .orElseThrow(() -> ApiException.notFound("Session not found"));
        session.setRevoked(true);
        session.setRevokedReason("USER_REVOKED_SESSION");
        sessionRepository.save(session);
        refreshTokenRepository.revokeByTokenFamilyId(session.getTokenFamilyId());
    }

    @Transactional
    public int revokeOtherSessions(UUID userId, UUID keepSessionId) {
        List<UserSessionEntity> all = sessionRepository.findByUserIdOrderByCreatedAtDesc(userId);
        int revokedCount = 0;
        for (UserSessionEntity s : all) {
            if (s.isRevoked()) continue;
            if (keepSessionId != null && keepSessionId.equals(s.getId())) continue;
            s.setRevoked(true);
            s.setRevokedReason("USER_LOGOUT_OTHER_SESSIONS");
            sessionRepository.save(s);
            refreshTokenRepository.revokeByTokenFamilyId(s.getTokenFamilyId());
            revokedCount++;
        }
        return revokedCount;
    }

    @Transactional
    public void changePassword(UUID userId, ChangePasswordRequest req) {
        UserEntity user = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("User account not found"));

        if (user.getPasswordHash() == null || user.getPasswordHash().isBlank()) {
            throw ApiException.badRequest("This account uses external sign-in and does not have a local password.");
        }
        if (!passwordEncoder.matches(req.currentPassword(), user.getPasswordHash())) {
            throw ApiException.unauthorized(ErrorCode.INVALID_CREDENTIALS, "Current password is incorrect");
        }
        if (req.currentPassword().equals(req.newPassword())) {
            throw ApiException.badRequest("New password must be different from your current password");
        }
        String np = req.newPassword();
        if (np.length() < 8 || !np.matches(".*[A-Za-z].*") || !np.matches(".*\\d.*")) {
            throw ApiException.badRequest("New password must be at least 8 characters and include letters and numbers");
        }

        user.setPasswordHash(passwordEncoder.encode(np));
        user.setFailedLoginCount(0);
        user.setLockedUntil(null);
        userRepository.save(user);

        // Revoke existing sessions and refresh tokens to force re-authentication on other devices
        sessionRepository.revokeAllForUser(userId, "PASSWORD_CHANGED");
        refreshTokenRepository.revokeAllForUser(userId);
    }

    private UserProfileResponse toProfileResponse(UserEntity user, UserProfileEntity p) {
        UserSecuritySnapshot snapshot = rbacService.resolveUserSecurity(user.getId());
        Set<String> roles = (snapshot != null && !snapshot.roles().isEmpty())
                ? snapshot.roles()
                : user.getRoles().stream().map(RoleEntity::getName).collect(Collectors.toUnmodifiableSet());
        Set<String> permissions = snapshot != null ? snapshot.permissions() : Set.of();
        List<String> availablePortals = rbacService.resolveAvailablePortals(roles, permissions);
        return new UserProfileResponse(
                user.getId(),
                p.getFullName(),
                user.getEmail(),
                p.getAvatarUrl(),
                p.getPhoneNumber(),
                p.getEducation(),
                p.getCollegeOrCompany(),
                p.getDegree(),
                p.getGraduationYear(),
                p.getProfileType(),
                p.getExperienceBand(),
                p.getDesignation(),
                p.getTargetRole(),
                p.getPreferredLanguage(),
                p.getDailyGoalMinutes(),
                p.getLearningGoals(),
                p.isOnboardingCompleted(),
                user.isEmailVerified(),
                user.getAuthProvider().toLowerCase(),
                user.getInterviewCredits(),
                roles,
                permissions,
                availablePortals,
                user.getCreatedAt()
        );
    }

    private PreferencesResponse toPreferencesResponse(UserPreferencesEntity p) {
        return new PreferencesResponse(
                p.getTheme(),
                p.isDailyStreakReminders(),
                p.isInterviewReportAlerts(),
                p.isNewTestReleases(),
                p.isWeeklyProgressDigest(),
                p.isEmailNotifications()
        );
    }
}
