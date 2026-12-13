import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Info,
  Maximize2,
  Minimize2,
  Radio,
  RefreshCw,
  Sparkles,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import { INTERVIEWER_PERSONAS } from '@/data/dsaInterviewScripts';
import { INTERVIEWER_EXPRESSION_CATALOG } from '@/services/facialExpressionController';
import type {
  AvatarExpressionState,
  AvatarVisemeShape,
  IAIAvatarProvider,
  InterviewerExpressionId,
  RealTimeAvatarSnapshot,
  VoiceConversationState,
} from '@/services/interviewPlatformContracts';
import type { InterviewAvatarGender } from '@/types';
import { cn } from '@/utils/cn';

const PORTRAIT_SRC: Record<InterviewAvatarGender, string> = {
  female: '/avatars/interviewer-ananya.jpg',
  male: '/avatars/interviewer-arjun.jpg',
};

const AUDIO_BAR_HEIGHTS: Record<AvatarVisemeShape, number[]> = {
  rest: [20, 24, 22, 24, 20],
  small: [34, 58, 48, 52, 32],
  medium: [48, 82, 68, 78, 46],
  wide: [62, 96, 88, 92, 58],
  round: [44, 74, 94, 72, 42],
};

export interface InterviewerAvatarProps {
  gender: InterviewAvatarGender;
  onChangeGender?: (gender: InterviewAvatarGender) => void;
  isSpeaking: boolean;
  isListening: boolean;
  isThinking: boolean;
  /** Authoritative 11-state conversation state (overrides basic boolean hints when provided) */
  conversationState?: VoiceConversationState;
  /** Authoritative synchronized avatar expression state */
  avatarExpression?: AvatarExpressionState;
  /** Real-time streaming avatar session snapshot (WebRTC live provider or honest demo fallback) */
  avatarSnapshot?: RealTimeAvatarSnapshot | null;
  /** Binds the real incoming WebRTC MediaStream onto the `<video>` element */
  onAttachVideoElement?: (element: HTMLVideoElement | null) => void;
  /** Binds the real incoming WebRTC remote audio track (e.g. Tavus Daily SDK) onto an `<audio>` element */
  onAttachAudioElement?: (element: HTMLAudioElement | null) => void;
  /** Retry connection when a configured live video avatar provider disconnects */
  onReconnectAvatar?: () => void;
  /** 0..1 speech audio energy indicator */
  speechEnergy?: number;
  /** Audio cadence bucket for audio meter bars (never misrepresented as lip-sync) */
  visemeShape?: AvatarVisemeShape;
  /** Legacy optional real-time AI avatar provider contract */
  avatarProvider?: IAIAvatarProvider | null;
  onInterruptSpeech?: () => void;
  /** Expand/collapse controls for the interviewer video panel */
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  /** 'tile' = Google Meet 16:9 participant tile; 'card' = compact preview card */
  variant?: 'tile' | 'card';
  compact?: boolean;
  className?: string;
}

/**
 * Real-Time AI Video Interviewer Panel with Honest Demo Fallback.
 *
 * Transparency & Integrity Guarantees:
 * - Renders an actual streaming `<video>` feed ONLY when a real WebRTC avatar provider
 *   (e.g., HeyGen LiveAvatar or Tavus CVI via backend short-lived token) is connected
 *   and delivering a live video track.
 * - NEVER fabricates a `CONNECTED` status or misrepresents a static portrait / CSS
 *   animation as real-time streaming video or production lip-sync.
 * - When no live video provider is configured, clearly displays a labelled Demo Fallback
 *   synchronized with the authoritative conversation state machine.
 */
