package com.interviewpilot.contest;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class ContestDtos {
    private ContestDtos() {}

    public record ViolationPolicyConfig(
            int maxWarnings,
            boolean requireFullscreenConsent,
            boolean logFullscreenExit,
            boolean logTabSwitch,
            boolean logFocusLoss,
            String penaltyAction,
            boolean preserveSubmissionsOnExit
    ) {
        public static ViolationPolicyConfig defaults() {
            return new ViolationPolicyConfig(3, true, true, true, true, "WARN_AND_FLAG", true);
        }
    }

    public record ContestSummaryView(
            String id,
            String slug,
            String title,
            String description,
            Instant startAt,
            Instant endAt,
            Instant registrationOpenAt,
            String timezone,
            String status, // UPCOMING | REGISTRATION_OPEN | LIVE | COMPLETED
            boolean published,
            boolean registered,
            long participantCount,
            int problemCount,
            long secondsUntilStart,
            long secondsRemaining,
            Instant serverNow,
            String recurringSlot,       // SATURDAY_1900_IST | SUNDAY_1000_IST | MANUAL
            String slotKey,             // e.g. 2026-12-12:SATURDAY_1900_IST
            String preparationStatus,   // READY | NEEDS_ATTENTION | FAILED
            String preparationError,
            ViolationPolicyConfig violationPolicy
    ) {}

    public record RecurringSlotOverview(
            String recurringSlot,
            String label,
            String recurrenceRule,
            String timezone,
            String contestId,
            String contestTitle,
            String status,
            String preparationStatus,
            Instant startAt,
            Instant endAt,
            int durationMinutes,
            int problemCount,
            List<String> difficultyDistribution,
            boolean registered,
            long secondsUntilStart,
            long secondsRemaining
    ) {}

    public record RecurringScheduleOverview(
            String timezone,
            Instant serverNow,
            RecurringSlotOverview saturdaySlot,
            RecurringSlotOverview sundaySlot
    ) {}

    public record ContestProblemView(
            String contestProblemId,
            int problemOrder,
            String problemId,
            String title,
            String difficultySlot,
            int points,
            String userStatus, // UNATTEMPTED | ATTEMPTED | SOLVED
            int pointsAwarded
    ) {}

    public record ContestDetailView(
            ContestSummaryView summary,
            String scoringRulesSummary,
            List<ContestProblemView> problems
    ) {}

    public record ContestRegistrationView(
            UUID registrationId,
            String contestId,
            UUID userId,
            Instant registeredAt,
            boolean alreadyRegistered
    ) {}

    public record ContestSubmitRequest(
            @NotBlank(message = "Programming language is required")
            String language,
            @NotBlank(message = "Source code cannot be empty")
            @Size(max = 65536)
            String sourceCode,
            @Size(max = 8192)
            String customInput
    ) {}

    public record ContestProblemResultView(
            int problemOrder,
            String problemId,
            String title,
            String difficultySlot,
            int maxPoints,
            int bestPointsAwarded,
            String status, // UNATTEMPTED | ATTEMPTED | PARTIAL | SOLVED
            int attempts,
            List<String> topics,
            String expectedTimeComplexity,
            String expectedSpaceComplexity,
            String editorial // Strictly null until contest status == COMPLETED
    ) {}

    public record ContestPostSummaryView(
            String contestId,
            String title,
            String status,
            Integer rank,
            long totalParticipants,
            int totalPoints,
            int maxPossiblePoints,
            int problemsSolved,
            int totalProblems,
            long totalPenaltyMinutes,
            boolean editorialsAvailable,
            List<ContestProblemResultView> problemResults,
            List<String> performanceInsights,
            List<String> recommendedRevisionTopics
    ) {}

    public record UserContestHistoryView(
            String contestId,
            String title,
            String status,
            Instant startAt,
            Instant endAt,
            Integer rank,
            long totalParticipants,
            int totalPoints,
            int problemsSolved,
            int totalProblems,
            long totalPenaltyMinutes
    ) {}

    public record ContestSubmissionView(
            UUID submissionId,
            String contestId,
            int problemOrder,
            String problemId,
            String problemTitle,
            String language,
            String status,
            int passedCases,
            int totalCases,
            int pointsAwarded,
            int runtimeMs,
            BigDecimal memoryMb,
            String executionEngine,
            Instant submittedAt
    ) {}

    public record LeaderboardEntryView(
            int rank,
            UUID userId,
            String username,
            int problemsSolved,
            int totalPoints,
            long totalPenaltyMinutes,
            Instant lastAcceptedAt,
            String contestStatus
    ) {}

    public record ContestNotificationPrefsView(
            boolean inAppEnabled,
            boolean browserPushEnabled,
            boolean emailEnabled,
            boolean dayOfEnabled,
            boolean remind30mEnabled,
            boolean remind5mEnabled
    ) {}

    public record UpdateContestNotificationPrefsRequest(
            Boolean inAppEnabled,
            Boolean browserPushEnabled,
            Boolean emailEnabled,
            Boolean dayOfEnabled,
            Boolean remind30mEnabled,
            Boolean remind5mEnabled
    ) {}

    public record ContestIntegrityEventRequest(
            @NotBlank @Size(max = 40) String eventType,
            @Size(max = 500) String details
    ) {}

    public record ContestIntegrityEventView(
            UUID id,
            String contestId,
            String eventType,
            String details,
            int warningNumber,
            int maxWarnings,
            boolean thresholdExceeded,
            boolean submissionsPreserved,
            Instant occurredAt
    ) {}

    public record ContestDraftRequest(
            @NotBlank String problemId,
            @NotBlank String language,
            @NotNull @Size(max = 65536) String sourceCode
    ) {}

    public record ContestDraftView(
            String contestId,
            String problemId,
            String language,
            String sourceCode,
            Instant updatedAt
    ) {}

    public record AdminContestRequest(
            @NotBlank @Size(max = 200) String title,
            @NotBlank @Size(max = 2000) String description,
            @NotNull Instant startAt,
            @NotNull Instant endAt,
            Instant registrationOpenAt,
            String timezone,
            Boolean published,
            @NotNull @Size(min = 4, max = 4, message = "A weekend contest must contain exactly 4 problems")
            List<String> problemIds
    ) {}

    public record AdminReplaceProblemsRequest(
            @NotNull @Size(min = 4, max = 4, message = "A contest must contain exactly 4 problems")
            List<String> problemIds
    ) {}

    public record AdminSyncRecurringResponse(
            String saturdayContestId,
            String saturdaySlotKey,
            String saturdayPreparationStatus,
            String sundayContestId,
            String sundaySlotKey,
            String sundayPreparationStatus,
            int newlyCreatedCount,
            Map<String, Object> serverClock
    ) {}
}
