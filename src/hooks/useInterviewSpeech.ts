import { useCallback, useEffect, useRef, useState } from 'react';
import type { AvatarVisemeShape } from '@/services/interviewPlatformContracts';
import type { InterviewAvatarGender } from '@/types';

/**
 * Minimal browser SpeechRecognition ambient types (Web Speech API).
 */
interface BrowserSpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: BrowserSpeechRecognitionResult;
  };
}

interface BrowserSpeechRecognitionErrorEvent {
  error: string;
  message?: string;
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionConstructor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function selectPreferredVoice(
  voices: SpeechSynthesisVoice[],
  gender: InterviewAvatarGender
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  const englishVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const pool = englishVoices.length > 0 ? englishVoices : voices;

  const femaleHints = [
    'samantha',
    'victoria',
    'karen',
    'moira',
    'zira',
    'aria',
    'google us english',
    'female',
  ];
  const maleHints = ['daniel', 'alex', 'fred', 'david', 'guy', 'rishi', 'arthur', 'male'];
  const hints = gender === 'female' ? femaleHints : maleHints;

  for (const hint of hints) {
    const found = pool.find((v) => v.name.toLowerCase().includes(hint));
    if (found) return found;
  }

  return pool[0] ?? null;
}

const VISEME_SEQUENCE: AvatarVisemeShape[] = ['small', 'medium', 'wide', 'round', 'medium'];

export interface UseInterviewSpeechOptions {
  avatarGender: InterviewAvatarGender;
  onFinalTranscript?: (transcript: string) => void;
  onInterimCaption?: (text: string) => void;
  onInterviewerCaption?: (text: string | null) => void;
  /** Invoked when AI TTS playback finishes naturally (drives continuous hands-free voice loop) */
  onSpeechEnded?: () => void;
}

/**
 * Frontend browser speech synthesis (TTS) + optional SpeechRecognition (STT) hook.
 *
 * Enhancements:
 * - Emits utterance word-boundary & rhythmic cadence (`speechEnergy` 0..1 + `visemeShape`)
 *   to drive subtle audio-reactive indicators on `InterviewerAvatar`.
 * - Tracks `currentSpokenText` for real-time closed captions (CC).
 * - Exposes `interruptSpeech()` to cut off AI speech immediately.
 * - Never requests microphone permission automatically on mount.
 * - Cleans up all SpeechSynthesis, timers, and SpeechRecognition on end/unmount.
 */
export function useInterviewSpeech({
  avatarGender,
  onFinalTranscript,
  onInterimCaption,
  onInterviewerCaption,
  onSpeechEnded,
}: UseInterviewSpeechOptions) {
  const ttsSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const sttSupported = Boolean(getSpeechRecognitionConstructor());

  const [speakerEnabled, setSpeakerEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechEnergy, setSpeechEnergy] = useState(0); // 0..1 for avatar speaking ring & cadence
  const [visemeShape, setVisemeShape] = useState<AvatarVisemeShape>('rest');
  const [currentSpokenText, setCurrentSpokenText] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [micError, setMicError] = useState<string | null>(null);
  const [micConsentGranted, setMicConsentGranted] = useState(false);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const cadenceTimerRef = useRef<number | null>(null);
  const fallbackEndTimerRef = useRef<number | null>(null);

  const onFinalTranscriptRef = useRef(onFinalTranscript);
  onFinalTranscriptRef.current = onFinalTranscript;
  const onInterimCaptionRef = useRef(onInterimCaption);
  onInterimCaptionRef.current = onInterimCaption;
  const onInterviewerCaptionRef = useRef(onInterviewerCaption);
  onInterviewerCaptionRef.current = onInterviewerCaption;
  const onSpeechEndedRef = useRef(onSpeechEnded);
  onSpeechEndedRef.current = onSpeechEnded;

  const stopCadenceTimers = useCallback(() => {
    if (cadenceTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearInterval(cadenceTimerRef.current);
      cadenceTimerRef.current = null;
    }
    if (fallbackEndTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(fallbackEndTimerRef.current);
      fallbackEndTimerRef.current = null;
    }
    setSpeechEnergy(0);
    setVisemeShape('rest');
  }, []);

  const startSpeakingCadence = useCallback(() => {
    stopCadenceTimers();
    if (typeof window === 'undefined') return;
    let step = 0;
    cadenceTimerRef.current = window.setInterval(() => {
      step += 1;
      setSpeechEnergy(0.45 + ((step * 23) % 50) / 100);
      setVisemeShape(VISEME_SEQUENCE[step % VISEME_SEQUENCE.length]);
    }, 170);
  }, [stopCadenceTimers]);

  const stopSpeaking = useCallback(() => {
    stopCadenceTimers();
    if (ttsSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech synthesis cancellation quirks
      }
    }
    setIsSpeaking(false);
    setCurrentSpokenText(null);
    onInterviewerCaptionRef.current?.(null);
  }, [stopCadenceTimers, ttsSupported]);

