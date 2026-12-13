package com.interviewpilot.dsa;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class DsaDtos {

    private DsaDtos() {}

    public record DsaTopicView(
            String id,
            String name,
            long problemCount,
            long solvedCount,
            long easyCount,
            long mediumCount,
            long hardCount,
            int completionPercent
    ) {}

    public record DsaProblemSummaryView(
            String id,
            int problemNumber,
            String title,
            String slug,
            String difficulty,
            List<String> topics,
            String subtopic,
            List<String> companies,
            BigDecimal acceptanceRate,
            int estimatedMinutes,
            String externalUrl,
            boolean isFree,
            int priceInr,
            String accessStatus,
            boolean unlocked,
            String userStatus, // UNATTEMPTED | ATTEMPTED | SOLVED
            int attemptsCount,
            Integer bestRuntimeMs,
            boolean bookmarked
    ) {}

    public record DsaPublicTestCaseView(
            String id,
            String input,
            String expectedOutput,
            String explanation
    ) {}

    public record SimilarProblemView(
            String id,
            int problemNumber,
            String title,
            String difficulty,
            List<String> topics
    ) {}

    public record DsaProblemDetailView(
            String id,
            int problemNumber,
            String title,
            String slug,
            String difficulty,
            List<String> topics,
            String subtopic,
            List<String> companies,
            BigDecimal acceptanceRate,
            int estimatedMinutes,
            String timeComplexityHint,
            String spaceComplexityHint,
            String externalUrl,
            String description,
            String inputFormat,
            String outputFormat,
            List<String> constraints,
            List<Map<String, Object>> examples,
            List<String> edgeCases,
            List<String> acceptanceCriteria,
            List<String> hints,
            Map<String, String> starterCode,
            String approachSummary,   // null until solved or explicitly revealed
            String editorialMarkdown, // null until solved or explicitly revealed
            boolean editorialUnlocked,
            boolean isFree,
            int priceInr,
            String accessStatus,
            boolean unlocked,
            String userStatus,
            List<DsaPublicTestCaseView> sampleTestCases,
            int hiddenTestCaseCount,
            List<SimilarProblemView> similarProblems
    ) {}

    public record CodeExecutionRequest(
            @NotBlank(message = "Programming language is required")
            String language,
            @NotBlank(message = "Source code cannot be empty")
            @Size(max = 65536, message = "Source code exceeds 64 KB limit")
            String sourceCode,
            @Size(max = 8192, message = "Custom input exceeds 8 KB limit")
            String customInput
    ) {}

    public record TestCaseOutcomeView(
            String testCaseId,
            boolean hidden,
            boolean passed,
            String input,          // Always null for hidden test cases
            String expectedOutput, // Always null for hidden test cases
            String actualOutput,   // Always null for hidden test cases
            int runtimeMs,
            String statusLabel
    ) {}

    public record CodeExecutionResponse(
            UUID submissionId,
            String problemId,
            String problemTitle,
            String mode, // RUN | SUBMIT
            String language,
            String status, // Accepted | Wrong Answer | Compilation Error | Runtime Error | Time Limit Exceeded | PROVIDER_UNCONFIGURED
            boolean compiled,
            String compilerOutput,
            int runtimeMs,
            BigDecimal memoryMb,
            int passedCases,
            int totalCases,
            String executionEngine,
            boolean liveExecutionConfigured,
            String notice,
            List<TestCaseOutcomeView> caseResults,
            Instant submittedAt
    ) {}

    public record DsaSubmissionView(
            UUID id,
            String problemId,
            String problemTitle,
            String mode,
            String language,
            String status,
            int runtimeMs,
            BigDecimal memoryMb,
            int passedCases,
            int totalCases,
            String executionEngine,
            Instant submittedAt
    ) {}

    public record SaveSnapshotRequest(
            @NotBlank String language,
            @NotBlank @Size(max = 65536) String sourceCode
    ) {}

    public record CodeSnapshotView(
            UUID id,
            String problemId,
            String language,
            String sourceCode,
            Instant savedAt
    ) {}
}
