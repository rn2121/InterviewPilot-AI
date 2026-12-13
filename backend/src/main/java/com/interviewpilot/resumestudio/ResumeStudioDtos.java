package com.interviewpilot.resumestudio;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Strongly typed DTOs for the complete AI Resume Studio module.
 */
public final class ResumeStudioDtos {

    private ResumeStudioDtos() {}

    // =========================================================================
    // Structured Resume Document Model
    // =========================================================================

    public record PersonalInfo(
            String fullName,
            String headline,
            String email,
            String phone,
            String location,
            String linkedin,
            String github,
            String portfolio
    ) {
        public static PersonalInfo empty() {
            return new PersonalInfo("", "", "", "", "", "", "", "");
        }
    }

    public record WorkExperienceItem(
            String id,
            String company,
            String role,
            String location,
            String startDate,
            String endDate,
            boolean current,
            List<String> bullets
    ) {}

    public record EducationItem(
            String id,
            String institution,
            String degree,
            String fieldOfStudy,
            String location,
            String startDate,
            String endDate,
            String gpa,
            List<String> coursework
    ) {}

    public record SkillGroup(
            String id,
            String category,
            List<String> skills
    ) {}

    public record ProjectItem(
            String id,
            String name,
            String role,
            String techStack,
            String link,
            String startDate,
            String endDate,
            List<String> bullets
    ) {}

    public record CertificationItem(
            String id,
            String name,
            String issuer,
            String issueDate,
            String credentialUrl
    ) {}

    public record AchievementItem(
            String id,
            String title,
            String description,
            String date
    ) {}

    public record PublicationItem(
            String id,
            String title,
            String venue,
            String date,
            String link
    ) {}

    public record AdditionalInfoItem(
            String id,
            String label,
            String value
    ) {}

    public record ResumeStructuredData(
            PersonalInfo personalInfo,
            String professionalSummary,
            List<WorkExperienceItem> workExperience,
            List<EducationItem> education,
            List<SkillGroup> technicalSkills,
            List<ProjectItem> projects,
            List<CertificationItem> certifications,
            List<AchievementItem> achievements,
            List<PublicationItem> publications,
            List<AdditionalInfoItem> additionalInfo
    ) {
        public static ResumeStructuredData empty() {
            return new ResumeStructuredData(
                    PersonalInfo.empty(),
                    "",
                    List.of(),
                    List.of(),
                    List.of(),
                    List.of(),
                    List.of(),
                    List.of(),
                    List.of(),
                    List.of()
            );
        }
    }

    public record ResumeStyleConfig(
            String accentColor,
            String fontFamily,
            String fontSize,       // COMPACT | STANDARD | COMFORTABLE
            String spacing,        // TIGHT | BALANCED | RELAXED
            boolean showSectionDividers,
            boolean compactHeader,
            List<String> pageBreakBeforeSections
    ) {
        public static ResumeStyleConfig defaults() {
            return new ResumeStyleConfig("#6D28D9", "Inter", "STANDARD", "BALANCED", true, false, List.of());
        }
    }

    // =========================================================================
    // Template Catalog Views
    // =========================================================================

    public record ResumeTemplateView(
            String id,
            String name,
            String shortDescription,
            String category,
            String candidateLevel,
            String layoutType,
            String atsCompatibility,
            int atsScoreRating,
            String atsNotes,
            List<String> filterTags,
            String defaultAccent,
            String defaultFont,
            boolean isPremium,
            boolean unlocked,
            int sortOrder
    ) {}

    // =========================================================================
    // Resume Version CRUD Requests & Responses
    // =========================================================================

    public record CreateResumeRequest(
            @NotBlank @Size(max = 180) String title,
            @Size(max = 120) String targetRole,
            String experienceMode, // FRESHER | EXPERIENCED
            String templateId,
            ResumeStructuredData structuredData,
            ResumeStyleConfig styleConfig,
            List<String> sectionOrder
    ) {}

    public record UpdateResumeRequest(
            @Size(max = 180) String title,
            @Size(max = 120) String targetRole,
            String experienceMode,
            String templateId,
            Boolean parsedConfirmed,
            ResumeStructuredData structuredData,
            ResumeStyleConfig styleConfig,
            List<String> sectionOrder
    ) {}

    public record DuplicateResumeRequest(
            @Size(max = 180) String title,
            @Size(max = 120) String targetRole,
            String templateId
    ) {}

