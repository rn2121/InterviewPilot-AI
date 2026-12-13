import type {
  DailyCall,
  DailyEventObjectAppMessage,
  DailyEventObjectTrack,
} from '@daily-co/daily-js';
import { sharedFacialExpressionController } from '@/services/facialExpressionController';
import type {
  AvatarSessionGrant,
  IAvatarProviderAdapter,
  InterviewerEmotionId,
  InterviewerExpressionId,
  ProviderExpressionMapping,
} from '@/services/interviewPlatformContracts';

export interface DailyCallFactory {
  createCallObject: (options?: Record<string, unknown>) => DailyCall;
}

export interface TavusDailyAvatarAdapterOptions {
  /** Optional Daily factory injection for deterministic integration tests */
  dailyFactory?: DailyCallFactory;
  /** Timeout waiting for remote replica video track over Daily WebRTC (default: 15000ms) */
  connectTimeoutMs?: number;
  /** Safety timeout for long utterances if `conversation.stopped_speaking` does not arrive (default: 45000ms) */
  speakTimeoutMs?: number;
}

/**
 * Official Tavus Conversational Video Interface (CVI — Phoenix-3) Adapter
 * powered by the official `@daily-co/daily-js` WebRTC SDK.
 *
 * Official Tavus CVI Interaction Protocol events sent via Daily `sendAppMessage`:
 * - `conversation.echo` (modality: "text", done: true) — speaks our InterviewOrchestrator's
 *   exact text verbatim with full-face Phoenix-3 synchronized lip movement & expressions.
 * - `conversation.interrupt` — immediately halts avatar speech and lip movement on barge-in.
 * - `conversation.set_emotion` — modulates supported Phoenix-3 emotional expressions.
 * - `conversation.overwrite_llm_context` — keeps context cues aligned without restarting session.
 *
 * Security & Privacy:
 * - Joins Daily room strictly with `startVideoOff: true, startAudioOff: true` so the candidate's
 *   webcam/mic remains strictly under explicit user permission control.
 * - Never holds or sends permanent provider API keys; receives only short-lived `conversationUrl` from backend.
 */
export class TavusDailyAvatarAdapter implements IAvatarProviderAdapter {
  readonly provider = 'tavus_cvi_webrtc' as const;
  readonly displayName = 'Tavus CVI (Phoenix-3 · Daily WebRTC)';
  readonly isLiveVideoProvider = true;

  private readonly options: Required<Omit<TavusDailyAvatarAdapterOptions, 'dailyFactory'>> & {
    dailyFactory?: DailyCallFactory;
  };

  private callObject: DailyCall | null = null;
  private grant: AvatarSessionGrant | null = null;
  private remoteVideoStream: MediaStream | null = null;
  private remoteAudioStream: MediaStream | null = null;
  private videoElement: HTMLVideoElement | null = null;
  private audioElement: HTMLAudioElement | null = null;

  private activeSpeakResolve: (() => void) | null = null;
  private activeSpeakTimer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<
    (event: {
      type:
        | 'connected'
        | 'speaking_started'
        | 'speaking_stopped'
        | 'reconnecting'
        | 'disconnected'
        | 'error';
      detail?: string;
    }) => void
  >();

  constructor(options: TavusDailyAvatarAdapterOptions = {}) {
    this.options = {
      dailyFactory: options.dailyFactory,
      connectTimeoutMs: options.connectTimeoutMs ?? 15000,
      speakTimeoutMs: options.speakTimeoutMs ?? 45000,
    };
  }

  mapExpression(
    expression: InterviewerExpressionId,
    emotion: InterviewerEmotionId
  ): ProviderExpressionMapping {
    return sharedFacialExpressionController.mapToProviderCapabilities(
      this.provider,
      expression,
      emotion
    );
  }

