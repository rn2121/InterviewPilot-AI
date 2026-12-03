import { apiClient } from '@/services/apiClient';
import {
  TavusDailyAvatarAdapter,
  type DailyCallFactory,
} from '@/services/avatarProviderAdapter';
import {
  INTERVIEWER_EXPRESSION_CATALOG,
  sharedFacialExpressionController,
} from '@/services/facialExpressionController';
import type {
  AvatarConnectionState,
  AvatarExpressionState,
  AvatarProviderKind,
  AvatarSessionBootstrapResponse,
  AvatarSessionGrant,
  AvatarSessionLifecycleState,
  InterviewerEmotionId,
  InterviewerExpressionId,
  IRealTimeAvatarService,
  RealTimeAvatarSessionConfig,
  RealTimeAvatarSnapshot,
  StructuredAIExpressionDirective,
} from '@/services/interviewPlatformContracts';
import {
  canTransitionAvatarConnectionState,
  getAvatarConnectionStateLabel,
  isAvatarLiveConnectedState,
} from '@/services/voiceConversationStateMachine';
import type { InterviewAvatarGender } from '@/types';

const DEFAULT_AVATAR_PERSONA_IDS: Record<InterviewAvatarGender, string> = {
  female: 'ananya_verma_interviewer_v1',
  male: 'arjun_rao_interviewer_v1',
};

const UNCONFIGURED_AVATAR_NOTICE =
  'Real-Time Digital Human provider (Tavus CVI) is not configured. Running honest Voice + Portrait Demo Fallback — configure the backend avatar server credentials and VITE_AVATAR_API_BASE_URL to stream a live digital human.';

function readEnvVar(name: string): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  return (env[name] ?? '').trim();
}

export function resolveAvatarBackendApiBase(override?: string): string {
  const explicit = (override ?? readEnvVar('VITE_AVATAR_API_BASE_URL')).trim();
  if (!explicit) return '';
  if (explicit === '/') return '/';
  return explicit.replace(/\/+$/, '');
}

export function resolveAvatarSessionApiUrl(override?: string): string {
  const explicit = (override ?? readEnvVar('VITE_AVATAR_SESSION_API_URL')).trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  const base = readEnvVar('VITE_INTERVIEW_API_BASE_URL').replace(/\/+$/, '');
  return base ? `${base}/avatar/session` : '';
}

export function resolvePersonaAvatarId(gender: InterviewAvatarGender): string {
  const envId =
    gender === 'female' ? readEnvVar('VITE_AVATAR_FEMALE_ID') : readEnvVar('VITE_AVATAR_MALE_ID');
  return envId || DEFAULT_AVATAR_PERSONA_IDS[gender];
}

export interface AvatarRuntimeCapabilities {
  isBackendConfigured: boolean;
  sessionApiUrl: string;
  supportsWebRTC: boolean;
  recommendedProvider: string;
  summary: string;
}

/**
 * Transparently reports whether a real backend streaming avatar session service
 * (HeyGen LiveAvatar / Tavus CVI WebRTC broker) is configured.
 *
 * Security Invariant: NEVER reads or embeds permanent provider API keys in frontend code.
 */
export function getRealTimeAvatarCapabilities(overrideApiUrl?: string): AvatarRuntimeCapabilities {
  const sessionApiUrl = resolveAvatarSessionApiUrl(overrideApiUrl);
  const supportsWebRTC = typeof RTCPeerConnection !== 'undefined';

  if (sessionApiUrl) {
    return {
      isBackendConfigured: true,
      sessionApiUrl,
      supportsWebRTC,
      recommendedProvider: 'HeyGen LiveAvatar / Tavus CVI (Backend Short-Lived Token WebRTC)',
      summary: supportsWebRTC
        ? `Live streaming avatar backend configured (${sessionApiUrl}).`
        : `Streaming avatar backend configured (${sessionApiUrl}), but WebRTC is unavailable in this browser.`,
    };
  }

  return {
    isBackendConfigured: false,
    sessionApiUrl,
    supportsWebRTC,
    recommendedProvider: 'HeyGen LiveAvatar / Tavus CVI (Requires Backend Token Broker)',
    summary:
      'No backend streaming avatar endpoint (`VITE_AVATAR_SESSION_API_URL`) is configured. Running clearly labelled Demo Fallback.',
  };
}

/**
 * Honest Demo Fallback Avatar Service.
 *
 * Strict Honesty Rules:
 * - NEVER fabricates `CONNECTED` or `isLiveVideoConnected: true`.
 * - Clearly declares `provider: 'demo_fallback'` and `lipSyncSource: 'demo_audio_cadence'`.
 * - Tracks conversational expression states cleanly for UI synchronization while browser TTS runs.
 */
export class DemoFallbackAvatarService implements IRealTimeAvatarService {
  readonly provider: AvatarProviderKind = 'demo_fallback';
  readonly isLiveVideoProvider = false;

  private connectionState: AvatarConnectionState = 'DISCONNECTED';
  private lifecycleState: AvatarSessionLifecycleState = 'INITIALIZING';
  private expressionState: AvatarExpressionState = 'idle';
  private activeExpression: InterviewerExpressionId = 'LISTENING';
  private activeEmotion: InterviewerEmotionId = 'neutral';
  private errorMessage: string | null = null;
  private configurationNotice: string = UNCONFIGURED_AVATAR_NOTICE;
  private listeners = new Set<(snapshot: RealTimeAvatarSnapshot) => void>();

