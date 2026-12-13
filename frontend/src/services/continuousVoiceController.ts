import {
  SentenceQueuedSpeechSynthesisAdapter,
  type ITTSPlaybackAdapter,
} from '@/services/audioPlaybackEngine';
import { createAvatarSessionManager } from '@/services/avatarSessionManager';
import {
  createContinuousSpeechRecognitionService,
  mergeTranscriptSegments,
} from '@/services/continuousSpeechRecognitionService';
import {
  createFacialExpressionController,
  INTERVIEWER_EXPRESSION_CATALOG,
  type FacialExpressionController,
} from '@/services/facialExpressionController';
import {
  createInterviewEventController,
  type InterviewEventController,
} from '@/services/interviewEventController';
import type {
  AudioPlaybackLifecycle,
  AvatarExpressionState,
  AvatarSessionLifecycleState,
  AvatarVisemeShape,
  IAvatarSessionManager,
  IContinuousSpeechRecognitionService,
  InterviewerEmotionId,
  InterviewerExpressionId,
  IVoiceActivityDetectionService,
  ProviderExpressionSupportLevel,
  RealTimeAvatarSnapshot,
  StructuredAIExpressionDirective,
  VADConfig,
  VoiceConversationState,
  VoiceDiagnosticLogEntry,
} from '@/services/interviewPlatformContracts';
import { createVoiceActivityDetectionService } from '@/services/voiceActivityDetectionService';
import {
  canSubmitCandidateTurn,
  canTriggerBargeIn,
  mapConversationToAvatarExpression,
  shouldCaptureSpeechRecognition,
  transitionVoiceConversationState,
} from '@/services/voiceConversationStateMachine';
import type { InterviewAvatarGender, MediaDevicePermissionState } from '@/types';

export type { ITTSPlaybackAdapter };
export { SentenceQueuedSpeechSynthesisAdapter as BrowserSpeechSynthesisAdapter };

export interface AutoSubmitTurnResult {
  interviewerMessage?: string | null;
  turnId?: string;
  shouldSpeak?: boolean;
  duplicateIgnored?: boolean;
  ended?: boolean;
  expressionDirective?: StructuredAIExpressionDirective;
}

export interface ContinuousVoiceSessionStartParams {
  sessionId: string;
  avatarGender: InterviewAvatarGender;
  personaName: string;
  micStream: MediaStream | null;
  micPermission: MediaDevicePermissionState;
  isMuted: boolean;
  sessionApiUrl?: string;
  vadConfig?: VADConfig;
  /** Max ms to wait for Chrome/cloud STT finalization after VAD `speech_end` (default: 850ms) */
  settleFinalTranscriptMs?: number;
  /** Fallback silence timeout after last STT chunk when Web Audio VAD stream isn't active (default: 2400ms) */
  sttFallbackEndOfTurnMs?: number;
  /** Echo-tail cooldown ms after browser SpeechSynthesis ends before arming mic listening (default: 280ms) */
  postSpeechEchoCooldownMs?: number;
  /** Timeout guarding LLM response generation (default: 25000ms) */
  llmTimeoutMs?: number;
  onAutoSubmitAnswer: (
    transcript: string,
    meta: { source: 'voice' | 'text'; turnIdempotencyKey: string; wasInterruption: boolean }
  ) => Promise<AutoSubmitTurnResult | null>;
}

export interface ContinuousVoiceSnapshot {
  conversationState: VoiceConversationState;
  avatarSnapshot: RealTimeAvatarSnapshot;
  avatarExpression: AvatarExpressionState;
  activeExpression: InterviewerExpressionId;
  activeEmotion: InterviewerEmotionId;
  activeExpressionLabel: string;
  expressionSupportLevel: ProviderExpressionSupportLevel;
  expressionDescription: string;
  avatarLifecycleState: AvatarSessionLifecycleState;
  configurationNotice: string | null;
  playbackLifecycle: AudioPlaybackLifecycle | null;
  isPaused: boolean;
  isMicActive: boolean;
  isMuted: boolean;
  micPermission: MediaDevicePermissionState;
  isListening: boolean;
  isCandidateSpeaking: boolean;
  isInterviewerSpeaking: boolean;
  isNaturalPause: boolean;
  isProcessing: boolean;
  interimTranscript: string;
  accumulatedTranscript: string;
  liveTranscriptPreview: string;
  currentSpokenText: string | null;
  speechEnergy: number;
  visemeShape: AvatarVisemeShape;
  candidateAudioLevel: number;
  speakerEnabled: boolean;
  ttsSupported: boolean;
  sttSupported: boolean;
  voiceError: string | null;
  recoveryNotice: string | null;
  longSilenceNotice: boolean;
  micStatusLabel: string;
  turnCount: number;
}

export interface ContinuousVoiceControllerDeps {
  vad?: IVoiceActivityDetectionService;
  stt?: IContinuousSpeechRecognitionService;
  avatarManager?: IAvatarSessionManager;
  tts?: ITTSPlaybackAdapter;
  expressionController?: FacialExpressionController;
  eventController?: InterviewEventController;
}

const MAX_DIAGNOSTIC_LOGS = 160;

/**
 * Authoritative 9-State Real-Time Voice Conversation & Avatar Controller.
 *
 * Explicit States:
 *   INITIALIZING -> AI_THINKING -> AI_SPEAKING -> WAITING_FOR_CANDIDATE
 *   -> CANDIDATE_SPEAKING -> PROCESSING_CANDIDATE_RESPONSE -> AI_THINKING ...
 *   (with RECOVERING, ERROR, and INTERVIEW_ENDED)
 *
 * Root-Cause Guarantees:
 * - Zero self-interruption: Acoustic RMS barge-in is disabled during OS `window.speechSynthesis`
 *   (which bypasses WebRTC AEC) and enabled ONLY for WebRTC-AEC audio.
 * - Complete multi-sentence playback: Sentence-queued TTS awaits actual playback completion of
 *   the FINAL sentence chunk before transitioning `AI_SPEAKING -> WAITING_FOR_CANDIDATE`.
 * - Zero mid-greeting VAD resets: `updateMediaStream()` never restarts VAD/AudioContext if the
 *   `MediaStream` reference hasn't changed.
 * - Reliable VAD + Cloud STT flush sync: Waits for pending STT finalization before submitting
 *   and aborts finalization cleanly if the candidate resumes speaking.
 * - Strict session/turn epoch guards prevent stale async responses, duplicate turns, and
 *   overlapping AI audio across 15+ consecutive turns.
 */
