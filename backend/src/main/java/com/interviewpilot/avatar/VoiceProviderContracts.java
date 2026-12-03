package com.interviewpilot.avatar;

/**
 * Provider Contracts for Backend AI Voice Processing (STT, TTS, VAD).
 */
public final class VoiceProviderContracts {

    private VoiceProviderContracts() {}

    public record TranscriptionResult(
            String transcript,
            String provider,
            String model,
            String language,
            long latencyMs
    ) {}

    public record SpeechSynthesisResult(
            byte[] audioBytes,
            String contentType,
            String provider,
            String model,
            String voiceName,
            long latencyMs
    ) {}

    public interface SpeechToTextProvider {
        String providerName();
        boolean isConfigured();
        TranscriptionResult transcribe(byte[] audioBytes, String fileName, String contentType, String language);
    }

    public interface TextToSpeechProvider {
        String providerName();
        boolean isConfigured();
        SpeechSynthesisResult synthesize(String text, String voiceGender);
    }

    public record VoiceActivityProfile(
            double speechThresholdRms,
            double bargeInThresholdRms,
            int naturalPauseMs,
            int endOfTurnSilenceMs,
            int longSilencePromptMs
    ) {
        public static VoiceActivityProfile defaults() {
            return new VoiceActivityProfile(0.026, 0.075, 700, 2000, 15000);
        }
    }
}