  constructor(reason?: string) {
    if (reason) {
      this.errorMessage = reason;
    }
  }

  async initializeSession(_config: RealTimeAvatarSessionConfig): Promise<void> {
    this.connectionState = 'DISCONNECTED';
    this.lifecycleState = 'CANDIDATE_LISTENING';
    this.expressionState = 'idle';
    this.activeExpression = 'GREETING';
    this.activeEmotion = 'warm';
    this.emit();
  }

  async connect(): Promise<MediaStream | null> {
    // NEVER fabricate CONNECTED when no real video provider is active!
    this.connectionState = 'DISCONNECTED';
    this.emit();
    return null;
  }

  async speak(
    _text: string,
    options?: {
      turnId?: string;
      voiceGender?: InterviewAvatarGender;
      expressionDirective?: StructuredAIExpressionDirective;
    }
  ): Promise<void> {
    this.expressionState = 'speaking';
    this.lifecycleState = 'INTERVIEWER_SPEAKING';
    if (options?.expressionDirective) {
      this.activeExpression = options.expressionDirective.expression;
      this.activeEmotion = options.expressionDirective.emotion;
    }
    this.emit();
  }

  async interrupt(): Promise<void> {
    this.expressionState = 'listening';
    this.lifecycleState = 'CANDIDATE_LISTENING';
    this.activeExpression = 'LISTENING';
    this.activeEmotion = 'neutral';
    this.emit();
  }

  setExpression(expression: AvatarExpressionState): void {
    if (this.expressionState === expression) return;
    this.expressionState = expression;
    if (expression === 'listening' || expression === 'candidate_speaking') {
      this.lifecycleState = 'CANDIDATE_LISTENING';
      this.activeExpression = 'LISTENING';
      this.activeEmotion = 'neutral';
    } else if (expression === 'thinking' || expression === 'generating') {
      this.lifecycleState = 'AVATAR_THINKING';
      this.activeExpression = 'THINKING';
      this.activeEmotion = 'neutral';
    } else if (expression === 'speaking') {
      this.lifecycleState = 'INTERVIEWER_SPEAKING';
    }
    this.emit();
  }

  async applyExpressionDirective(directive: StructuredAIExpressionDirective): Promise<void> {
    this.activeExpression = directive.expression;
    this.activeEmotion = directive.emotion;
    this.emit();
  }

  getRemoteStream(): MediaStream | null {
    return null;
  }

  getSnapshot(): RealTimeAvatarSnapshot {
    const mapping = sharedFacialExpressionController.mapToProviderCapabilities(
      this.provider,
      this.activeExpression,
      this.activeEmotion
    );
    return {
      provider: this.provider,
      providerDisplayName: 'Demo Fallback (No Live Digital Human Configured)',
      isLiveVideoProvider: false,
      isLiveVideoConnected: false,
      hasActiveVideoTrack: false,
      connectionState: this.connectionState,
      lifecycleState: this.lifecycleState,
      expressionState: this.expressionState,
      activeExpression: this.activeExpression,
      activeEmotion: this.activeEmotion,
      expressionSupportLevel: mapping.supportLevel,
      expressionDescription: INTERVIEWER_EXPRESSION_CATALOG[this.activeExpression].humanBehaviorSummary,
      configurationNotice: this.configurationNotice,
      errorMessage: this.errorMessage,
      statusLabel: getAvatarConnectionStateLabel(this.connectionState, false),
      lipSyncSource: 'demo_audio_cadence',
    };
  }

