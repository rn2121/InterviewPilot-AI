package com.interviewpilot.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.config.AppProperties;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;

/**
 * Validated LLM Interviewer Provider Abstraction.
 * Enforces a strict allowlist schema so arbitrary LLM text can never inject unsafe expressions or stages.
 */
public interface LlmInterviewerProvider {

    Set<String> ALLOWED_EXPRESSIONS = Set.of(
            "GREETING", "SPEAKING", "LISTENING", "THINKING", "CURIOUS",
            "SURPRISED", "HAPPY", "SERIOUS", "DISAPPOINTED_OR_CONCERNED",
            "ENCOURAGING", "FAREWELL"
    );

    Set<String> ALLOWED_EMOTIONS = Set.of(
            "warm", "neutral", "curious", "surprised", "happy", "serious", "concerned", "encouraging"
    );

    record TurnHistoryItem(String sender, String stage, String content) {}

    record StructuredAiTurnDirective(
            String spokenText,
            String intent,
            String emotion,
            String expression,
            String interviewStage,
            String followUpReason,
            String expectedResponseType,
            Map<String, Object> evaluationMetadata,
            String engineMode
    ) {}

    boolean isLiveLlmConfigured();

    StructuredAiTurnDirective generateOpening(
            String candidateName,
            String interviewerName,
            String roleTitle,
            String interviewType,
            String difficulty
    );

    StructuredAiTurnDirective generateNextTurn(
            String interviewerName,
            String roleTitle,
            String interviewType,
            String currentDifficulty,
            String currentStage,
            int turnNumber,
            String candidateMessage,
            List<TurnHistoryItem> recentHistory,
            String codeSnippet
    );
}

@Component
class ConfigurableLlmInterviewerProvider implements LlmInterviewerProvider {

    private static final List<String> STAGE_PROGRESSION = List.of(
            "WELCOME",
            "INTRODUCTION",
            "BACKGROUND_CONVERSATION",
            "CODING_ROUND_INTRODUCTION",
            "PROBLEM_REVEAL",
            "APPROACH_DISCUSSION",
            "CODING",
            "TESTING_AND_DEBUGGING",
            "COMPLEXITY_DISCUSSION",
            "INTERVIEW_CLOSING"
    );

    private final AppProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    ConfigurableLlmInterviewerProvider(AppProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    }

    @Override
    public boolean isLiveLlmConfigured() {
        String p = properties.getAi().getProvider();
        if ("openai".equalsIgnoreCase(p)) {
            return properties.getAi().getOpenaiApiKey() != null && !properties.getAi().getOpenaiApiKey().isBlank();
        }
        if ("gemini".equalsIgnoreCase(p)) {
            return properties.getAi().getGeminiApiKey() != null && !properties.getAi().getGeminiApiKey().isBlank();
        }
        return false;
    }

    @Override
    public StructuredAiTurnDirective generateOpening(
            String candidateName,
            String interviewerName,
            String roleTitle,
            String interviewType,
            String difficulty
    ) {
        String safeCandidate = (candidateName == null || candidateName.isBlank()) ? "there" : candidateName.trim();
        String greeting = "Hi " + safeCandidate + ", I'm " + interviewerName
                + ". Welcome to your " + roleTitle + " (" + interviewType + ") interview today! "
                + "Before we dive into technical topics, how are you doing, and could you share a brief overview of your background?";

        return new StructuredAiTurnDirective(
                greeting,
                "greeting",
                "warm",
                "GREETING",
                "WELCOME",
                "Natural conversation-first opening before introducing technical questions.",
                "candidate_introduction",
                Map.of("verdict", "opening", "technicalAccuracy", 0, "communicationClarity", 80),
                isLiveLlmConfigured() ? "real_ai_backend" : "demo_contextual_engine"
        );
    }

