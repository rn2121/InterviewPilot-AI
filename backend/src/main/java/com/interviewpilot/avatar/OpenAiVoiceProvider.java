package com.interviewpilot.avatar;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.interviewpilot.avatar.VoiceProviderContracts.SpeechSynthesisResult;
import com.interviewpilot.avatar.VoiceProviderContracts.SpeechToTextProvider;
import com.interviewpilot.avatar.VoiceProviderContracts.TextToSpeechProvider;
import com.interviewpilot.avatar.VoiceProviderContracts.TranscriptionResult;
import com.interviewpilot.common.ErrorCode;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.exception.ApiException;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Real configurable OpenAI-compatible Backend STT (Whisper) and TTS (audio/speech) provider.
 *
 * Security & Honesty Guarantees:
 * - API keys stay exclusively on the backend (`VOICE_API_KEY` or `OPENAI_API_KEY`).
 * - Enforces audio upload MIME/size limits (10 MB) and TTS character cost caps (2000 chars).
 * - Implements bounded retries on transient 429/5xx responses and strict request timeouts.
 * - Throws honest 503 when unconfigured — NEVER returns fake transcripts or fake audio.
 */
@Component
public class OpenAiVoiceProvider implements SpeechToTextProvider, TextToSpeechProvider {
    private static final Logger log = LoggerFactory.getLogger(OpenAiVoiceProvider.class);

    private static final Set<String> ALLOWED_AUDIO_MIMES = Set.of(
            "audio/webm", "audio/mpeg", "audio/mp3", "audio/mp4", "audio/wav",
            "audio/x-wav", "audio/ogg", "audio/flac", "video/webm"
    );

    private final AppProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public OpenAiVoiceProvider(AppProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    @Override
    public String providerName() {
        return isConfigured() ? "openai_backend_voice" : "voice_provider_unconfigured";
    }

    @Override
    public boolean isConfigured() {
        String key = resolveApiKey();
        return key != null && !key.isBlank();
    }

    @Override
    public TranscriptionResult transcribe(byte[] audioBytes, String fileName, String contentType, String language) {
        if (audioBytes == null || audioBytes.length == 0) {
            throw ApiException.badRequest("Audio payload must not be empty");
        }
        if (audioBytes.length > properties.getVoice().getMaxAudioBytes()) {
            throw ApiException.badRequest("Audio file exceeds maximum allowed size of 10 MB");
        }
        String safeMime = (contentType != null && !contentType.isBlank())
                ? contentType.split(";")[0].trim().toLowerCase()
                : "audio/webm";
        if (!ALLOWED_AUDIO_MIMES.contains(safeMime)) {
            throw ApiException.badRequest("Unsupported audio format: " + safeMime);
        }
        if (!isConfigured()) {
            throw ApiException.serviceUnavailable(
                    ErrorCode.INVALID_REQUEST,
                    "Backend AI STT provider is not configured. Set VOICE_API_KEY (or OPENAI_API_KEY) on the backend."
            );
        }

        String safeFile = (fileName != null && !fileName.isBlank())
                ? fileName.replaceAll("[^a-zA-Z0-9._-]", "_")
                : "audio.webm";
        String langCode = (language != null && !language.isBlank() && !"auto".equalsIgnoreCase(language.trim()))
                ? language.trim().split("[-_]")[0].toLowerCase()
                : "auto";

        String boundary = "----InterviewPilotVoice" + UUID.randomUUID().toString().replace("-", "");
        byte[] multipartBody = buildMultipartSttBody(boundary, safeFile, safeMime, audioBytes, langCode);
        String url = properties.getVoice().getBaseUrl().replaceAll("/+$", "") + "/audio/transcriptions";

        long startMs = System.currentTimeMillis();
        HttpResponse<String> resp = sendWithRetryString(() -> HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(Math.max(5, properties.getVoice().getTimeoutSeconds())))
                .header("Authorization", "Bearer " + resolveApiKey())
                .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                .POST(HttpRequest.BodyPublishers.ofByteArray(multipartBody))
                .build());

        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            log.warn("[OpenAiVoiceProvider:STT] Provider returned HTTP {}", resp.statusCode());
            throw ApiException.serviceUnavailable(ErrorCode.INTERNAL_ERROR,
                    "Backend STT transcription provider returned HTTP " + resp.statusCode());
        }

