package com.interviewpilot.interview.managerial;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

public final class ManagerialDtos {

    private ManagerialDtos() {}

    // -------------------------------------------------------------------------
    // Eligibility
    // -------------------------------------------------------------------------

    public record EligibilityResponse(
            boolean eligible,
            String profileType,
            String experienceBand,
            String normalizedExperienceTier,
            String reason,
            boolean liveAiConfigured,
            String activeProvider,
            boolean requireLiveProvider
    ) {}

    // -------------------------------------------------------------------------
    // Resume Analysis & Confirmation
    // -------------------------------------------------------------------------

    public record ProfessionalProfile(
            String currentRole,
            List<String> previousRoles,
            String totalExperience,
            List<String> companies,
            List<String> jobTitles,
            String careerProgression
    ) {}

    public record TechnicalBackground(
            List<String> languages,
            List<String> frameworks,
            List<String> databases,
            List<String> cloudPlatforms,
            List<String> infrastructure,
            List<String> tools
    ) {}

    public record ProjectSummary(
            String name,
            String description,
            List<String> technicalContributions,
            List<String> architectureDecisions,
            List<String> challenges,
            List<String> outcomes
    ) {}

    public record OwnershipLeadership(
            List<String> featuresOwned,
            List<String> teamCollaboration,
            List<String> mentorship,
            List<String> crossFunctionalWork,
            List<String> technicalDecisions,
            List<String> conflictResolution,
            List<String> productionResponsibility,
            boolean hasPeopleManagementSignals
    ) {}

    public record AchievementItem(
            String statement,
            String category,
            String metric,
            boolean needsClarification
    ) {}

    public record DiscussionArea(
            String topic,
            String reason,
            String category
    ) {}

    public record ResumeProfileData(
            ProfessionalProfile professionalProfile,
            TechnicalBackground technicalBackground,
            List<ProjectSummary> projects,
            OwnershipLeadership ownershipLeadership,
            List<AchievementItem> achievements,
            List<DiscussionArea> potentialDiscussionAreas,
            List<String> explicitFacts,
            List<String> inferencesNeedingConfirmation,
            List<String> missingInformation
    ) {}

    public record ResumeSummaryResponse(
            UUID id,
            String originalFilename,
            String fileExtension,
            long fileSizeBytes,
            String status,
            boolean confirmed,
            int extractedCharCount,
            String uploadedAt,
            String confirmedAt,
            String expiresAt,
            ResumeProfileData parsedProfile,
            ResumeProfileData confirmedProfile,
            String analysisSource,
            String privacyNotice
    ) {}

    public record ConfirmResumeRequest(
            @NotNull @Valid ResumeProfileData confirmedProfile
    ) {}

    // -------------------------------------------------------------------------
    // Interview Session & Turns
    // -------------------------------------------------------------------------

    public record StartManagerialSessionRequest(
            @NotNull UUID resumeId,
            @NotBlank @Size(max = 30) String difficulty,
            @NotNull @Min(15) @Max(60) Integer durationMinutes,
            @NotBlank @Size(max = 120) String targetRole,
            @Size(max = 16) String avatarGender,
            @Size(max = 80) String interviewerName
    ) {}

    public record SubmitManagerialTurnRequest(
            @NotBlank @Size(max = 8000) String answer
    ) {}

    public record ManagerialMessageDto(
            int turnIndex,
            String sender,
            String stage,
            String messageText,
            String createdAt
    ) {}

    public record ManagerialSessionResponse(
            UUID interviewId,
            UUID resumeId,
            String status,
            String difficulty,
            int durationMinutes,
            String targetRole,
            String verifiedExperienceBand,
            String resumeExperienceSummary,
            String avatarGender,
            String interviewerName,
            String currentCategory,
            int questionsAsked,
            int recommendedMaxQuestions,
            boolean hasPeopleManagementSignals,
            String engineMode,
            boolean liveAiActive,
            String providerNotice,
            String startedAt,
            String completedAt,
            String currentQuestion,
            List<String> categoriesCovered,
            List<ManagerialMessageDto> transcript
    ) {}

    public record ManagerialTurnResponse(
            UUID interviewId,
            int turnIndex,
            String previousCategory,
            String currentCategory,
            String question,
            String interviewerReaction,
            boolean probingMetricOrClaim,
            int questionsAsked,
            int recommendedMaxQuestions,
            boolean readyToComplete,
            String engineMode,
            boolean liveAiActive
    ) {}

    // -------------------------------------------------------------------------
    // Final Persisted Managerial Interview Report
    // -------------------------------------------------------------------------

    public record OverallPerformanceMetrics(
            int overallScore,
            int communicationScore,
            int observableConfidenceScore,
            int clarityScore,
            int structuredThinkingScore,
            int ownershipScore,
            int problemSolvingScore,
            int leadershipCollaborationScore,
            int decisionMakingScore,
            String summary,
            String evaluationBasisNote
    ) {}

    public record CategoryEvaluation(
            String category,
            int score,
            boolean covered,
            String assessment,
            String keyEvidence
    ) {}

    public record StrengthItem(
            String title,
            String evidenceFromInterview,
            String whyItMatters
    ) {}

    public record ImprovementArea(
            String area,
            String issueType,
            String observation,
            String actionableAdvice
    ) {}

    public record ResumeFinding(
            String claimOrTopic,
            String status, // ADEQUATELY_EXPLAINED | NEEDS_MORE_DETAIL | CLARIFICATION_RECOMMENDED | NOT_DISCUSSED
            String discussionSummary,
            String followUpRecommendation
    ) {}

    public record SuggestedBetterAnswer(
            String questionAsked,
            String category,
            String whatWasMissing,
            String starStructureGuide,
            String improvedSampleAnswer,
            List<String> additionalInfoToConsider
    ) {}

    public record FinalPreparationPlan(
            List<String> topicsToImprove,
            List<String> recommendedPracticeQuestions,
            List<String> suggestedFollowUpInterviews,
            List<String> actionableNextSteps
    ) {}

    public record ManagerialReportPayload(
            OverallPerformanceMetrics overallPerformance,
            List<CategoryEvaluation> categoryEvaluations,
            List<StrengthItem> strengths,
            List<ImprovementArea> areasOfImprovement,
            List<ResumeFinding> resumeBasedFindings,
            List<SuggestedBetterAnswer> suggestedBetterAnswers,
            FinalPreparationPlan preparationPlan
    ) {}

    public record ManagerialReportResponse(
            UUID reportId,
            UUID interviewId,
            UUID resumeId,
            String targetRole,
            String verifiedExperienceBand,
            String difficulty,
            int durationMinutes,
            int overallScore,
            String engineMode,
            boolean liveAiActive,
            String completedAt,
            String createdAt,
            ManagerialReportPayload report,
            List<ManagerialMessageDto> transcript
    ) {}

    public record ManagerialReportListItem(
            UUID reportId,
            UUID interviewId,
            String targetRole,
            String verifiedExperienceBand,
            String difficulty,
            int overallScore,
            String summary,
            String createdAt
    ) {}
}