export class ContinuousVoiceConversationController {
  readonly vad: IVoiceActivityDetectionService;
  readonly stt: IContinuousSpeechRecognitionService;
  readonly avatarManager: IAvatarSessionManager;
  readonly tts: ITTSPlaybackAdapter;
  readonly expressionController: FacialExpressionController;
  readonly eventController: InterviewEventController;

  private listeners = new Set<(snapshot: ContinuousVoiceSnapshot) => void>();
  private unsubscribeVad: (() => void) | null = null;
  private unsubscribeAvatar: (() => void) | null = null;
  private diagnosticLogs: VoiceDiagnosticLogEntry[] = [];

  private sessionActive = false;
  private sessionId = '';
  private sessionEpoch = 0;
  private avatarGender: InterviewAvatarGender = 'female';
  private micStream: MediaStream | null = null;
  private micPermission: MediaDevicePermissionState = 'prompt';
  private isMuted = false;
  private isPaused = false;
  private speakerEnabled = true;

  private conversationState: VoiceConversationState = 'INITIALIZING';
  private avatarSnapshot: RealTimeAvatarSnapshot;
  private playbackLifecycle: AudioPlaybackLifecycle | null = null;
  private isNaturalPause = false;
  private interimTranscript = '';
  private accumulatedTranscript = '';
  private currentSpokenText: string | null = null;
  private speechEnergy = 0;
  private visemeShape: AvatarVisemeShape = 'rest';
  private candidateAudioLevel = 0;
  private voiceError: string | null = null;
  private recoveryNotice: string | null = null;
  private longSilenceNotice = false;
  private turnCount = 0;

  // Concurrency, turn-ownership & anti-duplicate guards
  private playbackGeneration = 0;
  private activeTurnEpoch = 0;
  private inFlightSubmission = false;
  private pendingInterruptionFlag = false;
  private finalizationCancelledBySpeech = false;
  private lastSubmittedTurn: { sig: string; atMs: number } | null = null;
  private sttFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private echoCooldownTimer: ReturnType<typeof setTimeout> | null = null;
  private settleFinalTranscriptMs = 850;
  private sttFallbackEndOfTurnMs = 2400;
  private postSpeechEchoCooldownMs = 280;
  private llmTimeoutMs = 25000;
  private onAutoSubmitAnswer: ContinuousVoiceSessionStartParams['onAutoSubmitAnswer'] | null = null;

  constructor(deps: ContinuousVoiceControllerDeps = {}) {
    this.vad = deps.vad ?? createVoiceActivityDetectionService();
    this.stt = deps.stt ?? createContinuousSpeechRecognitionService();
    this.avatarManager = deps.avatarManager ?? createAvatarSessionManager();
    this.tts = deps.tts ?? new SentenceQueuedSpeechSynthesisAdapter();
    this.expressionController = deps.expressionController ?? createFacialExpressionController();
    this.eventController = deps.eventController ?? createInterviewEventController();
    this.avatarSnapshot = this.avatarManager.getSnapshot();
  }

