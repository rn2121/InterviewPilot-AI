package com.interviewpilot.aptitude;

import jakarta.validation.constraints.NotBlank;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class AptitudeDtos {
    private AptitudeDtos() {}

    public record CategoryView(
            String id,
            String name,
            String shortName,
            String description,
            String icon,
            String accentColor,
            int topicsCount
    ) {}

    public record TopicView(
            String id,
            String categoryId,
            String name,
            String description,
            int estimatedMinutes,
            String difficulty,
            List<String> focusSkills
    ) {}

    public record TestSummaryView(
            String id,
            String categoryId,
            String topicId,
            String moduleKind,
            int testNumber,
            String title,
            String description,
            int questionCount,
            int durationMinutes,
            BigDecimal marksPerQuestion,
            BigDecimal negativeMarking,
            BigDecimal totalMarks,
            String difficulty,
            String pricingTier,
            boolean isFree,
            int priceInr,
            List<String> tags,
            List<String> instructions,
            String accessStatus,
            boolean unlocked
    ) {}

    /** Never exposes correctIndex or explanation before test submission. */
    public record AttemptQuestionView(
            String id,
            String topicName,
            String question,
            List<String> options,
            String difficulty,
            Integer selectedIndex,
            boolean markedForReview
    ) {}

    /** Returned ONLY after attempt is SUBMITTED. */
    public record GradedQuestionReview(
            String id,
            String topicName,
            String question,
            List<String> options,
            Integer selectedIndex,
            int correctIndex,
            boolean correct,
            boolean markedForReview,
            String explanation,
            String shortcutTip
    ) {}

    public record AttemptSessionResponse(
            UUID attemptId,
            String testId,
            String testTitle,
            String status,
            Instant startedAt,
            Instant expiresAt,
            long remainingSeconds,
            List<AttemptQuestionView> questions
    ) {}

    public record SaveAnswerRequest(
            @NotBlank String questionId,
            Integer selectedIndex,
            Boolean markedForReview
    ) {}

    public record SubmitAttemptRequest(
            Map<String, Integer> answers,
            List<String> markedForReview
    ) {}

    public record TopicScoreItem(String topic, int correct, int total, int accuracy) {}

    public record AttemptResultResponse(
            UUID attemptId,
            String testId,
            String testTitle,
            String status,
            int totalQuestions,
            int attempted,
            int correct,
            int incorrect,
            int unanswered,
            BigDecimal score,
            BigDecimal maxScore,
            int accuracyPercent,
            int timeTakenSeconds,
            Instant completedAt,
            List<TopicScoreItem> topicBreakdown,
            List<GradedQuestionReview> review
    ) {}
}