  subscribe(listener: (snapshot: RealTimeAvatarSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async reconnect(): Promise<MediaStream | null> {
    return null;
  }

  async disconnect(): Promise<void> {
    this.connectionState = 'DISCONNECTED';
    this.expressionState = 'idle';
    this.emit();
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

export interface WebRTCStreamingAvatarDeps {
  fetchImpl?: typeof fetch;
  PeerConnectionCtor?: typeof RTCPeerConnection;
  connectTimeoutMs?: number;
  speakTimeoutMs?: number;
}

/**
 * Production Replaceable WebRTC Streaming Avatar Adapter (`IRealTimeAvatarService`).
 *
 * Supports backend-brokered real-time digital human providers such as:
 * - HeyGen Streaming Avatar / LiveAvatar (WebRTC + short-lived session token + `speak` / `interrupt`)
 * - Tavus Conversational Video Interface (WebRTC + `conversation.interrupt` data channel)
 * - Custom GPU avatar WebRTC microservice
 *
 * Security & Honesty Guarantees:
 * - Uses ONLY short-lived session tokens obtained from the backend session endpoint.
 * - NEVER embeds permanent HeyGen/Tavus API keys in frontend code.
 * - Transitions to `CONNECTED` ONLY after genuine WebRTC peer connection + remote video track arrival.
 * - Never fabricates `CONNECTED` when credentials, network, or WebRTC negotiation fail.
 */
export class WebRTCStreamingAvatarService implements IRealTimeAvatarService {
  private _provider: AvatarProviderKind = 'heygen_liveavatar_webrtc';
  readonly isLiveVideoProvider = true;

  private readonly deps: Required<WebRTCStreamingAvatarDeps>;
  private config: RealTimeAvatarSessionConfig | null = null;
  private bootstrap: AvatarSessionBootstrapResponse | null = null;

  private pc: RTCPeerConnection | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private remoteStream: MediaStream | null = null;

  private connectionState: AvatarConnectionState = 'DISCONNECTED';
  private expressionState: AvatarExpressionState = 'idle';
  private errorMessage: string | null = null;
  private activeSpeakAbort: AbortController | null = null;
  private pendingSpeakResolve: (() => void) | null = null;
  private reconnectAttempts = 0;

  private listeners = new Set<(snapshot: RealTimeAvatarSnapshot) => void>();

  constructor(deps: WebRTCStreamingAvatarDeps = {}) {
    this.deps = {
      fetchImpl: deps.fetchImpl ?? globalThis.fetch.bind(globalThis),
      PeerConnectionCtor: deps.PeerConnectionCtor ?? globalThis.RTCPeerConnection,
      connectTimeoutMs: deps.connectTimeoutMs ?? 12000,
      speakTimeoutMs: deps.speakTimeoutMs ?? 45000,
    };
  }

  get provider(): AvatarProviderKind {
    return this._provider;
  }

  async initializeSession(config: RealTimeAvatarSessionConfig): Promise<void> {
    this.config = config;
    this.errorMessage = null;
    this.reconnectAttempts = 0;
    this.transitionTo('INITIALIZING');

    const apiUrl = resolveAvatarSessionApiUrl(config.sessionApiUrl);
    if (!apiUrl) {
      this.errorMessage = 'No streaming avatar backend session endpoint configured.';
      this.transitionTo('FAILED');
      throw new Error(this.errorMessage);
    }

    if (typeof this.deps.PeerConnectionCtor !== 'function') {
      this.errorMessage = 'WebRTC RTCPeerConnection is unavailable in this browser.';
      this.transitionTo('FAILED');
      throw new Error(this.errorMessage);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.deps.connectTimeoutMs);
    try {
      const res = await this.deps.fetchImpl(`${apiUrl}/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          interviewSessionId: config.interviewSessionId,
          avatarGender: config.avatarGender,
          personaName: config.personaName,
          personaAvatarId: config.personaAvatarId,
          language: config.language ?? 'en-US',
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`Avatar session broker returned HTTP ${res.status}`);
      }

      const data = (await res.json()) as Partial<AvatarSessionBootstrapResponse>;
      if (!data.sessionId || !data.sessionToken) {
        throw new Error('Avatar session broker returned incomplete short-lived session credentials.');
      }

      this._provider = data.provider ?? 'heygen_liveavatar_webrtc';
      this.bootstrap = {
        provider: this._provider,
        sessionId: data.sessionId,
        sessionToken: data.sessionToken,
        avatarId: data.avatarId ?? config.personaAvatarId,
        sdpOffer: data.sdpOffer,
        iceServers: data.iceServers ?? [{ urls: 'stun:stun.l.google.com:19302' }],
        controlEndpointUrl: data.controlEndpointUrl ?? apiUrl,
        websocketUrl: data.websocketUrl,
        expiresAt: data.expiresAt,
      };
    } catch (err) {
      this.errorMessage =
        err instanceof Error ? err.message : 'Unable to initialize streaming avatar session.';
      this.transitionTo('FAILED');
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async connect(): Promise<MediaStream | null> {
    if (!this.bootstrap || !this.config) {
      this.errorMessage = 'Avatar session must be initialized before connecting.';
      this.transitionTo('FAILED');
      return null;
    }

    this.transitionTo('CONNECTING');
    this.cleanupPeerConnection();

    try {
      const pc = new this.deps.PeerConnectionCtor({
        iceServers: this.bootstrap.iceServers ?? [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      this.pc = pc;

      const streamReadyPromise = new Promise<MediaStream>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Timed out waiting for live avatar video track over WebRTC.'));
        }, this.deps.connectTimeoutMs);

        pc.ontrack = (event) => {
          const incoming = event.streams?.[0] ?? null;
          if (incoming) {
            this.remoteStream = incoming;
            const hasVideo =
              typeof incoming.getVideoTracks === 'function'
                ? incoming.getVideoTracks().length > 0
                : true;
            if (hasVideo) {
              clearTimeout(timeout);
              resolve(incoming);
            }
          }
        };

        pc.onconnectionstatechange = () => {
          const state = pc.connectionState;
          if (state === 'disconnected') {
            this.transitionTo('RECONNECTING');
          } else if (state === 'failed') {
            clearTimeout(timeout);
            this.errorMessage = 'Avatar WebRTC media connection failed.';
            this.transitionTo('FAILED');
            reject(new Error(this.errorMessage));
          } else if (state === 'closed') {
            this.transitionTo('DISCONNECTED');
          }
        };
      });

      // Listen for provider data channel events (HeyGen / Tavus start/stop talking)
      pc.ondatachannel = (evt) => {
        this.bindDataChannel(evt.channel);
      };
      if (typeof pc.createDataChannel === 'function') {
        try {
          const dc = pc.createDataChannel('avatar-control');
          this.bindDataChannel(dc);
        } catch {
          // Optional data channel
        }
      }

      const controlBase = (
        this.bootstrap.controlEndpointUrl ?? resolveAvatarSessionApiUrl(this.config.sessionApiUrl)
      ).replace(/\/+$/, '');

      if (this.bootstrap.sdpOffer) {
        // Provider-initiated SDP offer (e.g., HeyGen Streaming v2)
        await pc.setRemoteDescription({ type: 'offer', sdp: this.bootstrap.sdpOffer });
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        const sdpRes = await this.deps.fetchImpl(`${controlBase}/sdp`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.bootstrap.sessionToken}`,
          },
          body: JSON.stringify({
            sessionId: this.bootstrap.sessionId,
            sdp: answer,
          }),
        });
        if (!sdpRes.ok) {
          throw new Error(`Avatar WebRTC SDP handshake rejected (HTTP ${sdpRes.status})`);
        }
      } else {
        // Client-initiated SDP offer
        if (typeof pc.addTransceiver === 'function') {
          pc.addTransceiver('video', { direction: 'recvonly' });
          pc.addTransceiver('audio', { direction: 'recvonly' });
        }
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        const sdpRes = await this.deps.fetchImpl(`${controlBase}/sdp`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.bootstrap.sessionToken}`,
          },
          body: JSON.stringify({
            sessionId: this.bootstrap.sessionId,
            sdp: offer,
          }),
        });
        if (!sdpRes.ok) {
          throw new Error(`Avatar WebRTC SDP exchange rejected (HTTP ${sdpRes.status})`);
        }
        const answerPayload = (await sdpRes.json()) as { sdp?: RTCSessionDescriptionInit };
        if (answerPayload.sdp) {
          await pc.setRemoteDescription(answerPayload.sdp);
        }
      }

      const stream = await streamReadyPromise;
      this.reconnectAttempts = 0;
      this.errorMessage = null;
      this.transitionTo('CONNECTED');
      return stream;
    } catch (err) {
      this.cleanupPeerConnection();
      this.errorMessage =
        err instanceof Error ? err.message : 'Unable to establish real-time avatar video stream.';
      this.transitionTo('FAILED');
      return null;
    }
  }

  async speak(
    text: string,
    options?: { turnId?: string; voiceGender?: InterviewAvatarGender }
  ): Promise<void> {
    const clean = text.trim();
    if (!clean) return;
    if (!this.bootstrap || !isAvatarLiveConnectedState(this.connectionState)) {
      throw new Error('Live avatar stream is not connected.');
    }

    // Prevent overlapping speech & video playback
    if (this.activeSpeakAbort) {
      await this.interrupt();
    }

    const abortController = new AbortController();
    this.activeSpeakAbort = abortController;
    this.expressionState = 'speaking';
    this.transitionTo('SPEAKING');

    const controlBase = (
      this.bootstrap.controlEndpointUrl ?? resolveAvatarSessionApiUrl(this.config?.sessionApiUrl)
    ).replace(/\/+$/, '');

    try {
      const res = await this.deps.fetchImpl(`${controlBase}/speak`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.bootstrap.sessionToken}`,
        },
        body: JSON.stringify({
          sessionId: this.bootstrap.sessionId,
          text: clean,
          taskType: 'repeat',
          turnId: options?.turnId,
          voiceGender: options?.voiceGender ?? this.config?.avatarGender,
        }),
        signal: abortController.signal,
      });

      if (!res.ok) {
        throw new Error(`Avatar speech request failed (HTTP ${res.status})`);
      }

      const payload = (await res.json().catch(() => ({}))) as {
        durationMs?: number;
        asyncCompletionEvent?: boolean;
      };

      // If provider streams async completion via data channel (`avatar_stop_talking`),
      // wait cleanly until event or bounded timeout; otherwise wait returned durationMs if present.
      if (payload.asyncCompletionEvent) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            this.pendingSpeakResolve = null;
            resolve();
          }, Math.min(this.deps.speakTimeoutMs, payload.durationMs ?? 15000));

          this.pendingSpeakResolve = () => {
            clearTimeout(timer);
            this.pendingSpeakResolve = null;
            resolve();
          };
          abortController.signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              this.pendingSpeakResolve = null;
              resolve();
            },
            { once: true }
          );
        });
      } else if (typeof payload.durationMs === 'number' && payload.durationMs > 0) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, Math.min(this.deps.speakTimeoutMs, payload.durationMs!));
          abortController.signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true }
          );
        });
      }
    } finally {
      if (this.activeSpeakAbort === abortController) {
        this.activeSpeakAbort = null;
      }
      if (this.connectionState === 'SPEAKING') {
        this.expressionState = 'listening';
        this.transitionTo('LISTENING');
      }
    }
  }

  async interrupt(): Promise<void> {
    if (this.activeSpeakAbort) {
      this.activeSpeakAbort.abort();
      this.activeSpeakAbort = null;
    }
    if (this.pendingSpeakResolve) {
      this.pendingSpeakResolve();
      this.pendingSpeakResolve = null;
    }

    // Immediate low-latency data channel interrupt (HeyGen / Tavus CVI compatible)
    if (this.dataChannel && this.dataChannel.readyState === 'open' && this.bootstrap) {
      try {
        this.dataChannel.send(
          JSON.stringify({
            message_type: 'conversation',
            event_type: 'conversation.interrupt',
            action: 'streaming.interrupt',
            session_id: this.bootstrap.sessionId,
          })
        );
      } catch {
        // ignore data channel send failure
      }
    }

    if (this.bootstrap) {
      const controlBase = (
        this.bootstrap.controlEndpointUrl ?? resolveAvatarSessionApiUrl(this.config?.sessionApiUrl)
      ).replace(/\/+$/, '');
      try {
        await this.deps.fetchImpl(`${controlBase}/interrupt`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.bootstrap.sessionToken}`,
          },
          body: JSON.stringify({ sessionId: this.bootstrap.sessionId }),
        });
      } catch {
        // Keep interruption resilient even on transient network blip
      }
    }

    this.expressionState = 'listening';
    if (isAvatarLiveConnectedState(this.connectionState)) {
      this.transitionTo('LISTENING');
    } else {
      this.emit();
    }
  }

  setExpression(expression: AvatarExpressionState): void {
    this.expressionState = expression;

    if (isAvatarLiveConnectedState(this.connectionState)) {
      if (expression === 'speaking') {
        this.transitionTo('SPEAKING');
      } else if (expression === 'thinking' || expression === 'generating') {
        this.transitionTo('THINKING');
      } else if (expression === 'listening' || expression === 'candidate_speaking') {
        this.transitionTo('LISTENING');
      } else {
        this.transitionTo('CONNECTED');
      }
    } else {
      this.emit();
    }

    if (this.dataChannel && this.dataChannel.readyState === 'open' && this.bootstrap) {
      try {
        this.dataChannel.send(
          JSON.stringify({
            type: 'avatar.expression',
            sessionId: this.bootstrap.sessionId,
            expression,
          })
        );
      } catch {
        // ignore
      }
    }
  }

  getRemoteStream(): MediaStream | null {
    return this.remoteStream;
  }

  getSnapshot(): RealTimeAvatarSnapshot {
    const hasVideo = Boolean(
      this.remoteStream &&
        (typeof this.remoteStream.getVideoTracks !== 'function' ||
          this.remoteStream.getVideoTracks().some((t) => t.readyState !== 'ended'))
    );
    const liveConnected = isAvatarLiveConnectedState(this.connectionState) && hasVideo;

    return {
      provider: this._provider,
      isLiveVideoProvider: true,
      isLiveVideoConnected: liveConnected,
      hasActiveVideoTrack: hasVideo,
      connectionState: this.connectionState,
      expressionState: this.expressionState,
      errorMessage: this.errorMessage,
      statusLabel: getAvatarConnectionStateLabel(this.connectionState, true),
      lipSyncSource: liveConnected ? 'webrtc_provider_stream' : 'demo_audio_cadence',
    };
  }

  subscribe(listener: (snapshot: RealTimeAvatarSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async reconnect(): Promise<MediaStream | null> {
    if (!this.config || this.reconnectAttempts >= 3) {
      this.errorMessage = 'Avatar stream could not reconnect after multiple attempts.';
      this.transitionTo('FAILED');
      return null;
    }
    this.reconnectAttempts += 1;
    this.transitionTo('RECONNECTING');
    try {
      await this.initializeSession(this.config);
      return await this.connect();
    } catch {
      this.transitionTo('FAILED');
      return null;
    }
  }

  async disconnect(): Promise<void> {
    if (this.activeSpeakAbort) {
      this.activeSpeakAbort.abort();
      this.activeSpeakAbort = null;
    }
    if (this.pendingSpeakResolve) {
      this.pendingSpeakResolve();
      this.pendingSpeakResolve = null;
    }

    const activeBootstrap = this.bootstrap;
    const activeConfig = this.config;
    this.bootstrap = null;

    if (activeBootstrap) {
      const controlBase = (
        activeBootstrap.controlEndpointUrl ??
        resolveAvatarSessionApiUrl(activeConfig?.sessionApiUrl)
      ).replace(/\/+$/, '');
      if (controlBase) {
        try {
          await this.deps.fetchImpl(`${controlBase}/stop`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${activeBootstrap.sessionToken}`,
            },
            body: JSON.stringify({ sessionId: activeBootstrap.sessionId }),
          });
        } catch {
          // Best-effort remote teardown
        }
      }
    }

    this.cleanupPeerConnection();
    this.expressionState = 'idle';
    this.transitionTo('DISCONNECTED');
  }

  private bindDataChannel(channel: RTCDataChannel): void {
    this.dataChannel = channel;
    channel.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as { event_type?: string; type?: string };
        const kind = msg.event_type ?? msg.type ?? '';
        if (kind === 'avatar_start_talking' || kind === 'conversation.started_speaking') {
          this.expressionState = 'speaking';
          this.transitionTo('SPEAKING');
        } else if (kind === 'avatar_stop_talking' || kind === 'conversation.stopped_speaking') {
          this.expressionState = 'listening';
          this.transitionTo('LISTENING');
          this.pendingSpeakResolve?.();
        }
      } catch {
        // Ignore non-JSON channel messages
      }
    };
  }

  private cleanupPeerConnection(): void {
    if (this.dataChannel) {
      try {
        this.dataChannel.close();
      } catch {
        // ignore
      }
      this.dataChannel = null;
    }
    if (this.remoteStream) {
      if (typeof this.remoteStream.getTracks === 'function') {
        for (const track of this.remoteStream.getTracks()) {
          try {
            track.stop();
          } catch {
            // ignore
          }
        }
      }
      this.remoteStream = null;
    }
    if (this.pc) {
      this.pc.ontrack = null;
      this.pc.ondatachannel = null;
      this.pc.onconnectionstatechange = null;
      try {
        this.pc.close();
      } catch {
        // ignore
      }
      this.pc = null;
    }
  }

  private transitionTo(next: AvatarConnectionState): void {
    if (
      this.connectionState === next ||
      canTransitionAvatarConnectionState(this.connectionState, next)
    ) {
      this.connectionState = next;
    } else if (next === 'DISCONNECTED' || next === 'FAILED') {
      // Safety hatch: disconnection/failure always allowed
      this.connectionState = next;
    }
    this.emit();
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(snap);
      } catch {
        // ignore
      }
    }
  }
}