  subscribe(listener: (snapshot: ContinuousVoiceSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getDiagnosticLogs(): readonly VoiceDiagnosticLogEntry[] {
    return this.diagnosticLogs;
  }

  getSnapshot(): ContinuousVoiceSnapshot {
    const hasLiveMicTrack = Boolean(
      this.micStream &&
        typeof this.micStream.getAudioTracks === 'function' &&
        this.micStream.getAudioTracks().some((t) => t.readyState === 'live' && t.enabled)
    );
    const isMicActive = !this.isMuted && (hasLiveMicTrack || this.micPermission === 'granted');
    const isListening =
      !this.isPaused &&
      (this.conversationState === 'WAITING_FOR_CANDIDATE' ||
        this.conversationState === 'CANDIDATE_SPEAKING');
    const isCandidateSpeaking = !this.isPaused && this.conversationState === 'CANDIDATE_SPEAKING';
    const isInterviewerSpeaking = this.conversationState === 'AI_SPEAKING';
    const isProcessing =
      this.conversationState === 'PROCESSING_CANDIDATE_RESPONSE' ||
      this.conversationState === 'AI_THINKING';

    const avatarExpression = this.isPaused
      ? 'idle'
      : mapConversationToAvatarExpression(this.conversationState);

    const exprState = this.expressionController.getCurrentState();
    const activeExpression = exprState.expression;
    const activeEmotion = exprState.emotion;
    const providerMapping = this.expressionController.mapToProviderCapabilities(
      this.avatarSnapshot.provider ?? 'demo_fallback',
      activeExpression,
      activeEmotion
    );
    const activeExpressionLabel = INTERVIEWER_EXPRESSION_CATALOG[activeExpression].label;

    const liveTranscriptPreview = [this.accumulatedTranscript, this.interimTranscript]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    return {
      conversationState: this.conversationState,
      avatarSnapshot: {
        ...this.avatarSnapshot,
        activeExpression,
        activeEmotion,
        expressionSupportLevel: providerMapping.supportLevel,
        expressionDescription: providerMapping.description,
        lifecycleState: this.eventController.getLifecycleState(),
      },
      avatarExpression,
      activeExpression,
      activeEmotion,
      activeExpressionLabel,
      expressionSupportLevel: providerMapping.supportLevel,
      expressionDescription: providerMapping.description,
      avatarLifecycleState: this.eventController.getLifecycleState(),
      configurationNotice: this.avatarSnapshot.configurationNotice ?? null,
      playbackLifecycle: this.playbackLifecycle,
      isPaused: this.isPaused,
      isMicActive,
      isMuted: this.isMuted,
      micPermission: this.micPermission,
      isListening,
      isCandidateSpeaking,
      isInterviewerSpeaking,
      isNaturalPause: this.isNaturalPause,
      isProcessing,
      interimTranscript: this.interimTranscript,
      accumulatedTranscript: this.accumulatedTranscript,
      liveTranscriptPreview,
      currentSpokenText: this.currentSpokenText,
      speechEnergy: this.speechEnergy,
      visemeShape: this.visemeShape,
      candidateAudioLevel: this.candidateAudioLevel,
      speakerEnabled: this.speakerEnabled,
      ttsSupported: this.tts.isSupported(),
      sttSupported: this.stt.isSupported(),
      voiceError: this.voiceError,
      recoveryNotice: this.recoveryNotice,
      longSilenceNotice: this.longSilenceNotice,
      micStatusLabel: this.computeMicStatusLabel(isMicActive, isCandidateSpeaking, isListening),
      turnCount: this.turnCount,
    };
  }

  async startSession(params: ContinuousVoiceSessionStartParams): Promise<void> {
    await this.endSessionInternal(false);

    this.sessionActive = true;
    this.sessionId = params.sessionId;
    this.sessionEpoch += 1;
    const myEpoch = this.sessionEpoch;

    this.avatarGender = params.avatarGender;
    this.micStream = params.micStream;
    this.micPermission = params.micPermission;
    this.isMuted = params.isMuted;
    this.isPaused = false;
    this.onAutoSubmitAnswer = params.onAutoSubmitAnswer;
    this.settleFinalTranscriptMs = params.settleFinalTranscriptMs ?? 850;
    this.sttFallbackEndOfTurnMs = params.sttFallbackEndOfTurnMs ?? 2400;
    this.postSpeechEchoCooldownMs = params.postSpeechEchoCooldownMs ?? 280;
    this.llmTimeoutMs = params.llmTimeoutMs ?? 25000;
    this.voiceError = null;
    this.recoveryNotice = null;
    this.longSilenceNotice = false;
    this.playbackLifecycle = null;
    this.lastSubmittedTurn = null;
    this.inFlightSubmission = false;
    this.pendingInterruptionFlag = false;
    this.finalizationCancelledBySpeech = false;
    this.turnCount = 0;

    this.conversationState = 'INITIALIZING';
    this.eventController.startSession(params.sessionId);
    if (params.micPermission === 'prompt') {
      this.eventController.transition('REQUESTING_PERMISSIONS', {
        sessionId: params.sessionId,
        detail: 'Requesting microphone permission',
      });
    }
    this.eventController.transition('CONNECTING_AVATAR', {
      sessionId: params.sessionId,
      detail: `Connecting avatar session (${params.personaName})`,
    });
    this.recordDiagnostic('session.start', `session=${params.sessionId} perm=${params.micPermission} muted=${params.isMuted}`);
    this.emit();

    this.unsubscribeAvatar = this.avatarManager.subscribe((snap) => {
      if (this.sessionEpoch !== myEpoch) return;
      this.avatarSnapshot = snap;
      if (snap.connectionState === 'RECONNECTING') {
        this.eventController.transition('RECOVERING_CONNECTION', {
          sessionId: this.sessionId,
          detail: 'Live avatar WebRTC reconnecting',
        });
      }
      this.emit();
    });

    this.avatarSnapshot = await this.avatarManager.startSession({
      interviewSessionId: params.sessionId,
      avatarGender: params.avatarGender,
      personaName: params.personaName,
      language: 'en-US',
      sessionApiUrl: params.sessionApiUrl,
    });

    if (this.sessionEpoch !== myEpoch) return;

    if (this.avatarSnapshot.isLiveVideoConnected) {
      this.eventController.transition('AVATAR_READY', {
        sessionId: params.sessionId,
        detail: `${this.avatarSnapshot.providerDisplayName ?? this.avatarSnapshot.provider} ready`,
      });
    }

    await this.vad.start(params.micStream, params.vadConfig);
    this.vad.setMuted(
      this.isMuted || this.micPermission === 'denied' || this.micPermission === 'unavailable'
    );

    this.unsubscribeVad = this.vad.subscribe((evt) => {
      if (!this.sessionActive || this.sessionEpoch !== myEpoch || this.isPaused) return;

      // IMPORTANT: Do NOT trigger 20Hz React re-renders on ambient `energy` frames!
      if (evt.type === 'energy') {
        this.candidateAudioLevel = evt.normalizedLevel;
        return;
      }

      if (evt.type === 'barge_in') {
        this.recordDiagnostic('vad.barge_in', `rms=${evt.rms.toFixed(3)}`);
        void this.handleNaturalInterruption();
        return;
      }

      if (evt.type === 'speech_start') {
        // Candidate started (or resumed!) speaking -> cancel any pending end-of-turn flush!
        this.finalizationCancelledBySpeech = true;
        this.clearTimers();
        this.isNaturalPause = false;
        this.longSilenceNotice = false;
        this.recordDiagnostic('vad.speech_start', `rms=${evt.rms.toFixed(3)}`);
        if (this.conversationState === 'WAITING_FOR_CANDIDATE') {
          this.setConversationState('CANDIDATE_SPEAKING');
        } else {
          this.emit();
        }
        return;
      }

      if (evt.type === 'natural_pause') {
        // Thinking pause: NEVER finalize early!
        this.isNaturalPause = true;
        this.recordDiagnostic('vad.natural_pause', `silenceMs=${evt.silenceDurationMs ?? 0}`);
        this.emit();
        return;
      }

      if (evt.type === 'speech_end') {
        this.isNaturalPause = false;
        this.recordDiagnostic(
          'vad.speech_end',
          `speechMs=${evt.speechDurationMs ?? 0} silenceMs=${evt.silenceDurationMs ?? 0}`
        );
        if (
          this.conversationState === 'CANDIDATE_SPEAKING' ||
          (this.conversationState === 'WAITING_FOR_CANDIDATE' &&
            Boolean(this.stt.peekAccumulatedTranscript().trim()))
        ) {
          void this.flushAndFinalizeVoiceTurn(myEpoch);
        }
        return;
      }

      if (evt.type === 'long_silence') {
        if (this.conversationState === 'WAITING_FOR_CANDIDATE') {
          this.longSilenceNotice = true;
          this.recordDiagnostic('vad.long_silence', `idleMs=${evt.silenceDurationMs ?? 0}`);
          this.emit();
        }
      }
    });

    this.bindAudioTrackEndedGuard(params.micStream);
    this.setConversationState('AI_THINKING');
  }

  /**
   * Plays a COMPLETE multi-sentence AI response (never truncating, never marking done until
   * the final audio chunk finishes playing), then AUTOMATICALLY transitions to
   * `WAITING_FOR_CANDIDATE` and resumes hands-free listening.
   */
  async speakInterviewerResponse(
    text: string,
    options?: {
      turnId?: string;
      voiceGender?: InterviewAvatarGender;
      expressionDirective?: StructuredAIExpressionDirective;
    }
  ): Promise<void> {
    if (!this.sessionActive || this.isPaused) return;
    const clean = text.trim();
    const myEpoch = this.sessionEpoch;
    const turnId = options?.turnId ?? `ai_turn_${++this.activeTurnEpoch}`;

    if (!clean) {
      await this.enterListeningMode(myEpoch);
      return;
    }

    const gen = ++this.playbackGeneration;
    this.clearTimers();
    this.isNaturalPause = false;
    this.longSilenceNotice = false;
    this.recoveryNotice = null;
    this.interimTranscript = '';
    this.accumulatedTranscript = '';
    this.stt.clearTranscriptBuffer();

    // Apply validated contextual expression directive BEFORE speaking
    if (options?.expressionDirective) {
      this.expressionController.applyValidatedDirective(options.expressionDirective);
      this.eventController.recordExpressionApplied(options.expressionDirective, turnId);
      if (typeof this.avatarManager.applyExpressionDirective === 'function') {
        await this.avatarManager.applyExpressionDirective(options.expressionDirective);
      }
      this.recordDiagnostic(
        'expression.applied',
        `${options.expressionDirective.expression} (${options.expressionDirective.emotion})`,
        turnId
      );
    }

    // Pause STT while AI speaks so AI voice is NEVER transcribed as candidate speech
    this.stt.pause();
    this.tts.stop();

    const voiceGender = options?.voiceGender ?? this.avatarGender;
    const isLiveAvatarAudio =
      this.avatarManager.getSnapshot().isLiveVideoProvider &&
      this.avatarManager.getSnapshot().isLiveVideoConnected;
    const allowAcousticBargeIn = isLiveAvatarAudio || this.tts.supportsAcousticBargeIn;

    this.currentSpokenText = clean;
    this.vad.setInterviewerSpeaking(true, { allowAcousticBargeIn });
    this.setConversationState('AI_SPEAKING');
    this.recordDiagnostic(
      'audio.speak_start',
      `len=${clean.length} aecBargeIn=${allowAcousticBargeIn}`,
      turnId
    );

    if (!this.speakerEnabled) {
      this.playbackLifecycle = {
        turnId,
        generationCompleted: true,
        audioStreamCompleted: true,
        audioPlaybackCompleted: true,
        totalChunks: 0,
        completedChunks: 0,
        activeChunkText: null,
        source: 'none',
      };
      this.vad.setInterviewerSpeaking(false);
      if (this.sessionActive && this.sessionEpoch === myEpoch && this.playbackGeneration === gen) {
        await this.enterListeningMode(myEpoch);
      }
      return;
    }

    let usedBrowserSpeechSynthesis = false;

    try {
      const avatarResult = await this.avatarManager.speak(clean, {
        turnId,
        voiceGender,
        expressionDirective: options?.expressionDirective,
      });

      if (!this.sessionActive || this.sessionEpoch !== myEpoch || this.playbackGeneration !== gen) {
        return;
      }

      if (avatarResult.handledByLiveAvatar) {
        this.playbackLifecycle = {
          turnId,
          generationCompleted: true,
          audioStreamCompleted: true,
          audioPlaybackCompleted: true,
          totalChunks: 1,
          completedChunks: 1,
          activeChunkText: null,
          source: 'webrtc_avatar',
        };
      } else {
        usedBrowserSpeechSynthesis = true;
        // Ensure acoustic barge-in stays strictly suppressed during OS SpeechSynthesis!
        this.vad.setInterviewerSpeaking(true, {
          allowAcousticBargeIn: this.tts.supportsAcousticBargeIn,
        });

        const ttsResult = await this.tts.speak({
          text: clean,
          turnId,
          avatarGender: voiceGender,
          onLifecycleChange: (lifecycle) => {
            if (this.playbackGeneration !== gen || this.sessionEpoch !== myEpoch) return;
            this.playbackLifecycle = lifecycle;
            this.recordDiagnostic(
              lifecycle.audioPlaybackCompleted ? 'audio.playback_complete' : 'audio.chunk_progress',
              `${lifecycle.completedChunks}/${lifecycle.totalChunks}`,
              turnId
            );
            this.emit();
          },
          onCadence: (energy, viseme) => {
            if (this.playbackGeneration !== gen || this.sessionEpoch !== myEpoch) return;
            this.speechEnergy = energy;
            this.visemeShape = viseme;
            this.emit();
          },
        });

        this.speechEnergy = 0;
        this.visemeShape = 'rest';

        if (!this.sessionActive || this.sessionEpoch !== myEpoch || this.playbackGeneration !== gen) {
          return;
        }

        if (ttsResult.error) {
          this.voiceError = ttsResult.error;
          this.recordDiagnostic('audio.tts_error_recovered', ttsResult.error, turnId);
          // Recover smoothly without repeating greeting or getting stuck in AI_SPEAKING!
          this.setConversationState('RECOVERING');
          this.recoveryNotice = 'Audio playback recovered — listening for your response.';
        }
      }
    } catch (err) {
      this.speechEnergy = 0;
      this.visemeShape = 'rest';
      const msg = err instanceof Error ? err.message : 'Interviewer audio playback error';
      this.voiceError = `${msg}. Live transcript remains complete — you can speak or type next.`;
      this.recordDiagnostic('audio.speak_exception', msg, turnId);
      if (this.sessionActive && this.sessionEpoch === myEpoch && this.playbackGeneration === gen) {
        this.setConversationState('RECOVERING');
      }
    }

    if (!this.sessionActive || this.sessionEpoch !== myEpoch || this.playbackGeneration !== gen) {
      return;
    }

    // Echo-tail guard: after OS speaker playback finishes, wait a brief acoustic tail before opening mic
    if (usedBrowserSpeechSynthesis && this.postSpeechEchoCooldownMs > 0) {
      await this.waitCooldown(this.postSpeechEchoCooldownMs, gen, myEpoch);
      if (!this.sessionActive || this.sessionEpoch !== myEpoch || this.playbackGeneration !== gen) {
        return;
      }
    }

    this.vad.setInterviewerSpeaking(false);
    await this.enterListeningMode(myEpoch);
  }

  /**
   * Natural Barge-In Interruption (for WebRTC-AEC streams or explicit user interrupt).
   * Immediately halts AI playback and captures candidate's interruption cleanly.
   */
  async handleNaturalInterruption(): Promise<boolean> {
    if (!this.sessionActive || this.isMuted || this.isPaused) return false;
    if (!canTriggerBargeIn(this.conversationState)) return false;

    this.playbackGeneration += 1;
    this.pendingInterruptionFlag = true;
    this.speechEnergy = 0;
    this.visemeShape = 'rest';

    this.tts.stop();
    await this.avatarManager.interrupt();
    this.vad.setInterviewerSpeaking(false);

    this.recordDiagnostic('turn.interrupted_by_candidate');
    this.setConversationState('CANDIDATE_SPEAKING');
    await this.ensureContinuousRecognitionRunning();
    return true;
  }

  /**
   * Explicit stop AI voice (e.g., user clicks Stop AI Voice) -> transitions directly to WAITING_FOR_CANDIDATE.
   */
  async interruptInterviewerSpeech(): Promise<void> {
    if (!this.sessionActive) return;
    const myEpoch = this.sessionEpoch;
    this.playbackGeneration += 1;
    this.speechEnergy = 0;
    this.visemeShape = 'rest';
    this.tts.stop();
    await this.avatarManager.interrupt();
    this.vad.setInterviewerSpeaking(false);
    this.recordDiagnostic('audio.manual_stop');
    if (this.conversationState === 'AI_SPEAKING') {
      await this.enterListeningMode(myEpoch);
    }
  }

  /**
   * Unified Text Fallback Entry Point:
   * Uses the exact same turn guards, interruption handling, and orchestrator pipeline as voice!
   */
  async submitTextFallback(text: string): Promise<boolean> {
    if (!this.sessionActive || this.isPaused) return false;
    const clean = text.trim();
    if (!clean) return false;

    if (this.conversationState === 'AI_SPEAKING') {
      this.playbackGeneration += 1;
      this.speechEnergy = 0;
      this.visemeShape = 'rest';
      this.tts.stop();
      await this.avatarManager.interrupt();
      this.vad.setInterviewerSpeaking(false);
    }

    return this.finalizeCandidateTurn('text', clean, this.sessionEpoch);
  }

  /**
   * Single intentional microphone mute/unmute toggle.
   */
  async setMuted(muted: boolean): Promise<void> {
    this.isMuted = muted;
    this.vad.setMuted(muted);
    this.recordDiagnostic(muted ? 'mic.muted' : 'mic.unmuted');

    if (muted) {
      this.clearTimers();
      this.stt.pause();
      if (this.conversationState === 'CANDIDATE_SPEAKING') {
        this.setConversationState('WAITING_FOR_CANDIDATE');
      } else {
        this.emit();
      }
      return;
    }

    this.voiceError = null;
    if (shouldCaptureSpeechRecognition(this.conversationState) && this.sessionActive && !this.isPaused) {
      await this.ensureContinuousRecognitionRunning();
    }
    this.emit();
  }

  /**
   * Syncs browser media stream & mute state cleanly.
   * CRITICAL BUG FIX: NEVER restarts VAD / AudioContext if the MediaStream reference is unchanged!
   */
  async updateMediaStream(
    stream: MediaStream | null,
    micPermission: MediaDevicePermissionState,
    isMuted: boolean
  ): Promise<void> {
    const prevStream = this.micStream;
    const prevTrackId = prevStream?.getAudioTracks?.()[0]?.id ?? null;
    const nextTrackId = stream?.getAudioTracks?.()[0]?.id ?? null;
    const streamActuallyChanged = prevStream !== stream || prevTrackId !== nextTrackId;

    this.micStream = stream;
    this.micPermission = micPermission;
    this.isMuted = isMuted;

    if (!this.sessionActive) {
      this.emit();
      return;
    }

    if (streamActuallyChanged) {
      this.recordDiagnostic('media.stream_updated', `trackChanged=${prevTrackId} -> ${nextTrackId}`);
      await this.vad.start(stream);
      const isLiveAvatarAudio =
        this.avatarManager.getSnapshot().isLiveVideoProvider &&
        this.avatarManager.getSnapshot().isLiveVideoConnected;
      this.vad.setInterviewerSpeaking(this.conversationState === 'AI_SPEAKING', {
        allowAcousticBargeIn: isLiveAvatarAudio || this.tts.supportsAcousticBargeIn,
      });
      this.bindAudioTrackEndedGuard(stream);
    }

    this.vad.setMuted(
      this.isPaused || isMuted || micPermission === 'denied' || micPermission === 'unavailable'
    );

    if (micPermission === 'denied') {
      this.stt.pause();
      this.voiceError =
        'Microphone permission was denied. You can continue seamlessly using the text input below.';
    } else if (micPermission === 'unavailable') {
      this.stt.pause();
      this.voiceError =
        'No microphone detected on this device. You can continue seamlessly using the text input below.';
    } else if (isMuted) {
      this.clearTimers();
      this.stt.pause();
    } else if (shouldCaptureSpeechRecognition(this.conversationState) && !this.isPaused) {
      this.voiceError = null;
      await this.ensureContinuousRecognitionRunning();
    }
    this.emit();
  }

  setSpeakerEnabled(enabled: boolean): void {
    this.speakerEnabled = enabled;
    if (!enabled && this.conversationState === 'AI_SPEAKING') {
      void this.interruptInterviewerSpeech();
    } else {
      this.emit();
    }
  }

  setAvatarGender(gender: InterviewAvatarGender): void {
    this.avatarGender = gender;
  }

  async setPaused(paused: boolean): Promise<void> {
    if (!this.sessionActive || this.isPaused === paused) return;
    this.isPaused = paused;
    this.recordDiagnostic(paused ? 'session.paused' : 'session.resumed');

    if (paused) {
      this.playbackGeneration += 1;
      this.clearTimers();
      this.tts.stop();
      await this.avatarManager.interrupt();
      this.stt.pause();
      this.vad.setMuted(true);
      this.emit();
    } else {
      this.vad.setMuted(
        this.isMuted || this.micPermission === 'denied' || this.micPermission === 'unavailable'
      );
      await this.enterListeningMode(this.sessionEpoch);
    }
  }

  handleNetworkStatusChange(online: boolean): void {
    if (!this.sessionActive) return;
    if (!online) {
      this.stt.pause();
      this.recoveryNotice = 'Connection lost — waiting to reconnect. Text fallback stays ready.';
      this.recordDiagnostic('network.offline');
      this.setConversationState('RECOVERING');
    } else if (this.conversationState === 'RECOVERING') {
      this.recoveryNotice = null;
      this.voiceError = null;
      this.recordDiagnostic('network.online_recovered');
      void this.avatarManager.reconnect();
      void this.enterListeningMode(this.sessionEpoch);
    }
  }

  attachAvatarVideoElement(element: HTMLVideoElement | null): void {
    this.avatarManager.attachVideoElement(element);
  }

  attachAvatarAudioElement(element: HTMLAudioElement | null): void {
    this.avatarManager.attachAudioElement?.(element);
  }

  clearError(): void {
    this.voiceError = null;
    this.recoveryNotice = null;
    this.emit();
  }

  async endSession(): Promise<void> {
    await this.endSessionInternal(true);
  }

  private async endSessionInternal(markEnded: boolean): Promise<void> {
    this.sessionActive = false;
    this.sessionEpoch += 1;
    this.playbackGeneration += 1;
    this.clearTimers();
    this.inFlightSubmission = false;
    this.isPaused = false;

    if (this.unsubscribeVad) {
      this.unsubscribeVad();
      this.unsubscribeVad = null;
    }
    if (this.unsubscribeAvatar) {
      this.unsubscribeAvatar();
      this.unsubscribeAvatar = null;
    }

    this.tts.stop();
    this.stt.stop();
    this.vad.stop();
    await this.avatarManager.endSession();

    this.speechEnergy = 0;
    this.visemeShape = 'rest';
    this.candidateAudioLevel = 0;
    this.interimTranscript = '';
    this.accumulatedTranscript = '';
    this.currentSpokenText = null;
    this.playbackLifecycle = null;
    this.isNaturalPause = false;
    this.longSilenceNotice = false;
    this.recoveryNotice = null;

    if (markEnded) {
      this.conversationState = 'INTERVIEW_ENDED';
      this.expressionController.syncFromConversationState('INTERVIEW_ENDED');
      this.eventController.endSession();
      this.avatarSnapshot = this.avatarManager.getSnapshot();
      this.recordDiagnostic('session.ended');
      this.emit();
    }
  }

  private async enterListeningMode(expectedEpoch: number): Promise<void> {
    if (!this.sessionActive || this.sessionEpoch !== expectedEpoch || this.isPaused) return;
    this.isNaturalPause = false;
    this.longSilenceNotice = false;
    this.recoveryNotice = null;
    this.vad.setInterviewerSpeaking(false);
    this.vad.resetTurnState();
    this.setConversationState('WAITING_FOR_CANDIDATE');
    this.recordDiagnostic('turn.waiting_for_candidate');

    if (
      !this.isMuted &&
      this.micPermission !== 'denied' &&
      this.micPermission !== 'unavailable'
    ) {
      await this.ensureContinuousRecognitionRunning();
    }
  }

  private async ensureContinuousRecognitionRunning(): Promise<void> {
    if (!this.sessionActive || this.isMuted || this.isPaused) return;
    if (!shouldCaptureSpeechRecognition(this.conversationState)) return;

    if (!this.stt.isSupported()) {
      this.voiceError =
        'Continuous browser speech recognition is unavailable here. Use the text composer below to respond.';
      this.emit();
      return;
    }

    if (this.stt.isListening()) return;

    const myEpoch = this.sessionEpoch;
    await this.stt.start({
      language: 'en-US',
      onTranscriptUpdate: (update) => {
        if (!this.sessionActive || this.sessionEpoch !== myEpoch || this.isMuted || this.isPaused) {
          return;
        }
        if (!shouldCaptureSpeechRecognition(this.conversationState)) return;

        this.interimTranscript = update.interimText;
        this.accumulatedTranscript = update.accumulatedFinalText;
        this.longSilenceNotice = false;
        this.isNaturalPause = false;

        if (update.combinedText.trim()) {
          if (this.conversationState === 'WAITING_FOR_CANDIDATE') {
            this.setConversationState('CANDIDATE_SPEAKING');
          } else {
            this.emit();
          }

          // Fallback end-of-turn silence timer (covers environments without active MediaStream VAD)
          this.resetSttFallbackTimer(myEpoch);
        } else {
          this.emit();
        }
      },
      onStatusChange: (status) => {
        if (status === 'restarting' && this.sessionActive && this.sessionEpoch === myEpoch) {
          this.recordDiagnostic('stt.restarting');
          this.emit();
        }
      },
      onError: (code, message, recoverable) => {
        if (!this.sessionActive || this.sessionEpoch !== myEpoch) return;
        this.voiceError = message;
        this.recordDiagnostic('stt.error', `${code} recoverable=${recoverable}`);
        if (code === 'permission_denied') {
          this.micPermission = 'denied';
        } else if (code === 'device_unavailable') {
          this.micPermission = 'unavailable';
        } else if (recoverable && code === 'network_error') {
          this.recoveryNotice = 'Recovering voice recognition connection...';
        }
        this.emit();
      },
    });
  }

  /**
   * Coordinates VAD `speech_end` with Chrome/cloud STT finalization flush:
   * - Waits cleanly up to `settleFinalTranscriptMs` for pending `isFinal` chunk.
   * - Immediately aborts finalization if candidate starts speaking again during the wait!
   */
  private async flushAndFinalizeVoiceTurn(expectedEpoch: number): Promise<void> {
    if (!this.sessionActive || this.sessionEpoch !== expectedEpoch || this.inFlightSubmission) {
      return;
    }

    this.finalizationCancelledBySpeech = false;
    this.clearTimers();

    let flushedText = '';
    if (typeof this.stt.flushFinalTranscript === 'function') {
      flushedText = (await this.stt.flushFinalTranscript(this.settleFinalTranscriptMs)).trim();
    } else {
      flushedText = this.stt.consumeAccumulatedTranscript().trim();
    }

    if (!this.sessionActive || this.sessionEpoch !== expectedEpoch || this.isPaused) {
      return;
    }

    // If candidate resumed speaking while we waited for STT flush, put text back in buffer and DO NOT submit!
    if (this.finalizationCancelledBySpeech || this.vad.isCandidateSpeechActive) {
      if (flushedText) {
        this.accumulatedTranscript = [flushedText, this.accumulatedTranscript]
          .filter(Boolean)
          .join(' ')
          .trim();
      }
      this.recordDiagnostic('turn.finalization_aborted_candidate_resumed');
      this.emit();
      return;
    }

    await this.finalizeCandidateTurn('voice', flushedText, expectedEpoch);
  }

  private resetSttFallbackTimer(expectedEpoch: number): void {
    if (this.sttFallbackTimer !== null) {
      clearTimeout(this.sttFallbackTimer);
      this.sttFallbackTimer = null;
    }
    if (this.sttFallbackEndOfTurnMs <= 0) return;

    this.sttFallbackTimer = setTimeout(() => {
      this.sttFallbackTimer = null;
      if (!this.sessionActive || this.sessionEpoch !== expectedEpoch || this.isPaused) return;
      if (this.conversationState !== 'CANDIDATE_SPEAKING') return;
      // If real VAD sees active speech right now, defer cleanly until candidate finishes speaking
      if (this.vad.isCandidateSpeechActive || this.candidateAudioLevel >= 18) {
        this.resetSttFallbackTimer(expectedEpoch);
        return;
      }
      void this.flushAndFinalizeVoiceTurn(expectedEpoch);
    }, this.sttFallbackEndOfTurnMs);
  }

  private async finalizeCandidateTurn(
    source: 'voice' | 'text',
    explicitText: string,
    expectedEpoch: number
  ): Promise<boolean> {
    this.clearTimers();

    if (!this.sessionActive || this.sessionEpoch !== expectedEpoch || this.inFlightSubmission) {
      return false;
    }
    if (!canSubmitCandidateTurn(this.conversationState)) {
      return false;
    }

    const rawText =
      source === 'text'
        ? explicitText.trim()
        : mergeTranscriptSegments(this.accumulatedTranscript, explicitText);

    this.interimTranscript = '';
    this.accumulatedTranscript = '';
    this.isNaturalPause = false;
    this.stt.clearTranscriptBuffer();

    // Empty transcript guard: never submit silence/cough false starts; keep listening seamlessly!
    if (!rawText) {
      this.vad.resetTurnState();
      if (this.conversationState === 'CANDIDATE_SPEAKING') {
        this.setConversationState('WAITING_FOR_CANDIDATE');
      } else {
        this.emit();
      }
      return false;
    }

    // Exact-once duplicate guard
    const sig = rawText.toLowerCase().replace(/\s+/g, ' ');
    const now = Date.now();
    if (
      this.lastSubmittedTurn &&
      this.lastSubmittedTurn.sig === sig &&
      now - this.lastSubmittedTurn.atMs < 3500
    ) {
      this.recordDiagnostic('turn.duplicate_ignored', sig.slice(0, 40));
      this.vad.resetTurnState();
      if (this.conversationState !== 'WAITING_FOR_CANDIDATE') {
        this.setConversationState('WAITING_FOR_CANDIDATE');
      }
      return false;
    }

    this.inFlightSubmission = true;
    this.lastSubmittedTurn = { sig, atMs: now };
    const wasInterruption = this.pendingInterruptionFlag;
    this.pendingInterruptionFlag = false;
    const turnId = `turn_${++this.activeTurnEpoch}`;
    const turnIdempotencyKey = `${this.sessionId}_${source}_${now}_${sig.slice(0, 48)}`;

    // Pause STT while AI evaluates & generates next contextual response
    this.stt.pause();
    this.setConversationState('PROCESSING_CANDIDATE_RESPONSE');
    this.recordDiagnostic('turn.submit_candidate', `source=${source} chars=${rawText.length}`, turnId);

    try {
      this.setConversationState('AI_THINKING');

      const result = await this.invokeWithTimeout(
        () =>
          this.onAutoSubmitAnswer
            ? this.onAutoSubmitAnswer(rawText, { source, turnIdempotencyKey, wasInterruption })
            : Promise.resolve(null),
        this.llmTimeoutMs
      );

      // Stale session/epoch guard: never let an old async response overwrite a newer state!
      if (!this.sessionActive || this.sessionEpoch !== expectedEpoch) {
        return true;
      }

      this.turnCount += 1;

      if (!result || result.duplicateIgnored || result.ended) {
        if (!result?.ended) {
          await this.enterListeningMode(expectedEpoch);
        }
        return true;
      }

      if (result.interviewerMessage && result.shouldSpeak !== false) {
        await this.speakInterviewerResponse(result.interviewerMessage, {
          turnId: result.turnId ?? turnId,
          voiceGender: this.avatarGender,
          expressionDirective: result.expressionDirective,
        });
      } else {
        await this.enterListeningMode(expectedEpoch);
      }
      return true;
    } catch (err) {
      const isTimeout = err instanceof Error && err.message === 'LLM_TIMEOUT';
      this.voiceError = isTimeout
        ? 'The AI interviewer timed out generating a response. Recovering listening mode — please repeat or type your answer.'
        : 'Temporary response error — recovering listening mode without restarting the interview.';
      this.recoveryNotice = 'Recovered from response delay — continue where you left off.';
      this.recordDiagnostic('turn.llm_error_recovered', isTimeout ? 'timeout' : String(err), turnId);

      if (this.sessionActive && this.sessionEpoch === expectedEpoch) {
        this.setConversationState('RECOVERING');
        await this.enterListeningMode(expectedEpoch);
      }
      return false;
    } finally {
      this.inFlightSubmission = false;
    }
  }

  private setConversationState(next: VoiceConversationState): void {
    const res = transitionVoiceConversationState(this.conversationState, next);
    if (!res.ok) {
      if (next === 'INTERVIEW_ENDED' || next === 'RECOVERING' || next === 'ERROR') {
        this.conversationState = next;
      } else {
        this.recordDiagnostic('fsm.blocked', `${this.conversationState} -> ${next}`);
        return;
      }
    } else {
      this.conversationState = res.state;
    }

    const expression = mapConversationToAvatarExpression(this.conversationState);
    this.expressionController.syncFromConversationState(this.conversationState);
    this.eventController.syncFromVoiceState(this.conversationState);
    this.avatarManager.syncExpression(expression);
    this.emit();
  }

  private bindAudioTrackEndedGuard(stream: MediaStream | null): void {
    if (!stream || typeof stream.getAudioTracks !== 'function') return;
    const track = stream.getAudioTracks()[0];
    if (!track) return;
    track.onended = () => {
      if (!this.sessionActive) return;
      this.micPermission = 'unavailable';
      this.vad.setMuted(true);
      this.stt.pause();
      this.voiceError =
        'Your microphone disconnected. Re-enable your mic or continue answering via text input.';
      this.recordDiagnostic('media.audio_track_ended');
      this.emit();
    };
  }

  private computeMicStatusLabel(
    isMicActive: boolean,
    isCandidateSpeaking: boolean,
    isListening: boolean
  ): string {
    if (this.micPermission === 'denied') return 'Permission Denied';
    if (this.micPermission === 'unavailable') return 'Device Unavailable';
    if (this.isPaused) return 'Interview Paused';
    if (this.isMuted) return 'Mic Muted · AI Cannot Hear You';
    if (!isMicActive) return 'Microphone Off';
    if (this.conversationState === 'AI_SPEAKING') return 'AI Speaking';
    if (this.conversationState === 'PROCESSING_CANDIDATE_RESPONSE') return 'Processing Response';
    if (this.conversationState === 'AI_THINKING') return 'AI Thinking';
    if (this.conversationState === 'RECOVERING') return 'Reconnecting...';
    if (isCandidateSpeaking) {
      return this.isNaturalPause ? 'Listening (Thinking Pause)...' : 'Candidate Speaking';
    }
    if (isListening) return 'Listening to You · Mic Active';
    return 'Microphone Active';
  }

  private waitCooldown(ms: number, gen: number, epoch: number): Promise<void> {
    return new Promise((resolve) => {
      this.echoCooldownTimer = setTimeout(() => {
        this.echoCooldownTimer = null;
        resolve();
      }, ms);
      if (this.playbackGeneration !== gen || this.sessionEpoch !== epoch) {
        if (this.echoCooldownTimer !== null) {
          clearTimeout(this.echoCooldownTimer);
          this.echoCooldownTimer = null;
        }
        resolve();
      }
    });
  }

  private clearTimers(): void {
    if (this.sttFallbackTimer !== null) {
      clearTimeout(this.sttFallbackTimer);
      this.sttFallbackTimer = null;
    }
    if (this.echoCooldownTimer !== null) {
      clearTimeout(this.echoCooldownTimer);
      this.echoCooldownTimer = null;
    }
  }

  private invokeWithTimeout<T>(fn: () => Promise<T>, timeoutMs: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('LLM_TIMEOUT')), timeoutMs);
      fn()
        .then((val) => {
          clearTimeout(timer);
          resolve(val);
        })
        .catch((err) => {
          clearTimeout(timer);
          reject(err);
        });
    });
  }

  private recordDiagnostic(event: string, detail?: string, turnId?: string): void {
    const entry: VoiceDiagnosticLogEntry = {
      timestamp: new Date().toISOString(),
      event,
      state: this.conversationState,
      turnId,
      detail,
    };
    this.diagnosticLogs.push(entry);
    if (this.diagnosticLogs.length > MAX_DIAGNOSTIC_LOGS) {
      this.diagnosticLogs.shift();
    }
    if (typeof window !== 'undefined') {
      const win = window as unknown as { __INTERVIEW_VOICE_LOG__?: VoiceDiagnosticLogEntry[] };
      win.__INTERVIEW_VOICE_LOG__ = this.diagnosticLogs;
    }
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(snap);
      } catch {
        // ignore subscriber errors
      }
    }
  }
}

export function createContinuousVoiceController(
  deps?: ContinuousVoiceControllerDeps
): ContinuousVoiceConversationController {
  return new ContinuousVoiceConversationController(deps);
}
