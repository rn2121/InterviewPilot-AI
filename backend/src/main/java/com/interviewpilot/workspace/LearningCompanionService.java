package com.interviewpilot.workspace;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.workspace.WorkspaceDtos.PersonalizedWorkspaceResponse;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Compact AI Learning Companion Service.
 *
 * Honesty Guarantee:
 * - Uses configured live LLM provider (OpenAI or Gemini) grounded strictly in the user's
 *   real persisted WorkspaceService snapshot when an API key is configured.
 * - When no live AI provider is configured, explicitly reports `liveAiAvailable = false`
 *   and offers transparent, database-grounded guidance without pretending to be live AI
 *   or fabricating performance metrics.
 */
@Service
public class LearningCompanionService {

    private static final Logger log = LoggerFactory.getLogger(LearningCompanionService.class);

    public record CompanionQueryRequest(String prompt) {}

    public record CompanionQueryResponse(
            boolean liveAiAvailable,
            String providerStatus, // LIVE_OPENAI | LIVE_GEMINI | AI_UNAVAILABLE_FALLBACK
            String prompt,
            String answer,
            String actionLabel,
            String actionHref,
            String disclaimer
    ) {}

    private final WorkspaceService workspaceService;
    private final AppProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public LearningCompanionService(
            WorkspaceService workspaceService,
            AppProperties properties,
            ObjectMapper objectMapper
    ) {
        this.workspaceService = workspaceService;
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
    }

    public boolean isLiveAiConfigured() {
        String provider = properties.getAi().getProvider();
        if ("openai".equalsIgnoreCase(provider)) {
            return properties.getAi().getOpenaiApiKey() != null && !properties.getAi().getOpenaiApiKey().isBlank();
        }
        if ("gemini".equalsIgnoreCase(provider)) {
            return properties.getAi().getGeminiApiKey() != null && !properties.getAi().getGeminiApiKey().isBlank();
        }
        return false;
    }

    public CompanionQueryResponse ask(UUID userId, String rawPrompt) {
        String prompt = (rawPrompt == null || rawPrompt.isBlank())
                ? "What should I learn next?"
                : rawPrompt.trim();
        PersonalizedWorkspaceResponse ws = workspaceService.getPersonalizedDashboard(userId);
        FallbackGuidance grounded = buildGroundedGuidance(ws, prompt);

        String provider = properties.getAi().getProvider();
        if ("openai".equalsIgnoreCase(provider) && isLiveAiConfigured()) {
            String live = callOpenAi(ws, prompt);
            if (live != null && !live.isBlank()) {
                return new CompanionQueryResponse(
                        true, "LIVE_OPENAI", prompt, live,
                        grounded.actionLabel(), grounded.actionHref(), null
                );
            }
        } else if ("gemini".equalsIgnoreCase(provider) && isLiveAiConfigured()) {
            String live = callGemini(ws, prompt);
            if (live != null && !live.isBlank()) {
                return new CompanionQueryResponse(
                        true, "LIVE_GEMINI", prompt, live,
                        grounded.actionLabel(), grounded.actionHref(), null
                );
            }
        }

        return new CompanionQueryResponse(
                false,
                "AI_UNAVAILABLE_FALLBACK",
                prompt,
                grounded.answer(),
                grounded.actionLabel(),
                grounded.actionHref(),
                "Live AI assistant is not configured on this server yet. This suggestion is derived directly from your saved learning progress."
        );
    }

    private record FallbackGuidance(String answer, String actionLabel, String actionHref) {}

