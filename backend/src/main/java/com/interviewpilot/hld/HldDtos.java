package com.interviewpilot.hld;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class HldDtos {

    private HldDtos() {}

    public record RecommendedLessonView(
            String kind,
            String id,
            String title,
            String subtitle,
            String href
    ) {}

    public record RecentlyStudiedItemView(
            String kind,
            String id,
            String title,
            String subtitle,
            String href,
            boolean completed,
            int progressPercent,
            Instant studiedAt
    ) {}

    public record HldOverviewView(
            int totalTopics,
            int totalConcepts,
            int completedConcepts,
            int totalInterviewQuestions,
            int practicedInterviewQuestions,
            int totalDesignExamples,
            int completedDesignExamples,
            int totalPracticeExercises,
            int completedPracticeExercises,
            int averagePracticeScore,
            int overallProgressPercent,
            int bookmarkCount,
            RecommendedLessonView recommendedNext,
            List<RecentlyStudiedItemView> recentlyStudied
    ) {}

    public record HldConceptSummaryView(
            String id,
            String topicId,
            String slug,
            String categoryGroup,
            String title,
            String difficulty,
            int readMinutes,
            int sortOrder,
            String summary,
            boolean completed,
            int readingProgressPct,
            boolean bookmarked
    ) {}

    public record HldTopicWithConceptsView(
            String id,
            String slug,
            int moduleNumber,
            String title,
            String subtitle,
            String description,
            int estimatedMinutes,
            int completedConcepts,
            int totalConcepts,
            List<HldConceptSummaryView> concepts
    ) {}

    public record HldConceptNavLink(
            String id,
            String slug,
            String title,
            String topicTitle
    ) {}

    public record HldConceptDetailView(
            String id,
            String topicId,
            String topicTitle,
            int moduleNumber,
            String slug,
            String categoryGroup,
            String title,
            String difficulty,
            int readMinutes,
            String summary,
            Map<String, Object> content,
            boolean completed,
            int readingProgressPct,
            String notes,
            boolean bookmarked,
            HldConceptNavLink previousConcept,
            HldConceptNavLink nextConcept
    ) {}

    public record ConceptProgressRequest(
            Boolean completed,
            @Min(0) @Max(100) Integer readingProgressPct,
            @Size(max = 20000) String notes
    ) {}

    public record ConceptProgressResponse(
            String conceptId,
            boolean completed,
            int readingProgressPct,
            String notes,
            Instant updatedAt
    ) {}

    public record InterviewQuestionSummaryView(
            String id,
            String category,
            String topicSlug,
            String difficulty,
            String questionTitle,
            String whatInterviewerExpects,
            boolean hasDiagram,
            boolean practiced,
            String confidenceLevel,
            boolean bookmarked
    ) {}

    public record InterviewQuestionDetailView(
            String id,
            String category,
            String topicSlug,
            String difficulty,
            String questionTitle,
            String whatInterviewerExpects,
            String detailedExplanation,
            List<String> stepByStepReasoning,
            String interviewReadyAnswer,
            String realWorldExample,
            String diagramMermaid,
            List<String> tradeOffs,
            List<String> followUpQuestions,
            List<String> commonMistakes,
            boolean practiced,
            String confidenceLevel,
            String notes,
            boolean bookmarked
    ) {}

    public record InterviewQuestionCatalogResponse(
            List<InterviewQuestionSummaryView> items,
            int page,
            int size,
            long totalElements,
            int totalPages,
            Map<String, Long> categoryCounts,
            int practicedCount,
            int totalCount
    ) {}

    public record QuestionProgressRequest(
            Boolean practiced,
            @Size(max = 20) String confidenceLevel,
            @Size(max = 10000) String notes
    ) {}

    public record QuestionProgressResponse(
            String questionId,
            boolean practiced,
            String confidenceLevel,
            String notes,
            Instant updatedAt
    ) {}

    public record DesignExampleSummaryView(
            String id,
            String problemId,
            String slug,
            String title,
            String subtitle,
            String difficulty,
            int estimatedMinutes,
            List<String> conceptsCovered,
            boolean completed,
            int currentStep,
            int submissionCount,
            boolean bookmarked
    ) {}

    public record DesignExampleDetailView(
            String id,
            String problemId,
            String slug,
            String title,
            String subtitle,
            String difficulty,
            int estimatedMinutes,
            List<String> conceptsCovered,
            Map<String, Object> walkthrough,
            boolean completed,
            int currentStep,
            String notes,
            boolean bookmarked
    ) {}

    public record ExampleProgressRequest(
            Boolean completed,
            @Min(1) @Max(10) Integer currentStep,
            @Size(max = 20000) String notes
    ) {}

    public record ExampleProgressResponse(
            String exampleId,
            boolean completed,
            int currentStep,
            String notes,
            Instant updatedAt
    ) {}

    public record DesignSubmissionRequest(
            @NotBlank @Size(min = 30, max = 40000) String designNotes,
            @Size(max = 20000) String diagramMermaid,
            Map<String, Object> diagram,
            @Size(max = 240) String diagramFileName,
            @Size(max = 1500000) String diagramFileData
    ) {}

    public record DesignSubmissionView(
            UUID id,
            String exampleId,
            String designNotes,
            String diagramMermaid,
            Map<String, Object> diagram,
            String diagramFileName,
            String diagramFileData,
            Map<String, Object> evaluationRubric,
            boolean complete,
            int score,
            Instant submittedAt
    ) {}

    public record PracticeExerciseView(
            String id,
            String exerciseType,
            String topicSlug,
            String difficulty,
            String title,
            String prompt,
            String diagramMermaid,
            List<String> options,
            String linkedExampleId,
            int attemptsCount,
            Integer bestScore,
            boolean solved,
            boolean bookmarked
    ) {}

    public record PracticeSubmitRequest(
            Integer selectedOptionIndex,
            @Size(max = 30000) String submittedText,
            @Size(max = 15000) String diagramMermaid
    ) {}

    public record PracticeSubmitResponse(
            UUID attemptId,
            String exerciseId,
            String exerciseType,
            boolean correct,
            int score,
            int maxScore,
            Integer correctOptionIndex,
            String modelAnswer,
            String detailedExplanation,
            Map<String, Object> feedback,
            Instant attemptedAt
    ) {}

    public record PracticeAttemptHistoryItem(
            UUID attemptId,
            String exerciseId,
            String exerciseTitle,
            String exerciseType,
            String topicSlug,
            boolean correct,
            int score,
            int maxScore,
            Instant attemptedAt
    ) {}

    public record HldBookmarkToggleRequest(
            @NotBlank @Size(max = 140) String itemKey,
            @NotBlank @Size(max = 200) String title,
            @Size(max = 280) String subtitle,
            @NotBlank @Size(max = 280) String href
    ) {}

    public record HldBookmarkView(
            String itemKey,
            String title,
            String subtitle,
            String href,
            boolean bookmarked
    ) {}
}