export interface TavusCVIAvatarServiceDeps {
  apiBaseUrl?: string;
  authTokenProvider?: () => string | null;
  fetchImpl?: typeof fetch;
  dailyFactory?: DailyCallFactory;
  connectTimeoutMs?: number;
}

/**
 * Production Tavus Conversational Video Interface (CVI — Phoenix-3) Service.
 *
 * Connects ONLY to our authenticated backend endpoints:
 * - POST   /api/interviews/:interviewId/avatar/session
 * - GET    /api/interviews/:interviewId/avatar/session/:sessionId
 * - DELETE /api/interviews/:interviewId/avatar/session/:sessionId
 *
 * Receives a short-lived Daily WebRTC `conversationUrl` and joins via the official
 * `@daily-co/daily-js` SDK (`TavusDailyAvatarAdapter`). Never holds permanent Tavus secrets.
 */
export class TavusCVIAvatarService implements IRealTimeAvatarService {
  readonly provider: AvatarProviderKind = 'tavus_cvi_webrtc';
  readonly isLiveVideoProvider = true;

  private readonly apiBaseUrl: string;
  private readonly authTokenProvider: () => string | null;
  private readonly fetchImpl: typeof fetch;
  private readonly adapter: TavusDailyAvatarAdapter;

  private config: RealTimeAvatarSessionConfig | null = null;
  private grant: AvatarSessionGrant | null = null;
  private unsubAdapter: (() => void) | null = null;

