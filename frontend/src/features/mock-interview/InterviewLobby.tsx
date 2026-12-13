import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  Code2,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
  Video,
  Volume2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { INTERVIEWER_PERSONAS } from '@/data/dsaInterviewScripts';
import { CandidateVideoTile } from '@/features/mock-interview/CandidateVideoTile';
import { InterviewerAvatar } from '@/features/mock-interview/InterviewerAvatar';
import type { MediaDeviceOption } from '@/services/interviewPlatformContracts';
import { getInterviewSessionStateLabel } from '@/services/interviewSessionStateMachine';
import type {
  InterviewAvatarGender,
  InterviewConfig,
  InterviewSessionLifecycleState,
  MediaDevicePermissionState,
} from '@/types';
import { cn } from '@/utils/cn';

export interface InterviewLobbyProps {
  candidateName: string;
  config: InterviewConfig;
  sessionState: InterviewSessionLifecycleState;
  avatarGender: InterviewAvatarGender;
  onChangeAvatarGender: (gender: InterviewAvatarGender) => void;
  // Real browser media props
  mediaSupported: boolean;
  stream: MediaStream | null;
  cameraEnabled: boolean;
  micEnabled: boolean;
  cameraPermission: MediaDevicePermissionState;
  micPermission: MediaDevicePermissionState;
  audioLevel: number;
  videoDevices: MediaDeviceOption[];
  audioInputDevices: MediaDeviceOption[];
  audioOutputDevices: MediaDeviceOption[];
  selectedVideoDeviceId: string;
  selectedAudioInputId: string;
  selectedAudioOutputId: string;
  mediaError: string | null;
  onEnableCameraAndMic: () => Promise<unknown>;
  onToggleCamera: () => Promise<unknown>;
  onToggleMic: () => Promise<unknown>;
  onSelectVideoDevice: (id: string) => Promise<void>;
  onSelectAudioInput: (id: string) => Promise<void>;
  onSelectAudioOutput: (id: string) => void;
  onRefreshDevices: () => Promise<void>;
  onJoinInterview: () => void;
  onBack: () => void;
  onTestInterviewerVoice?: () => void;
  isInterviewerSpeaking?: boolean;
}

/**
 * Google Meet-inspired Pre-Interview Lobby (`DEVICE_SETUP` / `READY_TO_JOIN`).
 *
 * Guarantees:
 * - Never requests camera/microphone automatically before explicit user click.
 * - Shows real local webcam preview when enabled, or clean initials fallback.
 * - Provides live Web Audio API microphone level meter and device selection.
 * - Allows switching Male / Female AI interviewer persona before joining.
 * - Allows joining cleanly even if camera/mic are denied or unavailable.
 */