export function InterviewerAvatar({
  gender,
  onChangeGender,
  isSpeaking,
  isListening,
  isThinking,
  conversationState,
  avatarExpression,
  avatarSnapshot = null,
  onAttachVideoElement,
  onAttachAudioElement,
  onReconnectAvatar,
  speechEnergy = 0,
  visemeShape = 'rest',
  avatarProvider = null,
  onInterruptSpeech,
  isExpanded = false,
  onToggleExpand,
  variant = 'tile',
  compact = false,
  className,
}: InterviewerAvatarProps) {
  const persona = INTERVIEWER_PERSONAS[gender];
  const [imageError, setImageError] = useState(false);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const isLegacyRealtimeVideo =
    avatarProvider?.providerType === 'realtime_video_avatar' &&
    avatarProvider.isStreamingSupported();

  const isLiveStreamActive = Boolean(
    (avatarSnapshot?.isLiveVideoConnected && avatarSnapshot?.hasActiveVideoTrack) ||
      isLegacyRealtimeVideo
  );

  useEffect(() => {
    setImageError(false);
  }, [gender]);

  useEffect(() => {
    if (onAttachVideoElement) {
      onAttachVideoElement(remoteVideoRef.current);
      return () => {
        onAttachVideoElement(null);
      };
    }
    if (isLegacyRealtimeVideo && avatarProvider?.attachRemoteVideoElement) {
      avatarProvider.attachRemoteVideoElement(remoteVideoRef.current);
      return () => {
        avatarProvider.attachRemoteVideoElement?.(null);
      };
    }
    return undefined;
  }, [avatarProvider, isLegacyRealtimeVideo, onAttachVideoElement, isLiveStreamActive]);

  useEffect(() => {
    if (!onAttachAudioElement) return undefined;
    onAttachAudioElement(remoteAudioRef.current);
    return () => {
      onAttachAudioElement(null);
    };
  }, [onAttachAudioElement, isLiveStreamActive]);

  // Authoritative synchronized state resolution (never shows Listening while Speaking!)
  const resolvedExpression: AvatarExpressionState =
    avatarExpression ??
    (conversationState === 'AI_SPEAKING' || isSpeaking
      ? 'speaking'
      : conversationState === 'AI_THINKING'
        ? 'generating'
        : conversationState === 'PROCESSING_CANDIDATE_RESPONSE' || isThinking
          ? 'thinking'
          : conversationState === 'CANDIDATE_SPEAKING'
            ? 'candidate_speaking'
            : conversationState === 'WAITING_FOR_CANDIDATE' || isListening
              ? 'listening'
              : 'idle');

  const isGenerating = resolvedExpression === 'generating';
  const isActuallyThinking = resolvedExpression === 'thinking';
  const isCandidateTalking = resolvedExpression === 'candidate_speaking';
  const isActuallySpeaking = resolvedExpression === 'speaking';
  const isActuallyListening = resolvedExpression === 'listening';
  const isReconnecting =
    conversationState === 'RECOVERING' ||
    avatarSnapshot?.connectionState === 'RECONNECTING' ||
    avatarSnapshot?.connectionState === 'CONNECTING';

  const statusLabel = isReconnecting
    ? 'Reconnecting...'
    : isActuallySpeaking
      ? 'Speaking'
      : isGenerating
        ? 'AI Thinking...'
        : isActuallyThinking
          ? 'Thinking...'
          : isCandidateTalking
            ? 'Candidate Speaking'
            : isActuallyListening
              ? 'Listening'
              : conversationState === 'ERROR'
                ? 'Recovering...'
                : 'Ready';

  const statusToneClass = isReconnecting
    ? 'border-amber-400/50 bg-amber-950/85 text-amber-200'
    : isActuallySpeaking
      ? 'border-[#22D3EE]/55 bg-[#082436]/85 text-[#67E8F9]'
      : isActuallyThinking || isGenerating
        ? 'border-[#7657F6]/60 bg-[#1D153D]/85 text-[#C4B5FD]'
        : isCandidateTalking
          ? 'border-emerald-400/65 bg-emerald-950/85 text-emerald-200'
          : isActuallyListening
            ? 'border-emerald-400/50 bg-emerald-950/80 text-emerald-300'
            : 'border-white/15 bg-slate-950/75 text-slate-300';

  const statusDotClass = isReconnecting
    ? 'bg-amber-400 animate-pulse'
    : isActuallySpeaking
      ? 'bg-[#22D3EE] animate-pulse'
      : isActuallyThinking || isGenerating
        ? 'bg-[#A78BFA] animate-pulse'
        : isCandidateTalking || isActuallyListening
          ? 'bg-emerald-400 animate-pulse'
          : 'bg-slate-400';

  const barHeights = isActuallySpeaking
    ? AUDIO_BAR_HEIGHTS[visemeShape === 'rest' ? 'medium' : visemeShape]
    : isCandidateTalking
      ? [32, 56, 44, 62, 34]
      : isActuallyListening
        ? [26, 38, 30, 42, 24]
        : isActuallyThinking || isGenerating
          ? [30, 52, 30, 52, 30]
          : AUDIO_BAR_HEIGHTS.rest;

  const initials = persona.name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const speakingRingGlow = isActuallySpeaking
    ? {
        boxShadow: `0 0 ${Math.round(18 + speechEnergy * 20)}px rgba(34, 211, 238, ${(
          0.28 +
          speechEnergy * 0.25
        ).toFixed(2)})`,
      }
    : isCandidateTalking
      ? {
          boxShadow: '0 0 20px rgba(52, 211, 153, 0.22)',
        }
      : undefined;

  const activeContextExpression: InterviewerExpressionId | null =
    avatarSnapshot?.activeExpression ?? null;
  const activeContextExpressionMeta = activeContextExpression
    ? INTERVIEWER_EXPRESSION_CATALOG[activeContextExpression]
    : null;
  const expressionSupportLabel =
    avatarSnapshot?.expressionSupportLevel === 'native_api_event'
      ? 'Native Tavus Phoenix-3'
      : avatarSnapshot?.expressionSupportLevel === 'mapped_closest_emotion'
        ? 'Mapped Tavus Emotion'
        : avatarSnapshot?.expressionSupportLevel === 'context_cue_only'
          ? 'Context Cue Only'
          : 'Demo State Indicator Only';

  const providerBadgeText = isLiveStreamActive
    ? avatarSnapshot?.provider === 'tavus_cvi_webrtc'
      ? 'Tavus Phoenix-3 · Live WebRTC'
      : 'Live Avatar Video · WebRTC'
    : avatarSnapshot?.isLiveVideoProvider && avatarSnapshot.connectionState === 'FAILED'
      ? 'Video Unavailable · Audio/Text Fallback'
      : 'AI Avatar · Demo Fallback';

  const providerTooltip = isLiveStreamActive
    ? `Connected to ${avatarSnapshot?.providerDisplayName ?? 'a real-time WebRTC digital human provider'} with live video, blinking, facial expressions, and synchronized lip movement.`
    : avatarSnapshot?.configurationNotice ??
      'AI Avatar · Simulated Voice (Demo Fallback). No live Tavus CVI digital human backend is configured; displaying studio portrait with browser speech synthesis (not fake lip-sync).';

  const showRetryVideo = Boolean(
    avatarSnapshot?.isLiveVideoProvider &&
      !isLiveStreamActive &&
      (avatarSnapshot.connectionState === 'FAILED' ||
        avatarSnapshot.connectionState === 'DISCONNECTED') &&
      onReconnectAvatar
  );

  const showConfigNotice = Boolean(
    !compact && !isLiveStreamActive && avatarSnapshot?.configurationNotice
  );

  return (
    <div
      style={speakingRingGlow}
      className={cn(
        'group relative overflow-hidden rounded-2xl border bg-[#0B1120] transition-all duration-300',
        variant === 'tile'
          ? isExpanded
            ? 'aspect-[16/10] sm:aspect-video'
            : compact
              ? 'aspect-[16/10]'
              : 'aspect-video'
          : 'min-h-[210px]',
        isActuallySpeaking
          ? 'border-[#22D3EE]/80 ring-2 ring-[#22D3EE]/35'
          : isActuallyThinking || isGenerating
            ? 'border-[#7657F6]/70 ring-1 ring-[#7657F6]/30'
            : isCandidateTalking || isActuallyListening
              ? 'border-emerald-400/60 ring-1 ring-emerald-400/25'
              : 'border-white/10',
        className
      )}
    >
      {/* Real-Time Streaming Avatar Video & Remote Audio Slots (active ONLY when live WebRTC stream exists) */}
      <video
        ref={remoteVideoRef}
        autoPlay
        playsInline
        aria-label={`${persona.name} — real-time AI interviewer video`}
        className={cn(
          'h-full w-full object-cover transition-opacity duration-300',
          isLiveStreamActive ? 'opacity-100' : 'pointer-events-none absolute inset-0 opacity-0'
        )}
      />
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Honest Demo Fallback Studio Portrait (NEVER misrepresented as live video or lip-sync) */}
      {!isLiveStreamActive &&
        (!imageError ? (
          <img
            src={PORTRAIT_SRC[gender]}
            alt={`${persona.name} — AI Interviewer Avatar Portrait (Demo Fallback)`}
            onError={() => setImageError(true)}
            className={cn(
              'h-full w-full object-cover object-center transition-transform duration-500 ease-out select-none',
              isActuallySpeaking
                ? 'scale-[1.02]'
                : isActuallyThinking || isGenerating
                  ? 'scale-[1.01]'
                  : 'scale-100'
            )}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#1B1F3B] via-[#111930] to-[#0A1020] p-6">
            <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-[#7657F6]/50 bg-gradient-to-br from-[#7657F6] to-[#22D3EE] text-2xl font-bold text-white shadow-glow">
              {initials}
            </div>
            <p className="mt-3 text-sm font-semibold text-white">{persona.name}</p>
            <p className="text-xs text-slate-400">{persona.title}</p>
          </div>
        ))}

      {/* Subtle Vignette Gradients for Crisp Legibility of Overlays */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070B14]/92 via-transparent to-[#070B14]/55"
      />

      {/* Active Speaking Subtle Ambient Halo */}
      {isActuallySpeaking && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-2xl ring-inset ring-2 ring-[#22D3EE]/50 transition-opacity duration-300"
        />
      )}

      {/* TOP BAR: Authoritative Conversation State + Honest Connection Badge + Controls */}
      <div className="absolute inset-x-3 top-3 flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold backdrop-blur-md',
              statusToneClass
            )}
          >
            <span className={cn('h-2 w-2 rounded-full', statusDotClass)} />
            {statusLabel}
          </span>

          {!compact && activeContextExpressionMeta && (
            <span
              title={`${activeContextExpressionMeta.label} (${expressionSupportLabel}) — ${avatarSnapshot?.expressionDescription ?? activeContextExpressionMeta.humanBehaviorSummary}`}
              className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-slate-950/75 px-2.5 py-1 text-[10px] font-medium text-slate-200 backdrop-blur-md"
            >
              <Sparkles className="h-2.5 w-2.5 text-[#22D3EE]" />
              {activeContextExpressionMeta.label}
            </span>
          )}

          {!compact && (
            <span
              title={providerTooltip}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-medium backdrop-blur-md',
                isLiveStreamActive
                  ? 'border-emerald-400/45 bg-emerald-950/75 text-emerald-200'
                  : avatarSnapshot?.isLiveVideoProvider &&
                      avatarSnapshot.connectionState === 'FAILED'
                    ? 'border-amber-400/40 bg-amber-950/75 text-amber-200'
                    : 'border-white/15 bg-slate-950/75 text-slate-200'
              )}
            >
              {isLiveStreamActive ? (
                <Radio className="h-3 w-3 text-emerald-400" />
              ) : avatarSnapshot?.isLiveVideoProvider &&
                avatarSnapshot.connectionState === 'FAILED' ? (
                <WifiOff className="h-3 w-3 text-amber-300" />
              ) : (
                <Bot className="h-3 w-3 text-[#A78BFA]" />
              )}
              {providerBadgeText}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {showRetryVideo && (
            <button
              type="button"
              onClick={onReconnectAvatar}
              title="Retry live avatar video connection"
              className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-slate-950/85 px-2.5 py-1 text-[10px] font-semibold text-amber-200 backdrop-blur-md hover:bg-amber-500/20"
            >
              <RefreshCw className="h-3 w-3" />
              Retry Video
            </button>
          )}

          {isActuallySpeaking && onInterruptSpeech && (
            <button
              type="button"
              onClick={onInterruptSpeech}
              title="Stop AI interviewer speech"
              className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-slate-950/80 px-2.5 py-1 text-[10px] font-semibold text-amber-300 backdrop-blur-md transition-colors hover:bg-amber-500/20"
            >
              <VolumeX className="h-3 w-3" />
              Stop Voice
            </button>
          )}

          {onChangeGender && (
            <div
              role="group"
              aria-label="Switch AI interviewer persona"
              className="inline-flex rounded-full border border-white/15 bg-slate-950/80 p-0.5 text-[10px] backdrop-blur-md"
            >
              {(['female', 'male'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onChangeGender(opt)}
                  className={cn(
                    'rounded-full px-2.5 py-0.5 font-semibold capitalize transition-colors',
                    gender === opt
                      ? 'bg-[#7657F6] text-white'
                      : 'text-slate-300 hover:text-white'
                  )}
                >
                  {opt}
                </button>
              ))}
            </div>
          )}

          {onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              title={isExpanded ? 'Collapse interviewer panel' : 'Expand interviewer panel'}
              aria-label={isExpanded ? 'Collapse interviewer video' : 'Expand interviewer video'}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-slate-950/80 text-slate-200 backdrop-blur-md transition-colors hover:bg-white/15 hover:text-white"
            >
              {isExpanded ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Honest Provider Configuration Notice (when Tavus CVI backend is not yet configured) */}
      {showConfigNotice && (
        <div
          role="status"
          className="pointer-events-none absolute inset-x-3 bottom-16 flex items-center gap-1.5 rounded-lg border border-amber-400/25 bg-slate-950/80 px-2.5 py-1 text-[10px] text-amber-200/90 backdrop-blur-md"
        >
          <Info className="h-3 w-3 shrink-0 text-amber-300" />
          <span className="truncate">
            Live Tavus CVI digital human unconfigured — running Voice + Portrait Demo Fallback.
          </span>
        </div>
      )}

      {/* BOTTOM NAMEPLATE: Interviewer Name, Title & Synchronized Audio Indicator */}
      <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
        <div className="min-w-0 rounded-xl border border-white/10 bg-slate-950/78 px-3 py-1.5 backdrop-blur-md">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-xs font-bold text-white sm:text-sm">{persona.name}</p>
            {(isActuallyThinking || isGenerating) && (
              <Sparkles className="h-3.5 w-3.5 shrink-0 animate-pulse text-[#A78BFA]" />
            )}
          </div>
          {!compact && (
            <p className="truncate text-[11px] text-slate-300">
              {persona.title}
              {!isLiveStreamActive && ' · Demo Portrait'}
            </p>
          )}
        </div>

        {/* Synchronized Audio Activity Indicator */}
        <div
          aria-hidden="true"
          title={
            isActuallySpeaking
              ? isLiveStreamActive
                ? 'Live streaming avatar audio active'
                : 'AI voice active (browser TTS)'
              : isCandidateTalking
                ? 'Listening to candidate speech'
                : 'Audio idle'
          }
          className={cn(
            'flex h-8 items-center gap-1 rounded-full border px-2.5 backdrop-blur-md transition-colors',
            isActuallySpeaking
              ? 'border-[#22D3EE]/50 bg-[#082436]/85'
              : isCandidateTalking || isActuallyListening
                ? 'border-emerald-400/40 bg-emerald-950/75'
                : 'border-white/10 bg-slate-950/70'
          )}
        >
          {barHeights.map((pct, idx) => (
            <span
              key={idx}
              style={{
                height: `${Math.max(18, Math.min(100, Math.round(pct * (isActuallySpeaking ? 0.75 + speechEnergy * 0.35 : 1))))}%`,
                transitionDelay: `${idx * 25}ms`,
              }}
              className={cn(
                'w-1 rounded-full transition-all duration-150',
                isActuallySpeaking
                  ? 'bg-[#22D3EE]'
                  : isCandidateTalking || isActuallyListening
                    ? 'bg-emerald-400'
                    : isActuallyThinking || isGenerating
                      ? 'bg-[#A78BFA]'
                      : 'bg-slate-500/70'
              )}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
