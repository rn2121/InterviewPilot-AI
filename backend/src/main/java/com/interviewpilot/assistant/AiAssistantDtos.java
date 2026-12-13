package com.interviewpilot.assistant;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class AiAssistantDtos {
    private AiAssistantDtos() {}

    public record AssistantStatusView(
            boolean liveAiAvailable,
            String provider,
            String model,
            List<String> configuredProviders,
            String configWarning,
            boolean hasUploadedResume,
            String resumeFilename,
            boolean hasPersonalizedRoadmap,
            String profileType,
            String targetRole,
            String experienceBand,
            String preferredLanguage
    ) {}

    public record RecommendedLink(String label, String href, String module) {}

    // --- DSA Helper DTOs ---
    public record DsaHelpRequest(
            @NotBlank(message = "Mode is required (HINT, APPROACH, FULL_SOLUTION, DEBUG)")
            String mode,
            String problemId,
            @Size(max = 6000)
            String problemStatement,
            String language,
            @Size(max = 65536)
            String userCode,
            @Size(max = 4096)
            String customInput,
            @Size(max = 4096)
            String compilerOutput,
            String executionStatus,
            UUID conversationId
    ) {}

    public record DsaHelpResponse(
            UUID conversationId,
            String mode,
            String problemTitle,
            String language,
            boolean liveAiAvailable,
            String providerStatus,
            String disclaimer,
            String explanation,
            List<String> hints,
            List<String> edgeCases,
            List<String> algorithmSteps,
            String codeSnippet,
            List<String> lineByLineNotes,
            String timeComplexity,
            String spaceComplexity,
            String debugDiagnosis,
            String verificationDisclaimer
    ) {}

    // --- Resume Analysis Report DTOs ---
    public record ExtractedResumeFacts(
            String currentRole,
            String totalExperience,
            List<String> companies,
            List<String> languages,
            List<String> frameworks,
            List<String> databases,
            List<String> cloudAndInfra,
            List<String> tools,
            List<String> projects,
            List<String> achievements,
            String educationNote,
            List<String> missingDetails
    ) {}

    public record ResumeAnalysisReportView(
            UUID resumeId,
            String filename,
            String status,
            Instant uploadedAt,
            boolean liveAiAvailable,
            String providerStatus,
            String disclaimer,
            ExtractedResumeFacts extractedFacts,
            String resumeSummary,
            List<String> strengths,
            List<String> missingSkills,
            List<String> improvementSuggestions,
            List<String> projectImprovementSuggestions,
            List<String> technicalSkillRecommendations,
            List<String> experienceDescriptionImprovements,
            List<String> suggestedTargetRoles,
            List<String> interviewPrepRecommendations,
            List<RecommendedLink> nextLinks
    ) {}

    public record ResumeInterviewQuestionsRequest(
            String focusRound // TECHNICAL | PROJECT_DEEP_DIVE | SKILL_VERIFICATION | MIXED
    ) {}

    public record ResumeInterviewQuestionItem(
            String category,
            String question,
            String groundedFact,
            String followUp
    ) {}

    public record ResumeInterviewQuestionsResponse(
            UUID resumeId,
            boolean liveAiAvailable,
            String providerStatus,
            String disclaimer,
            List<ResumeInterviewQuestionItem> questions
    ) {}

    // --- Personalized Career Roadmap DTOs ---
    public record GeneratePersonalizedRoadmapRequest(
            String targetRole,
            String experienceLevel,
            String primaryLanguage,
            List<String> focusGoals,
            Integer weeklyHours
    ) {}

    public record PersonalizedStageView(
            String id,
            int order,
            String title,
            String category,
            String estimatedEffort,
            String objective,
            List<String> topics,
            List<String> practiceQuestions,
            String revisionMilestone,
            String mockInterviewMilestone,
            String recommendedProject,
            String completionCriteria,
            String actionHref,
            boolean completed
    ) {}

    public record PersonalizedRoadmapView(
            UUID id,
            String profileType,
            String experienceLevel,
            String targetRole,
            String primaryLanguage,
            String summary,
            boolean usedResumeContext,
            boolean liveAiAvailable,
            String generationSource,
            String disclaimer,
            int completedStages,
            int totalStages,
            int progressPercent,
            List<PersonalizedStageView> stages,
            List<String> recommendedNextSteps,
            Instant updatedAt
    ) {}

    public record ToggleStageRequest(boolean completed) {}

    public record ReorderStagesRequest(
            @jakarta.validation.constraints.NotEmpty
            List<String> orderedStageIds
    ) {}
}
