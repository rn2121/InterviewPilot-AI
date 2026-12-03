import { isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { platformService } from '@/services/platformService';

export interface BackendVoiceCapabilities {
  sttConfigured: boolean;
  sttProvider: string;
  ttsConfigured: boolean;
  ttsProvider: string;
  maxAudioBytes: number;
  maxTtsChars: number;
  fallbackMode: string;
}

const FALLBACK_CAPABILITIES: BackendVoiceCapabilities = {
  sttConfigured: false,
  sttProvider: 'UNCONFIGURED',
  ttsConfigured: false,
  ttsProvider: 'UNCONFIGURED',
  maxAudioBytes: 10 * 1024 * 1024,
  maxTtsChars: 2000,
  fallbackMode: 'BROWSER_WEB_SPEECH_FALLBACK',
};

let cachedStatus: BackendVoiceCapabilities | null = null;

/**
 * Checks whether real backend AI Voice (OpenAI Whisper STT / TTS) is configured.
 * Explicitly reports BROWSER_WEB_SPEECH_FALLBACK when backend keys are absent so
 * browser Web Speech API is never misrepresented as backend AI voice processing.
 */
export async function fetchBackendVoiceStatus(forceRefresh = false): Promise<BackendVoiceCapabilities> {
  if (!isBackendApiEnabled() || !tokenStorage.get()) {
    return FALLBACK_CAPABILITIES;
  }
  if (cachedStatus && !forceRefresh) {
    return cachedStatus;
  }
  try {
    const res = await platformService.getVoiceStatus();
    cachedStatus = res;
    return res;
  } catch {
    return FALLBACK_CAPABILITIES;
  }
}

export async function transcribeWithBackendVoice(audioBlob: Blob, language = 'en') {
  return platformService.transcribeAudioBackend(audioBlob, language);
}

export async function synthesizeWithBackendVoice(
  text: string,
  voiceGender: 'female' | 'male' = 'female'
): Promise<{ blob: Blob; provider: string; model: string }> {
  return platformService.synthesizeSpeechBackend(text, voiceGender);
}
