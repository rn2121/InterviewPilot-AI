import {
  Camera,
  CameraOff,
  Captions,
  CaptionsOff,
  Code2,
  Columns2,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  PhoneOff,
  Play,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type {
  InterviewRoomLayoutMode,
  InterviewSessionLifecycleState,
  MediaDevicePermissionState,
} from '@/types';
import { cn } from '@/utils/cn';

export interface MeetingControlBarProps {
  sessionState: InterviewSessionLifecycleState;
  cameraEnabled: boolean;
  micEnabled: boolean;
  cameraPermission: MediaDevicePermissionState;
  micPermission: MediaDevicePermissionState;
  speakerEnabled: boolean;
  isInterviewerSpeaking: boolean;
  captionsEnabled: boolean;
  layoutMode: InterviewRoomLayoutMode;
  isFullscreen: boolean;
  showCodingLayoutOption?: boolean;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onToggleSpeaker: () => void;
  onInterruptSpeech: () => void;
  onToggleCaptions: () => void;
  onChangeLayout: (mode: InterviewRoomLayoutMode) => void;
  onTogglePause: () => void;
  onToggleFullscreen: () => void;
  onRequestEndInterview: () => void;
}

/**
 * Google Meet-inspired Bottom Interview Control Toolbar.
 *
 * Provides clear visual states for active, muted, disabled, and unavailable devices,
 * layout switching without leaving the room, captions, pause/resume, fullscreen,
 * and confirmed End Interview.
 */
export function MeetingControlBar({
  sessionState,
  cameraEnabled,
  micEnabled,
  cameraPermission,
  micPermission,
  speakerEnabled,
  isInterviewerSpeaking,
  captionsEnabled,
  layoutMode,
  isFullscreen,
  showCodingLayoutOption = true,
  onToggleMic,
  onToggleCamera,
  onToggleSpeaker,
  onInterruptSpeech,
  onToggleCaptions,
  onChangeLayout,
  onTogglePause,
  onToggleFullscreen,
  onRequestEndInterview,
}: MeetingControlBarProps) {
  const micUnavailable = micPermission === 'unavailable';
  const camUnavailable = cameraPermission === 'unavailable';
  const isPaused = sessionState === 'PAUSED';

  const layoutOptions: Array<{
    id: InterviewRoomLayoutMode;
    label: string;
    icon: typeof Columns2;
  }> = showCodingLayoutOption
    ? [
        { id: 'split', label: 'Split', icon: Columns2 },
        { id: 'video', label: 'Video', icon: Video },
        { id: 'coding', label: 'Code', icon: Code2 },
      ]
    : [
        { id: 'split', label: 'Split', icon: Columns2 },
        { id: 'video', label: 'Video', icon: Video },
      ];

  return (
    <footer
      aria-label="Interview meeting controls"
      className="sticky bottom-0 z-30 border-t border-white/10 bg-[#0B1120]/95 px-3 py-2.5 backdrop-blur-xl sm:px-5"
    >
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2.5">
        {/* Left: Pause / Resume + Interrupt Voice Quick Chip */}
        <div className="hidden items-center gap-2 lg:flex">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onTogglePause}
            title={isPaused ? 'Resume interview timer' : 'Pause interview timer'}
            className={cn(
              'h-9 rounded-full border-white/15 px-3.5 text-xs',
              isPaused
                ? 'border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                : 'bg-white/5 text-slate-200 hover:bg-white/10'
            )}
          >
            {isPaused ? (
              <>
                <Play className="h-3.5 w-3.5" />
                Resume
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5" />
                Pause
              </>
            )}
          </Button>

          {isInterviewerSpeaking && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onInterruptSpeech}
              className="h-9 rounded-full border-[#22D3EE]/40 bg-[#22D3EE]/10 px-3 text-xs text-[#67E8F9] hover:bg-[#22D3EE]/20"
            >
              <VolumeX className="h-3.5 w-3.5" />
              Stop AI Voice
            </Button>
          )}
        </div>

        {/* Center: Primary Google Meet Controls */}
        <div className="flex flex-1 flex-wrap items-center justify-center gap-2">
          {/* Microphone */}
          <button
            type="button"
            onClick={onToggleMic}
            title={
              micUnavailable
                ? 'Microphone unavailable on this device'
                : micPermission === 'denied'
                  ? 'Microphone permission denied — click to retry'
                  : micEnabled
                    ? 'Mute microphone'
                    : 'Unmute microphone'
            }
            aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
            className={cn(
              'flex h-10 w-10 items-center justify-center rounded-full border transition-all sm:h-11 sm:w-11',
              micUnavailable
                ? 'border-white/10 bg-slate-800/70 text-slate-500'
                : micEnabled
                  ? 'border-white/15 bg-[#1B243B] text-white hover:bg-[#24304E]'
                  : 'border-rose-500/60 bg-rose-600 text-white hover:bg-rose-500'
            )}
          >
            {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          </button>

          {/* Camera */}
          <button
            type="button"
            onClick={onToggleCamera}
            title={
              camUnavailable
                ? 'Camera unavailable on this device'
                : cameraPermission === 'denied'
                  ? 'Camera permission denied — click to retry'
                  : cameraEnabled
                    ? 'Turn off camera'
                    : 'Turn on camera'
            }
            aria-label={cameraEnabled ? 'Turn off camera' : 'Turn on camera'}
            className={cn(
              'flex h-10 w-10 items-center justify-center rounded-full border transition-all sm:h-11 sm:w-11',
              camUnavailable
                ? 'border-white/10 bg-slate-800/70 text-slate-500'
                : cameraEnabled
                  ? 'border-white/15 bg-[#1B243B] text-white hover:bg-[#24304E]'
                  : 'border-rose-500/60 bg-rose-600 text-white hover:bg-rose-500'
            )}
          >
            {cameraEnabled ? <Camera className="h-4 w-4" /> : <CameraOff className="h-4 w-4" />}
          </button>

          {/* Speaker / AI Voice Output */}
          <button
            type="button"
            onClick={onToggleSpeaker}
            title={speakerEnabled ? 'Mute interviewer voice output' : 'Unmute interviewer voice output'}
            aria-label={speakerEnabled ? 'Mute interviewer audio' : 'Unmute interviewer audio'}
            className={cn(
              'flex h-10 w-10 items-center justify-center rounded-full border transition-all sm:h-11 sm:w-11',
              speakerEnabled
                ? 'border-white/15 bg-[#1B243B] text-[#22D3EE] hover:bg-[#24304E]'
                : 'border-amber-500/45 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
            )}
          >
            {speakerEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          {/* Captions Toggle */}
          <button
            type="button"
            onClick={onToggleCaptions}
            title={captionsEnabled ? 'Turn off live captions' : 'Turn on live captions'}
            aria-label={captionsEnabled ? 'Hide live captions' : 'Show live captions'}
            className={cn(
              'flex h-10 w-10 items-center justify-center rounded-full border transition-all sm:h-11 sm:w-11',
              captionsEnabled
                ? 'border-[#7657F6]/60 bg-[#7657F6]/25 text-[#C4B5FD] hover:bg-[#7657F6]/35'
                : 'border-white/15 bg-[#1B243B] text-slate-300 hover:bg-[#24304E] hover:text-white'
            )}
          >
            {captionsEnabled ? (
              <Captions className="h-4 w-4" />
            ) : (
              <CaptionsOff className="h-4 w-4" />
            )}
          </button>

          {/* Screen Layout Switcher (Split / Video / Coding) */}
          <div
            role="group"
            aria-label="Interview room screen layout"
            className="inline-flex items-center rounded-full border border-white/15 bg-[#11192E] p-1"
          >
            {layoutOptions.map((opt) => {
              const Icon = opt.icon;
              const active = layoutMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeLayout(opt.id)}
                  title={`Switch to ${opt.label} view`}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-semibold transition-all sm:px-3',
                    active
                      ? 'bg-[#7657F6] text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Fullscreen Toggle */}
          <button
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="hidden h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-[#1B243B] text-slate-200 transition-all hover:bg-[#24304E] hover:text-white sm:flex sm:h-11 sm:w-11"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>

          {/* Mobile End Call Button (visible next to controls on smaller screens) */}
          <Button
            type="button"
            variant="destructive"
            onClick={onRequestEndInterview}
            className="h-10 rounded-full px-4 text-xs font-bold shadow-lg lg:hidden"
          >
            <PhoneOff className="h-4 w-4" />
            <span className="hidden sm:inline">End Interview</span>
          </Button>
        </div>

        {/* Right (Desktop): Prominent End Interview Pill */}
        <div className="hidden items-center gap-2 lg:flex">
          <Button
            type="button"
            variant="destructive"
            onClick={onRequestEndInterview}
            className="h-10 rounded-full px-5 text-xs font-bold shadow-[0_0_20px_rgba(244,63,94,0.3)]"
          >
            <PhoneOff className="h-4 w-4" />
            End Interview
          </Button>
        </div>
      </div>
    </footer>
  );
}
