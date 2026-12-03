package com.interviewpilot.systemdesign;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class SystemDesignDtos {

    private SystemDesignDtos() {}

    public record CategoryView(
            String id,
            String name,
            String description,
            long topicCount,
            long problemCount
    ) {}

    public record TopicSummaryView(
            String id,
            String categoryId,
            String title,
            String shortDescription,
            String difficulty,
            int readMinutes,
            List<String> tags,
            boolean isFree,
            int priceInr,
            String accessStatus,
            boolean unlocked,
            boolean completed
    ) {}

    public record TopicDetailView(
            String id,
            String categoryId,
            String title,
            String shortDescription,
            String difficulty,
            int readMinutes,
            List<String> tags,
            Map<String, Object> learnConcepts,
            Map<String, Object> diagramMetadata,
            List<Map<String, Object>> interviewQuestions,
            List<Map<String, Object>> howToExplain,
            List<String> redFlags,
            boolean isFree,
            int priceInr,
            String accessStatus,
            boolean unlocked,
            boolean completed,
            String userNotes
    ) {}

    public record ProblemSummaryView(
            String id,
            String categoryId,
            String title,
            String subtitle,
            String difficulty,
            int estimatedMinutes,
            List<String> tags,
            boolean isFree,
            int priceInr,
            String accessStatus,
            boolean unlocked,
            boolean completed
    ) {}

    public record ProblemDetailView(
            String id,
            String categoryId,
            String title,
            String subtitle,
            String difficulty,
            int estimatedMinutes,
            List<String> tags,
            String problemStatement,
            Map<String, Object> details,
            boolean isFree,
            int priceInr,
            String accessStatus,
            boolean unlocked,
            boolean completed,
            String userNotes
    ) {}

    public record ProgressUpdateRequest(
            Boolean completed,
            @Size(max = 20000) String notes
    ) {}

    public record ProgressUpdateResponse(
            String itemId,
            String categoryId,
            boolean completed,
            String notes,
            Instant updatedAt
    ) {}

    public record PracticeSubmissionRequest(
            @NotBlank(message = "Design notes are required")
            @Size(max = 50000)
            String designNotes,
            Map<String, Object> diagram
    ) {}

    public record PracticeSubmissionView(
            UUID id,
            String problemId,
            String designNotes,
            Map<String, Object> diagram,
            Map<String, Object> rubricChecklist,
            Instant submittedAt
    ) {}
}
