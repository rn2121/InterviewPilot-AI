import type {
  IVoiceActivityDetectionService,
  VADConfig,
  VoiceActivityEvent,
} from '@/services/interviewPlatformContracts';

const DEFAULT_VAD_CONFIG: Required<VADConfig> = {
  speechThreshold: 0.026,
  bargeInThreshold: 0.075,
  minSpeechTriggerMs: 160,
  bargeInHoldMs: 300,
  naturalPauseMs: 700,
  endOfTurnSilenceMs: 2000,
  minSpeechDurationMs: 300,
  longSilenceMs: 15000,
  sampleIntervalMs: 50,
};

/**
 * Web Audio API Voice Activity Detection (VAD) Service.
 *
 * Capabilities:
 * - Adaptive ambient noise floor calibration (reduces false triggers from fan/AC noise).
 * - Distinguishes short natural pauses (< endOfTurnSilenceMs) from completed utterances.
 * - Handles long multi-pause candidate answers without prematurely cutting off speech.
 * - Supports high-threshold barge-in detection during AI playback (paired with hardware
 *   echoCancellation + noiseSuppression to avoid triggering on AI speaker output).
 * - Exposes deterministic `feedAudioFrame(rms, timestampMs)` for unit/integration testing.
 */
export class WebAudioVoiceActivityDetectionService implements IVoiceActivityDetectionService {
  private config: Required<VADConfig> = { ...DEFAULT_VAD_CONFIG };
  private listeners = new Set<(event: VoiceActivityEvent) => void>();

  private active = false;
  private interviewerSpeaking = false;
  private allowAcousticBargeIn = false;
  private muted = false;

  // Adaptive acoustic state
  private noiseFloor = 0.008;
  private inSpeech = false;
  private speechStartedAtMs: number | null = null;
  private speechTriggerStartMs: number | null = null;
  private bargeInTriggerStartMs: number | null = null;
  private silenceStartedAtMs: number | null = null;
  private listeningStartedAtMs: number | null = null;
  private naturalPauseEmittedForGap = false;
  private longSilenceEmitted = false;

  // Web Audio resources (strictly released on stop())
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private sampleTimer: ReturnType<typeof setInterval> | null = null;

  get isActive(): boolean {
    return this.active;
  }

  get isCandidateSpeechActive(): boolean {
    return this.inSpeech;
  }

  async start(stream: MediaStream | null, config?: VADConfig): Promise<void> {
    this.stop();
    if (config) {
      this.config = { ...DEFAULT_VAD_CONFIG, ...config };
    }
    this.active = true;
    this.resetTurnState();

    if (!stream || stream.getAudioTracks().length === 0) {
      return;
    }

    if (typeof window === 'undefined') {
      return;
    }

    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return;
    }