  private connectionState: AvatarConnectionState = 'DISCONNECTED';
  private lifecycleState: AvatarSessionLifecycleState = 'INITIALIZING';
  private expressionState: AvatarExpressionState = 'idle';
  private activeExpression: InterviewerExpressionId = 'LISTENING';
  private activeEmotion: InterviewerEmotionId = 'neutral';
  private errorMessage: string | null = null;
  private configurationNotice: string | null = null;
  private reconnectAttempts = 0;

  private listeners = new Set<(snapshot: RealTimeAvatarSnapshot) => void>();

  constructor(deps: TavusCVIAvatarServiceDeps = {}) {
    const resolved = deps.apiBaseUrl ?? resolveAvatarBackendApiBase();
    this.apiBaseUrl = resolved === '/' ? '/' : resolved.replace(/\/+$/, '');
    this.authTokenProvider = deps.authTokenProvider ?? (() => this.readStoredAuthToken());
    this.fetchImpl = deps.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.adapter = new TavusDailyAvatarAdapter({
      dailyFactory: deps.dailyFactory,
      connectTimeoutMs: deps.connectTimeoutMs,
    });
  }

  private buildApiUrl(path: string): string {
    return this.apiBaseUrl === '/' ? path : `${this.apiBaseUrl}${path}`;
  }

