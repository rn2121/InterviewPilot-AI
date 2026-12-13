package com.interviewpilot.user;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

public final class UserDtos {
    private UserDtos() {}

    public record UserProfileResponse(
            UUID id,
            String fullName,
            String email,
            String avatarUrl,
            String phoneNumber,
            String education,
            String collegeOrCompany,
            String degree,
            Integer graduationYear,
            String profileType,
            String experienceBand,
            String designation,
            String targetRole,
            String preferredLanguage,
            int dailyGoalMinutes,
            String learningGoals,
            boolean onboardingCompleted,
            boolean emailVerified,
            String authProvider,
            int interviewCredits,
            Set<String> roles,
            Set<String> permissions,
            List<String> availablePortals,
            Instant joinedAt
    ) {}

    public record UpdateProfileRequest(
            @Size(min = 2, max = 150) String fullName,
            @Size(max = 30) String phoneNumber,
            @Size(max = 150) String education,
            @Size(max = 200) String collegeOrCompany,
            @Size(max = 100) String degree,
            @Min(1970) @Max(2040) Integer graduationYear,
            @Size(max = 60) String profileType,
            @Size(max = 40) String experienceBand,
            @Size(max = 150) String designation,
            @Size(max = 120) String targetRole,
            @Size(max = 40) String preferredLanguage,
            @Min(10) @Max(480) Integer dailyGoalMinutes,
            @Size(max = 1000) String learningGoals
    ) {}

    public record PreferencesResponse(
            String theme,
            boolean dailyStreakReminders,
            boolean interviewReportAlerts,
            boolean newTestReleases,
            boolean weeklyProgressDigest,
            boolean emailNotifications
    ) {}

    public record UpdatePreferencesRequest(
            @Size(max = 20) String theme,
            Boolean dailyStreakReminders,
            Boolean interviewReportAlerts,
            Boolean newTestReleases,
            Boolean weeklyProgressDigest,
            Boolean emailNotifications
    ) {}

    public record OnboardingSubmitRequest(
            @NotBlank @Size(max = 60) String profileType,
            @NotBlank @Size(max = 40) String experienceBand,
            @Size(max = 150) String designation,
            @NotBlank @Size(max = 40) String preferredLanguage,
            @NotBlank @Size(max = 120) String targetRole,
            @Size(max = 200) String collegeOrCompany,
            @Size(max = 1000) String learningGoals
    ) {}

    public record SessionView(
            UUID id,
            String userAgent,
            String ipAddress,
            boolean revoked,
            Instant lastActiveAt,
            Instant expiresAt,
            Instant createdAt
    ) {}

    public record ChangePasswordRequest(
            @NotBlank(message = "Current password is required")
            String currentPassword,
            @NotBlank(message = "New password is required")
            @Size(min = 8, max = 128, message = "New password must be between 8 and 128 characters")
            String newPassword
    ) {}
}
