package com.interviewpilot.dsa;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.config.AppProperties;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Official Judge0 CE REST API Execution Provider.
 *
 * Supports self-hosted Judge0 CE (`JUDGE0_BASE_URL` + optional `JUDGE0_AUTH_TOKEN`)
 * and RapidAPI Judge0 (`JUDGE0_RAPIDAPI_KEY` + `JUDGE0_RAPIDAPI_HOST`).
 *
 * Honesty & Security Guarantee:
 * - Never executes untrusted candidate code inside the backend JVM.
 * - When `JUDGE0_BASE_URL` is unset, honestly reports `PROVIDER_UNCONFIGURED`
 *   and NEVER fabricates an Accepted verdict.
 */
@Component
public class Judge0CodeExecutionProvider implements CodeExecutionProvider {

    private static final Logger log = LoggerFactory.getLogger(Judge0CodeExecutionProvider.class);

    // Official Judge0 CE Language IDs (v1.13+)
    private static final Map<String, Integer> JUDGE0_LANGUAGE_IDS = Map.of(
            "java", 62,       // Java (OpenJDK 13+)
            "c++", 54,        // C++ (GCC 9.2.0)
            "cpp", 54,
            "python", 71,     // Python (3.8+)
            "javascript", 63, // JavaScript (Node.js)
            "typescript", 74  // TypeScript
    );

