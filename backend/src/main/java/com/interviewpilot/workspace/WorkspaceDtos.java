package com.interviewpilot.workspace;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;

public final class WorkspaceDtos {
    private WorkspaceDtos() {}

    public record WorkspaceProfileSnapshot(
            String fullName,
            String email,
            String profileType,
            String experienceBand,
            String designation,
            String targetRole,
            String collegeOrCompany,
            Integer graduationYear,
            String preferredLanguage,
            boolean onboardingCompleted
    ) {}

    public record PersonalizedStageView(
            String id,
            int stageNumber,
            String title,
            String description,
            List<String> learningObjectives,
            String estimatedDuration,
            int completionPercent,
            String status, // NOT_STARTED | IN_PROGRESS | COMPLETED | NEEDS_IMPROVEMENT
            String statusReason,
            String continueHref,
            String continueLabel,
            List<String> checklist,
            List<String> completedChecklist,
            Instant completedAt
    ) {}

    public record PersonalizedRoadmapView(
            String roadmapId,
            String slug,
            String title,
            String subtitle,
            int estimatedWeeks,
            int totalStages,
            int completedStages,
            int remainingStages,
            int progressPercent,
            String resumeStageId,
            String resumeStageTitle,
            String resumeStageHref,
            List<PersonalizedStageView> stages
    ) {}

    public record ModuleHealthItem(
            String moduleKey,
            String label,
            String status, // STRONG | GOOD_PROGRESS | NEEDS_IMPROVEMENT | NOT_STARTED
            int progressPercent,
            Integer accuracyPercent,
            int completedCount,
            int totalCount,
            String summary,
            String nextActionLabel,
            String nextActionHref,
            boolean hasEvidence
    ) {}

    public record ImprovementSummaryView(
            int overallCompletionPercent,
            int completedStages,
            int remainingStages,
            List<ModuleHealthItem> areas,
            String focusNextTitle,
            String focusNextReason,
            String focusNextHref,
            boolean hasAssessmentHistory,
            String dataTransparencyNote
    ) {}

    public record AptitudeModuleMetrics(
            int totalTopics,
            int completedTopics,
            int remainingTopics,
            int totalTests,
            int testsAttempted,
            int testsRemaining,
            Integer accuracyPercent,
            List<String> strongTopics,
            List<String> weakTopics,
            String continueHref
    ) {}

    public record CoreSubjectsModuleMetrics(
            int totalSubjects,
            int totalTopics,
            int completedTopics,
            int remainingTopics,
            int progressPercent,
            Map<String, Integer> progressBySubjectId,
            String continueHref
    ) {}

    public record DsaModuleMetrics(
            int totalTopics,
            int completedTopics,
            int totalProblems,
            int problemsSolved,
            int problemsRemaining,
            int totalSubmissions,
            Integer acceptanceRatePercent,
            int bookmarkedCount,
            Map<String, Integer> solvedByDifficulty,
            Map<String, Integer> totalByDifficulty,
            List<String> weakTopics,
            String continueHref
    ) {}

    public record SystemDesignModuleMetrics(
            String track, // LLD | HLD
            int totalTopics,
            int completedTopics,
            int totalConcepts,
            int completedConcepts,
            int practiceCompleted,
            int totalPractice,
            int revisionSessionsCount,
            int progressPercent,
            String continueHref
    ) {}

    public record ModuleProgressBundle(
            AptitudeModuleMetrics aptitude,
            CoreSubjectsModuleMetrics coreSubjects,
            DsaModuleMetrics dsa,
            SystemDesignModuleMetrics lld,
            SystemDesignModuleMetrics hld,
            int mockInterviewsCompleted,
            Integer mockInterviewAvgScore
    ) {}

    public record ProfessionalHighlightsView(
            String experienceTier,
            boolean managerialEligible,
            boolean hasUploadedResume,
            int managerialInterviewsCompleted,
            Integer latestManagerialScore,
            int systemDesignCombinedPercent,
            int interviewReadinessScore,
            String nextHighImpactAction,
            String nextHighImpactHref
    ) {}

