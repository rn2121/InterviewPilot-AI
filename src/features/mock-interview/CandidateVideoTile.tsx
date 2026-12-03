import { useEffect, useRef } from 'react';
import {
  Camera,
  CameraOff,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Radio,
  VideoOff,
} from 'lucide-react';
import type { MediaDevicePermissionState } from '@/types';
import { cn } from '@/utils/cn';

export interface CandidateVideoTileProps {
  candidateName: string;
  stream: MediaStream | null;
  cameraEnabled: boolean;
  micEnabled: boolean;
  cameraPermission: MediaDevicePermissionState;
  micPermission: MediaDevicePermissionState;
  audioLevel: number; // 0..100 real Web Audio level
  connectionLabel?: string;
  isFullscreen?: boolean;
  onToggleCamera?: () => void;
  onToggleMic?: () => void;
  onToggleFullscreen?: () => void;
  showQuickControls?: boolean;
  compact?: boolean;
  className?: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Real Candidate Webcam Video Tile.
 *
 * Strictly attaches a real browser `MediaStream` via `srcObject` when the candidate
 * enables their camera. NEVER fakes a webcam feed — shows a clean initials avatar
 * and accurate camera/mic permission status whenever camera is off or unavailable.
 */
export function CandidateVideoTile({
  candidateName,
  stream,
  cameraEnabled,
  micEnabled,
  cameraPermission,
  micPermission,
  audioLevel,
  connectionLabel = 'Local Preview',
  isFullscreen = false,
  onToggleCamera,
  onToggleMic,
  onToggleFullscreen,
  showQuickControls = false,
  compact = false,
  className,
}: CandidateVideoTileProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hasLiveVideoTrack = Boolean(
    cameraEnabled &&
      stream &&
      stream.getVideoTracks().some((track) => track.readyState === 'live' && track.enabled)
  );

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;

    if (hasLiveVideoTrack && stream) {
      if (videoEl.srcObject !== stream) {
        videoEl.srcObject = stream;
      }
      void videoEl.play().catch(() => {
        // Autoplay may silently wait for gesture; muted playsInline succeeds in modern browsers
      });
    } else {
      videoEl.srcObject = null;
    }

    return () => {
      if (videoEl) {
        videoEl.srcObject = null;
      }
    };
  }, [hasLiveVideoTrack, stream]);

  const isCandidateSpeaking = micEnabled && audioLevel >= 12;
  const initials = getInitials(candidateName);

  const cameraStatusText =
    cameraPermission === 'denied'
      ? 'Camera Blocked'
      : cameraPermission === 'unavailable'
        ? 'No Camera'
        : hasLiveVideoTrack
          ? 'Camera On'
          : 'Camera Off';

  const micStatusText =
    micPermission === 'denied'
      ? 'Mic Blocked'
      : micPermission === 'unavailable'
        ? 'No Mic'
        : micEnabled
          ? 'Mic Active'
          : 'Muted';

  return (
    <div
      className={cn(
        'group relative overflow-hidden rounded-2xl border bg-[#0B1120] transition-all duration-300',
        compact ? 'aspect-[16/10]' : 'aspect-video',
        isCandidateSpeaking
          ? 'border-emerald-400/80 ring-2 ring-emerald-400/30 shadow-[0_0_24px_rgba(52,211,153,0.22)]'
          : 'border-white/10',
        className
      )}
    >
      {/* Real Mirrored Local Webcam Stream */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        aria-label={`${candidateName} webcam preview`}
        className={cn(
          'h-full w-full -scale-x-100 object-cover transition-opacity duration-300',
          hasLiveVideoTrack ? 'opacity-100' : 'pointer-events-none opacity-0'
        )}
      />

      {/* Polished Fallback Avatar when Camera is Off, Denied, or Unavailable */}
      {!hasLiveVideoTrack && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-[#141D35] via-[#0E1629] to-[#080D1A] p-4 text-center">
          <div className="relative flex items-center justify-center">
            {isCandidateSpeaking && (
              <span
                aria-hidden="true"
                className="absolute h-24 w-24 animate-ping rounded-full border border-emerald-400/40 opacity-35"
              />
            )}
            <div
              className={cn(
                'flex items-center justify-center rounded-full border-2 bg-gradient-to-br from-[#7657F6] to-[#4F8CFF] font-bold text-white shadow-glow transition-all',
                compact ? 'h-14 w-14 text-lg' : 'h-20 w-20 text-2xl',
                isCandidateSpeaking ? 'border-emerald-400 scale-105' : 'border-white/20'
              )}
            >
              {initials}
            </div>
          </div>

          <div className="mt-3 flex items-center gap-1.5 rounded-full border border-white/10 bg-slate-950/60 px-3 py-1 text-[11px] font-medium text-slate-300">
            <VideoOff className="h-3.5 w-3.5 text-slate-400" />
            <span>{cameraStatusText}</span>
          </div>
          {!compact && cameraPermission === 'prompt' && (
            <p className="mt-1.5 max-w-[240px] text-[10px] text-slate-400">
              Enable your camera anytime to show your real webcam feed.
            </p>
          )}
        </div>
      )}

      {/* Subtle Edge Scrim for Legible Overlays */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070B14]/88 via-transparent to-[#070B14]/50"
      />

      {/* TOP BAR: Connection Status + Camera Status + Fullscreen Button */}
      <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-slate-950/75 px-2.5 py-1 text-[10px] font-semibold text-slate-200 backdrop-blur-md">
            <Radio
              className={cn(
                'h-3 w-3',
                hasLiveVideoTrack || micEnabled ? 'text-emerald-400' : 'text-slate-400'
              )}
            />
            {connectionLabel}
          </span>

          {!compact && (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-medium backdrop-blur-md',
                hasLiveVideoTrack
                  ? 'border-emerald-400/35 bg-emerald-950/70 text-emerald-300'
                  : 'border-white/10 bg-slate-950/70 text-slate-300'
              )}
            >
              {hasLiveVideoTrack ? (
                <Camera className="h-3 w-3" />
              ) : (
                <CameraOff className="h-3 w-3 text-slate-400" />
              )}
              {cameraStatusText}
            </span>
          )}
        </div>

        {onToggleFullscreen && (
          <button
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-slate-950/75 text-slate-200 backdrop-blur-md transition-colors hover:bg-white/15 hover:text-white"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
        )}
      </div>

      {/* BOTTOM BAR: Candidate Name + Live Mic/Audio Level + Optional Lobby Quick Toggles */}
      <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
        <div className="min-w-0 rounded-xl border border-white/10 bg-slate-950/78 px-3 py-1.5 backdrop-blur-md">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-xs font-bold text-white">{candidateName}</p>
            <span className="rounded bg-[#7657F6]/30 px-1.5 py-0.5 text-[9px] font-semibold text-[#C4B5FD]">
              You
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {showQuickControls && onToggleMic && (
            <button
              type="button"
              onClick={onToggleMic}
              aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
              title={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-full border transition-all backdrop-blur-md',
                micEnabled
                  ? 'border-white/20 bg-slate-900/80 text-white hover:bg-slate-800'
                  : 'border-rose-500/60 bg-rose-600/90 text-white hover:bg-rose-500'
              )}
            >
              {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
            </button>
          )}

          {showQuickControls && onToggleCamera && (
            <button
              type="button"
              onClick={onToggleCamera}
              aria-label={hasLiveVideoTrack ? 'Turn off camera' : 'Turn on camera'}
              title={hasLiveVideoTrack ? 'Turn off camera' : 'Turn on camera'}
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-full border transition-all backdrop-blur-md',
                hasLiveVideoTrack
                  ? 'border-white/20 bg-slate-900/80 text-white hover:bg-slate-800'
                  : 'border-rose-500/60 bg-rose-600/90 text-white hover:bg-rose-500'
              )}
            >
              {hasLiveVideoTrack ? (
                <Camera className="h-4 w-4" />
              ) : (
                <CameraOff className="h-4 w-4" />
              )}
            </button>
          )}

          {/* Live Microphone Level / Muted Status Pill */}
          <div
            title={micStatusText}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[10px] font-semibold backdrop-blur-md',
              micEnabled
                ? 'border-emerald-400/40 bg-emerald-950/78 text-emerald-300'
                : 'border-rose-500/45 bg-rose-950/80 text-rose-200'
            )}
          >
            {micEnabled ? (
              <>
                <Mic className="h-3 w-3 shrink-0" />
                <span className="flex h-3.5 items-end gap-0.5" aria-hidden="true">
                  {[0.55, 1, 0.72].map((mult, idx) => {
                    const barPct = Math.max(20, Math.min(100, Math.round(audioLevel * mult)));
                    return (
                      <span
                        key={idx}
                        style={{ height: `${barPct}%` }}
                        className="w-0.5 rounded-full bg-emerald-400 transition-all duration-100"
                      />
                    );
                  })}
                </span>
              </>
            ) : (
              <>
                <MicOff className="h-3 w-3 shrink-0" />
                {!compact && <span>{micStatusText}</span>}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