    private FallbackGuidance buildGroundedGuidance(PersonalizedWorkspaceResponse ws, String prompt) {
        String lower = prompt.toLowerCase(Locale.ROOT);
        boolean isPro = "PROFESSIONAL".equalsIgnoreCase(ws.workspaceMode());

        // 1. Revision question
        if (lower.contains("revise") || lower.contains("review")) {
            if (!ws.continueLearning().isEmpty()) {
                var recent = ws.continueLearning().getFirst();
                return new FallbackGuidance(
                        "You were most recently working on \"" + recent.title() + "\" in " + recent.moduleLabel()
                                + ". Doing a quick revision session there will help lock in what you already studied.",
                        "Continue " + recent.moduleLabel(),
                        recent.href()
                );
            }
            return new FallbackGuidance(
                    "You haven't completed any study sessions yet, so there's nothing pending revision. Start your first topic and build revision momentum as you go.",
                    isPro ? "Explore HLD Studio" : "Start DSA Practice",
                    isPro ? "/system-design/hld" : "/dsa"
            );
        }

        // 2. Weak skill / improvement question
        if (lower.contains("improve") || lower.contains("weak") || lower.contains("skill")) {
            var needsWork = ws.improvementSummary().areas().stream()
                    .filter(a -> "NEEDS_IMPROVEMENT".equals(a.status()) && a.hasEvidence())
                    .findFirst();
            if (needsWork.isPresent()) {
                var area = needsWork.get();
                return new FallbackGuidance(
                        "Based on your recorded activity, " + area.label() + " currently needs the most attention ("
                                + area.summary() + "). Focusing one short session here will lift your readiness.",
                        area.nextActionLabel(),
                        area.nextActionHref()
                );
            }
            return new FallbackGuidance(
                    "Not enough completed assessments or submissions have been recorded yet to identify a weak area. Complete a couple of practice items first so we can surface genuine skill gaps.",
                    isPro ? "Try a DSA Problem" : "Take a Free Aptitude Test",
                    isPro ? "/dsa" : "/aptitude"
            );
        }

        // 3. Mock interview readiness question
        if (lower.contains("mock") || lower.contains("interview")) {
            int dsaSolved = ws.modules().dsa().problemsSolved();
            int mocksDone = ws.modules().mockInterviewsCompleted();
            if (mocksDone == 0 && dsaSolved == 0 && ws.totalTopicsCompleted() == 0) {
                return new FallbackGuidance(
                        "Before jumping into a timed mock interview, warm up with 1–2 core lessons or a quick DSA problem so you feel comfortable with the workspace.",
                        isPro ? "Warm up in LLD Studio" : "Warm up with DSA",
                        isPro ? "/system-design/lld" : "/dsa"
                );
            }
            return new FallbackGuidance(
                    "You've already built initial momentum (" + ws.totalTopicsCompleted()
                            + " topics completed, " + dsaSolved + " DSA problems solved). Attempting a short AI Mock Interview now is a great way to practice explaining your thinking aloud.",
                    "Open AI Mock Interview",
                    "/mock-interview"
            );
        }

        // 4. Default: "What should I learn next?"
        if (ws.roadmap() != null && ws.roadmap().resumeStageTitle() != null) {
            return new FallbackGuidance(
                    "Your next milestone on your " + ws.roadmap().title() + " is \""
                            + ws.roadmap().resumeStageTitle() + "\". Take one small step there at your own pace.",
                    "Go to Next Step",
                    ws.roadmap().resumeStageHref() != null ? ws.roadmap().resumeStageHref() : "/career-roadmap"
            );
        }
        return new FallbackGuidance(
                "Start with one bite-sized topic in " + (isPro ? "High-Level Design or DSA Practice" : "DSA Practice or Aptitude")
                        + " — small consistent steps build strong interview confidence.",
                isPro ? "Open HLD Learning Studio" : "Open DSA Practice",
                isPro ? "/system-design/hld" : "/dsa"
        );
    }

    private String callOpenAi(PersonalizedWorkspaceResponse ws, String prompt) {
        try {
            String context = String.format(
                    "Candidate mode: %s, target role: %s. Completed topics: %d, DSA solved: %d, Mock interviews: %d, Next roadmap stage: %s.",
                    ws.workspaceMode(), ws.profile().targetRole(), ws.totalTopicsCompleted(),
                    ws.modules().dsa().problemsSolved(), ws.modules().mockInterviewsCompleted(),
                    ws.roadmap() != null ? ws.roadmap().resumeStageTitle() : "None"
            );
            Map<String, Object> body = Map.of(
                    "model", properties.getAi().getOpenaiModel(),
                    "max_tokens", 160,
                    "temperature", 0.4,
                    "messages", List.of(
                            Map.of("role", "system", "content",
                                    "You are a supportive, concise interview preparation mentor. Give a friendly 2-3 sentence answer grounded strictly in the provided user progress. Never invent stats or scores that are not in the context."),
                            Map.of("role", "user", "content", context + "\nQuestion: " + prompt)
                    )
            );
            String baseUrl = properties.getAi().getOpenaiBaseUrl().replaceAll("/+$", "");
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(baseUrl + "/chat/completions"))
                    .timeout(Duration.ofSeconds(12))
                    .header("Authorization", "Bearer " + properties.getAi().getOpenaiApiKey().trim())
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                JsonNode root = objectMapper.readTree(resp.body());
                return root.path("choices").path(0).path("message").path("content").asText("").trim();
            }
        } catch (Exception ex) {
            log.debug("OpenAI companion fallback triggered: {}", ex.getMessage());
        }
        return null;
    }

    private String callGemini(PersonalizedWorkspaceResponse ws, String prompt) {
        try {
            String context = String.format(
                    "Candidate mode: %s, target role: %s. Completed topics: %d, DSA solved: %d, Mock interviews: %d, Next roadmap stage: %s.",
                    ws.workspaceMode(), ws.profile().targetRole(), ws.totalTopicsCompleted(),
                    ws.modules().dsa().problemsSolved(), ws.modules().mockInterviewsCompleted(),
                    ws.roadmap() != null ? ws.roadmap().resumeStageTitle() : "None"
            );
            String fullPrompt = "You are a supportive, concise interview preparation mentor. Answer in 2-3 sentences strictly grounded in this progress without inventing stats.\n"
                    + context + "\nQuestion: " + prompt;
            Map<String, Object> body = Map.of(
                    "contents", List.of(Map.of("parts", List.of(Map.of("text", fullPrompt))))
            );
            String url = "https://generativelanguage.googleapis.com/v1beta/models/"
                    + properties.getAi().getGeminiModel()
                    + ":generateContent?key=" + properties.getAi().getGeminiApiKey().trim();
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(Duration.ofSeconds(12))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                JsonNode root = objectMapper.readTree(resp.body());
                return root.path("candidates").path(0).path("content").path("parts").path(0).path("text").asText("").trim();
            }
        } catch (Exception ex) {
            log.debug("Gemini companion fallback triggered: {}", ex.getMessage());
        }
        return null;
    }
}
