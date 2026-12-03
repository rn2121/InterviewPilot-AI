package com.interviewpilot.avatar;

import com.interviewpilot.avatar.VoiceProviderContracts.SpeechSynthesisResult;
import com.interviewpilot.avatar.VoiceProviderContracts.SpeechToTextProvider;
import com.interviewpilot.avatar.VoiceProviderContracts.TextToSpeechProvider;
import com.interviewpilot.avatar.VoiceProviderContracts.TranscriptionResult;
import com.interviewpilot.common.ApiResponse;
import com.interviewpilot.common.CryptoAndJsonUtils;
import com.interviewpilot.config.AppProperties;
import com.interviewpilot.security.SecurityUtils;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.io.IOException;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/voice")
public class VoiceController {

    public record SynthesizeRequest(
            @NotBlank @Size(max = 2000) String text,
            String voiceGender
    ) {}

    private final SpeechToTextProvider sttProvider;
    private final TextToSpeechProvider ttsProvider;
    private final AppProperties properties;

    public VoiceController(
            SpeechToTextProvider sttProvider,
            TextToSpeechProvider ttsProvider,
            AppProperties properties
    ) {
        this.sttProvider = sttProvider;
        this.ttsProvider = ttsProvider;
        this.properties = properties;
    }

    @GetMapping("/status")
    public ResponseEntity<ApiResponse<Map<String, Object>>> status() {
        SecurityUtils.currentUserId();
        return ResponseEntity.ok(ApiResponse.ok(Map.of(
                "sttConfigured", sttProvider.isConfigured(),
                "sttProvider", sttProvider.providerName(),
                "ttsConfigured", ttsProvider.isConfigured(),
                "ttsProvider", ttsProvider.providerName(),
                "maxAudioBytes", properties.getVoice().getMaxAudioBytes(),
                "maxTtsChars", properties.getVoice().getMaxTtsChars(),
                "fallbackMode", (!sttProvider.isConfigured() || !ttsProvider.isConfigured())
                        ? "browser_web_speech_fallback"
                        : "backend_ai_voice"
        ), CryptoAndJsonUtils.correlationId()));
    }

    @PostMapping(value = "/transcribe", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<TranscriptionResult>> transcribe(
            @RequestPart("file") MultipartFile file,
            @RequestParam(defaultValue = "en") String language
    ) throws IOException {
        SecurityUtils.currentUserId();
        TranscriptionResult result = sttProvider.transcribe(
                file.getBytes(),
                file.getOriginalFilename(),
                file.getContentType(),
                language
        );
        return ResponseEntity.ok(ApiResponse.ok(result, CryptoAndJsonUtils.correlationId()));
    }

    @PostMapping(value = "/synthesize", produces = "audio/mpeg")
    public ResponseEntity<byte[]> synthesize(@Valid @RequestBody SynthesizeRequest req) {
        SecurityUtils.currentUserId();
        SpeechSynthesisResult result = ttsProvider.synthesize(req.text(), req.voiceGender());
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_TYPE, result.contentType())
                .header("X-Voice-Provider", result.provider())
                .header("X-Voice-Model", result.model())
                .header("X-Voice-Latency-Ms", String.valueOf(result.latencyMs()))
                .body(result.audioBytes());
    }
}
