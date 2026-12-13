package com.interviewpilot.interview.managerial;

import com.interviewpilot.config.AppProperties;
import com.interviewpilot.exception.ApiException;
import com.interviewpilot.interview.managerial.ManagerialDtos.EligibilityResponse;
import com.interviewpilot.user.UserProfileEntity;
import com.interviewpilot.user.UserProfileRepository;
import java.util.Locale;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Authoritative backend eligibility verification for the Managerial Interview Round.
 *
 * Strictly permits Working Professionals (1-2 Years, 2-4 Years, 6+ Years — including
 * existing platform bands 0-2 years and 4-6 years for Working Professionals) and
 * rejects College Students / Freshers with HTTP 403 Forbidden.
 */
@Service
public class ManagerialEligibilityService {

    public static final String TIER_1_2 = "Working Professional — 1–2 Years";
    public static final String TIER_2_4 = "Working Professional — 2–4 Years";
    public static final String TIER_6_PLUS = "Working Professional — 6+ Years";

    private final UserProfileRepository profileRepository;
    private final AppProperties properties;

    public ManagerialEligibilityService(UserProfileRepository profileRepository, AppProperties properties) {
        this.profileRepository = profileRepository;
        this.properties = properties;
    }

    public EligibilityResponse evaluateEligibility(UUID userId) {
        UserProfileEntity profile = profileRepository.findById(userId).orElse(null);
        boolean liveConfigured = isLiveAiConfigured();
        String provider = normalizeProvider();
        boolean requireLive = properties.getAi().isManagerialRequireLiveProvider();

        if (profile == null) {
            return new EligibilityResponse(
                    false,
                    "Unknown",
                    "Unknown",
                    null,
                    "Please complete onboarding as a Working Professional to access the Managerial Interview Round.",
                    liveConfigured,
                    provider,
                    requireLive
            );
        }

        String profileType = safe(profile.getProfileType());
        String experienceBand = safe(profile.getExperienceBand());
        String ptLower = profileType.toLowerCase(Locale.ROOT);
        String expLower = experienceBand.toLowerCase(Locale.ROOT);

        // Explicit rejection for College Student or Fresher profiles
        if (ptLower.contains("college") || ptLower.contains("student") || ptLower.equals("fresher")
                || expLower.equals("fresher") || expLower.contains("student") || expLower.contains("college")) {
            return new EligibilityResponse(
                    false,
                    profileType,
                    experienceBand,
                    null,
                    "The Managerial Interview Round is exclusively available for Working Professionals.",
                    liveConfigured,
                    provider,
                    requireLive
            );
        }

        boolean isWorkingProfessional = ptLower.contains("working professional")
                || ptLower.contains("experienced")
                || ptLower.equals("professional");

        if (!isWorkingProfessional) {
            return new EligibilityResponse(
                    false,
                    profileType,
                    experienceBand,
                    null,
                    "The Managerial Interview Round requires an active Working Professional career profile.",
                    liveConfigured,
                    provider,
                    requireLive
            );
        }

        String normalizedTier = normalizeExperienceTier(experienceBand);
        if (normalizedTier == null) {
            return new EligibilityResponse(
                    false,
                    profileType,
                    experienceBand,
                    null,
                    "Your current experience profile is not eligible for the Managerial Interview Round.",
                    liveConfigured,
                    provider,
                    requireLive
            );
        }

        return new EligibilityResponse(
                true,
                "Working Professional",
                experienceBand.isBlank() ? normalizedTier : experienceBand,
                normalizedTier,
                "Eligible for Resume-Based Managerial Interview Round.",
                liveConfigured,
                provider,
                requireLive
        );
    }

    public EligibilityResponse requireEligibleWorkingProfessional(UUID userId) {
        EligibilityResponse res = evaluateEligibility(userId);
        if (!res.eligible()) {
            throw ApiException.forbidden(res.reason());
        }
        return res;
    }

    public boolean isLiveAiConfigured() {
        AppProperties.Ai ai = properties.getAi();
        String provider = normalizeProvider();
        if ("openai".equals(provider)) {
            return ai.getOpenaiApiKey() != null && !ai.getOpenaiApiKey().isBlank();
        }
        if ("gemini".equals(provider)) {
            return ai.getGeminiApiKey() != null && !ai.getGeminiApiKey().isBlank();
        }
        return false;
    }

    public String normalizeProvider() {
        String p = properties.getAi().getProvider();
        return p == null ? "deterministic" : p.trim().toLowerCase(Locale.ROOT);
    }

    private String normalizeExperienceTier(String experienceBand) {
        String lower = safe(experienceBand).toLowerCase(Locale.ROOT)
                .replace('\u2013', '-')
                .replace('\u2014', '-')
                .replaceAll("\\s+", " ");
        if (lower.isBlank()) {
            return null;
        }
        if (lower.contains("6+") || lower.contains("6 plus") || lower.contains("7+")
                || lower.contains("8+") || lower.contains("10+") || lower.contains("staff")
                || lower.contains("principal") || lower.contains("lead")) {
            return TIER_6_PLUS;
        }
        if (lower.contains("2-4") || lower.contains("2 - 4") || lower.contains("3-5")
                || lower.contains("4-6") || lower.contains("4 - 6") || lower.contains("2 to 4")
                || lower.contains("4 to 6")) {
            return TIER_2_4;
        }
        if (lower.contains("1-2") || lower.contains("1 - 2") || lower.contains("0-2")
                || lower.contains("0 - 2") || lower.contains("1 to 2") || lower.contains("0 to 2")) {
            return TIER_1_2;
        }
        return null;
    }

    private String safe(String v) {
        return v == null ? "" : v.trim();
    }
}
