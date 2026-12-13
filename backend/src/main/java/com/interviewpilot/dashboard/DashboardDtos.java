package com.interviewpilot.dashboard;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class DashboardDtos {

    private DashboardDtos() {}

    public record ProfileSnapshot(
            String fullName,
            String email,
            String profileType,
            String experienceBand,
            String designation,
            String targetRole,
            String preferredLanguage,
            String collegeOrCompany,
            int dailyGoalMinutes,
            boolean onboardingCompleted
    ) {}

    public record DashboardStats(
            long totalQuestionsAttempted,
            long totalCorrectAnswers,
            int overallAccuracyPercent,
            long aptitudeTestsCompleted,
            Integer aptitudeAvgAccuracy,
            long dsaProblemsSolved,
            long dsaTotalProblems,
            long dsaTotalSubmissions,
            long coreTopicsCompleted,
            long coreTopicsTotal,
            long lessonsCompleted,
            long lessonsTotal,
            long collegeUnitsCompleted,
            long collegeUnitsTotal,
            long systemDesignCompleted,
            long systemDesignTotal,
            long interviewsCompleted,
            Integer interviewAvgScore,
            int currentStreakDays,
            long totalPracticeSeconds,
            int overallReadinessPercent,
            String readinessTier,
            boolean hasAnyProgress
    ) {}

    public record SubscriptionSnapshot(
            String planId,
            String planName,
            String status,
            boolean proSubscriber,
            int interviewCredits,
            Instant currentPeriodEnd,
            List<String> activeEntitlementIds
    ) {}

    public record RecentActivityView(
            UUID id,
            String type,
            String title,
            String subtitle,
            String metric,
            int durationSec,
            String href,
            Instant timestamp
    ) {}

    public record RecentInterviewView(
            UUID reportId,
            UUID interviewId,
            String roleTitle,
            String interviewType,
            int overallScore,
            String verdict,
            int durationSpentMinutes,
            Instant completedAt
    ) {}

    public record RecommendedTaskView(
            String id,
            String category,
            String title,
            String reason,
            String duration,
            String href
    ) {}

    public record StudyCalendarDay(
            String date,
            int actionsCount,
            int practiceMinutes
    ) {}

    public record SelectedRoadmapSnapshot(
            String roadmapId,
            String title,
            String profileType,
            String experienceLevel,
            int completedStages,
            int totalStages,
            int progressPercent,
            String nextStageId,
            String nextStageTitle
    ) {}

    public record UpcomingContestSnapshot(
            String id,
            String title,
            String status,
            Instant startAt,
            Instant endAt,
            String timezone,
            boolean registered,
            long participantCount
    ) {}

    public record DashboardOverviewResponse(
            ProfileSnapshot profile,
            DashboardStats stats,
            SubscriptionSnapshot subscription,
            List<RecentActivityView> recentActivities,
            List<RecentInterviewView> recentInterviews,
            List<RecommendedTaskView> recommendedTasks,
            List<StudyCalendarDay> studyCalendar,
            List<String> completedLessonIds,
            List<String> completedCoreTopicIds,
            List<String> completedSystemDesignIds,
            List<String> completedCollegeUnitIds,
            SelectedRoadmapSnapshot selectedRoadmap,
            UpcomingContestSnapshot upcomingContest
    ) {}
}
