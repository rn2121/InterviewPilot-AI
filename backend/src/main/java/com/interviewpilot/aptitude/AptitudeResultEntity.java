package com.interviewpilot.aptitude;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "aptitude_results")
public class AptitudeResultEntity {
    @Id
    private UUID id;

    @Column(name = "attempt_id", nullable = false, unique = true)
    private UUID attemptId;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "test_id", nullable = false, length = 120)
    private String testId;

    @Column(name = "total_questions", nullable = false)
    private int totalQuestions;

    @Column(nullable = false)
    private int attempted;

    @Column(nullable = false)
    private int correct;

    @Column(nullable = false)
    private int incorrect;

    @Column(nullable = false)
    private int unanswered;

    @Column(nullable = false, precision = 8, scale = 2)
    private BigDecimal score;

    @Column(name = "max_score", nullable = false, precision = 8, scale = 2)
    private BigDecimal maxScore;

    @Column(name = "accuracy_percent", nullable = false)
    private int accuracyPercent;

    @Column(name = "time_taken_seconds", nullable = false)
    private int timeTakenSeconds;

    @Column(name = "topic_breakdown_json", nullable = false, columnDefinition = "TEXT")
    private String topicBreakdownJson = "[]";

    @Column(name = "completed_at", nullable = false)
    private Instant completedAt = Instant.now();

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getAttemptId() { return attemptId; }
    public void setAttemptId(UUID attemptId) { this.attemptId = attemptId; }
    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public String getTestId() { return testId; }
    public void setTestId(String testId) { this.testId = testId; }
    public int getTotalQuestions() { return totalQuestions; }
    public void setTotalQuestions(int totalQuestions) { this.totalQuestions = totalQuestions; }
    public int getAttempted() { return attempted; }
    public void setAttempted(int attempted) { this.attempted = attempted; }
    public int getCorrect() { return correct; }
    public void setCorrect(int correct) { this.correct = correct; }
    public int getIncorrect() { return incorrect; }
    public void setIncorrect(int incorrect) { this.incorrect = incorrect; }
    public int getUnanswered() { return unanswered; }
    public void setUnanswered(int unanswered) { this.unanswered = unanswered; }
    public BigDecimal getScore() { return score; }
    public void setScore(BigDecimal score) { this.score = score; }
    public BigDecimal getMaxScore() { return maxScore; }
    public void setMaxScore(BigDecimal maxScore) { this.maxScore = maxScore; }
    public int getAccuracyPercent() { return accuracyPercent; }
    public void setAccuracyPercent(int accuracyPercent) { this.accuracyPercent = accuracyPercent; }
    public int getTimeTakenSeconds() { return timeTakenSeconds; }
    public void setTimeTakenSeconds(int timeTakenSeconds) { this.timeTakenSeconds = timeTakenSeconds; }
    public String getTopicBreakdownJson() { return topicBreakdownJson; }
    public void setTopicBreakdownJson(String topicBreakdownJson) { this.topicBreakdownJson = topicBreakdownJson; }
    public Instant getCompletedAt() { return completedAt; }
    public void setCompletedAt(Instant completedAt) { this.completedAt = completedAt; }
}
