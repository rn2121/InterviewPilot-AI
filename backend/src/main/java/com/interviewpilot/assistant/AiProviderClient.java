package com.interviewpilot.assistant;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.config.AppProperties;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Consumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Production-grade backend AI provider adapter reusing AppProperties.Ai.
 *
 * Capabilities:
 * - Supports OpenAI (gpt-4.1 / configurable), Google Gemini (gemini-2.5-pro / configurable),
 *   and Anthropic Claude (claude-sonnet-4-5 / configurable).
 * - Keeps all API keys strictly server-side (never logged or returned in API responses).
 * - Supports real SSE token streaming with usage extraction across all 3 providers.
 * - Enforces bounded context windows (turn count + character budget) with earlier-turn summarization.
 * - Classifies timeouts, 401/403 auth errors, 429 rate limits, malformed payloads, and stream drops cleanly.
 * - Transparently reports exact provider, model, fallback usage, token counts, and latency.
 * - NEVER pretends a live LLM responded when unconfigured or unreachable.
 */
@Component
public class AiProviderClient {
    private static final Logger log = LoggerFactory.getLogger(AiProviderClient.class);

    private static final int MAX_SINGLE_TURN_CHARS = 3500;
    private static final int MAX_USER_PROMPT_CHARS = 12000;

    public record AiCallResult(
            boolean liveAiUsed,
            String providerStatus,
            String providerName,
            String modelName,
            boolean fallbackProviderUsed,
            String content,
            String errorDetail,
            int promptTokens,
            int completionTokens,
            int totalTokens,
            long latencyMs
    ) {
        public static AiCallResult error(String status, String provider, String model, String detail, long latencyMs) {
            return new AiCallResult(false, status, provider, model, false, null, detail, 0, 0, 0, latencyMs);
        }

        public static AiCallResult partialError(
                String status, String provider, String model, String partialContent, String detail, long latencyMs
        ) {
            return new AiCallResult(false, status, provider, model, false, partialContent, detail, 0, 0, 0, latencyMs);
        }

        public AiCallResult withFallbackFlag(boolean usedFallback) {
            return new AiCallResult(
                    liveAiUsed, providerStatus, providerName, modelName, usedFallback,
                    content, errorDetail, promptTokens, completionTokens, totalTokens, latencyMs
            );
        }
    }

    public record ChatTurn(String role, String content) {}

    public record BoundedHistory(List<ChatTurn> recentTurns, String earlierSummary) {}

    public record AiConfigDiagnostics(
            String configuredProviderSetting,
            boolean liveAiConfigured,
            String activeProvider,
            String activeModel,
            List<String> configuredProviders,
            String warningMessage
    ) {}

    public interface HttpTransport {
        HttpResponse<String> sendString(HttpRequest request) throws IOException, InterruptedException;
        HttpResponse<InputStream> sendStream(HttpRequest request) throws IOException, InterruptedException;
    }

    private final AppProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;
    private volatile HttpTransport transport;

    public AiProviderClient(AppProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
        this.transport = defaultTransport();
    }

    private HttpTransport defaultTransport() {
        return new HttpTransport() {
            @Override
            public HttpResponse<String> sendString(HttpRequest request) throws IOException, InterruptedException {
                return httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            }

            @Override
            public HttpResponse<InputStream> sendStream(HttpRequest request) throws IOException, InterruptedException {
                return httpClient.send(request, HttpResponse.BodyHandlers.ofInputStream());
            }
        };
    }

    /** Package-private test hook allowing deterministic in-process HTTP transport verification without external sockets. */
    public void setHttpTransportForTesting(HttpTransport customTransport) {
        this.transport = customTransport != null ? customTransport : defaultTransport();
    }

    public boolean isLiveAiConfigured() {
        return !resolveProviderOrder().isEmpty();
    }

    public List<String> configuredProviders() {
        return resolveProviderOrder();
    }

    public String activeProviderName() {
        List<String> order = resolveProviderOrder();
        return order.isEmpty() ? normalizedProvider() : order.getFirst();
    }

    public String activeModelName() {
        return modelForProvider(activeProviderName());
    }

    public String modelForProvider(String provider) {
        if ("openai".equals(provider)) return openAiModel();
        if ("gemini".equals(provider)) return geminiModel();
        if ("anthropic".equals(provider)) return anthropicModel();
        return "none";
    }