    @Override
    public StructuredAiTurnDirective generateNextTurn(
            String interviewerName,
            String roleTitle,
            String interviewType,
            String currentDifficulty,
            String currentStage,
            int turnNumber,
            String candidateMessage,
            List<TurnHistoryItem> recentHistory,
            String codeSnippet
    ) {
        if (isLiveLlmConfigured()) {
            StructuredAiTurnDirective live = "gemini".equalsIgnoreCase(properties.getAi().getProvider())
                    ? callGeminiStructured(
                            interviewerName, roleTitle, interviewType, currentDifficulty,
                            currentStage, candidateMessage, recentHistory, codeSnippet
                    )
                    : callOpenAiStructured(
                            interviewerName, roleTitle, interviewType, currentDifficulty,
                            currentStage, candidateMessage, recentHistory, codeSnippet
                    );
            if (live != null) {
                return live;
            }
        }
        return deterministicContextualTurn(
                roleTitle, interviewType, currentDifficulty,
                currentStage, turnNumber, candidateMessage, codeSnippet
        );
    }

    private StructuredAiTurnDirective callGeminiStructured(
            String interviewerName, String roleTitle, String interviewType,
            String difficulty, String currentStage, String candidateMessage,
            List<TurnHistoryItem> history, String codeSnippet
    ) {
        try {
            String sysPrompt = "You are " + interviewerName + ", a senior technical interviewer conducting a "
                    + difficulty + " " + interviewType + " interview for " + roleTitle
                    + ". Current stage: " + currentStage + ". Respond ONLY as JSON with keys: "
                    + "spokenText, intent, emotion, expression, interviewStage, followUpReason, expectedResponseType, verdict, technicalAccuracy, communicationClarity.";

            StringBuilder userContent = new StringBuilder(sysPrompt).append("\n\n");
            for (TurnHistoryItem item : history) {
                userContent.append(item.sender()).append(" [").append(item.stage()).append("]: ").append(item.content()).append("\n");
            }
            userContent.append("Candidate latest: ").append(candidateMessage);
            if (codeSnippet != null && !codeSnippet.isBlank()) {
                userContent.append("\nCandidate code:\n").append(codeSnippet);
            }

            Map<String, Object> body = Map.of(
                    "contents", List.of(Map.of(
                            "role", "user",
                            "parts", List.of(Map.of("text", userContent.toString()))
                    )),
                    "generationConfig", Map.of("temperature", 0.4, "responseMimeType", "application/json")
            );
            String url = "https://generativelanguage.googleapis.com/v1beta/models/"
                    + properties.getAi().getGeminiModel()
                    + ":generateContent?key=" + properties.getAi().getGeminiApiKey().trim();

            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofSeconds(18))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                    .build();

            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) return null;

            String text = objectMapper.readTree(resp.body())
                    .path("candidates").path(0).path("content").path("parts").path(0).path("text").asText("");
            if (text.isBlank()) return null;