export function InterviewLobby({
  candidateName,
  config,
  sessionState,
  avatarGender,
  onChangeAvatarGender,
  mediaSupported,
  stream,
  cameraEnabled,
  micEnabled,
  cameraPermission,
  micPermission,
  audioLevel,
  videoDevices,
  audioInputDevices,
  audioOutputDevices,
  selectedVideoDeviceId,
  selectedAudioInputId,
  selectedAudioOutputId,
  mediaError,
  onEnableCameraAndMic,
  onToggleCamera,
  onToggleMic,
  onSelectVideoDevice,
  onSelectAudioInput,
  onSelectAudioOutput,
  onRefreshDevices,
  onJoinInterview,
  onBack,
  onTestInterviewerVoice,
  isInterviewerSpeaking = false,
}: InterviewLobbyProps) {
  const persona = INTERVIEWER_PERSONAS[avatarGender];
  const isRequestingMedia =
    cameraPermission === 'requesting' || micPermission === 'requesting';
  const isConnecting = sessionState === 'CONNECTING';
  const hasAnyDeviceEnabled = cameraEnabled || micEnabled;

  return (
    <div className="dark min-h-screen w-full bg-[#090E1A] text-slate-100">
      {/* Slim Pre-Interview Lobby Top Bar */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0B1120]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onBack}
              className="text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Back to Setup</span>
            </Button>

            <div className="h-5 w-px bg-white/10" />

            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#7657F6] to-[#22D3EE] text-white shadow-glow">
                <Video className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-bold tracking-tight text-white sm:text-sm">
                  InterviewPilot AI · Pre-Interview Lobby
                </p>
                <p className="hidden text-[11px] text-slate-400 sm:block">
                  Check your camera, microphone, and interviewer setup before the timer starts
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className="border-white/15 bg-white/5 text-[11px] text-slate-200"
            >
              <span className="mr-1.5 h-2 w-2 rounded-full bg-[#22D3EE]" />
              {getInterviewSessionStateLabel(sessionState)}
            </Badge>
          </div>
        </div>
      </header>

      {/* Main Lobby Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          {/* LEFT COLUMN (7 cols): Candidate Camera Preview + Mic Test + Device Selectors */}
          <div className="space-y-5 lg:col-span-7">
            {/* Real Webcam Preview Tile */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                    Ready to join your interview?
                  </h1>
                  <p className="text-xs text-slate-400">
                    Camera and microphone are only requested when you click enable below.
                  </p>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant={hasAnyDeviceEnabled ? 'outline' : 'gradient'}
                  disabled={isRequestingMedia || !mediaSupported}
                  onClick={() => void onEnableCameraAndMic()}
                  className={cn(
                    hasAnyDeviceEnabled &&
                      'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                  )}
                >
                  {isRequestingMedia ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Requesting Access...
                    </>
                  ) : hasAnyDeviceEnabled ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" />
                      Re-check Devices
                    </>
                  ) : (
                    <>
                      <Camera className="h-3.5 w-3.5" />
                      Enable Camera &amp; Mic
                    </>
                  )}
                </Button>
              </div>

              <CandidateVideoTile
                candidateName={candidateName}
                stream={stream}
                cameraEnabled={cameraEnabled}
                micEnabled={micEnabled}
                cameraPermission={cameraPermission}
                micPermission={micPermission}
                audioLevel={audioLevel}
                connectionLabel="Pre-Join Preview"
                showQuickControls
                onToggleCamera={() => void onToggleCamera()}
                onToggleMic={() => void onToggleMic()}
                className="shadow-2xl"
              />
            </div>

            {/* Permission Denied / Device Unavailable Graceful Banner */}
            {mediaError && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div className="space-y-1">
                  <p className="font-semibold text-amber-200">Device Access Notice</p>
                  <p className="text-amber-100/90">{mediaError}</p>
                  <p className="text-[11px] text-amber-200/80">
                    You can still click <strong>Join Interview Now</strong> — text responses and the
                    Monaco coding workspace work without a webcam or microphone.
                  </p>
                </div>
              </div>
            )}

            {/* Audio Level Meter + Quick Device Controls Card */}
            <div className="rounded-2xl border border-white/10 bg-[#10172A] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className={cn(
                      'flex h-9 w-9 items-center justify-center rounded-xl border',
                      micEnabled
                        ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-400'
                        : 'border-white/10 bg-white/5 text-slate-400'
                    )}
                  >
                    {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-white">Microphone Check &amp; Level</p>
                    <p className="text-[11px] text-slate-400">
                      {micEnabled
                        ? 'Speak naturally — the live audio meter below responds to your microphone.'
                        : 'Turn on your microphone to verify input levels before joining.'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void onToggleMic()}
                    className={cn(
                      'h-8 border-white/15 text-xs',
                      micEnabled
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40 hover:bg-emerald-500/20'
                        : 'bg-white/5 text-slate-200 hover:bg-white/10'
                    )}
                  >
                    {micEnabled ? (
                      <>
                        <Mic className="h-3.5 w-3.5" />
                        Mic On
                      </>
                    ) : (
                      <>
                        <MicOff className="h-3.5 w-3.5" />
                        Test Mic
                      </>
                    )}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void onToggleCamera()}
                    className={cn(
                      'h-8 border-white/15 text-xs',
                      cameraEnabled
                        ? 'bg-[#22D3EE]/15 text-[#67E8F9] border-[#22D3EE]/40 hover:bg-[#22D3EE]/20'
                        : 'bg-white/5 text-slate-200 hover:bg-white/10'
                    )}
                  >
                    {cameraEnabled ? (
                      <>
                        <Camera className="h-3.5 w-3.5" />
                        Cam On
                      </>
                    ) : (
                      <>
                        <CameraOff className="h-3.5 w-3.5" />
                        Cam Off
                      </>
                    )}
                  </Button>
                </div>
              </div>

              {/* Real Segmented Audio Input Level Meter */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Live Input Level</span>
                  <span className="font-mono text-slate-300">
                    {micEnabled ? `${audioLevel}%` : 'Muted'}
                  </span>
                </div>
                <div
                  role="meter"
                  aria-label="Microphone audio level"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={micEnabled ? audioLevel : 0}
                  className="grid grid-cols-[repeat(16,minmax(0,1fr))] gap-1 rounded-lg border border-white/10 bg-[#080D1A] p-2"
                >
                  {Array.from({ length: 16 }, (_, idx) => {
                    const threshold = ((idx + 1) / 16) * 100;
                    const active = micEnabled && audioLevel >= threshold - 4;
                    const barColor =
                      idx >= 12
                        ? 'bg-amber-400'
                        : idx >= 7
                          ? 'bg-[#22D3EE]'
                          : 'bg-emerald-400';
                    return (
                      <span
                        key={idx}
                        className={cn(
                          'h-2.5 rounded-sm transition-all duration-100',
                          active ? barColor : 'bg-white/10'
                        )}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Device Selectors (Camera / Microphone / Speaker where browser permits) */}
              {(videoDevices.length > 0 ||
                audioInputDevices.length > 0 ||
                audioOutputDevices.length > 0) && (
                <div className="grid gap-3 border-t border-white/10 pt-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                      <Camera className="h-3 w-3" />
                      Camera
                    </label>
                    <Select
                      value={selectedVideoDeviceId || undefined}
                      onValueChange={(val) => void onSelectVideoDevice(val)}
                      disabled={videoDevices.length === 0}
                    >
                      <SelectTrigger className="h-8 border-white/15 bg-[#0A1020] text-xs text-slate-200">
                        <SelectValue placeholder="Default Camera" />
                      </SelectTrigger>
                      <SelectContent>
                        {videoDevices.map((d) => (
                          <SelectItem key={d.deviceId} value={d.deviceId}>
                            {d.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                      <Mic className="h-3 w-3" />
                      Microphone
                    </label>
                    <Select
                      value={selectedAudioInputId || undefined}
                      onValueChange={(val) => void onSelectAudioInput(val)}
                      disabled={audioInputDevices.length === 0}
                    >
                      <SelectTrigger className="h-8 border-white/15 bg-[#0A1020] text-xs text-slate-200">
                        <SelectValue placeholder="Default Microphone" />
                      </SelectTrigger>
                      <SelectContent>
                        {audioInputDevices.map((d) => (
                          <SelectItem key={d.deviceId} value={d.deviceId}>
                            {d.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                      <Volume2 className="h-3 w-3" />
                      Speaker
                    </label>
                    <div className="flex gap-1.5">
                      <Select
                        value={selectedAudioOutputId || undefined}
                        onValueChange={onSelectAudioOutput}
                        disabled={audioOutputDevices.length === 0}
                      >
                        <SelectTrigger className="h-8 flex-1 border-white/15 bg-[#0A1020] text-xs text-slate-200">
                          <SelectValue placeholder="System Default" />
                        </SelectTrigger>
                        <SelectContent>
                          {audioOutputDevices.map((d) => (
                            <SelectItem key={d.deviceId} value={d.deviceId}>
                              {d.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        title="Refresh available devices"
                        aria-label="Refresh devices"
                        onClick={() => void onRefreshDevices()}
                        className="h-8 w-8 shrink-0 text-slate-400 hover:bg-white/10 hover:text-white"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN (5 cols): AI Interviewer Preview + Interview Briefing + Join CTA */}
          <div className="space-y-5 lg:col-span-5">
            {/* AI Interviewer Preview & Persona Switcher */}
            <div className="rounded-2xl border border-white/10 bg-[#10172A] p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Your AI Interviewer
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Switch persona before joining the room
                  </p>
                </div>
                {onTestInterviewerVoice && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={onTestInterviewerVoice}
                    className="h-7 border-white/15 bg-white/5 px-2.5 text-[11px] text-slate-200 hover:bg-white/10"
                  >
                    <Volume2 className="h-3 w-3 text-[#22D3EE]" />
                    Test Voice
                  </Button>
                )}
              </div>

              <InterviewerAvatar
                gender={avatarGender}
                onChangeGender={onChangeAvatarGender}
                isSpeaking={isInterviewerSpeaking}
                isListening={false}
                isThinking={false}
                variant="tile"
              />

              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0A1020] px-3 py-2 text-[11px]">
                <span className="text-slate-400">Interviewing Style</span>
                <span className="font-medium text-slate-200">{persona.companyStyle}</span>
              </div>
            </div>

            {/* Session Briefing Card */}
            <div className="rounded-2xl border border-[#7657F6]/35 bg-[#10172A] p-5 space-y-4 shadow-[0_0_32px_rgba(118,87,246,0.12)]">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-white">Interview Session Details</h2>
                <Badge variant="accent" className="text-[10px]">
                  <Sparkles className="h-3 w-3" />
                  {config.type}
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-white/10 bg-[#0A1020] p-3">
                  <p className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400">
                    <User className="h-3 w-3" />
                    Candidate
                  </p>
                  <p className="mt-1 truncate font-semibold text-white">{candidateName}</p>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#0A1020] p-3">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">
                    Target Role
                  </p>
                  <p className="mt-1 truncate font-semibold text-white">{config.role}</p>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#0A1020] p-3">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">
                    Experience Level
                  </p>
                  <p className="mt-1 font-semibold text-white">{config.experience}</p>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#0A1020] p-3">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Difficulty</p>
                  <p className="mt-1 font-semibold text-[#22D3EE]">{config.difficulty}</p>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#0A1020] p-3">
                  <p className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400">
                    <Clock className="h-3 w-3" />
                    Duration
                  </p>
                  <p className="mt-1 font-semibold text-white">{config.durationMinutes} minutes</p>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#0A1020] p-3">
                  <p className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400">
                    <Code2 className="h-3 w-3" />
                    Language
                  </p>
                  <p className="mt-1 font-semibold text-white">{config.language}</p>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-white/10 bg-[#0A1020]/90 p-3 text-[11px] leading-relaxed text-slate-300">
                <p className="flex items-center gap-1.5 font-semibold text-slate-200">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  Transparent Simulation Mode
                </p>
                <p className="text-slate-400">
                  Your webcam preview stays strictly local in your browser. The AI interviewer uses
                  a studio avatar, structured conversation scripts, and browser speech APIs (no
                  remote human call or live backend LLM is claimed in this frontend milestone).
                </p>
              </div>

              <Button
                type="button"
                variant="gradient"
                size="lg"
                disabled={isConnecting}
                onClick={onJoinInterview}
                className="w-full text-sm font-bold shadow-glow"
              >
                {isConnecting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Joining Interview Room...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Join Interview Now
                  </>
                )}
              </Button>

              <p className="text-center text-[11px] text-slate-400">
                The {config.durationMinutes}-minute interview countdown begins only after you enter
                the room.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