  async initializeSession(config: RealTimeAvatarSessionConfig): Promise<void> {
    this.config = config;
    this.errorMessage = null;
    this.configurationNotice = null;
    this.reconnectAttempts = 0;
    this.lifecycleState = 'INITIALIZING';
    this.transitionTo('INITIALIZING');

    const base = this.apiBaseUrl;
    if (!base) {
      this.configurationNotice = UNCONFIGURED_AVATAR_NOTICE;
      this.errorMessage = 'Avatar backend API URL is not configured.';
      this.lifecycleState = 'ERROR';
      this.transitionTo('FAILED');
      throw new Error(this.errorMessage);
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const authToken = this.authTokenProvider();
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    const res = await this.fetchImpl(
      this.buildApiUrl(`/api/interviews/${encodeURIComponent(config.interviewSessionId)}/avatar/session`),
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          avatarGender: config.avatarGender,
          personaName: config.personaName,
          personaAvatarId: config.personaAvatarId,
          language: config.language ?? 'en-US',
        }),
      }
    );

    if (!res.ok) {
      const payload = (await res.json().catch(() => ({}))) as {
        code?: string;
        message?: string;
        error?: { code?: string; message?: string };
      };
      const errCode = payload.error?.code ?? payload.code;
      const errMsg = payload.error?.message ?? payload.message;
      if (res.status === 503 || errCode === 'AVATAR_PROVIDER_NOT_CONFIGURED') {
        this.configurationNotice = errMsg ?? UNCONFIGURED_AVATAR_NOTICE;
      }
      this.errorMessage = errMsg ?? `Avatar backend rejected session (HTTP ${res.status}).`;
      this.lifecycleState = 'ERROR';
      this.transitionTo('FAILED');
      throw new Error(this.errorMessage);
    }

    const rawJson = (await res.json()) as { data?: Partial<AvatarSessionGrant> } & Partial<AvatarSessionGrant>;
    const data: Partial<AvatarSessionGrant> = rawJson.data ?? rawJson;
    if (!data.sessionId || !data.providerConversationId || !data.conversationUrl) {
      this.errorMessage = 'Backend avatar session grant is missing Daily conversation credentials.';
      this.lifecycleState = 'ERROR';
      this.transitionTo('FAILED');
      throw new Error(this.errorMessage);
    }

    this.grant = {
      provider: 'tavus_cvi_webrtc',
      interviewId: data.interviewId ?? config.interviewSessionId,
      sessionId: data.sessionId,
      providerConversationId: data.providerConversationId,
      conversationUrl: data.conversationUrl,
      avatarId: data.avatarId ?? config.personaAvatarId,
      personaId: data.personaId,
      expiresAt: data.expiresAt,
      supportedExpressions: data.supportedExpressions,
    };
  }

  async connect(): Promise<MediaStream | null> {
    if (!this.grant) {
      this.errorMessage = 'Tavus CVI session must be initialized before connecting.';
      this.lifecycleState = 'ERROR';
      this.transitionTo('FAILED');
      return null;
    }

    this.lifecycleState = 'CONNECTING_AVATAR';
    this.transitionTo('CONNECTING');

    if (this.unsubAdapter) {
      this.unsubAdapter();
      this.unsubAdapter = null;
    }
    this.unsubAdapter = this.adapter.subscribeEvents((evt) => {
      if (evt.type === 'speaking_started') {
        this.expressionState = 'speaking';
        this.lifecycleState = 'INTERVIEWER_SPEAKING';
        this.transitionTo('SPEAKING');
      } else if (evt.type === 'speaking_stopped') {
        this.expressionState = 'listening';
        this.activeExpression = 'LISTENING';
        this.activeEmotion = 'neutral';
        this.lifecycleState = 'CANDIDATE_LISTENING';
        this.transitionTo('LISTENING');
      } else if (evt.type === 'reconnecting') {
        this.lifecycleState = 'RECOVERING_CONNECTION';
        this.transitionTo('RECONNECTING');
      } else if (evt.type === 'disconnected') {
        this.lifecycleState = 'INTERVIEW_ENDED';
        this.transitionTo('DISCONNECTED');
      } else if (evt.type === 'error') {
        this.errorMessage = evt.detail ?? 'Tavus WebRTC connection error';
        this.lifecycleState = 'ERROR';
        this.transitionTo('FAILED');
      }
    });

    try {
      const { videoStream } = await this.adapter.connect(this.grant);
      this.reconnectAttempts = 0;
      this.errorMessage = null;
      this.lifecycleState = 'AVATAR_READY';
      this.transitionTo('CONNECTED');
      return videoStream;
    } catch (err) {
      this.errorMessage =
        err instanceof Error ? err.message : 'Could not establish Tavus Phoenix-3 live video stream.';
      this.lifecycleState = 'ERROR';
      this.transitionTo('FAILED');
      return null;
    }
  }

  async speak(
    text: string,
    options?: {
      turnId?: string;
      voiceGender?: InterviewAvatarGender;
      expressionDirective?: StructuredAIExpressionDirective;
    }
  ): Promise<void> {
    if (!this.grant || !isAvatarLiveConnectedState(this.connectionState)) {
      throw new Error('Tavus live avatar video stream is not connected.');
    }

    const expr = options?.expressionDirective?.expression ?? this.activeExpression;
    const emo = options?.expressionDirective?.emotion ?? this.activeEmotion;
    const mapping = this.adapter.mapExpression(expr, emo);
    this.activeExpression = expr;
    this.activeEmotion = emo;
    this.expressionState = 'speaking';
    this.lifecycleState = 'INTERVIEWER_SPEAKING';
    this.transitionTo('SPEAKING');

    try {
      await this.adapter.speak(text, {
        turnId: options?.turnId,
        expressionMapping: mapping,
      });
    } finally {
      if (this.connectionState === 'SPEAKING') {
        this.expressionState = 'listening';
        this.activeExpression = 'LISTENING';
        this.activeEmotion = 'neutral';
        this.lifecycleState = 'CANDIDATE_LISTENING';
        this.transitionTo('LISTENING');
      }
    }
  }

  async interrupt(): Promise<void> {
    await this.adapter.interrupt();
    this.expressionState = 'listening';
    this.activeExpression = 'LISTENING';
    this.activeEmotion = 'neutral';
    this.lifecycleState = 'CANDIDATE_LISTENING';
    if (isAvatarLiveConnectedState(this.connectionState)) {
      this.transitionTo('LISTENING');
    } else {
      this.emit();
    }
  }

  setExpression(expression: AvatarExpressionState): void {
    this.expressionState = expression;
    if (expression === 'listening' || expression === 'candidate_speaking') {
      this.activeExpression = 'LISTENING';
      this.activeEmotion = 'neutral';
      this.lifecycleState = 'CANDIDATE_LISTENING';
      if (isAvatarLiveConnectedState(this.connectionState)) {
        void this.adapter.enterListeningMode();
        this.transitionTo('LISTENING');
      }
    } else if (expression === 'thinking' || expression === 'generating') {
      this.activeExpression = 'THINKING';
      this.activeEmotion = 'neutral';
      this.lifecycleState = 'AVATAR_THINKING';
      if (isAvatarLiveConnectedState(this.connectionState)) {
        this.transitionTo('THINKING');
      }
    } else {
      this.emit();
    }
  }

  async applyExpressionDirective(directive: StructuredAIExpressionDirective): Promise<void> {
    this.activeExpression = directive.expression;
    this.activeEmotion = directive.emotion;
    const mapping = this.adapter.mapExpression(directive.expression, directive.emotion);
    await this.adapter.applyExpression(mapping);
    this.emit();
  }

  attachMediaElements(videoEl: HTMLVideoElement | null, audioEl?: HTMLAudioElement | null): void {
    this.adapter.attachMediaElements(videoEl, audioEl);
  }

  getRemoteStream(): MediaStream | null {
    return this.adapter.getRemoteVideoStream();
  }

  getSnapshot(): RealTimeAvatarSnapshot {
    const stream = this.adapter.getRemoteVideoStream();
    const hasVideo = Boolean(
      stream &&
        (typeof stream.getVideoTracks !== 'function' ||
          stream.getVideoTracks().some((t) => t.readyState !== 'ended'))
    );
    const liveConnected = isAvatarLiveConnectedState(this.connectionState) && hasVideo;
    const mapping = this.adapter.mapExpression(this.activeExpression, this.activeEmotion);

    return {
      provider: this.provider,
      providerDisplayName: this.adapter.displayName,
      isLiveVideoProvider: true,
      isLiveVideoConnected: liveConnected,
      hasActiveVideoTrack: hasVideo,
      connectionState: this.connectionState,
      lifecycleState: this.lifecycleState,
      expressionState: this.expressionState,
      activeExpression: this.activeExpression,
      activeEmotion: this.activeEmotion,
      expressionSupportLevel: mapping.supportLevel,
      expressionDescription: mapping.description,
      configurationNotice: this.configurationNotice,
      errorMessage: this.errorMessage,
      statusLabel: getAvatarConnectionStateLabel(this.connectionState, true),
      lipSyncSource: liveConnected ? 'webrtc_provider_stream' : 'demo_audio_cadence',
    };
  }

  subscribe(listener: (snapshot: RealTimeAvatarSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async reconnect(): Promise<MediaStream | null> {
    if (!this.config || this.reconnectAttempts >= 3) {
      this.errorMessage = 'Could not reconnect Tavus live avatar after 3 attempts.';
      this.lifecycleState = 'ERROR';
      this.transitionTo('FAILED');
      return null;
    }
    this.reconnectAttempts += 1;
    this.lifecycleState = 'RECOVERING_CONNECTION';
    this.transitionTo('RECONNECTING');
    try {
      await this.initializeSession(this.config);
      return await this.connect();
    } catch {
      this.lifecycleState = 'ERROR';
      this.transitionTo('FAILED');
      return null;
    }
  }

  async disconnect(): Promise<void> {
    if (this.unsubAdapter) {
      this.unsubAdapter();
      this.unsubAdapter = null;
    }

    const activeGrant = this.grant;
    this.grant = null;

    await this.adapter.disconnect();

    if (activeGrant && this.apiBaseUrl) {
      const headers: Record<string, string> = {};
      const token = this.authTokenProvider();
      if (token) headers.Authorization = `Bearer ${token}`;
      try {
        await this.fetchImpl(
          this.buildApiUrl(
            `/api/interviews/${encodeURIComponent(activeGrant.interviewId)}/avatar/session/${encodeURIComponent(activeGrant.sessionId)}`
          ),
          { method: 'DELETE', headers }
        );
      } catch {
        // Best-effort remote Tavus conversation termination
      }
    }

    this.expressionState = 'idle';
    this.lifecycleState = 'INTERVIEW_ENDED';
    this.transitionTo('DISCONNECTED');
  }

  private readStoredAuthToken(): string | null {
    const jwt = apiClient.getAccessToken();
    if (jwt) return jwt;
    if (typeof window === 'undefined') return null;
    try {
      const raw =
        window.sessionStorage.getItem('interviewpilot_v2_session_auth') ??
        window.localStorage.getItem('interviewpilot_v2_auth_session') ??
        window.localStorage.getItem('interviewpilot_auth_session_v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        token?: string;
        accessToken?: string;
        sessionId?: string;
        userId?: string;
        user?: { id?: string };
      };
      if (parsed.accessToken) return parsed.accessToken;
      if (parsed.token) return parsed.token;
      if (parsed.sessionId && (parsed.userId ?? parsed.user?.id)) {
        return `ip_sess:${parsed.userId ?? parsed.user?.id}:${parsed.sessionId}`;
      }
      return null;
    } catch {
      return null;
    }
  }

  private transitionTo(next: AvatarConnectionState): void {
    if (
      this.connectionState === next ||
      canTransitionAvatarConnectionState(this.connectionState, next)
    ) {
      this.connectionState = next;
    } else if (next === 'DISCONNECTED' || next === 'FAILED') {
      this.connectionState = next;
    }
    this.emit();
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(snap);
      } catch {
        // ignore
      }
    }
  }
}

export function createRealTimeAvatarService(
  options: {
    apiBaseUrl?: string;
    sessionApiUrl?: string;
    deps?: WebRTCStreamingAvatarDeps;
    tavusDeps?: TavusCVIAvatarServiceDeps;
  } = {}
): IRealTimeAvatarService {
  const tavusBase = resolveAvatarBackendApiBase(options.apiBaseUrl);
  if (tavusBase) {
    return new TavusCVIAvatarService({
      ...options.tavusDeps,
      apiBaseUrl: tavusBase,
    });
  }

  const caps = getRealTimeAvatarCapabilities(options.sessionApiUrl);
  if (caps.isBackendConfigured && (caps.supportsWebRTC || options.deps?.PeerConnectionCtor)) {
    return new WebRTCStreamingAvatarService(options.deps);
  }
  return new DemoFallbackAvatarService();
}
