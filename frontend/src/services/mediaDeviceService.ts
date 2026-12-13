import type {
  AudioLevelMonitorHandle,
  IMediaDeviceService,
  MediaAcquireResult,
  MediaDeviceKind,
  MediaDeviceOption,
  MediaErrorCode,
} from '@/services/interviewPlatformContracts';

/**
 * Real Browser Media Device Service implementing `IMediaDeviceService`.
 *
 * Security & UX Invariants:
 * - NEVER requests camera/microphone permissions automatically on load.
 * - Categorizes browser DOMException errors cleanly so users get helpful
 *   recovery guidance and can always proceed with camera/mic disabled.
 * - Releases hardware camera LEDs and AudioContexts cleanly on stop.
 */
function classifyMediaError(error: unknown): { code: MediaErrorCode; message: string } {
  const err = error as { name?: string; message?: string } | null;
  const name = err?.name ?? '';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return {
      code: 'permission_denied',
      message:
        'Camera or microphone permission was denied by your browser. Allow access in your browser address bar, or continue with camera/mic disabled.',
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return {
      code: 'device_not_found',
      message:
        'No matching camera or microphone device was found on this device. You can still join the interview using text mode.',
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return {
      code: 'device_in_use',
      message:
        'Your camera or microphone appears to be in use by another application (e.g., Zoom, Meet, or OBS). Close the other app or continue with the device off.',
    };
  }

  return {
    code: 'unknown',
    message:
      err?.message ||
      'Unable to access camera or microphone. You can still join and complete the interview using text input.',
  };
}

export class BrowserMediaDeviceService implements IMediaDeviceService {
  isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices) &&
      typeof navigator.mediaDevices.getUserMedia === 'function'
    );
  }

  async enumerateDevices(): Promise<MediaDeviceOption[]> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.enumerateDevices !== 'function'
    ) {
      return [];
    }

    try {
      const raw = await navigator.mediaDevices.enumerateDevices();
      const counters: Record<MediaDeviceKind, number> = {
        videoinput: 0,
        audioinput: 0,
        audiooutput: 0,
      };

      return raw
        .filter(
          (d): d is MediaDeviceInfo & { kind: MediaDeviceKind } =>
            d.kind === 'videoinput' || d.kind === 'audioinput' || d.kind === 'audiooutput'
        )
        .filter((d) => Boolean(d.deviceId))
        .map((d) => {
          counters[d.kind] += 1;
          const fallbackPrefix =
            d.kind === 'videoinput'
              ? 'Camera'
              : d.kind === 'audioinput'
                ? 'Microphone'
                : 'Speaker';
          return {
            deviceId: d.deviceId,
            kind: d.kind,
            label: d.label?.trim() || `${fallbackPrefix} ${counters[d.kind]}`,
          };
        });
    } catch {
      return [];
    }
  }

  async requestMediaStream(constraints: {
    video: boolean | MediaTrackConstraints;
    audio: boolean | MediaTrackConstraints;
  }): Promise<MediaAcquireResult> {
    if (!this.isSupported()) {
      return {
        ok: false,
        stream: null,
        errorCode: 'unsupported_browser',
        errorMessage:
          'Your browser or insecure context does not support camera/microphone capture (requires HTTPS or localhost). You can continue in text mode.',
      };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      return { ok: true, stream };
    } catch (error) {
      const classified = classifyMediaError(error);
      return {
        ok: false,
        stream: null,
        errorCode: classified.code,
        errorMessage: classified.message,
      };
    }
  }

  stopMediaStream(stream: MediaStream | null): void {
    if (!stream) return;
    try {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    } catch {
      // Ignore already-stopped track errors
    }
  }

  startAudioLevelMonitor(
    stream: MediaStream,
    onLevel: (normalizedLevel0To100: number) => void
  ): AudioLevelMonitorHandle {
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0 || typeof window === 'undefined') {
      onLevel(0);
      return { stop: () => onLevel(0) };
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioCtx) {
      onLevel(0);
      return { stop: () => onLevel(0) };
    }

    let rafId: number | null = null;
    let disposed = false;
    let ctx: AudioContext | null = null;

    try {
      ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (disposed) return;
        const activeTrack = stream.getAudioTracks().find((t) => t.readyState === 'live' && t.enabled);
        if (!activeTrack) {
          onLevel(0);
        } else {
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
          }
          const avg = sum / dataArray.length;
          // Scale human speech frequency bins cleanly into 0..100
          const normalized = Math.min(100, Math.round((avg / 95) * 100));
          onLevel(normalized);
        }
        rafId = window.requestAnimationFrame(tick);
      };

      rafId = window.requestAnimationFrame(tick);
    } catch {
      onLevel(0);
    }

    return {
      stop: () => {
        disposed = true;
        if (rafId !== null && typeof window !== 'undefined') {
          window.cancelAnimationFrame(rafId);
        }
        if (ctx && ctx.state !== 'closed') {
          void ctx.close().catch(() => {});
        }
        onLevel(0);
      },
    };
  }
}

export const browserMediaDeviceService = new BrowserMediaDeviceService();