    /**
     * Produces safe, non-secret startup and runtime diagnostics identifying missing or mismatched AI credentials.
     */
    public AiConfigDiagnostics validateConfiguration() {
        String configured = normalizedProvider();
        List<String> available = resolveProviderOrder();
        boolean live = !available.isEmpty();
        String activeProv = live ? available.getFirst() : configured;
        String activeMod = modelForProvider(activeProv);
        String warning = null;

        boolean hasOpenAi = isUsableApiKey(properties.getAi().getOpenaiApiKey());
        boolean hasGemini = isUsableApiKey(properties.getAi().getGeminiApiKey());
        boolean hasAnthropic = isUsableApiKey(properties.getAi().getAnthropicApiKey());

        if (!live) {
            if ("openai".equals(configured)) {
                warning = "AI_LLM_PROVIDER is set to 'openai', but OPENAI_API_KEY is missing or a placeholder. Add a valid OPENAI_API_KEY in backend/.env and restart the backend.";
            } else if ("gemini".equals(configured)) {
                warning = "AI_LLM_PROVIDER is set to 'gemini', but GEMINI_API_KEY is missing or a placeholder. Add a valid GEMINI_API_KEY in backend/.env and restart the backend.";
            } else if ("anthropic".equals(configured) || "claude".equals(configured)) {
                warning = "AI_LLM_PROVIDER is set to 'anthropic', but ANTHROPIC_API_KEY is missing or a placeholder. Add a valid ANTHROPIC_API_KEY in backend/.env and restart the backend.";
            } else {
                warning = "No live AI provider API key is configured. Add OPENAI_API_KEY, GEMINI_API_KEY, or ANTHROPIC_API_KEY in backend/.env and restart the backend.";
            }
        } else {
            // Live AI works via another provider, but selected primary provider is missing its key
            if ("openai".equals(configured) && !hasOpenAi) {
                warning = "AI_LLM_PROVIDER is set to 'openai', but OPENAI_API_KEY is missing — currently routing through "
                        + activeProv + " (" + activeMod + ").";
            } else if ("gemini".equals(configured) && !hasGemini) {
                warning = "AI_LLM_PROVIDER is set to 'gemini', but GEMINI_API_KEY is missing — currently routing through "
                        + activeProv + " (" + activeMod + ").";
            } else if (("anthropic".equals(configured) || "claude".equals(configured)) && !hasAnthropic) {
                warning = "AI_LLM_PROVIDER is set to 'anthropic', but ANTHROPIC_API_KEY is missing — currently routing through "
                        + activeProv + " (" + activeMod + ").";
            }
        }

        return new AiConfigDiagnostics(configured, live, activeProv, activeMod, available, warning);
    }

    public AiCallResult complete(String systemPrompt, List<ChatTurn> history, String userPrompt, int maxTokens) {
        List<String> order = resolveProviderOrder();
        if (order.isEmpty()) {
            return AiCallResult.error(
                    "AI_PROVIDER_UNCONFIGURED",
                    "none",
                    "none",
                    "No live AI provider API key is configured. Set OPENAI_API_KEY, GEMINI_API_KEY, or ANTHROPIC_API_KEY on the backend.",
                    0L
            );
        }

        int limit = properties.getAi().isAllowProviderFallback() ? order.size() : 1;
        AiCallResult lastFailure = null;
        for (int idx = 0; idx < limit; idx++) {
            String provider = order.get(idx);
            AiCallResult result = switch (provider) {
                case "openai" -> callOpenAi(systemPrompt, history, userPrompt, maxTokens);
                case "gemini" -> callGemini(systemPrompt, history, userPrompt, maxTokens);
                case "anthropic" -> callAnthropic(systemPrompt, history, userPrompt, maxTokens);
                default -> AiCallResult.error("AI_PROVIDER_UNCONFIGURED", provider, "none", "Unsupported provider: " + provider, 0L);
            };
            if (result.liveAiUsed()) {
                return result.withFallbackFlag(idx > 0);
            }
            lastFailure = result;
            if (idx + 1 < limit) {
                log.warn("[AiProviderClient] Primary provider={} failed status={}; falling back transparently to provider={}",
                        provider, result.providerStatus(), order.get(idx + 1));
            }
        }
        return lastFailure != null
                ? lastFailure
                : AiCallResult.error("AI_PROVIDER_ERROR", activeProviderName(), activeModelName(), "All configured AI providers failed.", 0L);
    }

    /**
     * Streams live LLM tokens to {@code onDelta}.
     * Falls back transparently to a secondary configured provider ONLY if the primary fails before emitting any token.
     */
    public AiCallResult streamComplete(
            String systemPrompt,
            List<ChatTurn> history,
            String userPrompt,
            int maxTokens,
            Consumer<String> onDelta
    ) {
        List<String> order = resolveProviderOrder();
        if (order.isEmpty()) {
            return AiCallResult.error(
                    "AI_PROVIDER_UNCONFIGURED",
                    "none",
                    "none",
                    "No live AI provider API key is configured. Set OPENAI_API_KEY, GEMINI_API_KEY, or ANTHROPIC_API_KEY on the backend.",
                    0L
            );
        }

        int limit = properties.getAi().isAllowProviderFallback() ? order.size() : 1;
        AiCallResult lastFailure = null;
        for (int idx = 0; idx < limit; idx++) {
            String provider = order.get(idx);
            AiCallResult result = switch (provider) {
                case "openai" -> streamOpenAi(systemPrompt, history, userPrompt, maxTokens, onDelta);
                case "gemini" -> streamGemini(systemPrompt, history, userPrompt, maxTokens, onDelta);
                case "anthropic" -> streamAnthropic(systemPrompt, history, userPrompt, maxTokens, onDelta);
                default -> AiCallResult.error("AI_PROVIDER_UNCONFIGURED", provider, "none", "Unsupported provider: " + provider, 0L);
            };
            if (result.liveAiUsed()) {
                return result.withFallbackFlag(idx > 0);
            }
            lastFailure = result;
            // Never switch providers mid-stream if partial tokens were already sent to the client
            if (result.content() != null && !result.content().isEmpty()) {
                return result;
            }
            if (idx + 1 < limit) {
                log.warn("[AiProviderClient] Streaming provider={} failed before first token status={}; trying fallback provider={}",
                        provider, result.providerStatus(), order.get(idx + 1));
            }
        }
        return lastFailure != null
                ? lastFailure
                : AiCallResult.error("AI_PROVIDER_ERROR", activeProviderName(), activeModelName(), "All configured AI streaming providers failed.", 0L);
    }