  async connect(grant: AvatarSessionGrant): Promise<{
    videoStream: MediaStream | null;
    audioStream: MediaStream | null;
  }> {
    if (!grant.conversationUrl) {
      throw new Error('Tavus CVI session grant is missing required Daily `conversationUrl`.');
    }

    await this.disconnect();
    this.grant = grant;

    const daily = this.options.dailyFactory ?? (await this.loadOfficialDailySdk());
    const call = daily.createCallObject({
      subscribeToTracksAutomatically: true,
    });
    this.callObject = call;

    const videoTrackReady = new Promise<{
      videoStream: MediaStream | null;
      audioStream: MediaStream | null;
    }>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Timed out waiting for Tavus replica video track over Daily WebRTC.'));
        }
      }, this.options.connectTimeoutMs);

      const onTrackStarted = (evt: DailyEventObjectTrack) => {
        if (evt.participant?.local) return;
        const track = evt.track;
        if (!track) return;

        if (track.kind === 'video') {
          this.remoteVideoStream = this.wrapTrackAsStream(track);
          this.syncMediaElements();
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            this.emitEvent('connected', 'Tavus Phoenix-3 live video stream active');
            resolve({
              videoStream: this.remoteVideoStream,
              audioStream: this.remoteAudioStream,
            });
          }
        } else if (track.kind === 'audio') {
          this.remoteAudioStream = this.wrapTrackAsStream(track);
          this.syncMediaElements();
        }
      };

      const onAppMessage = (evt: DailyEventObjectAppMessage) => {
        const data = (evt.data ?? {}) as { event_type?: string; type?: string };
        const eventType = data.event_type ?? data.type ?? '';

        if (
          eventType === 'conversation.started_speaking' ||
          eventType === 'utterance.started' ||
          eventType === 'conversation.replica.started_speaking'
        ) {
          this.emitEvent('speaking_started');
        } else if (
          eventType === 'conversation.stopped_speaking' ||
          eventType === 'utterance.stopped' ||
          eventType === 'conversation.replica.stopped_speaking'
        ) {
          this.emitEvent('speaking_stopped');
          this.resolvePendingSpeech();
        }
      };

      const onNetworkConnection = (evt: unknown) => {
        const payload = evt as { event?: string; type?: string };
        if (payload?.event === 'interrupted') {
          this.emitEvent('reconnecting', 'Daily WebRTC media interrupted');
        } else if (payload?.event === 'connected') {
          this.emitEvent('connected', 'Daily WebRTC reconnected');
        }
      };

      const onLeftMeeting = () => {
        this.resolvePendingSpeech();
        this.emitEvent('disconnected', 'Left Tavus Daily conversation');
      };

      const onError = (evt: unknown) => {
        const errMsg =
          typeof evt === 'object' && evt && 'errorMsg' in evt
            ? String((evt as { errorMsg?: string }).errorMsg)
            : 'Tavus Daily WebRTC error';
        this.emitEvent('error', errMsg);
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error(errMsg));
        }
      };

      call.on('track-started', onTrackStarted);
      call.on('app-message', onAppMessage);
      call.on('network-connection', onNetworkConnection);
      call.on('left-meeting', onLeftMeeting);
      call.on('error', onError);
    });

    // Join with local camera/mic OFF inside Daily call — candidate's local webcam & mic are managed explicitly
    await call.join({
      url: grant.conversationUrl,
      startVideoOff: true,
      startAudioOff: true,
    });

    return videoTrackReady;
  }

  async speak(
    text: string,
    options?: { turnId?: string; expressionMapping?: ProviderExpressionMapping }
  ): Promise<void> {
    const clean = text.trim();
    if (!clean) return;
    if (!this.callObject || !this.grant) {
      throw new Error('Tavus Daily avatar session is not connected.');
    }

    // Never overlap speech on the live replica
    if (this.activeSpeakResolve) {
      await this.interrupt();
    }

    // Apply contextual facial expression BEFORE starting echo speech so expression transitions smoothly
    if (options?.expressionMapping) {
      await this.applyExpression(options.expressionMapping);
    }

    const waitForEnd = new Promise<void>((resolve) => {
      const timeoutMs = Math.min(this.options.speakTimeoutMs, Math.max(10000, clean.length * 140));
      this.activeSpeakTimer = setTimeout(() => {
        this.resolvePendingSpeech();
      }, timeoutMs);

      this.activeSpeakResolve = () => {
        if (this.activeSpeakTimer !== null) {
          clearTimeout(this.activeSpeakTimer);
          this.activeSpeakTimer = null;
        }
        this.activeSpeakResolve = null;
        resolve();
      };
    });

    // Official Tavus CVI Interaction Protocol: `conversation.echo` (verbatim text -> real-time lip-synced voice & video)
    this.callObject.sendAppMessage(
      {
        message_type: 'conversation',
        event_type: 'conversation.echo',
        conversation_id: this.grant.providerConversationId,
        properties: {
          modality: 'text',
          text: clean,
          done: true,
          turn_id: options?.turnId,
        },
      },
      '*'
    );

    await waitForEnd;
  }

  async interrupt(): Promise<void> {
    this.resolvePendingSpeech();
    if (!this.callObject || !this.grant) return;

    try {
      // Official Tavus CVI Interaction Protocol: `conversation.interrupt`
      this.callObject.sendAppMessage(
        {
          message_type: 'conversation',
          event_type: 'conversation.interrupt',
          conversation_id: this.grant.providerConversationId,
          properties: {},
        },
        '*'
      );
    } catch {
      // keep interruption resilient
    }
  }

  async applyExpression(mapping: ProviderExpressionMapping): Promise<void> {
    if (!this.callObject || !this.grant) return;

    // Only dispatch `conversation.set_emotion` when provider genuinely supports an emotion value
    if (
      mapping.providerEmotionValue &&
      (mapping.supportLevel === 'native_api_event' ||
        mapping.supportLevel === 'mapped_closest_emotion')
    ) {
      try {
        this.callObject.sendAppMessage(
          {
            message_type: 'conversation',
            event_type: 'conversation.set_emotion',
            conversation_id: this.grant.providerConversationId,
            properties: {
              emotion: mapping.providerEmotionValue,
              context_cue: mapping.providerContextCue,
            },
          },
          '*'
        );
      } catch {
        // Non-fatal: continue session smoothly if data channel drops a non-critical cue
      }
    }
  }

  async enterListeningMode(): Promise<void> {
    const listeningMapping = this.mapExpression('LISTENING', 'neutral');
    await this.applyExpression(listeningMapping);
  }

  attachMediaElements(videoEl: HTMLVideoElement | null, audioEl?: HTMLAudioElement | null): void {
    if (this.videoElement && this.videoElement !== videoEl) {
      this.videoElement.srcObject = null;
    }
    if (this.audioElement && audioEl !== undefined && this.audioElement !== audioEl) {
      this.audioElement.srcObject = null;
    }
    this.videoElement = videoEl;
    if (audioEl !== undefined) {
      this.audioElement = audioEl;
    }
    this.syncMediaElements();
  }

  getRemoteVideoStream(): MediaStream | null {
    return this.remoteVideoStream;
  }

  getRemoteAudioStream(): MediaStream | null {
    return this.remoteAudioStream;
  }

  subscribeEvents(
    listener: (event: {
      type:
        | 'connected'
        | 'speaking_started'
        | 'speaking_stopped'
        | 'reconnecting'
        | 'disconnected'
        | 'error';
      detail?: string;
    }) => void
  ): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async disconnect(): Promise<void> {
    this.resolvePendingSpeech();

    const call = this.callObject;
    this.callObject = null;
    this.grant = null;

    if (call) {
      try {
        await call.leave();
      } catch {
        // ignore leave error if already left
      }
      try {
        await call.destroy();
      } catch {
        // ignore destroy error
      }
    }

    this.stopStream(this.remoteVideoStream);
    this.stopStream(this.remoteAudioStream);
    this.remoteVideoStream = null;
    this.remoteAudioStream = null;
    this.syncMediaElements();
  }

  private async loadOfficialDailySdk(): Promise<DailyCallFactory> {
    const mod = await import('@daily-co/daily-js');
    const Daily = mod.default;
    return {
      createCallObject: (opts) => Daily.createCallObject(opts),
    };
  }

  private wrapTrackAsStream(track: MediaStreamTrack): MediaStream {
    if (typeof MediaStream !== 'undefined') {
      return new MediaStream([track]);
    }
    return {
      id: `daily_track_${track.id ?? Date.now()}`,
      getVideoTracks: () => (track.kind === 'video' ? [track] : []),
      getAudioTracks: () => (track.kind === 'audio' ? [track] : []),
      getTracks: () => [track],
    } as unknown as MediaStream;
  }

  private syncMediaElements(): void {
    if (this.videoElement) {
      if (this.remoteVideoStream) {
        if (this.videoElement.srcObject !== this.remoteVideoStream) {
          this.videoElement.srcObject = this.remoteVideoStream;
        }
        if (typeof this.videoElement.play === 'function') {
          void this.videoElement.play().catch(() => {});
        }
      } else if (this.videoElement.srcObject) {
        this.videoElement.srcObject = null;
      }
    }

    if (this.audioElement) {
      if (this.remoteAudioStream) {
        if (this.audioElement.srcObject !== this.remoteAudioStream) {
          this.audioElement.srcObject = this.remoteAudioStream;
        }
        if (typeof this.audioElement.play === 'function') {
          void this.audioElement.play().catch(() => {});
        }
      } else if (this.audioElement.srcObject) {
        this.audioElement.srcObject = null;
      }
    }
  }

  private stopStream(stream: MediaStream | null): void {
    if (!stream || typeof stream.getTracks !== 'function') return;
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // ignore
      }
    }
  }

  private resolvePendingSpeech(): void {
    if (this.activeSpeakTimer !== null) {
      clearTimeout(this.activeSpeakTimer);
      this.activeSpeakTimer = null;
    }
    if (this.activeSpeakResolve) {
      const fn = this.activeSpeakResolve;
      this.activeSpeakResolve = null;
      fn();
    }
  }

  private emitEvent(
    type:
      | 'connected'
      | 'speaking_started'
      | 'speaking_stopped'
      | 'reconnecting'
      | 'disconnected'
      | 'error',
    detail?: string
  ): void {
    for (const listener of this.listeners) {
      try {
        listener({ type, detail });
      } catch {
        // ignore subscriber errors
      }
    }
  }
}