  const speak = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;

      // Always update caption preview even when speaker is muted so CC remains useful
      setCurrentSpokenText(clean);
      onInterviewerCaptionRef.current?.(clean);

      if (!speakerEnabled) {
        return;
      }

      if (!ttsSupported) {
        setIsSpeaking(true);
        startSpeakingCadence();
        const approxMs = Math.min(4500, Math.max(1400, clean.length * 20));
        fallbackEndTimerRef.current = window.setTimeout(() => {
          stopCadenceTimers();
          setIsSpeaking(false);
          onSpeechEndedRef.current?.();
        }, approxMs);
        return;
      }

      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(clean);
        utterance.lang = 'en-US';
        utterance.rate = 1.02;
        utterance.pitch = avatarGender === 'female' ? 1.08 : 0.94;

        const voices = window.speechSynthesis.getVoices();
        const preferred = selectPreferredVoice(voices, avatarGender);
        if (preferred) {
          utterance.voice = preferred;
        }

        let boundaryTick = 0;
        utterance.onstart = () => {
          setIsSpeaking(true);
          startSpeakingCadence();
        };
        utterance.onboundary = () => {
          boundaryTick += 1;
          setSpeechEnergy(0.65 + ((boundaryTick * 17) % 35) / 100);
          setVisemeShape(VISEME_SEQUENCE[boundaryTick % VISEME_SEQUENCE.length]);
        };
        utterance.onend = () => {
          stopCadenceTimers();
          setIsSpeaking(false);
          onSpeechEndedRef.current?.();
        };
        utterance.onerror = () => {
          stopCadenceTimers();
          setIsSpeaking(false);
        };

        setIsSpeaking(true);
        startSpeakingCadence();
        window.speechSynthesis.speak(utterance);
      } catch {
        stopCadenceTimers();
        setIsSpeaking(false);
      }
    },
    [avatarGender, speakerEnabled, startSpeakingCadence, stopCadenceTimers, ttsSupported]
  );

  const stopListening = useCallback(() => {
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        // Ignore stop errors if already ended
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
    setInterimTranscript('');
    onInterimCaptionRef.current?.('');
  }, []);

  /**
   * Starts browser SpeechRecognition ONLY after explicit user interaction/consent.
   */
  const startListeningAfterConsent = useCallback(() => {
    setMicError(null);
    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) {
      setMicError(
        'Browser speech recognition is not supported in this browser. Continue using the text composer.'
      );
      return false;
    }

    // Pause interviewer speech synthesis before opening mic so audio does not loop back
    stopSpeaking();
    stopListening();

    try {
      const recognition = new Ctor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onstart = () => {
        setMicConsentGranted(true);
        setIsListening(true);
        setInterimTranscript('');
      };

      recognition.onresult = (event) => {
        let interim = '';
        let finalText = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalText += text;
          } else {
            interim += text;
          }
        }

        const cleanInterim = interim.trim();
        setInterimTranscript(cleanInterim);
        onInterimCaptionRef.current?.(cleanInterim);

        if (finalText.trim()) {
          setInterimTranscript('');
          onInterimCaptionRef.current?.('');
          onFinalTranscriptRef.current?.(finalText.trim());
        }
      };

      recognition.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setMicError(
            'Microphone permission was denied by the browser. You can continue seamlessly using the text composer.'
          );
        } else if (event.error === 'no-speech') {
          setMicError('No speech detected. Click Voice Dictate again when ready to speak.');
        } else {
          setMicError(`Voice capture paused (${event.error}). Text input remains available.`);
        }
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript('');
        onInterimCaptionRef.current?.('');
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
      return true;
    } catch {
      setMicError('Could not initialize browser speech recognition. Use text input instead.');
      setIsListening(false);
      return false;
    }
  }, [stopListening, stopSpeaking]);

  const toggleSpeaker = useCallback(() => {
    setSpeakerEnabled((prev) => {
      if (prev) stopSpeaking();
      return !prev;
    });
  }, [stopSpeaking]);

  const cleanupSpeech = useCallback(() => {
    stopSpeaking();
    stopListening();
  }, [stopListening, stopSpeaking]);

  // Clean up speech synthesis, cadence timers, and recognition when leaving the interview room
  useEffect(() => {
    return () => {
      if (cadenceTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearInterval(cadenceTimerRef.current);
      }
      if (fallbackEndTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(fallbackEndTimerRef.current);
      }
      if (ttsSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
    };
  }, [ttsSupported]);

  return {
    ttsSupported,
    sttSupported,
    speakerEnabled,
    toggleSpeaker,
    isSpeaking,
    speechEnergy,
    visemeShape,
    currentSpokenText,
    speak,
    stopSpeaking,
    interruptSpeech: stopSpeaking,
    isListening,
    interimTranscript,
    micError,
    clearMicError: () => setMicError(null),
    micConsentGranted,
    setMicConsentGranted,
    startListeningAfterConsent,
    stopListening,
    cleanupSpeech,
  };
}
