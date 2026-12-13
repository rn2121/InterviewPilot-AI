import type {
  AvatarExpressionState,
  IAvatarSessionManager,
  IRealTimeAvatarService,
  RealTimeAvatarSessionConfig,
  RealTimeAvatarSnapshot,
  StructuredAIExpressionDirective,
} from '@/services/interviewPlatformContracts';
import {
  createRealTimeAvatarService,
  DemoFallbackAvatarService,
  resolvePersonaAvatarId,
  type TavusCVIAvatarServiceDeps,
  type WebRTCStreamingAvatarDeps,
} from '@/services/realTimeAvatarService';

export class AvatarSessionManager implements IAvatarSessionManager {
  private service: IRealTimeAvatarService;
  private unsubscribeService: (() => void) | null = null;
  private boundVideoEl: HTMLVideoElement | null = null;
  private boundAudioEl: HTMLAudioElement | null = null;
  private lastConfig: RealTimeAvatarSessionConfig | null = null;
  private listeners = new Set<(snapshot: RealTimeAvatarSnapshot) => void>();
  private readonly customServiceFactory?: (
    config: RealTimeAvatarSessionConfig
  ) => IRealTimeAvatarService;

  constructor(options?: {
    serviceFactory?: (config: RealTimeAvatarSessionConfig) => IRealTimeAvatarService;
    webrtcDeps?: WebRTCStreamingAvatarDeps;
    tavusDeps?: TavusCVIAvatarServiceDeps;
  }) {
    this.customServiceFactory =
      options?.serviceFactory ??
      ((cfg) =>
        createRealTimeAvatarService({
          apiBaseUrl: options?.tavusDeps?.apiBaseUrl,
          sessionApiUrl: cfg.sessionApiUrl,
          deps: options?.webrtcDeps,
          tavusDeps: options?.tavusDeps,
        }));
    this.service = new DemoFallbackAvatarService();
  }

  async startSession(
    config: Omit<RealTimeAvatarSessionConfig, 'personaAvatarId'>
  ): Promise<RealTimeAvatarSnapshot> {
    await this.endSession();

    const fullConfig: RealTimeAvatarSessionConfig = {
      ...config,
      personaAvatarId: resolvePersonaAvatarId(config.avatarGender),
    };
    this.lastConfig = fullConfig;

    const nextService = this.customServiceFactory
      ? this.customServiceFactory(fullConfig)
      : createRealTimeAvatarService({ sessionApiUrl: fullConfig.sessionApiUrl });

    this.attachService(nextService);

    try {
      await this.service.initializeSession(fullConfig);
      const stream = await this.service.connect();
      this.syncVideoElementBinding(stream);
    } catch (err) {
      // Live video provider failed -> never fabricate CONNECTED; surface honest fallback!
      const msg =
        err instanceof Error
          ? err.message
          : 'Live avatar provider unavailable — continuing in audio/text demo fallback.';
      if (this.service.isLiveVideoProvider) {
        const snap = this.service.getSnapshot();
        this.emitSnapshot({
          ...snap,
          isLiveVideoConnected: false,
          hasActiveVideoTrack: false,
          errorMessage: msg,
        });
      }
    }

    return this.getSnapshot();
  }

  async speak(
    text: string,
    options?: {
      turnId?: string;
      voiceGender?: RealTimeAvatarSessionConfig['avatarGender'];
      expressionDirective?: StructuredAIExpressionDirective;
    }
  ): Promise<{ handledByLiveAvatar: boolean }> {
    const snap = this.service.getSnapshot();
    if (this.service.isLiveVideoProvider && snap.isLiveVideoConnected) {
      try {
        await this.service.speak(text, options);
        return { handledByLiveAvatar: true };
      } catch {
        // Provider speech failed mid-call -> let caller gracefully fall back to browser TTS
        return { handledByLiveAvatar: false };
      }
    }
    // Demo fallback updates expression state only; caller drives browser TTS audio
    await this.service.speak(text, options);
    return { handledByLiveAvatar: false };
  }

  async interrupt(): Promise<void> {
    await this.service.interrupt();
  }

  syncExpression(expression: AvatarExpressionState): void {
    this.service.setExpression(expression);
  }

  async applyExpressionDirective(directive: StructuredAIExpressionDirective): Promise<void> {
    if (typeof this.service.applyExpressionDirective === 'function') {
      await this.service.applyExpressionDirective(directive);
    }
  }

  attachVideoElement(element: HTMLVideoElement | null): void {
    if (this.boundVideoEl && this.boundVideoEl !== element) {
      this.boundVideoEl.srcObject = null;
    }
    this.boundVideoEl = element;
    if (typeof this.service.attachMediaElements === 'function') {
      this.service.attachMediaElements(this.boundVideoEl, this.boundAudioEl);
    } else {
      this.syncVideoElementBinding(this.service.getRemoteStream());
    }
  }

  attachAudioElement(element: HTMLAudioElement | null): void {
    if (this.boundAudioEl && this.boundAudioEl !== element) {
      this.boundAudioEl.srcObject = null;
    }
    this.boundAudioEl = element;
    if (typeof this.service.attachMediaElements === 'function') {
      this.service.attachMediaElements(this.boundVideoEl, this.boundAudioEl);
    }
  }

  getRemoteStream(): MediaStream | null {
    return this.service.getRemoteStream();
  }

  getSnapshot(): RealTimeAvatarSnapshot {
    return this.service.getSnapshot();
  }

  subscribe(listener: (snapshot: RealTimeAvatarSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async reconnect(): Promise<RealTimeAvatarSnapshot> {
    if (!this.lastConfig) {
      return this.getSnapshot();
    }
    const stream = await this.service.reconnect();
    this.syncVideoElementBinding(stream);
    return this.getSnapshot();
  }

  async endSession(): Promise<void> {
    if (this.unsubscribeService) {
      this.unsubscribeService();
      this.unsubscribeService = null;
    }
    try {
      await this.service.disconnect();
    } catch {
      // ignore disconnect errors during teardown
    }
    this.syncVideoElementBinding(null);
    this.lastConfig = null;
  }

  private attachService(nextService: IRealTimeAvatarService): void {
    if (this.unsubscribeService) {
      this.unsubscribeService();
      this.unsubscribeService = null;
    }
    this.service = nextService;
    if (typeof nextService.attachMediaElements === 'function') {
      nextService.attachMediaElements(this.boundVideoEl, this.boundAudioEl);
    }
    this.unsubscribeService = nextService.subscribe((snapshot) => {
      if (typeof nextService.attachMediaElements !== 'function') {
        this.syncVideoElementBinding(nextService.getRemoteStream());
      }
      this.emitSnapshot(snapshot);
    });
    this.emitSnapshot(nextService.getSnapshot());
  }

  private syncVideoElementBinding(stream: MediaStream | null): void {
    const el = this.boundVideoEl;
    if (!el) return;
    if (stream) {
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      if (typeof el.play === 'function') {
        void el.play().catch(() => {
          // Modern browsers allow playback after explicit "Join Interview" click gesture
        });
      }
    } else if (el.srcObject) {
      el.srcObject = null;
    }
  }

  private emitSnapshot(snapshot: RealTimeAvatarSnapshot): void {
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // ignore subscriber errors
      }
    }
  }
}

export function createAvatarSessionManager(options?: {
  serviceFactory?: (config: RealTimeAvatarSessionConfig) => IRealTimeAvatarService;
  webrtcDeps?: WebRTCStreamingAvatarDeps;
  tavusDeps?: TavusCVIAvatarServiceDeps;
}): IAvatarSessionManager {
  return new AvatarSessionManager(options);
}