/**
 * Honest Unconfigured / Demo Fallback Adapter (`IAvatarProviderAdapter`).
 * Never fakes live video tracks or fabricates a connected digital human state.
 */
export class DemoFallbackAvatarAdapter implements IAvatarProviderAdapter {
  readonly provider = 'demo_fallback' as const;
  readonly displayName = 'Demo Fallback (No Live Digital Human Configured)';
  readonly isLiveVideoProvider = false;

  mapExpression(
    expression: InterviewerExpressionId,
    emotion: InterviewerEmotionId
  ): ProviderExpressionMapping {
    return sharedFacialExpressionController.mapToProviderCapabilities(
      this.provider,
      expression,
      emotion
    );
  }

  async connect(): Promise<{ videoStream: MediaStream | null; audioStream: MediaStream | null }> {
    return { videoStream: null, audioStream: null };
  }

  async speak(): Promise<void> {
    // Handled by sentence-queued browser TTS fallback when no live digital human is configured
  }

  async interrupt(): Promise<void> {}

  async applyExpression(): Promise<void> {}

  async enterListeningMode(): Promise<void> {}

  attachMediaElements(): void {}

  getRemoteVideoStream(): MediaStream | null {
    return null;
  }

  getRemoteAudioStream(): MediaStream | null {
    return null;
  }

  subscribeEvents(): () => void {
    return () => {};
  }

  async disconnect(): Promise<void> {}
}