        try {
            JsonNode json = objectMapper.readTree(resp.body());
            String text = json.path("text").asText("").trim();
            return new TranscriptionResult(
                    text,
                    "openai_whisper",
                    properties.getVoice().getSttModel(),
                    langCode,
                    Math.max(1L, System.currentTimeMillis() - startMs)
            );
        } catch (Exception ex) {
            throw ApiException.serviceUnavailable(ErrorCode.INTERNAL_ERROR, "Malformed STT provider response");
        }
    }

    @Override
    public SpeechSynthesisResult synthesize(String text, String voiceGender) {
        if (!isConfigured()) {
            throw ApiException.serviceUnavailable(
                    ErrorCode.INVALID_REQUEST,
                    "Backend AI TTS provider is not configured. Set VOICE_API_KEY (or OPENAI_API_KEY) on the backend."
            );
        }
        if (text == null || text.isBlank()) {
            throw ApiException.badRequest("Text to synthesize must not be empty");
        }
        String trimmed = text.trim();
        int maxChars = Math.max(100, properties.getVoice().getMaxTtsChars());
        if (trimmed.length() > maxChars) {
            throw ApiException.badRequest("Text exceeds maximum TTS length of " + maxChars + " characters");
        }

        String voiceName = "male".equalsIgnoreCase(voiceGender)
                ? properties.getVoice().getMaleVoice()
                : properties.getVoice().getFemaleVoice();

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", properties.getVoice().getTtsModel());
        body.put("input", trimmed);
        body.put("voice", voiceName);
        body.put("response_format", "mp3");

        String url = properties.getVoice().getBaseUrl().replaceAll("/+$", "") + "/audio/speech";
        byte[] jsonBytes;
        try {
            jsonBytes = objectMapper.writeValueAsBytes(body);
        } catch (Exception ex) {
            throw ApiException.badRequest("Unable to serialize TTS payload");
        }

        long startMs = System.currentTimeMillis();
        HttpResponse<byte[]> resp = sendWithRetryBytes(() -> HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(Math.max(5, properties.getVoice().getTimeoutSeconds())))
                .header("Authorization", "Bearer " + resolveApiKey())
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofByteArray(jsonBytes))
                .build());

        if (resp.statusCode() < 200 || resp.statusCode() >= 300 || resp.body() == null || resp.body().length == 0) {
            log.warn("[OpenAiVoiceProvider:TTS] Provider returned HTTP {}", resp.statusCode());
            throw ApiException.serviceUnavailable(ErrorCode.INTERNAL_ERROR,
                    "Backend TTS synthesis provider returned HTTP " + resp.statusCode());
        }

        return new SpeechSynthesisResult(
                resp.body(),
                "audio/mpeg",
                "openai_tts",
                properties.getVoice().getTtsModel(),
                voiceName,
                Math.max(1L, System.currentTimeMillis() - startMs)
        );
    }

    private String resolveApiKey() {
        String voiceKey = properties.getVoice().getApiKey();
        if (voiceKey != null && !voiceKey.isBlank()) return voiceKey.trim();
        String aiKey = properties.getAi().getOpenaiApiKey();
        return aiKey != null ? aiKey.trim() : "";
    }

    private byte[] buildMultipartSttBody(String boundary, String fileName, String mime, byte[] audioBytes, String lang) {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            writeField(out, boundary, "model", properties.getVoice().getSttModel());
            if (lang != null && !lang.isBlank() && !"auto".equalsIgnoreCase(lang)) {
                writeField(out, boundary, "language", lang);
            }
            writeField(out, boundary, "response_format", "json");
            out.write(("--" + boundary + "\r\n").getBytes(StandardCharsets.UTF_8));
            out.write(("Content-Disposition: form-data; name=\"file\"; filename=\"" + fileName + "\"\r\n").getBytes(StandardCharsets.UTF_8));
            out.write(("Content-Type: " + mime + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
            out.write(audioBytes);
            out.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
            return out.toByteArray();
        } catch (Exception ex) {
            throw ApiException.badRequest("Failed to assemble multipart audio upload");
        }
    }

    private void writeField(ByteArrayOutputStream out, String boundary, String name, String value) throws Exception {
        out.write(("--" + boundary + "\r\n").getBytes(StandardCharsets.UTF_8));
        out.write(("Content-Disposition: form-data; name=\"" + name + "\"\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        out.write((value + "\r\n").getBytes(StandardCharsets.UTF_8));
    }

    private HttpResponse<String> sendWithRetryString(java.util.function.Supplier<HttpRequest> reqSupplier) {
        int maxAttempts = Math.max(1, properties.getVoice().getMaxRetries() + 1);
        Exception lastEx = null;
        for (int attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
                HttpResponse<String> resp = httpClient.send(reqSupplier.get(), HttpResponse.BodyHandlers.ofString());
                if (resp.statusCode() < 500 && resp.statusCode() != 429) {
                    return resp;
                }
                if (attempt == maxAttempts) return resp;
                Thread.sleep(250L * attempt);
            } catch (InterruptedException ie) {
                Thread.currentThread().interrupt();
                throw ApiException.serviceUnavailable(ErrorCode.INTERNAL_ERROR, "Voice provider request interrupted");
            } catch (Exception ex) {
                lastEx = ex;
                if (attempt == maxAttempts) break;
            }
        }
        throw ApiException.serviceUnavailable(ErrorCode.INTERNAL_ERROR,
                "Unable to reach backend STT provider (" + (lastEx != null ? lastEx.getClass().getSimpleName() : "timeout") + ")");
    }

    private HttpResponse<byte[]> sendWithRetryBytes(java.util.function.Supplier<HttpRequest> reqSupplier) {
        int maxAttempts = Math.max(1, properties.getVoice().getMaxRetries() + 1);
        Exception lastEx = null;
        for (int attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
                HttpResponse<byte[]> resp = httpClient.send(reqSupplier.get(), HttpResponse.BodyHandlers.ofByteArray());
                if (resp.statusCode() < 500 && resp.statusCode() != 429) {
                    return resp;
                }
                if (attempt == maxAttempts) return resp;
                Thread.sleep(250L * attempt);
            } catch (InterruptedException ie) {
                Thread.currentThread().interrupt();
                throw ApiException.serviceUnavailable(ErrorCode.INTERNAL_ERROR, "Voice provider request interrupted");
            } catch (Exception ex) {
                lastEx = ex;
                if (attempt == maxAttempts) break;
            }
        }
        throw ApiException.serviceUnavailable(ErrorCode.INTERNAL_ERROR,
                "Unable to reach backend TTS provider (" + (lastEx != null ? lastEx.getClass().getSimpleName() : "timeout") + ")");
    }
}