    public record ContinueLearningItem(
            String id,
            String moduleKey,
            String moduleLabel,
            String title,
            int progressPercent,
            String status,
            Instant lastActivityAt,
            String href
    ) {}

    public record WeeklyActivityDay(
            String date,
            String dayLabel,
            int activitiesCount,
            int topicsCompleted,
            int assessmentsCount,
            int practiceCount,
            int minutesStudied
    ) {}

    public record RecommendedStepItem(
            String title,
            String reason,
            String moduleKey,
            String actionKind, // LEARN | REVISION | PRACTICE | TEST | INTERVIEW | REPORTS
            String ctaLabel,
            String href
    ) {}

    public record PersonalizedWorkspaceResponse(
            String workspaceMode, // STUDENT | PROFESSIONAL
            WorkspaceProfileSnapshot profile,
            boolean managerialEligible,
            PersonalizedRoadmapView roadmap,
            ImprovementSummaryView improvementSummary,
            ModuleProgressBundle modules,
            ProfessionalHighlightsView professionalHighlights,
            int streakDays,
            long totalPracticeMinutes,
            int totalRevisionsCount,
            int totalTopicsCompleted,
            int totalTestsAttempted,
            int overallPreparationPercent,
            List<ContinueLearningItem> continueLearning,
            List<WeeklyActivityDay> weeklyActivity,
            List<RecommendedStepItem> recommendedNextSteps
    ) {}

    public record TopicLearningProgressView(
            String moduleKey,
            String topicKey,
            String topicTitle,
            String learnStatus,
            String revisionStatus,
            int revisionCount,
            int testAttempts,
            Integer bestTestScore,
            Integer lastTestScore,
            String completionStatus,
            Instant lastActivityAt
    ) {}

    public record RecordTopicActionRequest(
            @NotBlank @Size(max = 40) String moduleKey,
            @NotBlank @Size(max = 120) String topicKey,
            @Size(max = 200) String topicTitle,
            @NotBlank @Size(max = 32) String actionType, // LEARN_PROGRESS | LEARN_COMPLETE | REVISION_COMPLETE | TEST_RESULT
            @Min(0) @Max(100) Integer scorePercent,
            @Size(max = 500) String notesReviewed,
            @Min(0) @Max(14400) Integer durationSeconds
    ) {}

    public record ModuleDetailProgressResponse(
            String moduleKey,
            ModuleHealthItem summary,
            AptitudeModuleMetrics aptitude,
            CoreSubjectsModuleMetrics coreSubjects,
            DsaModuleMetrics dsa,
            SystemDesignModuleMetrics systemDesign,
            List<TopicLearningProgressView> topicProgress
    ) {}

    public record TrendPoint(
            String dateLabel,
            Integer accuracyPercent,
            int activityCount,
            int minutesStudied
    ) {}

    public record RecentActivityItem(
            String id,
            String type,
            String title,
            String subtitle,
            String metric,
            String href,
            Instant createdAt
    ) {}

    public record TopicNoteView(
            String id,
            String moduleKey,
            String topicKey,
            String topicTitle,
            String content,
            Instant updatedAt
    ) {}

    public record SaveTopicNoteRequest(
            @NotBlank @Size(max = 40) String moduleKey,
            @NotBlank @Size(max = 120) String topicKey,
            @Size(max = 200) String topicTitle,
            @NotBlank @Size(max = 8000) String content
    ) {}

    public record PersonalizedReportResponse(
            String workspaceMode,
            WorkspaceProfileSnapshot profile,
            PersonalizedRoadmapView roadmap,
            ModuleProgressBundle modules,
            List<ModuleHealthItem> moduleHealth,
            int streakDays,
            long totalPracticeMinutes,
            int totalRevisionsCount,
            int totalAssessmentsSubmitted,
            Integer overallAssessmentAccuracy,
            List<String> strongTopics,
            List<String> weakTopics,
            List<TrendPoint> improvementTrends,
            List<RecentActivityItem> recentActivity,
            List<String> recommendedNextSteps,
            boolean hasSufficientHistory,
            String honestyNote
    ) {}
}