    public record ResumeSummaryCard(
            UUID id,
            String title,
            String targetRole,
            String experienceMode,
            String templateId,
            String templateName,
            String sourceType,
            String originalFileName,
            boolean parsedConfirmed,
            Integer latestAtsScore,
            int pendingSuggestionsCount,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record ResumeDetailView(
            UUID id,
            String title,
            String targetRole,
            String experienceMode,
            String templateId,
            String sourceType,
            String originalFileName,
            Long originalFileSize,
            boolean hasOriginalFile,
            boolean parsedConfirmed,
            List<String> parsingWarnings,
            ResumeStructuredData structuredData,
            ResumeStyleConfig styleConfig,
            List<String> sectionOrder,
            Integer latestAtsScore,
            UUID latestAnalysisId,
            UUID parentVersionId,
            Instant createdAt,
            Instant updatedAt,
            ResumeAnalysisView latestAnalysis,
            List<JdMatchView> recentJdMatches
    ) {}

    public record ResumeUploadParseResponse(
            ResumeDetailView resume,
            int extractedCharCount,
            boolean requiresConfirmation,
            String confirmationNotice,
            List<String> parsingWarnings
    ) {}

    public record ResumeVersionComparisonView(
            ResumeSummaryCard left,
            ResumeSummaryCard right,
            Integer atsScoreDelta,
            List<String> onlyInLeftSkills,
            List<String> onlyInRightSkills,
            List<String> sharedSkills,
            int leftExperienceCount,
            int rightExperienceCount,
            int leftProjectCount,
            int rightProjectCount,
            List<String> sectionOrderDifferences,
            List<String> keyDifferences
    ) {}

    // =========================================================================
    // Explainable ATS & Quality Analysis Views
    // =========================================================================

    public record AtsCriterionScore(
            String key,
            String label,
            int score,
            int maxScore,
            String status, // STRONG | GOOD | NEEDS_WORK
            String explanation
    ) {}

    public record SectionScoreItem(
            String sectionKey,
            String sectionLabel,
            int score,
            String status,
            String summary
    ) {}

    public record KeywordAnalysisView(
            List<String> existingKeywords,
            List<String> missingKeywordsToVerify,
            List<String> overusedKeywords,
            List<String> technicalSkillsDetected,
            List<String> domainTermsDetected,
            List<String> strongActionVerbsUsed,
            List<String> weakPhrasesDetected
    ) {}

    public record SectionSuggestionView(
            UUID id,
            String sectionKey,
            String sectionLabel,
            String priority, // HIGH | MEDIUM | LOW
            String currentContent,
            List<String> detectedIssues,
            String explanation,
            String suggestedImprovement,
            String suggestedReplacement,
            String status,   // PENDING | ACCEPTED | REJECTED | EDITED
            String appliedContent
    ) {}

    public record UpdateSuggestionRequest(
            @NotBlank String action, // ACCEPT | REJECT | EDIT
            String editedContent
    ) {}

    public record ResumeAnalysisView(
            UUID id,
            UUID resumeId,
            String analysisMode, // AI_ENHANCED | DETERMINISTIC_ONLY
            boolean liveAiUsed,
            String aiProvider,
            String aiModel,
            int atsScore,
            List<AtsCriterionScore> atsBreakdown,
            List<SectionScoreItem> sectionScores,
            List<String> strengths,
            List<String> criticalIssues,
            List<String> improvementOpportunities,
            KeywordAnalysisView keywordAnalysis,
            List<String> formattingIssues,
            List<String> recommendedNextSteps,
            String executiveSummary,
            String methodologyNote,
            String providerNotice,
            List<SectionSuggestionView> suggestions,
            Instant createdAt
    ) {}

    // =========================================================================
    // Job Description Matching DTOs
    // =========================================================================

    public record JdMatchRequest(
            @NotBlank @Size(max = 120) String targetRole,
            @NotBlank @Size(min = 30, max = 15000) String jobDescription
    ) {}

    public record JdMatchView(
            UUID id,
            UUID resumeId,
            String targetRole,
            String jobDescriptionPreview,
            int relevanceScore,
            int keywordCoveragePercent,
            List<String> matchingSkills,
            List<String> missingUnverifiedSkills,
            List<String> relevantExperience,
            List<String> experienceGaps,
            List<String> recommendedImprovements,
            String analysisMode,
            boolean liveAiUsed,
            String providerNotice,
            Instant createdAt
    ) {}

    // =========================================================================
    // AI Writing Assistant (Strict Anti-Fabrication)
    // =========================================================================

    public record AiRewriteRequest(
            @NotBlank String sectionKey,
            @NotBlank String action, // IMPROVE_WRITING | REWRITE_PROFESSIONALLY | MAKE_CONCISE | IMPROVE_ACTION_VERBS | IMPROVE_TECHNICAL | HIGHLIGHT_ACHIEVEMENTS | IMPROVE_KEYWORDS
            @NotBlank @Size(max = 5000) String originalText,
            @Size(max = 120) String targetRole,
            @Size(max = 2000) String contextKeywords
    ) {}

    public record AiRewriteResponse(
            String sectionKey,
            String action,
            String originalText,
            String suggestedText,
            boolean liveAiUsed,
            String providerStatus,
            String providerNotice,
            List<String> metricsToConfirm,
            String factPreservationNote
    ) {}

    // =========================================================================
    // Studio Dashboard Overview
    // =========================================================================

    public record AiProviderStatusBanner(
            boolean liveAiConfigured,
            String activeProvider,
            String activeModel,
            String statusMessage
    ) {}

    public record PersonalizedRecommendation(
            String id,
            String severity, // HIGH | MEDIUM | TIP
            String title,
            String description,
            UUID resumeId,
            String actionLabel,
            String actionRoute
    ) {}

    public record ResumeStudioDashboardView(
            int totalSavedResumes,
            Integer latestAtsScore,
            String lastModifiedResumeTitle,
            UUID lastModifiedResumeId,
            Instant lastModifiedAt,
            int totalPendingImprovements,
            String targetJobRole,
            String experienceMode,
            boolean isProSubscriber,
            AiProviderStatusBanner aiStatus,
            List<ResumeSummaryCard> recentResumes,
            List<PersonalizedRecommendation> recommendations
    ) {}
}
