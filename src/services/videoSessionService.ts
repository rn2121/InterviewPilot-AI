import type {
  IceServerConfig,
  IVideoSessionService,
  VideoSessionMode,
  VideoSessionSnapshot,
  WebRTCSignalingConfig,
} from '@/services/interviewPlatformContracts';

/**
 * Default WebRTC STUN/TURN Configuration Builder for Future Human-to-Human Calls.
 *
 * Production Backend Notes:
 * - Real remote human video calls require a WebSocket signaling server (`VITE_WEBRTC_SIGNALING_URL`)
 *   to exchange SDP offers/answers and ICE candidates, plus TURN credentials (`VITE_TURN_URL`).
 * - The frontend NEVER pretends that a remote peer-to-peer WebRTC call is connected unless
 *   signaling + RTCPeerConnection actually completes.
 */
export function buildDefaultWebRTCConfig(): WebRTCSignalingConfig {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const signalingEndpoint = (env.VITE_WEBRTC_SIGNALING_URL ?? '').trim() || undefined;
  const turnUrl = (env.VITE_TURN_URL ?? '').trim();

  const iceServers: IceServerConfig[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];

  if (turnUrl) {
    iceServers.push({
      urls: turnUrl,
      username: (env.VITE_TURN_USERNAME ?? '').trim() || undefined,
      credential: (env.VITE_TURN_CREDENTIAL ?? '').trim() || undefined,
    });
  }

  return {
    signalingEndpoint,
    iceServers,
  };
}

/**
 * Local AI Interview Room Session Service implementing `IVideoSessionService`.
 *
 * Manages local camera/microphone attachment state honestly without fabricating
 * remote WebRTC peer connectivity. Swap this implementation with a real WebRTC
 * or LiveKit/HeyGen adapter when backend signaling & AI video streaming exist.
 */
export class LocalAIInterviewVideoSessionService implements IVideoSessionService {
  readonly mode: VideoSessionMode = 'local_ai_simulation';
  private localStream: MediaStream | null = null;
  private snapshot: VideoSessionSnapshot = {
    sessionId: '',
    mode: 'local_ai_simulation',
    connected: false,
    isRemotePeerConnected: false,
    quality: 'offline',
    localVideoActive: false,
    localAudioActive: false,
    statusLabel: 'Not Connected',
  };

  async connect(params: {
    sessionId: string;
    candidateId: string;
    localStream: MediaStream | null;
    webrtcConfig?: WebRTCSignalingConfig;
  }): Promise<VideoSessionSnapshot> {
    this.localStream = params.localStream;

    const localVideoActive = Boolean(
      params.localStream?.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled)
    );
    const localAudioActive = Boolean(
      params.localStream?.getAudioTracks().some((t) => t.readyState === 'live' && t.enabled)
    );

    this.snapshot = {
      sessionId: params.sessionId,
      mode: this.mode,
      connected: true,
      isRemotePeerConnected: false, // Honest: AI simulation runs locally without remote WebRTC peer
      quality: 'local_only',
      localVideoActive,
      localAudioActive,
      statusLabel: 'Local Studio Active',
    };

    return { ...this.snapshot };
  }

  attachLocalStream(stream: MediaStream | null): void {
    this.localStream = stream;
    this.snapshot = {
      ...this.snapshot,
      localVideoActive: Boolean(
        stream?.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled)
      ),
      localAudioActive: Boolean(
        stream?.getAudioTracks().some((t) => t.readyState === 'live' && t.enabled)
      ),
    };
  }

  setTrackEnabled(kind: 'audio' | 'video', enabled: boolean): void {
    if (!this.localStream) return;
    const tracks =
      kind === 'audio' ? this.localStream.getAudioTracks() : this.localStream.getVideoTracks();
    for (const track of tracks) {
      track.enabled = enabled;
    }
    this.attachLocalStream(this.localStream);
  }

  getSnapshot(): VideoSessionSnapshot {
    return { ...this.snapshot };
  }

  async disconnect(): Promise<void> {
    this.localStream = null;
    this.snapshot = {
      sessionId: '',
      mode: this.mode,
      connected: false,
      isRemotePeerConnected: false,
      quality: 'offline',
      localVideoActive: false,
      localAudioActive: false,
      statusLabel: 'Disconnected',
    };
  }
}

export function createVideoSessionService(): IVideoSessionService {
  return new LocalAIInterviewVideoSessionService();
}