            return normalizeParsedDirective(objectMapper.readTree(text), currentStage);
        } catch (Exception e) {
            return null;
        }
    }

    private StructuredAiTurnDirective normalizeParsedDirective(JsonNode contentJson, String currentStage) {
        String spoken = sanitizeText(contentJson.path("spokenText").asText(""), 900);
        if (spoken.isBlank()) return null;

        String expr = contentJson.path("expression").asText("CURIOUS").toUpperCase();
        if (!ALLOWED_EXPRESSIONS.contains(expr)) expr = "CURIOUS";

        String emo = contentJson.path("emotion").asText("curious").toLowerCase();
        if (!ALLOWED_EMOTIONS.contains(emo)) emo = "curious";

        String nextStage = contentJson.path("interviewStage").asText(advanceStage(currentStage));
        if (!STAGE_PROGRESSION.contains(nextStage)) nextStage = advanceStage(currentStage);

        int acc = Math.max(0, Math.min(100, contentJson.path("technicalAccuracy").asInt(75)));
        int comm = Math.max(0, Math.min(100, contentJson.path("communicationClarity").asInt(78)));

        return new StructuredAiTurnDirective(
                spoken,
                sanitizeText(contentJson.path("intent").asText("technical_follow_up"), 60),
                emo,
                expr,
                nextStage,
                sanitizeText(contentJson.path("followUpReason").asText("Contextual follow-up"), 240),
                sanitizeText(contentJson.path("expectedResponseType").asText("explanation"), 50),
                Map.of("verdict", contentJson.path("verdict").asText("adequate"), "technicalAccuracy", acc, "communicationClarity", comm),
                "real_ai_backend"
        );
    }

    private StructuredAiTurnDirective callOpenAiStructured(
            String interviewerName, String roleTitle, String interviewType,
            String difficulty, String currentStage, String candidateMessage,
            List<TurnHistoryItem> history, String codeSnippet
    ) {
        try {
            String sysPrompt = "You are " + interviewerName + ", a senior technical interviewer conducting a "
                    + difficulty + " " + interviewType + " interview for " + roleTitle
                    + ". Current stage: " + currentStage + ". Respond ONLY as JSON with keys: "
                    + "spokenText, intent, emotion, expression, interviewStage, followUpReason, expectedResponseType, verdict, technicalAccuracy, communicationClarity.";

            StringBuilder userContent = new StringBuilder();
            for (TurnHistoryItem item : history) {
                userContent.append(item.sender()).append(" [").append(item.stage()).append("]: ").append(item.content()).append("\n");
            }
            userContent.append("Candidate latest: ").append(candidateMessage);
            if (codeSnippet != null && !codeSnippet.isBlank()) {
                userContent.append("\nCandidate code:\n").append(codeSnippet);
            }

            Map<String, Object> body = Map.of(
                    "model", properties.getAi().getOpenaiModel(),
                    "response_format", Map.of("type", "json_object"),
                    "messages", List.of(
                            Map.of("role", "system", "content", sysPrompt),
                            Map.of("role", "user", "content", userContent.toString())
                    )
            );

            HttpRequest req = HttpRequest.newBuilder(
                            URI.create(properties.getAi().getOpenaiBaseUrl().replaceAll("/+$", "") + "/chat/completions"))
                    .timeout(Duration.ofSeconds(18))
                    .header("Content-Type", "application/json")
                    .header("Authorization", "Bearer " + properties.getAi().getOpenaiApiKey().trim())
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                    .build();

            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) return null;

            JsonNode contentJson = objectMapper.readTree(
                    objectMapper.readTree(resp.body()).path("choices").path(0).path("message").path("content").asText("{}")
            );

            String spoken = sanitizeText(contentJson.path("spokenText").asText(""), 900);
            if (spoken.isBlank()) return null;

            String expr = contentJson.path("expression").asText("CURIOUS").toUpperCase();
            if (!ALLOWED_EXPRESSIONS.contains(expr)) expr = "CURIOUS";

            String emo = contentJson.path("emotion").asText("curious").toLowerCase();
            if (!ALLOWED_EMOTIONS.contains(emo)) emo = "curious";

            String nextStage = contentJson.path("interviewStage").asText(advanceStage(currentStage));
            if (!STAGE_PROGRESSION.contains(nextStage)) nextStage = advanceStage(currentStage);

            int acc = Math.max(0, Math.min(100, contentJson.path("technicalAccuracy").asInt(75)));
            int comm = Math.max(0, Math.min(100, contentJson.path("communicationClarity").asInt(78)));

            return new StructuredAiTurnDirective(
                    spoken,
                    sanitizeText(contentJson.path("intent").asText("technical_follow_up"), 60),
                    emo,
                    expr,
                    nextStage,
                    sanitizeText(contentJson.path("followUpReason").asText("Contextual follow-up"), 240),
                    sanitizeText(contentJson.path("expectedResponseType").asText("explanation"), 50),
                    Map.of("verdict", contentJson.path("verdict").asText("adequate"), "technicalAccuracy", acc, "communicationClarity", comm),
                    "real_ai_backend"
            );
        } catch (Exception e) {
            return null;
        }
    }

    private StructuredAiTurnDirective deterministicContextualTurn(
            String roleTitle, String interviewType, String difficulty,
            String currentStage, int turnNumber, String candidateMsg, String codeSnippet
    ) {
        String lower = candidateMsg != null ? candidateMsg.toLowerCase() : "";
        boolean unsure = lower.contains("not sure") || lower.contains("stuck") || lower.contains("don't know") || lower.length() < 15;
        boolean misconception = lower.contains("hashmap lookup is o(n)") || lower.contains("binary search on unsorted");
        boolean strongSignal = lower.contains("o(1)") || lower.contains("o(n)") || lower.contains("idempoten")
                || lower.contains("index") || lower.contains("sharding") || lower.contains("hashmap") || lower.contains("sliding window");

        String nextStage = unsure ? currentStage : advanceStage(currentStage);
        if (turnNumber >= 9) {
            nextStage = "INTERVIEW_CLOSING";
        }

        String expr;
        String emo;
        String intent;
        String spoken;
        int techScore;
        int commScore = candidateMsg != null && candidateMsg.length() > 40 ? 82 : 64;

        if ("INTERVIEW_CLOSING".equals(nextStage)) {
            expr = "FAREWELL";
            emo = "warm";
            intent = "farewell";
            techScore = strongSignal ? 84 : 70;
            spoken = "Thank you for walking me through your reasoning and trade-offs today! We've covered solid ground across "
                    + interviewType + ". Do you have any final thoughts before we wrap up and generate your scorecard?";
        } else if (misconception) {
            expr = "DISAPPOINTED_OR_CONCERNED";
            emo = "concerned";
            intent = "misconception_probe";
            techScore = 45;
            spoken = "Let's pause and double-check that assumption — under normal hash distribution or preconditions, how does that lookup actually behave on average vs worst case?";
        } else if (unsure) {
            expr = "ENCOURAGING";
            emo = "encouraging";
            intent = "encouragement";
            techScore = 52;
            spoken = "No worries at all — let's break it down step by step. If you start with the simplest brute-force baseline for a small input, how would you process each element?";
        } else if ("PROBLEM_REVEAL".equals(nextStage)) {
            expr = "SERIOUS";
            emo = "serious";
            intent = "problem_reveal";
            techScore = 76;
            spoken = "Great background context. Let's transition into our main " + difficulty + " " + interviewType
                    + " problem for a " + roleTitle + ". Suppose our API gateway receives high-volume event timestamps per tenant and must enforce a sliding-window limit accurately. Before writing code, what clarifying constraints would you ask about?";
        } else if (codeSnippet != null && !codeSnippet.isBlank()) {
            expr = "SERIOUS";
            emo = "serious";
            intent = "code_review";
            techScore = strongSignal ? 85 : 74;
            spoken = "Thanks for sharing your implementation. Walk me through how your code handles empty inputs, boundary conditions, and what the exact time and space complexity are.";
        } else if (strongSignal) {
            expr = "HAPPY";
            emo = "happy";
            intent = "praise_and_escalate";
            techScore = 88;
            spoken = "That's a clear analysis. Pushing one level deeper: how would your design behave under concurrent contention or a 10x traffic spike, and what trade-off would you make first?";
        } else {
            expr = "CURIOUS";
            emo = "curious";
            intent = "technical_follow_up";
            techScore = 74;
            spoken = "Interesting point. Could you walk me through a concrete example from your experience or trace a sample input to show why you chose that approach over alternatives?";
        }

        return new StructuredAiTurnDirective(
                spoken,
                intent,
                emo,
                expr,
                nextStage,
                "Stage progression " + currentStage + " -> " + nextStage,
                "technical_explanation",
                Map.of(
                        "verdict", misconception ? "incorrect" : (unsure ? "unclear" : (strongSignal ? "strong" : "adequate")),
                        "technicalAccuracy", techScore,
                        "communicationClarity", commScore
                ),
                "demo_contextual_engine"
        );
    }

    private String advanceStage(String current) {
        int idx = STAGE_PROGRESSION.indexOf(current);
        if (idx < 0) return "INTRODUCTION";
        if (idx >= STAGE_PROGRESSION.size() - 1) return "INTERVIEW_CLOSING";
        return STAGE_PROGRESSION.get(idx + 1);
    }

    private String sanitizeText(String s, int max) {
        if (s == null) return "";
        String cleaned = s.replaceAll("[\\p{Cntrl}&&[^\r\n\t]]", "").trim();
        return cleaned.length() <= max ? cleaned : cleaned.substring(0, max);
    }
}