    /**
     * Enforces bounded context-window management (both max turn count and total character budget)
     * and builds a compact digest of earlier turns when a long conversation exceeds the window.
     */
    public BoundedHistory buildBoundedHistory(List<ChatTurn> history) {
        if (history == null || history.isEmpty()) {
            return new BoundedHistory(List.of(), "");
        }
        int maxTurns = Math.max(2, properties.getAi().getMaxContextTurns());
        int maxChars = Math.max(4000, properties.getAi().getMaxContextChars());

        List<ChatTurn> selectedReversed = new ArrayList<>();
        int usedChars = 0;
        int earliestIncludedIdx = history.size();

        for (int i = history.size() - 1; i >= 0 && selectedReversed.size() < maxTurns; i--) {
            ChatTurn turn = history.get(i);
            String clean = truncate(turn.content(), MAX_SINGLE_TURN_CHARS);
            if (!selectedReversed.isEmpty() && usedChars + clean.length() > maxChars) {
                break;
            }
            selectedReversed.add(new ChatTurn(turn.role(), clean));
            usedChars += clean.length();
            earliestIncludedIdx = i;
        }
        Collections.reverse(selectedReversed);

        if (earliestIncludedIdx <= 0) {
            return new BoundedHistory(selectedReversed, "");
        }

        // Summarize omitted earlier turns (both user intents and assistant key headings/takeaways)
        StringBuilder digest = new StringBuilder();
        digest.append("Earlier conversation memory (").append(earliestIncludedIdx)
                .append(" earlier turns compressed to fit context budget):\n");
        int includedEntries = 0;
        for (int i = 0; i < earliestIncludedIdx && includedEntries < 16; i++) {
            ChatTurn t = history.get(i);
            if (t.content() == null || t.content().isBlank()) continue;
            String normalized = t.content().replaceAll("\\s+", " ").trim();
            if ("USER".equalsIgnoreCase(t.role())) {
                digest.append("- User asked: ").append(truncate(normalized, 160)).append("\n");
                includedEntries++;
            } else if ("ASSISTANT".equalsIgnoreCase(t.role())) {
                digest.append("  Assistant covered: ").append(truncate(normalized, 140)).append("\n");
                includedEntries++;
            }
        }
        return new BoundedHistory(selectedReversed, digest.toString().trim());
    }

    private List<String> resolveProviderOrder() {
        String configured = normalizedProvider();
        boolean hasOpenAi = isUsableApiKey(properties.getAi().getOpenaiApiKey());
        boolean hasGemini = isUsableApiKey(properties.getAi().getGeminiApiKey());
        boolean hasAnthropic = isUsableApiKey(properties.getAi().getAnthropicApiKey());

        List<String> order = new ArrayList<>(3);
        switch (configured) {
            case "openai" -> {
                if (hasOpenAi) order.add("openai");
                if (hasAnthropic) order.add("anthropic");
                if (hasGemini) order.add("gemini");
            }
            case "gemini" -> {
                if (hasGemini) order.add("gemini");
                if (hasOpenAi) order.add("openai");
                if (hasAnthropic) order.add("anthropic");
            }
            case "anthropic", "claude" -> {
                if (hasAnthropic) order.add("anthropic");
                if (hasOpenAi) order.add("openai");
                if (hasGemini) order.add("gemini");
            }
            default -> {
                // "auto" or "deterministic" (activates automatically only when real API key is present)
                if (hasOpenAi) order.add("openai");
                if (hasAnthropic) order.add("anthropic");
                if (hasGemini) order.add("gemini");
            }
        }
        return order;
    }

