package com.interviewpilot.roadmap;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;
import java.util.Map;

public final class RoadmapDtos {
    private RoadmapDtos() {}

    public record RoadmapSummaryView(
            String id,
            String slug,
            String profileType,
            String experienceLevel,
            String title,
            String subtitle,
            String description,
            int estimatedWeeks,
            int totalStages,
            int completedStages,
            int progressPercent,
            boolean selected
    ) {}

    public record RoadmapSelectionRequest(
            @NotBlank(message = "Profile type is required")
            String profileType,
            String experienceLevel
    ) {}

    public record RoadmapSelectionView(
            String profileType,
            String experienceLevel,
            String roadmapId,
            String roadmapTitle,
            int completedStages,
            int totalStages,
            int progressPercent,
            String nextStageId,
            String nextStageTitle,
            Instant updatedAt
    ) {}

    public record PlatformModuleLink(
            String label,
            String href
    ) {}

    public record RoadmapResourceView(
            String id,
            String title,
            String sourceName,
            String originalUrl,
            String resourceType
    ) {}

    public record RoadmapDsaLinkView(
            String id,
            String title,
            String difficulty,
            boolean solved
    ) {}

    public record RoadmapMiniProjectView(
            String title,
            String scope,
            List<String> deliverables
    ) {}

    public record RoadmapTopicDetailView(
            String id,
            String title,
            String whatItIs,
            String whyImportant,
            String whatToUnderstand,
            List<String> subtopics,
            String whatToPractice,
            List<String> commonMistakes,
            String targetDepth,
            List<String> interviewQuestions,
            boolean completed,
            Instant completedAt
    ) {}

    public record AssessmentQuestionPublicView(
            String id,
            String prompt,
            List<String> options
    ) {}

    public record StageAssessmentView(
            int passingScorePercent,
            List<AssessmentQuestionPublicView> questions,
            Integer lastScorePercent,
            Boolean passed,
            int attemptsCount,
            Instant lastCompletedAt
    ) {}

    public record RoadmapStageView(
            String id,
            int stageNumber,
            String title,
            String learningObjective,
            String whatToLearn,
            String whyItMatters,
            List<String> prerequisites,
            List<String> recommendedOrder,
            String estimatedDuration,
            String dailyTarget,
            String weeklyTarget,
            List<String> practiceTasks,
            List<RoadmapDsaLinkView> dsaQuestions,
            RoadmapMiniProjectView miniProject,
            String revisionPlan,
            StageAssessmentView assessment,
            List<String> completionCriteria,
            String expectedOutcome,
            String nextStageRecommendation,
            List<RoadmapTopicDetailView> topics,
            int completedTopicsCount,
            int totalTopicsCount,
            List<String> checklist,
            List<String> completedChecklist,
            List<PlatformModuleLink> platformModules,
            List<RoadmapResourceView> externalResources,
            boolean completed,
            String state,
            Instant completedAt
    ) {}

    public record PersonalizedRoadmapContext(
            String designation,
            String experienceBand,
            List<String> targetCompanies,
            String weeklyGoalSummary,
            int topicsCompletedThisWeek,
            int pendingTopicsCount,
            List<String> upcomingMilestones,
            List<String> revisionReminders,
            String missedTargetsNotice
    ) {}

    public record RoadmapDetailView(
            String id,
            String slug,
            String profileType,
            String experienceLevel,
            String title,
            String subtitle,
            String description,
            int estimatedWeeks,
            int totalStages,
            int completedStages,
            int progressPercent,
            int totalTopics,
            int completedTopics,
            int topicProgressPercent,
            String resumeStageId,
            String resumeStageTitle,
            PersonalizedRoadmapContext personalizedContext,
            List<RoadmapStageView> stages
    ) {}

    public record StageProgressRequest(
            Boolean completed,
            List<String> completedChecklist
    ) {}

    public record StageProgressResponse(
            String roadmapId,
            String stageId,
            boolean completed,
            List<String> completedChecklist,
            int completedStages,
            int totalStages,
            int progressPercent
    ) {}

    public record TopicProgressRequest(
            @NotNull Boolean completed
    ) {}

    public record TopicProgressResponse(
            String roadmapId,
            String stageId,
            String topicId,
            boolean completed,
            int completedTopicsInStage,
            int totalTopicsInStage,
            int totalRoadmapCompletedTopics,
            int totalRoadmapTopics,
            int topicProgressPercent
    ) {}

    public record SubmitStageAssessmentRequest(
            @NotNull Map<String, Integer> answers
    ) {}

    public record AssessmentQuestionFeedback(
            String questionId,
            String prompt,
            Integer selectedIndex,
            int correctIndex,
            boolean correct,
            String explanation
    ) {}

    public record SubmitStageAssessmentResponse(
            String roadmapId,
            String stageId,
            int scorePercent,
            int correctCount,
            int totalQuestions,
            int passingScorePercent,
            boolean passed,
            int attemptsCount,
            List<AssessmentQuestionFeedback> feedback
    ) {}
}
