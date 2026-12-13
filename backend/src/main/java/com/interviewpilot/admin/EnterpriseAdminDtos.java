package com.interviewpilot.admin;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Strongly typed DTOs for the complete InterviewPilot AI Admin Management System.
 */
public final class EnterpriseAdminDtos {

    private EnterpriseAdminDtos() {}

    // =========================================================================
    // 1. Admin Dashboard Overview
    // =========================================================================

    public record PlatformOverviewStats(
            long totalRegisteredUsers,
            long activeUsers,
            long newRegistrations,
            long suspendedAccounts,
            long collegeStudents,
            long workingProfessionals,
            long dailyActiveUsers,
            long monthlyActiveUsers
    ) {}

    public record RevenueOverviewStats(
            long totalRevenueInr,
            long periodRevenueInr,
            long successfulTransactions,
            long failedTransactions,
            long activeSubscriptions,
            long expiredSubscriptions,
            long refundedTransactions,
            long refundedAmountInr
    ) {}

    public record PopularTopicItem(String topic, long activityCount) {}

    public record LearningAnalyticsStats(
            long totalDsaAttempts,
            long problemsSolved,
            long aptitudeAttempts,
            long mockInterviewsCompleted,
            long resumeAnalyses,
            long contestParticipations,
            List<PopularTopicItem> mostPopularSubjects
    ) {}

    public record PlatformHealthStats(
            String applicationStatus,
            boolean databaseConnected,
            boolean aiProviderConfigured,
            String aiActiveProvider,
            String aiActiveModel,
            String storageProvider,
            String paymentProvider,
            boolean adminBootstrapClosed,
            long unreadAdminNotifications,
            List<Map<String, Object>> recentSystemEvents
    ) {}

    public record AdminDashboardResponse(
            String range,
            Instant from,
            Instant to,
            PlatformOverviewStats platformOverview,
            RevenueOverviewStats revenueOverview,
            LearningAnalyticsStats learningAnalytics,
            PlatformHealthStats platformHealth
    ) {}

    // =========================================================================
    // 2. User Management & Detail
    // =========================================================================

    public record AdminUserRow(
            UUID id,
            String fullName,
            String email,
            String userType,
            Set<String> roles,
            String status,
            String subscriptionStatus,
            String activePlanName,
            int interviewCredits,
            Instant createdAt,
            Instant lastLoginAt
    ) {}

    public record AdminUserDetailView(
            UUID id,
            String fullName,
            String email,
            String authProvider,
            String status,
            boolean emailVerified,
            Set<String> roles,
            Set<String> permissions,
            String userType,
            String education,
            String collegeOrCompany,
            String targetRole,
            String experienceBand,
            String preferredLanguage,
            int interviewCredits,
            String subscriptionStatus,
            String activePlanName,
            Instant subscriptionEndsAt,
            List<Map<String, Object>> entitlements,
            long dsaAttempts,
            long dsaSolved,
            long aptitudeAttempts,
            long resumeDocumentsCount,
            Integer latestResumeAtsScore,
            long mockInterviewsCount,
            long contestParticipationsCount,
            Instant createdAt,
            Instant lastLoginAt
    ) {}

    public record CreateStaffUserRequest(
            @NotBlank @Size(min = 2, max = 150) String fullName,
            @NotBlank @Email String email,
            @NotBlank @Size(min = 12, max = 128) String password,
            @NotEmpty Set<String> roles
    ) {}

    public record DeleteUserWorkflowRequest(
            @NotBlank String reason,
            boolean confirmed
    ) {}

    // =========================================================================
    // 3. Roles & Permissions
    // =========================================================================

    public record PermissionView(
            String id,
            String name,
            String category,
            String description
    ) {}

    public record RoleWithPermissionsView(
            UUID id,
            String name,
            String description,
            long assignedUsersCount,
            List<String> permissions
    ) {}

    public record UpdateRolePermissionsRequest(
            @NotEmpty Set<String> permissionIds
    ) {}

    // =========================================================================
    // 4. Content & Contest Management
    // =========================================================================

    public record UpdateContentStatusRequest(
            @NotBlank String status // DRAFT | PUBLISHED | ARCHIVED
    ) {}

    public record AdminContestRequest(
            @NotBlank String title,
            @NotBlank String description,
            @NotBlank String startTimeIso,
            @NotBlank String endTimeIso,
            String difficultyMix,
            List<String> problemIds,
            String status // UPCOMING | REGISTRATION_OPEN | LIVE | COMPLETED
    ) {}

    public record CancelContestRequest(
            @NotBlank String reason
    ) {}

    public record UpdateResumeTemplateAdminRequest(
            String name,
            String shortDescription,
            String category,
            String candidateLevel,
            String atsCompatibility,
            Integer atsScoreRating,
            String atsNotes,
            Boolean isPremium,
            Boolean enabled,
            String contentStatus
    ) {}

    // =========================================================================
    // 5. Support Desk
    // =========================================================================

    public record CreateSupportTicketRequest(
            @NotBlank @Size(max = 200) String subject,
            String category,
            String priority,
            @NotBlank @Size(min = 10, max = 4000) String message
    ) {}

    public record UpdateSupportTicketRequest(
            String status, // OPEN | IN_PROGRESS | WAITING_FOR_USER | RESOLVED | CLOSED
            String priority,
            UUID assignedToUserId,
            String publicResponse
    ) {}

    public record AddSupportNoteRequest(
            @NotBlank @Size(max = 3000) String note,
            boolean internalOnly
    ) {}

    public record SupportNoteView(
            UUID id,
            UUID authorUserId,
            String authorEmail,
            boolean internalOnly,
            String note,
            Instant createdAt
    ) {}

    public record SupportTicketView(
            UUID id,
            UUID userId,
            String userEmail,
            String userName,
            String subject,
            String category,
            String priority,
            String status,
            String message,
            UUID assignedToUserId,
            String assignedToEmail,
            String publicResponse,
            List<SupportNoteView> notes,
            Instant createdAt,
            Instant updatedAt,
            Instant resolvedAt
    ) {}

    // =========================================================================
    // 6. Platform Settings & Admin Notifications
    // =========================================================================

    public record PlatformSettingView(
            String key,
            String value,
            String category,
            String description,
            Instant updatedAt
    ) {}

    public record UpdatePlatformSettingRequest(
            @NotBlank String value
    ) {}

    public record AdminNotificationView(
            UUID id,
            String eventType,
            String severity,
            String title,
            String message,
            String targetType,
            String targetId,
            boolean read,
            Instant createdAt
    ) {}

    public record AdminAuditLogItem(
            UUID id,
            UUID actorUserId,
            String actorEmail,
            String action,
            String targetType,
            String targetId,
            String ipAddress,
            String correlationId,
            String detailsJson,
            Instant createdAt
    ) {}

    // =========================================================================
    // 7. Analytics & Reports
    // =========================================================================

    public record TimeBucketMetric(String label, long count, long amountInr) {}

    public record AdminAnalyticsReportView(
            String range,
            Instant from,
            Instant to,
            PlatformOverviewStats users,
            RevenueOverviewStats revenue,
            LearningAnalyticsStats learning,
            List<TimeBucketMetric> registrationTrend,
            List<TimeBucketMetric> revenueTrend,
            List<Map<String, Object>> couponPerformance
    ) {}
}