    // =========================================================================
    // OpenAI Adapter (Chat Completions + SSE Streaming)
    // =========================================================================
    private AiCallResult callOpenAi(String systemPrompt, List<ChatTurn> history, String userPrompt, int maxTokens) {
        long startMs = System.currentTimeMillis();
        String model = openAiModel();
        try {
            List<Map<String, String>> messages = buildOpenAiMessages(systemPrompt, history, userPrompt);
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("model", model);
            body.put("temperature", 0.4);
            body.put("max_tokens", clampTokens(maxTokens));
            body.put("messages", messages);

            String payload = objectMapper.writeValueAsString(body);
            HttpResponse<String> resp = sendWithRetry(() -> HttpRequest.newBuilder()
                    .uri(URI.create(openAiChatUrl()))
                    .timeout(requestTimeout())
                    .header("Authorization", "Bearer " + properties.getAi().getOpenaiApiKey().trim())
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(payload))
                    .build());

            long latency = elapsed(startMs);
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                JsonNode root;
                try {
                    root = objectMapper.readTree(resp.body());
                } catch (Exception parseEx) {
                    log.warn("[AiProviderClient] OpenAI malformed JSON latencyMs={}", latency);
                    return AiCallResult.error("AI_PROVIDER_MALFORMED_RESPONSE", "openai", model,
                            "OpenAI returned malformed JSON response.", latency);
                }
                String text = root.path("choices").path(0).path("message").path("content").asText("").trim();
                if (text.isEmpty()) {
                    log.warn("[AiProviderClient] OpenAI empty choices/content latencyMs={}", latency);
                    return AiCallResult.error("AI_PROVIDER_MALFORMED_RESPONSE", "openai", model,
                            "OpenAI returned an empty completion response.", latency);
                }
                JsonNode usage = root.path("usage");
                int promptTok = usage.path("prompt_tokens").asInt(0);
                int compTok = usage.path("completion_tokens").asInt(0);
                int totalTok = usage.path("total_tokens").asInt(promptTok + compTok);
                logTelemetry("openai", model, "LIVE_OPENAI", promptTok, compTok, totalTok, latency);
                return new AiCallResult(true, "LIVE_OPENAI", "openai", model, false, text, null, promptTok, compTok, totalTok, latency);
            }
            return handleHttpFailure("openai", model, resp.statusCode(), latency);
        } catch (HttpTimeoutException tex) {
            long latency = elapsed(startMs);
            log.warn("[AiProviderClient] OpenAI request timed out latencyMs={}", latency);
            return AiCallResult.error("AI_PROVIDER_TIMEOUT", "openai", model,
                    "OpenAI request timed out after " + properties.getAi().getRequestTimeoutSeconds() + "s.", latency);
        } catch (Exception ex) {
            long latency = elapsed(startMs);
            log.warn("[AiProviderClient] OpenAI call failed type={} latencyMs={}", ex.getClass().getSimpleName(), latency);
            return AiCallResult.error("AI_PROVIDER_ERROR", "openai", model,
                    "Unable to reach OpenAI provider (" + ex.getClass().getSimpleName() + ").", latency);
        }
    }

    private AiCallResult streamOpenAi(
            String systemPrompt, List<ChatTurn> history, String userPrompt, int maxTokens, Consumer<String> onDelta
    ) {
        long startMs = System.currentTimeMillis();
        String model = openAiModel();
        StringBuilder fullText = new StringBuilder();
        int promptTok = 0;
        int compTok = 0;
        int totalTok = 0;
        try {
            List<Map<String, String>> messages = buildOpenAiMessages(systemPrompt, history, userPrompt);
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("model", model);
            body.put("temperature", 0.4);
            body.put("max_tokens", clampTokens(maxTokens));
            body.put("stream", true);
            body.put("stream_options", Map.of("include_usage", true));
            body.put("messages", messages);

            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(openAiChatUrl()))
                    .timeout(requestTimeout())
                    .header("Authorization", "Bearer " + properties.getAi().getOpenaiApiKey().trim())
                    .header("Content-Type", "application/json")
                    .header("Accept", "text/event-stream")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                    .build();

            HttpResponse<InputStream> resp = transport.sendStream(req);
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                return handleHttpFailure("openai", model, resp.statusCode(), elapsed(startMs));
            }

            try (BufferedReader reader = new BufferedReader(new InputStreamReader(resp.body(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (!line.startsWith("data:")) continue;
                    String data = line.substring(5).trim();
                    if (data.isEmpty() || "[DONE]".equals(data)) break;
                    JsonNode chunk = objectMapper.readTree(data);
                    JsonNode usage = chunk.path("usage");
                    if (!usage.isMissingNode() && !usage.isNull()) {
                        promptTok = usage.path("prompt_tokens").asInt(promptTok);
                        compTok = usage.path("completion_tokens").asInt(compTok);
                        totalTok = usage.path("total_tokens").asInt(promptTok + compTok);
                    }
                    String delta = chunk.path("choices").path(0).path("delta").path("content").asText("");
                    if (!delta.isEmpty()) {
                        fullText.append(delta);
                        if (onDelta != null) onDelta.accept(delta);
                    }
                }
            }

            long latency = elapsed(startMs);
            String assembled = fullText.toString().trim();
            if (assembled.isEmpty()) {
                return AiCallResult.error("AI_PROVIDER_MALFORMED_RESPONSE", "openai", model,
                        "OpenAI stream completed without returning any text.", latency);
            }
            logTelemetry("openai", model, "LIVE_OPENAI", promptTok, compTok, totalTok, latency);
            return new AiCallResult(true, "LIVE_OPENAI", "openai", model, false, assembled, null, promptTok, compTok, totalTok, latency);
        } catch (HttpTimeoutException tex) {
            long latency = elapsed(startMs);
            return AiCallResult.partialError("AI_PROVIDER_TIMEOUT", "openai", model,
                    fullText.isEmpty() ? null : fullText.toString(),
                    "OpenAI streaming request timed out.", latency);
        } catch (Exception ex) {
            long latency = elapsed(startMs);
            log.warn("[AiProviderClient] OpenAI stream failed type={} partialChars={} latencyMs={}",
                    ex.getClass().getSimpleName(), fullText.length(), latency);
            String status = fullText.isEmpty() ? "AI_PROVIDER_MALFORMED_RESPONSE" : "AI_PROVIDER_STREAM_INTERRUPTED";
            if (!(ex instanceof com.fasterxml.jackson.core.JsonProcessingException) && fullText.isEmpty()) {
                status = "AI_PROVIDER_ERROR";
            }
            return AiCallResult.partialError(status, "openai", model,
                    fullText.isEmpty() ? null : fullText.toString(),
                    fullText.isEmpty() ? "OpenAI streaming failed." : "OpenAI stream was interrupted mid-response.",
                    latency);
        }
    }

    // =========================================================================
    // Google Gemini Adapter (generateContent + streamGenerateContent SSE)
    // =========================================================================
    private AiCallResult callGemini(String systemPrompt, List<ChatTurn> history, String userPrompt, int maxTokens) {
        long startMs = System.currentTimeMillis();
        String model = geminiModel();
        try {
            Map<String, Object> body = buildGeminiPayload(systemPrompt, history, userPrompt, maxTokens);
            String payload = objectMapper.writeValueAsString(body);
            String url = geminiBaseUrl() + "/v1beta/models/" + model
                    + ":generateContent?key=" + properties.getAi().getGeminiApiKey().trim();

            HttpResponse<String> resp = sendWithRetry(() -> HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(requestTimeout())
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(payload))
                    .build());

            long latency = elapsed(startMs);
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                JsonNode root;
                try {
                    root = objectMapper.readTree(resp.body());
                } catch (Exception parseEx) {
                    log.warn("[AiProviderClient] Gemini malformed JSON latencyMs={}", latency);
                    return AiCallResult.error("AI_PROVIDER_MALFORMED_RESPONSE", "gemini", model,
                            "Gemini returned malformed JSON response.", latency);
                }
                String text = extractGeminiText(root).trim();
                if (text.isEmpty()) {
                    return AiCallResult.error("AI_PROVIDER_MALFORMED_RESPONSE", "gemini", model,
                            "Gemini returned an empty response.", latency);
                }
                JsonNode usage = root.path("usageMetadata");
                int promptTok = usage.path("promptTokenCount").asInt(0);
                int compTok = usage.path("candidatesTokenCount").asInt(0);
                int totalTok = usage.path("totalTokenCount").asInt(promptTok + compTok);
                logTelemetry("gemini", model, "LIVE_GEMINI", promptTok, compTok, totalTok, latency);
                return new AiCallResult(true, "LIVE_GEMINI", "gemini", model, false, text, null, promptTok, compTok, totalTok, latency);
            }
            return handleHttpFailure("gemini", model, resp.statusCode(), latency);
        } catch (HttpTimeoutException tex) {
            long latency = elapsed(startMs);
            return AiCallResult.error("AI_PROVIDER_TIMEOUT", "gemini", model,
                    "Gemini request timed out after " + properties.getAi().getRequestTimeoutSeconds() + "s.", latency);
        } catch (Exception ex) {
            long latency = elapsed(startMs);
            log.warn("[AiProviderClient] Gemini call failed type={} latencyMs={}", ex.getClass().getSimpleName(), latency);
            return AiCallResult.error("AI_PROVIDER_ERROR", "gemini", model,
                    "Unable to reach Gemini provider (" + ex.getClass().getSimpleName() + ").", latency);
        }
    }

    private AiCallResult streamGemini(
            String systemPrompt, List<ChatTurn> history, String userPrompt, int maxTokens, Consumer<String> onDelta
    ) {
        long startMs = System.currentTimeMillis();
        String model = geminiModel();
        StringBuilder fullText = new StringBuilder();
        int promptTok = 0;
        int compTok = 0;
        int totalTok = 0;
        try {
            Map<String, Object> body = buildGeminiPayload(systemPrompt, history, userPrompt, maxTokens);
            String url = geminiBaseUrl() + "/v1beta/models/" + model
                    + ":streamGenerateContent?alt=sse&key=" + properties.getAi().getGeminiApiKey().trim();

            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(requestTimeout())
                    .header("Content-Type", "application/json")
                    .header("Accept", "text/event-stream")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                    .build();

            HttpResponse<InputStream> resp = transport.sendStream(req);
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                return handleHttpFailure("gemini", model, resp.statusCode(), elapsed(startMs));
            }

            try (BufferedReader reader = new BufferedReader(new InputStreamReader(resp.body(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (!line.startsWith("data:")) continue;
                    String data = line.substring(5).trim();
                    if (data.isEmpty() || "[DONE]".equals(data)) continue;
                    JsonNode chunk = objectMapper.readTree(data);
                    JsonNode usage = chunk.path("usageMetadata");
                    if (!usage.isMissingNode() && !usage.isNull()) {
                        promptTok = usage.path("promptTokenCount").asInt(promptTok);
                        compTok = usage.path("candidatesTokenCount").asInt(compTok);
                        totalTok = usage.path("totalTokenCount").asInt(promptTok + compTok);
                    }
                    String delta = extractGeminiText(chunk);
                    if (!delta.isEmpty()) {
                        fullText.append(delta);
                        if (onDelta != null) onDelta.accept(delta);
                    }
                }
            }

            long latency = elapsed(startMs);
            String assembled = fullText.toString().trim();
            if (assembled.isEmpty()) {
                return AiCallResult.error("AI_PROVIDER_MALFORMED_RESPONSE", "gemini", model,
                        "Gemini stream completed without returning any text.", latency);
            }
            logTelemetry("gemini", model, "LIVE_GEMINI", promptTok, compTok, totalTok, latency);
            return new AiCallResult(true, "LIVE_GEMINI", "gemini", model, false, assembled, null, promptTok, compTok, totalTok, latency);
        } catch (HttpTimeoutException tex) {
            return AiCallResult.partialError("AI_PROVIDER_TIMEOUT", "gemini", model,
                    fullText.isEmpty() ? null : fullText.toString(),
                    "Gemini streaming request timed out.", elapsed(startMs));
        } catch (Exception ex) {
            long latency = elapsed(startMs);
            log.warn("[AiProviderClient] Gemini stream failed type={} partialChars={} latencyMs={}",
                    ex.getClass().getSimpleName(), fullText.length(), latency);
            String status = fullText.isEmpty()
                    ? (ex instanceof com.fasterxml.jackson.core.JsonProcessingException ? "AI_PROVIDER_MALFORMED_RESPONSE" : "AI_PROVIDER_ERROR")
                    : "AI_PROVIDER_STREAM_INTERRUPTED";
            return AiCallResult.partialError(status, "gemini", model,
                    fullText.isEmpty() ? null : fullText.toString(),
                    fullText.isEmpty() ? "Gemini streaming failed." : "Gemini stream was interrupted mid-response.",
                    latency);
        }
    }

    // =========================================================================
    // Anthropic Claude Adapter (Messages API + SSE Streaming)
    // =========================================================================
    private AiCallResult callAnthropic(String systemPrompt, List<ChatTurn> history, String userPrompt, int maxTokens) {
        long startMs = System.currentTimeMillis();
        String model = anthropicModel();
        try {
            Map<String, Object> body = buildAnthropicPayload(systemPrompt, history, userPrompt, maxTokens, false);
            String payload = objectMapper.writeValueAsString(body);
            String url = anthropicBaseUrl() + "/v1/messages";

            HttpResponse<String> resp = sendWithRetry(() -> HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(requestTimeout())
                    .header("x-api-key", properties.getAi().getAnthropicApiKey().trim())
                    .header("anthropic-version", anthropicVersion())
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(payload))
                    .build());

            long latency = elapsed(startMs);
            if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                JsonNode root;
                try {
                    root = objectMapper.readTree(resp.body());
                } catch (Exception parseEx) {
                    return AiCallResult.error("AI_PROVIDER_MALFORMED_RESPONSE", "anthropic", model,
                            "Anthropic returned malformed JSON response.", latency);
                }
                String text = extractAnthropicText(root).trim();
                if (text.isEmpty()) {
                    return AiCallResult.error("AI_PROVIDER_MALFORMED_RESPONSE", "anthropic", model,
                            "Anthropic returned an empty response.", latency);
                }
                JsonNode usage = root.path("usage");
                int promptTok = usage.path("input_tokens").asInt(0);
                int compTok = usage.path("output_tokens").asInt(0);
                int totalTok = promptTok + compTok;
                logTelemetry("anthropic", model, "LIVE_ANTHROPIC", promptTok, compTok, totalTok, latency);
                return new AiCallResult(true, "LIVE_ANTHROPIC", "anthropic", model, false, text, null, promptTok, compTok, totalTok, latency);
            }
            return handleHttpFailure("anthropic", model, resp.statusCode(), latency);
        } catch (HttpTimeoutException tex) {
            return AiCallResult.error("AI_PROVIDER_TIMEOUT", "anthropic", model,
                    "Anthropic request timed out after " + properties.getAi().getRequestTimeoutSeconds() + "s.", elapsed(startMs));
        } catch (Exception ex) {
            long latency = elapsed(startMs);
            log.warn("[AiProviderClient] Anthropic call failed type={} latencyMs={}", ex.getClass().getSimpleName(), latency);
            return AiCallResult.error("AI_PROVIDER_ERROR", "anthropic", model,
                    "Unable to reach Anthropic provider (" + ex.getClass().getSimpleName() + ").", latency);
        }
    }

    private AiCallResult streamAnthropic(
            String systemPrompt, List<ChatTurn> history, String userPrompt, int maxTokens, Consumer<String> onDelta
    ) {
        long startMs = System.currentTimeMillis();
        String model = anthropicModel();
        StringBuilder fullText = new StringBuilder();
        int promptTok = 0;
        int compTok = 0;
        try {
            Map<String, Object> body = buildAnthropicPayload(systemPrompt, history, userPrompt, maxTokens, true);
            String url = anthropicBaseUrl() + "/v1/messages";

            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .timeout(requestTimeout())
                    .header("x-api-key", properties.getAi().getAnthropicApiKey().trim())
                    .header("anthropic-version", anthropicVersion())
                    .header("Content-Type", "application/json")
                    .header("Accept", "text/event-stream")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                    .build();

            HttpResponse<InputStream> resp = transport.sendStream(req);
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                return handleHttpFailure("anthropic", model, resp.statusCode(), elapsed(startMs));
            }

            try (BufferedReader reader = new BufferedReader(new InputStreamReader(resp.body(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (!line.startsWith("data:")) continue;
                    String data = line.substring(5).trim();
                    if (data.isEmpty() || "[DONE]".equals(data)) continue;
                    JsonNode chunk = objectMapper.readTree(data);
                    String type = chunk.path("type").asText("");
                    if ("message_start".equals(type)) {
                        promptTok = chunk.path("message").path("usage").path("input_tokens").asInt(promptTok);
                    } else if ("content_block_delta".equals(type)) {
                        String delta = chunk.path("delta").path("text").asText("");
                        if (!delta.isEmpty()) {
                            fullText.append(delta);
                            if (onDelta != null) onDelta.accept(delta);
                        }
                    } else if ("message_delta".equals(type)) {
                        compTok = chunk.path("usage").path("output_tokens").asInt(compTok);
                    }
                }
            }

            long latency = elapsed(startMs);
            String assembled = fullText.toString().trim();
            if (assembled.isEmpty()) {
                return AiCallResult.error("AI_PROVIDER_MALFORMED_RESPONSE", "anthropic", model,
                        "Anthropic stream completed without returning any text.", latency);
            }
            int totalTok = promptTok + compTok;
            logTelemetry("anthropic", model, "LIVE_ANTHROPIC", promptTok, compTok, totalTok, latency);
            return new AiCallResult(true, "LIVE_ANTHROPIC", "anthropic", model, false, assembled, null, promptTok, compTok, totalTok, latency);
        } catch (HttpTimeoutException tex) {
            return AiCallResult.partialError("AI_PROVIDER_TIMEOUT", "anthropic", model,
                    fullText.isEmpty() ? null : fullText.toString(),
                    "Anthropic streaming request timed out.", elapsed(startMs));
        } catch (Exception ex) {
            long latency = elapsed(startMs);
            String status = fullText.isEmpty()
                    ? (ex instanceof com.fasterxml.jackson.core.JsonProcessingException ? "AI_PROVIDER_MALFORMED_RESPONSE" : "AI_PROVIDER_ERROR")
                    : "AI_PROVIDER_STREAM_INTERRUPTED";
            return AiCallResult.partialError(status, "anthropic", model,
                    fullText.isEmpty() ? null : fullText.toString(),
                    fullText.isEmpty() ? "Anthropic streaming failed." : "Anthropic stream was interrupted mid-response.",
                    latency);
        }
    }

    // =========================================================================
    // Payload Builders & Helpers
    // =========================================================================
    private List<Map<String, String>> buildOpenAiMessages(String systemPrompt, List<ChatTurn> history, String userPrompt) {
        BoundedHistory bounded = buildBoundedHistory(history);
        String fullSystem = bounded.earlierSummary().isEmpty()
                ? systemPrompt
                : systemPrompt + "\n\n" + bounded.earlierSummary();

        List<Map<String, String>> messages = new ArrayList<>();
        messages.add(Map.of("role", "system", "content", fullSystem));
        for (ChatTurn t : bounded.recentTurns()) {
            String role = "ASSISTANT".equalsIgnoreCase(t.role()) ? "assistant" : "user";
            messages.add(Map.of("role", role, "content", t.content()));
        }
        messages.add(Map.of("role", "user", "content", truncate(userPrompt, MAX_USER_PROMPT_CHARS)));
        return messages;
    }

    private Map<String, Object> buildGeminiPayload(String systemPrompt, List<ChatTurn> history, String userPrompt, int maxTokens) {
        BoundedHistory bounded = buildBoundedHistory(history);
        String fullSystem = bounded.earlierSummary().isEmpty()
                ? systemPrompt
                : systemPrompt + "\n\n" + bounded.earlierSummary();

        List<Map<String, Object>> contents = new ArrayList<>();
        for (ChatTurn t : bounded.recentTurns()) {
            String role = "ASSISTANT".equalsIgnoreCase(t.role()) ? "model" : "user";
            contents.add(Map.of("role", role, "parts", List.of(Map.of("text", t.content()))));
        }
        contents.add(Map.of("role", "user", "parts", List.of(Map.of("text", truncate(userPrompt, MAX_USER_PROMPT_CHARS)))));

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("systemInstruction", Map.of("parts", List.of(Map.of("text", fullSystem))));
        body.put("contents", contents);
        body.put("generationConfig", Map.of(
                "temperature", 0.4,
                "maxOutputTokens", clampTokens(maxTokens)
        ));
        return body;
    }

    private Map<String, Object> buildAnthropicPayload(
            String systemPrompt, List<ChatTurn> history, String userPrompt, int maxTokens, boolean stream
    ) {
        BoundedHistory bounded = buildBoundedHistory(history);
        String fullSystem = bounded.earlierSummary().isEmpty()
                ? systemPrompt
                : systemPrompt + "\n\n" + bounded.earlierSummary();

        List<Map<String, String>> messages = new ArrayList<>();
        for (ChatTurn t : bounded.recentTurns()) {
            String role = "ASSISTANT".equalsIgnoreCase(t.role()) ? "assistant" : "user";
            messages.add(Map.of("role", role, "content", t.content()));
        }
        messages.add(Map.of("role", "user", "content", truncate(userPrompt, MAX_USER_PROMPT_CHARS)));

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", anthropicModel());
        body.put("max_tokens", clampTokens(maxTokens));
        body.put("temperature", 0.4);
        body.put("system", fullSystem);
        body.put("messages", messages);
        if (stream) {
            body.put("stream", true);
        }
        return body;
    }

    private String extractGeminiText(JsonNode root) {
        JsonNode parts = root.path("candidates").path(0).path("content").path("parts");
        if (!parts.isArray()) return "";
        StringBuilder sb = new StringBuilder();
        for (JsonNode p : parts) {
            String t = p.path("text").asText("");
            if (!t.isEmpty()) sb.append(t);
        }
        return sb.toString();
    }

    private String extractAnthropicText(JsonNode root) {
        JsonNode blocks = root.path("content");
        if (!blocks.isArray()) return "";
        StringBuilder sb = new StringBuilder();
        for (JsonNode b : blocks) {
            if ("text".equals(b.path("type").asText(""))) {
                sb.append(b.path("text").asText(""));
            }
        }
        return sb.toString();
    }

    private AiCallResult handleHttpFailure(String provider, String model, int statusCode, long latencyMs) {
        String status = mapHttpErrorStatus(statusCode);
        String detail = switch (status) {
            case "AI_PROVIDER_AUTH_ERROR" -> provider + " rejected API credentials (HTTP " + statusCode + "). Verify your API key and account access.";
            case "AI_PROVIDER_RATE_LIMITED" -> provider + " rate limit exceeded (HTTP 429). Please retry in a few seconds.";
            default -> provider + " returned HTTP " + statusCode + ".";
        };
        log.warn("[AiProviderClient] provider={} model={} status={} httpStatus={} latencyMs={}",
                provider, model, status, statusCode, latencyMs);
        return AiCallResult.error(status, provider, model, detail, latencyMs);
    }

    private HttpResponse<String> sendWithRetry(java.util.function.Supplier<HttpRequest> reqSupplier) throws Exception {
        int maxAttempts = Math.max(1, properties.getAi().getMaxRetries() + 1);
        Exception lastEx = null;
        for (int attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
                HttpResponse<String> resp = transport.sendString(reqSupplier.get());
                if (resp.statusCode() < 500 && resp.statusCode() != 429) {
                    return resp;
                }
                if (attempt == maxAttempts) return resp;
                Thread.sleep(Math.min(1500L, 250L * attempt));
            } catch (InterruptedException ie) {
                Thread.currentThread().interrupt();
                throw ie;
            } catch (HttpTimeoutException tex) {
                lastEx = tex;
                if (attempt == maxAttempts) throw tex;
            } catch (Exception ex) {
                lastEx = ex;
                if (attempt == maxAttempts) break;
            }
        }
        throw lastEx != null ? lastEx : new IllegalStateException("AI provider request failed");
    }

    private void logTelemetry(
            String provider, String model, String status, int promptTok, int compTok, int totalTok, long latencyMs
    ) {
        log.info("[AiProviderClient] provider={} model={} status={} promptTokens={} completionTokens={} totalTokens={} latencyMs={}",
                provider, model, status, promptTok, compTok, totalTok, latencyMs);
    }

    private String mapHttpErrorStatus(int code) {
        if (code == 429) return "AI_PROVIDER_RATE_LIMITED";
        if (code == 401 || code == 403) return "AI_PROVIDER_AUTH_ERROR";
        return "AI_PROVIDER_ERROR";
    }

    private Duration requestTimeout() {
        return Duration.ofSeconds(Math.max(1, properties.getAi().getRequestTimeoutSeconds()));
    }

    private String openAiChatUrl() {
        String base = hasText(properties.getAi().getOpenaiBaseUrl())
                ? properties.getAi().getOpenaiBaseUrl().trim()
                : "https://api.openai.com/v1";
        return base.replaceAll("/+$", "") + "/chat/completions";
    }

    private String geminiBaseUrl() {
        String base = hasText(properties.getAi().getGeminiBaseUrl())
                ? properties.getAi().getGeminiBaseUrl().trim()
                : "https://generativelanguage.googleapis.com";
        return base.replaceAll("/+$", "");
    }

    private String anthropicBaseUrl() {
        String base = hasText(properties.getAi().getAnthropicBaseUrl())
                ? properties.getAi().getAnthropicBaseUrl().trim()
                : "https://api.anthropic.com";
        return base.replaceAll("/+$", "");
    }

    private String openAiModel() {
        return hasText(properties.getAi().getOpenaiModel()) ? properties.getAi().getOpenaiModel().trim() : "gpt-4.1";
    }

    private String geminiModel() {
        return hasText(properties.getAi().getGeminiModel()) ? properties.getAi().getGeminiModel().trim() : "gemini-2.5-pro";
    }

    private String anthropicModel() {
        return hasText(properties.getAi().getAnthropicModel()) ? properties.getAi().getAnthropicModel().trim() : "claude-sonnet-4-5";
    }

    private String anthropicVersion() {
        return hasText(properties.getAi().getAnthropicVersion()) ? properties.getAi().getAnthropicVersion().trim() : "2023-06-01";
    }

    private int clampTokens(int requested) {
        int maxAllowed = Math.max(512, properties.getAi().getMaxOutputTokens());
        return Math.min(maxAllowed, Math.max(256, requested));
    }

    private String normalizedProvider() {
        String p = properties.getAi().getProvider();
        return p == null ? "deterministic" : p.trim().toLowerCase(Locale.ROOT);
    }

    private boolean hasText(String s) {
        return s != null && !s.isBlank();
    }

    static boolean isUsableApiKey(String raw) {
        if (raw == null || raw.isBlank()) return false;
        String t = raw.trim();
        String lower = t.toLowerCase(Locale.ROOT);
        if (t.length() < 8) return false;
        if ((t.startsWith("<") && t.endsWith(">")) || lower.contains("<your_") || lower.contains("your_api_key")
                || lower.contains("your_openai") || lower.contains("your_gemini") || lower.contains("your_anthropic")
                || lower.equals("changeme") || lower.equals("replace_me") || lower.startsWith("sk-your-")) {
            return false;
        }
        return true;
    }

    private long elapsed(long startMs) {
        return Math.max(1L, System.currentTimeMillis() - startMs);
    }

    private String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max);
    }
}