    private final AppProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public Judge0CodeExecutionProvider(AppProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(8))
                .build();
    }

    @Override
    public boolean isConfigured() {
        String baseUrl = properties.getCodeExecution().getJudge0BaseUrl();
        return baseUrl != null && !baseUrl.isBlank();
    }

    @Override
    public String providerName() {
        return isConfigured() ? "JUDGE0" : "JUDGE0_UNCONFIGURED";
    }

    @Override
    public boolean supportsLanguage(String language) {
        return language != null && JUDGE0_LANGUAGE_IDS.containsKey(language.trim().toLowerCase(Locale.ROOT));
    }

    @Override
    public ExecutionResult executeSingleCase(
            String language,
            String sourceCode,
            String stdin,
            String expectedOutput
    ) {
        if (!isConfigured()) {
            return new ExecutionResult(
                    false, false, false, "PROVIDER_UNCONFIGURED",
                    "", "",
                    "Judge0 sandbox execution provider is not configured (set JUDGE0_BASE_URL). Candidate code is never executed inside the Spring Boot JVM.",
                    0, BigDecimal.ZERO, "JUDGE0_UNCONFIGURED"
            );
        }

        Integer langId = JUDGE0_LANGUAGE_IDS.get(language.trim().toLowerCase(Locale.ROOT));
        if (langId == null) {
            return new ExecutionResult(
                    true, false, false, "Compilation Error",
                    "", "Unsupported programming language: " + language, "",
                    0, BigDecimal.ZERO, "JUDGE0"
            );
        }

        String baseUrl = properties.getCodeExecution().getJudge0BaseUrl().trim().replaceAll("/+$", "");
        try {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("source_code", sourceCode);
            payload.put("language_id", langId);
            payload.put("stdin", stdin != null ? stdin : "");
            if (expectedOutput != null) {
                payload.put("expected_output", expectedOutput);
            }
            payload.put("cpu_time_limit", properties.getCodeExecution().getMaxCpuTimeSeconds());
            payload.put("memory_limit", properties.getCodeExecution().getMaxMemoryKb());

            HttpRequest.Builder reqBuilder = HttpRequest.newBuilder()
                    .uri(URI.create(baseUrl + "/submissions?base64_encoded=false&wait=true"))
                    .timeout(Duration.ofSeconds(20))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload)));
            applyAuthHeaders(reqBuilder);

            HttpResponse<String> resp = httpClient.send(reqBuilder.build(), HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                log.warn("Judge0 returned HTTP status={}", resp.statusCode());
                return new ExecutionResult(
                        true, false, false, "Runtime Error",
                        "", "Execution sandbox returned HTTP " + resp.statusCode(), "",
                        0, BigDecimal.ZERO, "JUDGE0"
                );
            }

            JsonNode result = objectMapper.readTree(resp.body());

            // Poll async token if Judge0 returned a queued submission
            int statusId = result.path("status").path("id").asInt(0);
            String token = result.path("token").asText("");
            int polls = 0;
            while ((statusId == 1 || statusId == 2) && !token.isBlank() && polls < 8) {
                Thread.sleep(650L);
                HttpRequest.Builder pollReq = HttpRequest.newBuilder()
                        .uri(URI.create(baseUrl + "/submissions/" + token + "?base64_encoded=false"))
                        .timeout(Duration.ofSeconds(10))
                        .GET();
                applyAuthHeaders(pollReq);
                HttpResponse<String> pollResp = httpClient.send(pollReq.build(), HttpResponse.BodyHandlers.ofString());
                if (pollResp.statusCode() >= 200 && pollResp.statusCode() < 300) {
                    result = objectMapper.readTree(pollResp.body());
                    statusId = result.path("status").path("id").asInt(0);
                }
                polls++;
            }

            return mapJudge0Response(result, expectedOutput);
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
            return new ExecutionResult(true, false, false, "Runtime Error", "", "Execution interrupted", "", 0, BigDecimal.ZERO, "JUDGE0");
        } catch (Exception ex) {
            log.warn("Judge0 execution call failed: {}", ex.getClass().getSimpleName());
            return new ExecutionResult(
                    true, false, false, "Runtime Error",
                    "", "Could not reach configured Judge0 execution sandbox.", "",
                    0, BigDecimal.ZERO, "JUDGE0"
            );
        }
    }

    private void applyAuthHeaders(HttpRequest.Builder builder) {
        String authToken = properties.getCodeExecution().getJudge0AuthToken();
        if (authToken != null && !authToken.isBlank()) {
            builder.header("X-Auth-Token", authToken.trim());
        }
        String rapidKey = properties.getCodeExecution().getJudge0RapidapiKey();
        if (rapidKey != null && !rapidKey.isBlank()) {
            builder.header("X-RapidAPI-Key", rapidKey.trim());
        }
        String rapidHost = properties.getCodeExecution().getJudge0RapidapiHost();
        if (rapidHost != null && !rapidHost.isBlank()) {
            builder.header("X-RapidAPI-Host", rapidHost.trim());
        }
    }

    private ExecutionResult mapJudge0Response(JsonNode node, String expectedOutput) {
        int statusId = node.path("status").path("id").asInt(13);
        String stdout = safeText(node.path("stdout"));
        String stderr = safeText(node.path("stderr"));
        String compileOutput = safeText(node.path("compile_output"));

        double timeSec = 0.0;
        try {
            String t = node.path("time").asText("");
            if (!t.isBlank()) timeSec = Double.parseDouble(t);
        } catch (NumberFormatException ignored) {}
        int runtimeMs = Math.max(1, (int) Math.round(timeSec * 1000.0));

        long memoryKb = node.path("memory").asLong(0L);
        BigDecimal memoryMb = BigDecimal.valueOf(memoryKb)
                .divide(BigDecimal.valueOf(1024), 2, RoundingMode.HALF_UP);

        // Judge0 Status IDs: 3=Accepted, 4=Wrong Answer, 5=TLE, 6=Compilation Error, 7-12=Runtime Error
        if (statusId == 6) {
            return new ExecutionResult(true, false, false, "Compilation Error", stdout, stderr, compileOutput, runtimeMs, memoryMb, "JUDGE0");
        }
        if (statusId == 5) {
            return new ExecutionResult(true, true, false, "Time Limit Exceeded", stdout, stderr, compileOutput, runtimeMs, memoryMb, "JUDGE0");
        }
        if (statusId >= 7) {
            return new ExecutionResult(true, true, false, "Runtime Error", stdout, stderr, compileOutput, runtimeMs, memoryMb, "JUDGE0");
        }

        boolean outputMatches = expectedOutput == null
                || normalizeOutput(stdout).equals(normalizeOutput(expectedOutput));
        boolean passed = (statusId == 3) && outputMatches;
        String label = passed ? "Accepted" : "Wrong Answer";

        return new ExecutionResult(true, true, passed, label, stdout.trim(), stderr, compileOutput, runtimeMs, memoryMb, "JUDGE0");
    }

    private String safeText(JsonNode node) {
        return node == null || node.isNull() || node.isMissingNode() ? "" : node.asText("");
    }

    private String normalizeOutput(String s) {
        if (s == null) return "";
        return s.replace("\r\n", "\n").trim();
    }
}