    try {
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.2;
      source.connect(analyser);

      this.audioCtx = ctx;
      this.sourceNode = source;
      this.analyser = analyser;

      const floatBuf = new Float32Array(analyser.fftSize);
      const byteBuf = new Uint8Array(analyser.fftSize);

      this.sampleTimer = setInterval(() => {
        if (!this.active || !this.analyser) return;
        let rms = 0;
        if (typeof this.analyser.getFloatTimeDomainData === 'function') {
          this.analyser.getFloatTimeDomainData(floatBuf);
          let sumSq = 0;
          for (let i = 0; i < floatBuf.length; i++) {
            const v = floatBuf[i];
            sumSq += v * v;
          }
          rms = Math.sqrt(sumSq / floatBuf.length);
        } else {
          this.analyser.getByteTimeDomainData(byteBuf);
          let sumSq = 0;
          for (let i = 0; i < byteBuf.length; i++) {
            const centered = (byteBuf[i] - 128) / 128;
            sumSq += centered * centered;
          }
          rms = Math.sqrt(sumSq / byteBuf.length);
        }
        this.feedAudioFrame(rms, Date.now());
      }, this.config.sampleIntervalMs);
    } catch {
      // Gracefully keep VAD active in frame-compatible mode if AudioContext cannot start
    }
  }

  setInterviewerSpeaking(
    speaking: boolean,
    options?: { allowAcousticBargeIn?: boolean }
  ): void {
    this.allowAcousticBargeIn = speaking ? Boolean(options?.allowAcousticBargeIn) : false;
    if (this.interviewerSpeaking === speaking) return;
    this.interviewerSpeaking = speaking;
    this.bargeInTriggerStartMs = null;
    if (speaking) {
      // Clear listening timers while interviewer holds the floor
      this.speechTriggerStartMs = null;
      this.silenceStartedAtMs = null;
      this.inSpeech = false;
      this.speechStartedAtMs = null;
      this.naturalPauseEmittedForGap = false;
      this.longSilenceEmitted = false;
      this.listeningStartedAtMs = null;
    } else {
      // Interviewer just finished speaking — reset silence window cleanly for candidate turn
      this.resetTurnState();
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.speechTriggerStartMs = null;
      this.bargeInTriggerStartMs = null;
      this.silenceStartedAtMs = null;
      this.inSpeech = false;
      this.speechStartedAtMs = null;
      this.naturalPauseEmittedForGap = false;
    }
  }

  resetTurnState(): void {
    this.inSpeech = false;
    this.speechStartedAtMs = null;
    this.speechTriggerStartMs = null;
    this.bargeInTriggerStartMs = null;
    this.silenceStartedAtMs = null;
    this.listeningStartedAtMs = null;
    this.naturalPauseEmittedForGap = false;
    this.longSilenceEmitted = false;
  }

  updateConfig(partial: Partial<VADConfig>): void {
    this.config = { ...this.config, ...partial };
  }

  subscribe(listener: (event: VoiceActivityEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Core VAD frame processor. Called at 20Hz from Web Audio API or directly in tests.
   */
  feedAudioFrame(rms: number, timestampMs = Date.now()): void {
    if (!this.active) return;

    const clampedRms = Math.max(0, Math.min(1, Number.isFinite(rms) ? rms : 0));
    const normalizedLevel = this.muted ? 0 : Math.min(100, Math.round(clampedRms * 420));

    this.emit({
      type: 'energy',
      timestampMs,
      rms: this.muted ? 0 : clampedRms,
      normalizedLevel,
      noiseFloor: this.noiseFloor,
    });

    if (this.muted) {
      return;
    }

    // 1. Barge-in detection while interviewer is speaking
    // CRITICAL ECHO GUARD: Acoustic RMS barge-in is ONLY allowed when playback goes through
    // WebRTC-AEC audio (`allowAcousticBargeIn: true`). OS-level `window.speechSynthesis`
    // bypasses browser AEC, so enabling raw mic RMS barge-in during SpeechSynthesis causes
    // the AI to hear its own speakers and cut itself off mid-greeting!
    if (this.interviewerSpeaking) {
      if (!this.allowAcousticBargeIn) {
        this.bargeInTriggerStartMs = null;
        return;
      }
      const bargeInCutoff = this.noiseFloor + this.config.bargeInThreshold;
      if (clampedRms >= bargeInCutoff) {
        if (this.bargeInTriggerStartMs === null) {
          this.bargeInTriggerStartMs = timestampMs;
        } else if (timestampMs - this.bargeInTriggerStartMs >= this.config.bargeInHoldMs) {
          this.interviewerSpeaking = false;
          this.inSpeech = true;
          this.speechStartedAtMs = this.bargeInTriggerStartMs;
          this.silenceStartedAtMs = null;
          this.naturalPauseEmittedForGap = false;
          this.bargeInTriggerStartMs = null;

          this.emit({
            type: 'barge_in',
            timestampMs,
            rms: clampedRms,
            normalizedLevel,
            noiseFloor: this.noiseFloor,
          });
        }
      } else {
        this.bargeInTriggerStartMs = null;
      }
      return;
    }

    // 2. Normal candidate listening & turn-end detection
    if (this.listeningStartedAtMs === null) {
      this.listeningStartedAtMs = timestampMs;
    }

    const speechCutoff = this.noiseFloor + this.config.speechThreshold;

    if (clampedRms >= speechCutoff) {
      // Active candidate voice detected
      this.silenceStartedAtMs = null;
      this.naturalPauseEmittedForGap = false;
      this.longSilenceEmitted = false;

      if (!this.inSpeech) {
        if (this.speechTriggerStartMs === null) {
          this.speechTriggerStartMs = timestampMs;
        }
        if (timestampMs - this.speechTriggerStartMs >= this.config.minSpeechTriggerMs) {
          this.inSpeech = true;
          this.speechStartedAtMs = this.speechTriggerStartMs;
          this.emit({
            type: 'speech_start',
            timestampMs,
            rms: clampedRms,
            normalizedLevel,
            noiseFloor: this.noiseFloor,
          });
        }
      }
      return;
    }

    // Below speech threshold -> silence frame
    this.speechTriggerStartMs = null;

    if (this.inSpeech) {
      if (this.silenceStartedAtMs === null) {
        this.silenceStartedAtMs = timestampMs;
        return;
      }

      const silenceGapMs = timestampMs - this.silenceStartedAtMs;
      const speechDurMs = this.silenceStartedAtMs - (this.speechStartedAtMs ?? this.silenceStartedAtMs);

      // Short natural pause: notify UI/hook, DO NOT submit turn!
      if (
        silenceGapMs >= this.config.naturalPauseMs &&
        silenceGapMs < this.config.endOfTurnSilenceMs &&
        !this.naturalPauseEmittedForGap
      ) {
        this.naturalPauseEmittedForGap = true;
        this.emit({
          type: 'natural_pause',
          timestampMs,
          rms: clampedRms,
          normalizedLevel,
          noiseFloor: this.noiseFloor,
          speechDurationMs: speechDurMs,
          silenceDurationMs: silenceGapMs,
        });
        return;
      }

      // Sustained end-of-turn silence after valid speech -> finalize candidate turn!
      if (silenceGapMs >= this.config.endOfTurnSilenceMs) {
        const shouldFinalize = speechDurMs >= this.config.minSpeechDurationMs;
        this.inSpeech = false;
        this.speechStartedAtMs = null;
        this.silenceStartedAtMs = null;
        this.naturalPauseEmittedForGap = false;
        this.listeningStartedAtMs = timestampMs;

        if (shouldFinalize) {
          this.emit({
            type: 'speech_end',
            timestampMs,
            rms: clampedRms,
            normalizedLevel,
            noiseFloor: this.noiseFloor,
            speechDurationMs: speechDurMs,
            silenceDurationMs: silenceGapMs,
          });
        }
      }
      return;
    }

    // Ambient silence before candidate begins speaking: gently adapt background noise floor
    this.noiseFloor = Math.max(0.004, Math.min(0.025, this.noiseFloor * 0.96 + clampedRms * 0.04));

    // Long silence notification (candidate hasn't started talking yet)
    const idleMs = timestampMs - this.listeningStartedAtMs;
    if (idleMs >= this.config.longSilenceMs && !this.longSilenceEmitted) {
      this.longSilenceEmitted = true;
      this.emit({
        type: 'long_silence',
        timestampMs,
        rms: clampedRms,
        normalizedLevel,
        noiseFloor: this.noiseFloor,
        silenceDurationMs: idleMs,
      });
    }
  }

  stop(): void {
    this.active = false;
    if (this.sampleTimer !== null) {
      clearInterval(this.sampleTimer);
      this.sampleTimer = null;
    }
    try {
      this.sourceNode?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.analyser?.disconnect();
    } catch {
      // ignore
    }
    if (this.audioCtx) {
      try {
        void this.audioCtx.close();
      } catch {
        // ignore
      }
    }
    this.sourceNode = null;
    this.analyser = null;
    this.audioCtx = null;
    this.resetTurnState();
  }

  private emit(event: VoiceActivityEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Keep VAD resilient even if a subscriber throws
      }
    }
  }
}

export function createVoiceActivityDetectionService(): IVoiceActivityDetectionService {
  return new WebAudioVoiceActivityDetectionService();
}
