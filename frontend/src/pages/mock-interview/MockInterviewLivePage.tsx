import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Bot,
  Clock,
  Code2,
  GripVertical,
  Info,
  Lightbulb,
  MessageSquare,
  Mic,
  MicOff,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Send,
  Sparkles,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { LockedContentGate } from '@/components/common/LockedContentGate';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { INTERVIEWER_PERSONAS } from '@/data/dsaInterviewScripts';
import { CodeEditorPanel } from '@/features/dsa/CodeEditorPanel';
import { CandidateVideoTile } from '@/features/mock-interview/CandidateVideoTile';
import { ConversationTimelineBar } from '@/features/mock-interview/ConversationTimelineBar';
import { InterviewLobby } from '@/features/mock-interview/InterviewLobby';
import { InterviewerAvatar } from '@/features/mock-interview/InterviewerAvatar';
import { LiveCaptionsBar } from '@/features/mock-interview/LiveCaptionsBar';
import { MeetingControlBar } from '@/features/mock-interview/MeetingControlBar';
import { useContentAccess } from '@/hooks/useContentAccess';
import { useContinuousInterviewVoice } from '@/hooks/useContinuousInterviewVoice';
import { useInterviewMedia } from '@/hooks/useInterviewMedia';
import { getInterviewerEngineStatus } from '@/services/conversationalInterviewerService';
import { interviewOrchestrator } from '@/services/interviewOrchestrator';
import type {
  InterviewMemoryContext,
  StructuredAIInterviewerResponse,
  VoiceConversationState,
} from '@/services/interviewPlatformContracts';
import {
  getInterviewSessionStateLabel,
  isInterviewLobbyState,
  shouldRunInterviewTimer,
} from '@/services/interviewSessionStateMachine';
import { getVoiceConversationStateLabel } from '@/services/voiceConversationStateMachine';
import { createVideoSessionService } from '@/services/videoSessionService';
import { useAppStore } from '@/store/appStore';
import { useAuthStore } from '@/store/authStore';
import { useInterviewSessionStore } from '@/store/interviewSessionStore';
import { useToast } from '@/store/toastStore';
import type {
  InterviewAvatarGender,
  InterviewConfig,
  InterviewTranscriptMessage,
} from '@/types';
import { cn } from '@/utils/cn';
import { formatDuration } from '@/utils/format';
import { storage } from '@/utils/storage';

const FALLBACK_CONFIG: InterviewConfig = {
  role: 'Backend Developer',
  experience: '2–4 years',
  type: 'Full Technical',
  difficulty: 'Medium',
  durationMinutes: 45,
  language: 'Java',
  topics: ['DBMS & Indexing', 'Spring Boot', 'Microservices'],
  avatarGender: 'female',
};

const QUICK_REPLY_SAMPLES = [
  'I have worked with Java, Spring Boot, REST APIs, and microservices handling production order pipelines.',
  'Mostly through REST APIs with circuit breakers and bounded timeouts, though for async event workflows we introduce Kafka.',
  'Kafka appends messages to partitioned logs and tracks consumer offsets; if a consumer crashes before committing, another consumer in the group rebalances and reprocesses with idempotency.',
];

type MobileSectionTab = 'video' | 'chat' | 'code';

export default function MockInterviewLivePage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const recordInterviewReport = useAppStore((s) => s.recordInterviewReport);
  const { canAccessContent } = useContentAccess();
  const { toast } = useToast();

  const engineStatus = useMemo(() => getInterviewerEngineStatus(), []);

  // Centralized 9-state interview session store
  const sessionId = useInterviewSessionStore((s) => s.sessionId);
  const sessionState = useInterviewSessionStore((s) => s.lifecycleState);
  const layoutMode = useInterviewSessionStore((s) => s.layoutMode);
  const captionsEnabled = useInterviewSessionStore((s) => s.captionsEnabled);
  const avatarGender = useInterviewSessionStore((s) => s.avatarGender);
  const initializeLobby = useInterviewSessionStore((s) => s.initializeLobby);
  const setReadyToJoin = useInterviewSessionStore((s) => s.setReadyToJoin);
  const beginConnecting = useInterviewSessionStore((s) => s.beginConnecting);
  const enterInProgress = useInterviewSessionStore((s) => s.enterInProgress);
  const togglePause = useInterviewSessionStore((s) => s.togglePause);
  const beginEnding = useInterviewSessionStore((s) => s.beginEnding);
  const markCompleted = useInterviewSessionStore((s) => s.markCompleted);
  const setLayoutMode = useInterviewSessionStore((s) => s.setLayoutMode);
  const toggleCaptions = useInterviewSessionStore((s) => s.toggleCaptions);
  const setAvatarGender = useInterviewSessionStore((s) => s.setAvatarGender);
  const setVideoSnapshot = useInterviewSessionStore((s) => s.setVideoSnapshot);
  const resetSession = useInterviewSessionStore((s) => s.resetSession);

  const hasSessionAccess = canAccessContent({
    contentId: 'ai-mock-interview-session',
    contentType: 'mock_interview_session',
    isFree: false,
    priceInr: 499,
  });
  const grantedOnEntryRef = useRef(hasSessionAccess);
  if (hasSessionAccess) {
    grantedOnEntryRef.current = true;
  }

  const config = useMemo(
    () => storage.get<InterviewConfig>('active_interview_config', FALLBACK_CONFIG),
    []
  );
  const candidateName = user?.fullName?.trim() || 'Candidate';
  const persona = INTERVIEWER_PERSONAS[avatarGender];

  // Real local browser camera & mic hook
  const media = useInterviewMedia();
  const videoSessionRef = useRef(createVideoSessionService());
  const roomContainerRef = useRef<HTMLDivElement | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);

  // Dynamic Orchestrator Memory & Latest Structured AI Turn
  const [memory, setMemory] = useState<InterviewMemoryContext | null>(null);
  const [latestTurn, setLatestTurn] = useState<StructuredAIInterviewerResponse | null>(null);
  const [messages, setMessages] = useState<InterviewTranscriptMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [aiThinking, setAiThinking] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [avatarExpanded, setAvatarExpanded] = useState(false);
  const [codeValue, setCodeValue] = useState(
    `// ${config.role} Live Coding & Architecture Pad (${config.language})\n// Share your code anytime so the interviewer can review complexity and edge cases.\n\n`
  );
  const [remainingSeconds, setRemainingSeconds] = useState(config.durationMinutes * 60);
  const [endDialogOpen, setEndDialogOpen] = useState(false);
  const [endingSession, setEndingSession] = useState(false);

  const [leftWidthPct, setLeftWidthPct] = useState(50);
  const [isResizing, setIsResizing] = useState(false);
  const [videoRailCollapsed, setVideoRailCollapsed] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileSectionTab>('video');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const releaseMediaRef = useRef(media.releaseAllMedia);
  releaseMediaRef.current = media.releaseAllMedia;
  const remainingSecondsRef = useRef(remainingSeconds);
  remainingSecondsRef.current = remainingSeconds;
  const memoryRef = useRef(memory);
  memoryRef.current = memory;

  const handleOrchestratedTurn = useCallback(
    async (
      transcript: string,
      meta: { source: 'voice' | 'text'; turnIdempotencyKey: string; wasInterruption: boolean }
    ) => {
      const activeSid = sessionId ?? activeSessionIdRef.current;
      const cleanText = transcript.trim();
      if (!cleanText || !activeSid) return null;

      const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const currentStageLabel = memoryRef.current?.currentStage ?? 'Discussion';
      setMessages((prev) => [
        ...prev,
        {
          id: `cand_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          sender: 'candidate',
          stage: meta.wasInterruption ? `${currentStageLabel} (Interrupted)` : currentStageLabel,
          content: cleanText,
          timestamp: nowLabel,
          topic: memoryRef.current?.activeTopic,
        },
      ]);
      setAiThinking(true);
      setShowHint(false);

      try {
        const result = await interviewOrchestrator.submitCandidateAnswer({
          sessionId: activeSid,
          candidateMessage: cleanText,
          remainingMinutes: Math.max(0, Math.ceil(remainingSecondsRef.current / 60)),
          turnIdempotencyKey: meta.turnIdempotencyKey,
        });

        if (result.duplicateIgnored) {
          return { duplicateIgnored: true };
        }

        if (result.response && result.memory) {
          setMemory(result.memory);
          setLatestTurn(result.response);
          setMessages((prev) => [
            ...prev,
            {
              id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              sender: 'ai',
              stage: result.response!.nextInterviewStage,
              content: result.response!.interviewerMessage,
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              questionType: result.response!.questionType,
              topic: result.response!.topic,
              difficulty: result.response!.difficulty,
            },
          ]);
          return {
            interviewerMessage: result.response.interviewerMessage,
            turnId: `turn_${Date.now()}`,
            shouldSpeak: true,
            expressionDirective: result.response.expressionDirective,
          };
        }
        return null;
      } finally {
        setAiThinking(false);
      }
    },
    [sessionId]
  );

  // Unified Continuous Hands-Free Voice + VAD + Real-Time Avatar Engine
  const {
    snapshot: voice,
    isLobbyPreviewSpeaking,
    previewLobbyVoice,
    stopPreviewLobbyVoice,
    startVoiceSession,
    speakResponse,
    submitTextFallback,
    interruptInterviewer,
    toggleSpeaker,
    attachAvatarVideoElement,
    attachAvatarAudioElement,
    reconnectAvatar,
    endVoiceSession,
    cleanupSpeech,
  } = useContinuousInterviewVoice({
    avatarGender,
    micStream: media.stream,
    micEnabled: media.micEnabled,
    micPermission: media.micPermission,
    isPaused: sessionState === 'PAUSED',
    onAutoSubmitAnswer: handleOrchestratedTurn,
  });

  const cleanupSpeechRef = useRef(cleanupSpeech);
  cleanupSpeechRef.current = cleanupSpeech;

  const isSpeaking = voice.isInterviewerSpeaking;
  const isListening = voice.isListening;
  const isBusyThinking = aiThinking || voice.isProcessing;
  const liveInterim = voice.liveTranscriptPreview;
  const speakerEnabled = voice.speakerEnabled;
  const ttsSupported = voice.ttsSupported;
  const sttSupported = voice.sttSupported;
  const speechEnergy = voice.speechEnergy;
  const visemeShape = voice.visemeShape;
  const currentSpokenText = voice.currentSpokenText;
  const micError = voice.voiceError ?? media.mediaError;

  // Enter Pre-Interview Lobby first (`DEVICE_SETUP` -> `READY_TO_JOIN`)
  useEffect(() => {
    initializeLobby(config.avatarGender ?? 'female');
    const timer = window.setTimeout(() => {
      setReadyToJoin();
    }, 150);

    return () => {
      window.clearTimeout(timer);
      cleanupSpeechRef.current();
      releaseMediaRef.current();
      void videoSessionRef.current.disconnect();
      if (activeSessionIdRef.current) {
        interviewOrchestrator.disposeSession(activeSessionIdRef.current);
      }
      resetSession();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    videoSessionRef.current.attachLocalStream(media.stream);
    if (sessionState === 'IN_PROGRESS' || sessionState === 'PAUSED') {
      setVideoSnapshot(videoSessionRef.current.getSnapshot());
    }
  }, [media.stream, sessionState, setVideoSnapshot]);

  // Countdown runs ONLY in `IN_PROGRESS`
  useEffect(() => {
    if (!shouldRunInterviewTimer(sessionState)) return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sessionState]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!isResizing) return;
    const handleMove = (e: MouseEvent) => {
      const container = roomContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const rawPct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftWidthPct(Math.max(32, Math.min(64, Math.round(rawPct))));
    };
    const handleUp = () => setIsResizing(false);
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [isResizing]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isBusyThinking, liveInterim]);

  const handleJoinInterviewNow = async () => {
    if (sessionState === 'CONNECTING' || sessionState === 'IN_PROGRESS') return;

    stopPreviewLobbyVoice();
    const localSessionId = `conv_tech_${Date.now()}`;
    activeSessionIdRef.current = localSessionId;
    beginConnecting(localSessionId);

    const micReady = await media.ensureMicrophoneReadyForInterview();

    const { response, memory: initialMemory } = await interviewOrchestrator.startInterview({
      sessionId: localSessionId,
      candidateName,
      interviewerName: persona.name,
      avatarGender,
      config: { ...config, avatarGender },
    });

    const avatarRoomId = interviewOrchestrator.getBackendInterviewId(localSessionId) ?? localSessionId;

    await startVoiceSession({
      sessionId: avatarRoomId,
      personaName: persona.name,
      initialStream: micReady.stream,
      initialMicPermission: micReady.micPermission,
      initialMicEnabled: micReady.micEnabled,
    });

    const snapshot = await videoSessionRef.current.connect({
      sessionId: avatarRoomId,
      candidateId: user?.id ?? 'candidate',
      localStream: micReady.stream,
    });

    setMemory(initialMemory);
    setLatestTurn(response);
    setMessages([
      {
        id: `ai_open_${Date.now()}`,
        sender: 'ai',
        stage: response.nextInterviewStage,
        content: response.interviewerMessage,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        questionType: response.questionType,
        topic: response.topic,
        difficulty: response.difficulty,
      },
    ]);

    enterInProgress(snapshot);
    void speakResponse(response.interviewerMessage, {
      turnId: 'opening_tech',
      expressionDirective: response.expressionDirective,
    });
  };

  const handleLeaveLobby = () => {
    stopPreviewLobbyVoice();
    cleanupSpeech();
    media.releaseAllMedia();
    void videoSessionRef.current.disconnect();
    resetSession();
    navigate('/mock-interview/configure');
  };

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      toast({
        title: 'Fullscreen unavailable',
        description: 'Your browser blocked fullscreen mode for this window.',
      });
    }
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? draft).trim();
    if (!text || isBusyThinking) return;
    if (!overrideText) setDraft('');
    await submitTextFallback(text);
  };

  const handleShareCodeSnapshot = async () => {
    const activeSid = sessionId ?? activeSessionIdRef.current;
    if (!activeSid || isBusyThinking) return;

    await interruptInterviewer();

    const snippetLines = codeValue.trim().split('\n').length;
    setMessages((prev) => [
      ...prev,
      {
        id: `cand_code_${Date.now()}`,
        sender: 'candidate',
        stage: 'Code Walkthrough',
        content: `[Shared ${config.language} code snippet — ${snippetLines} lines in the coding pad]`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    setAiThinking(true);

    const result = await interviewOrchestrator.handleCodeEvent({
      sessionId: activeSid,
      problemTitle: `${config.role} Live Coding Exercise`,
      problemStatement: latestTurn?.question ?? 'Live coding walkthrough',
      language: config.language,
      sourceCode: codeValue,
      action: 'snapshot',
      executionResult: null,
      remainingMinutes: Math.max(0, Math.ceil(remainingSeconds / 60)),
    });

    if (result.response && result.memory) {
      setMemory(result.memory);
      setLatestTurn(result.response);
      setMessages((prev) => [
        ...prev,
        {
          id: `ai_code_${Date.now()}`,
          sender: 'ai',
          stage: result.response!.nextInterviewStage,
          content: result.response!.interviewerMessage,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          questionType: result.response!.questionType,
          topic: result.response!.topic,
          difficulty: result.response!.difficulty,
        },
      ]);
      void speakResponse(result.response.interviewerMessage, {
        expressionDirective: result.response.expressionDirective,
      });
    }
    setAiThinking(false);
  };

  const handleReplayLastAI = () => {
    const lastAI = [...messages].reverse().find((m) => m.sender === 'ai');
    if (!lastAI) return;
    if (!speakerEnabled) toggleSpeaker();
    void speakResponse(lastAI.content);
  };

  const handleEndInterview = async () => {
    if (endingSession) return;
    setEndingSession(true);
    beginEnding();

    // Guaranteed release of ALL speech synthesis, recognition, VAD, avatar stream, webcam & mic tracks
    await endVoiceSession();
    media.releaseAllMedia();
    await videoSessionRef.current.disconnect();
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    }

    const activeSid = sessionId ?? activeSessionIdRef.current;
    const elapsedMinutes = Math.max(
      1,
      Math.round((config.durationMinutes * 60 - remainingSeconds) / 60)
    );

    const report = activeSid
      ? await interviewOrchestrator.evaluateCompletedInterview({
          sessionId: activeSid,
          durationSpentMinutes: elapsedMinutes,
          finalCode: codeValue,
          finalLanguage: config.language,
        })
      : null;

    if (activeSid) {
      interviewOrchestrator.disposeSession(activeSid);
    }

    if (report) {
      recordInterviewReport(report);
      void useAppStore.getState().syncFromBackend();
      markCompleted();
      toast({
        tone: 'success',
        title: 'Evidence-Based Interview Report Ready',
        description:
          report.verdict === 'Insufficient Evidence'
            ? 'Session saved with Insufficient Evidence notice. Camera & mic released.'
            : `Overall Score: ${report.overallScore}/100 (${report.verdict}). Camera & mic released.`,
      });
      navigate(`/mock-interview/report/${report.id}`, { replace: true });
    } else {
      markCompleted();
      navigate('/mock-interview', { replace: true });
    }
  };

  const handleChangeLobbyPersona = (nextGender: InterviewAvatarGender) => {
    stopPreviewLobbyVoice();
    setAvatarGender(nextGender);
  };

  if (!grantedOnEntryRef.current) {
    return (
      <div className="min-h-screen bg-background p-6">
        <LockedContentGate
          content={{
            contentId: 'ai-mock-interview-session',
            contentType: 'mock_interview_session',
            isFree: false,
            priceInr: 499,
          }}
          title="AI Mock Interview Session Locked"
          description="You have used your complimentary starter interview session. Unlock the 5-Interview Pack (₹499) or upgrade to InterviewPilot Pro to enter live mock rooms."
          backHref="/mock-interview"
          backLabel="Back to Mock Interview Studio"
          ctaLabel="Unlock 5-Interview Pack · ₹499"
          checkoutOverride={{
            itemId: 'interview-pack-5',
            itemTitle: 'AI Mock Interview 5-Pack',
            itemType: 'Interview Pack',
            contentType: 'interview_pack',
            amountInr: 499,
            description: 'Adds 5 full-length AI Mock Interview session credits immediately.',
            onStartActionLabel: 'Open Pre-Interview Lobby',
          }}
        >
          <div />
        </LockedContentGate>
      </div>
    );
  }

  // Stage 1: Google Meet-inspired Pre-Interview Lobby
  if (isInterviewLobbyState(sessionState) || sessionState === 'CONNECTING') {
    return (
      <InterviewLobby
        candidateName={candidateName}
        config={{ ...config, avatarGender }}
        sessionState={sessionState}
        avatarGender={avatarGender}
        onChangeAvatarGender={handleChangeLobbyPersona}
        mediaSupported={media.isSupported}
        stream={media.stream}
        cameraEnabled={media.cameraEnabled}
        micEnabled={media.micEnabled}
        cameraPermission={media.cameraPermission}
        micPermission={media.micPermission}
        audioLevel={media.audioLevel}
        videoDevices={media.videoDevices}
        audioInputDevices={media.audioInputDevices}
        audioOutputDevices={media.audioOutputDevices}
        selectedVideoDeviceId={media.selectedVideoDeviceId}
        selectedAudioInputId={media.selectedAudioInputId}
        selectedAudioOutputId={media.selectedAudioOutputId}
        mediaError={media.mediaError}
        onEnableCameraAndMic={media.enableCameraAndMic}
        onToggleCamera={media.toggleCamera}
        onToggleMic={media.toggleMic}
        onSelectVideoDevice={media.selectVideoDevice}
        onSelectAudioInput={media.selectAudioInputDevice}
        onSelectAudioOutput={media.selectAudioOutputDevice}
        onRefreshDevices={media.refreshDevices}
        onJoinInterview={() => void handleJoinInterviewNow()}
        onBack={handleLeaveLobby}
        isInterviewerSpeaking={isLobbyPreviewSpeaking}
        onTestInterviewerVoice={() =>
          previewLobbyVoice(
            `Hello ${candidateName.split(' ')[0]}, I am ${persona.name}. Ready to host your ${config.type} interview for ${config.role}.`
          )
        }
      />
    );
  }

  const latestAIMessage = [...messages].reverse().find((m) => m.sender === 'ai');
  const activeCaptionSpeaker = liveInterim
    ? candidateName
    : isSpeaking || currentSpokenText
      ? persona.name
      : latestAIMessage
        ? persona.name
        : null;
  const activeCaptionText =
    liveInterim || currentSpokenText || latestAIMessage?.content || null;

  const isVideoFocused = layoutMode === 'video';
  const isCodingFocused = layoutMode === 'coding';
  const timerUrgent = remainingSeconds <= 60;

  return (
    <div className="dark flex min-h-screen w-full flex-col bg-[#080C17] text-slate-100">
      {/* Slim Room Top Bar */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0B1120]/95 px-3 py-2.5 backdrop-blur-xl sm:px-5">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#7657F6] to-[#22D3EE] text-white shadow-glow">
              <Bot className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="truncate text-xs font-bold text-white sm:text-sm">
                  {config.role} · {config.type}
                </h1>
                <Badge variant="outline" className="border-white/15 text-[10px] text-slate-200">
                  {config.experience}
                </Badge>
                <Badge
                  variant={engineStatus.isRealAIConfigured ? 'success' : 'warning'}
                  className="text-[10px]"
                  title={engineStatus.providerSummary}
                >
                  {engineStatus.shortBadge}
                </Badge>
                <Badge variant="accent" className="hidden text-[10px] md:inline-flex">
                  {getInterviewSessionStateLabel(sessionState)}
                </Badge>
              </div>
              <p className="truncate text-[11px] text-slate-400">
                Topic:{' '}
                <span className="font-medium text-slate-200">
                  {memory?.activeTopic ?? 'Technical Discussion'}
                </span>{' '}
                · Turn {memory?.turnCount ?? 0}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isVideoFocused && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setVideoRailCollapsed((v) => !v)}
                className="hidden h-8 border-white/15 bg-white/5 px-2.5 text-[11px] text-slate-200 hover:bg-white/10 lg:inline-flex"
              >
                {videoRailCollapsed ? (
                  <>
                    <PanelLeftOpen className="h-3.5 w-3.5" />
                    Show Video
                  </>
                ) : (
                  <>
                    <PanelLeftClose className="h-3.5 w-3.5" />
                    Collapse Video
                  </>
                )}
              </Button>
            )}

            <div
              className={cn(
                'flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-xs font-bold sm:text-sm',
                sessionState === 'PAUSED'
                  ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                  : timerUrgent
                    ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                    : 'border-[#7657F6]/40 bg-[#7657F6]/15 text-[#22D3EE]'
              )}
            >
              <Clock className="h-3.5 w-3.5" />
              {formatDuration(remainingSeconds)}
            </div>
          </div>
        </div>

        {/* Mobile Tab Switcher */}
        <div className="mt-2.5 flex items-center gap-1.5 lg:hidden">
          {(
            [
              { id: 'video', label: 'Video', icon: Video },
              { id: 'chat', label: 'Conversation', icon: MessageSquare },
              { id: 'code', label: 'Code Pad', icon: Code2 },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMobileTab(tab.id)}
                className={cn(
                  'flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold',
                  mobileTab === tab.id
                    ? 'border-[#7657F6] bg-[#7657F6]/20 text-white'
                    : 'border-white/10 bg-white/5 text-slate-400'
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main
        ref={roomContainerRef}
        className="mx-auto flex w-full max-w-[1680px] flex-1 flex-col gap-3 p-3 sm:p-4 lg:flex-row lg:gap-0 lg:overflow-hidden"
      >
        {isVideoFocused ? (
          <div className="grid flex-1 gap-4 lg:grid-cols-12">
            <div className="flex flex-col justify-between gap-3.5 lg:col-span-8">
              <div className={cn('grid gap-4', avatarExpanded ? 'grid-cols-1' : 'md:grid-cols-2')}>
                <InterviewerAvatar
                  gender={avatarGender}
                  isSpeaking={isSpeaking}
                  isListening={isListening}
                  isThinking={isBusyThinking}
                  conversationState={voice.conversationState}
                  avatarExpression={voice.avatarExpression}
                  avatarSnapshot={voice.avatarSnapshot}
                  onAttachVideoElement={attachAvatarVideoElement}
                  onAttachAudioElement={attachAvatarAudioElement}
                  onReconnectAvatar={() => void reconnectAvatar()}
                  speechEnergy={speechEnergy}
                  visemeShape={visemeShape}
                  onInterruptSpeech={() => void interruptInterviewer()}
                  isExpanded={avatarExpanded}
                  onToggleExpand={() => setAvatarExpanded((v) => !v)}
                  variant="tile"
                />
                <CandidateVideoTile
                  candidateName={candidateName}
                  stream={media.stream}
                  cameraEnabled={media.cameraEnabled}
                  micEnabled={media.micEnabled}
                  cameraPermission={media.cameraPermission}
                  micPermission={media.micPermission}
                  audioLevel={media.audioLevel}
                  connectionLabel={voice.micStatusLabel}
                  isFullscreen={isFullscreen}
                  onToggleFullscreen={() => void handleToggleFullscreen()}
                />
              </div>

              <LiveCaptionsBar
                visible={captionsEnabled}
                speaker={activeCaptionSpeaker}
                text={activeCaptionText}
                isLiveInterim={Boolean(liveInterim)}
              />

              <ConversationTimelineBar
                memory={memory}
                latestTurn={latestTurn}
                isRealAIConfigured={engineStatus.isRealAIConfigured}
              />
            </div>

            <div className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0E1526] lg:col-span-4 lg:max-h-[calc(100vh-148px)]">
              <TechnicalChatPanel
                personaName={persona.name}
                latestTurn={latestTurn}
                messages={messages}
                aiThinking={isBusyThinking}
                conversationState={voice.conversationState}
                micStatusLabel={voice.micStatusLabel}
                isNaturalPause={voice.isNaturalPause}
                longSilenceNotice={voice.longSilenceNotice}
                showHint={showHint}
                setShowHint={setShowHint}
                draft={draft}
                setDraft={setDraft}
                interimTranscript={liveInterim}
                micError={micError}
                ttsSupported={ttsSupported}
                sttSupported={sttSupported}
                isSpeaking={isSpeaking}
                isMicMuted={!media.micEnabled}
                isRealAIConfigured={engineStatus.isRealAIConfigured}
                onSend={(txt) => void handleSend(txt)}
                onReplayLast={handleReplayLastAI}
                onInterruptSpeech={() => void interruptInterviewer()}
                chatEndRef={chatEndRef}
              />
            </div>
          </div>
        ) : (
          <>
            {/* Left: Video Tiles + Captions + Timeline + Chat Transcript */}
            {!videoRailCollapsed && (
              <section
                style={
                  {
                    '--tech-left-w': `${isCodingFocused ? 34 : leftWidthPct}%`,
                  } as CSSProperties
                }
                className={cn(
                  'flex flex-col gap-2.5 lg:w-[var(--tech-left-w)] lg:max-h-[calc(100vh-148px)] lg:shrink-0',
                  mobileTab === 'code' && 'hidden lg:flex'
                )}
              >
                <div
                  className={cn(
                    'grid gap-2.5',
                    mobileTab === 'chat' && 'hidden lg:grid',
                    avatarExpanded || isCodingFocused
                      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-1'
                      : 'grid-cols-1 sm:grid-cols-2'
                  )}
                >
                  <InterviewerAvatar
                    gender={avatarGender}
                    isSpeaking={isSpeaking}
                    isListening={isListening}
                    isThinking={isBusyThinking}
                    conversationState={voice.conversationState}
                    avatarExpression={voice.avatarExpression}
                    avatarSnapshot={voice.avatarSnapshot}
                    onAttachVideoElement={attachAvatarVideoElement}
                  onAttachAudioElement={attachAvatarAudioElement}
                    onReconnectAvatar={() => void reconnectAvatar()}
                    speechEnergy={speechEnergy}
                    visemeShape={visemeShape}
                    onInterruptSpeech={() => void interruptInterviewer()}
                    isExpanded={avatarExpanded}
                    onToggleExpand={() => setAvatarExpanded((v) => !v)}
                    variant="tile"
                    compact={isCodingFocused && !avatarExpanded}
                  />
                  <CandidateVideoTile
                    candidateName={candidateName}
                    stream={media.stream}
                    cameraEnabled={media.cameraEnabled}
                    micEnabled={media.micEnabled}
                    cameraPermission={media.cameraPermission}
                    micPermission={media.micPermission}
                    audioLevel={media.audioLevel}
                    connectionLabel={voice.micStatusLabel}
                    isFullscreen={isFullscreen}
                    onToggleFullscreen={() => void handleToggleFullscreen()}
                    compact={isCodingFocused}
                  />
                </div>

                <LiveCaptionsBar
                  visible={captionsEnabled}
                  speaker={activeCaptionSpeaker}
                  text={activeCaptionText}
                  isLiveInterim={Boolean(liveInterim)}
                />

                <ConversationTimelineBar
                  memory={memory}
                  latestTurn={latestTurn}
                  isRealAIConfigured={engineStatus.isRealAIConfigured}
                  compact
                />

                <div
                  className={cn(
                    'flex min-h-[250px] flex-1 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0E1526]',
                    mobileTab === 'video' && 'hidden lg:flex'
                  )}
                >
                  <TechnicalChatPanel
                    personaName={persona.name}
                    latestTurn={latestTurn}
                    messages={messages}
                    aiThinking={isBusyThinking}
                    conversationState={voice.conversationState}
                    micStatusLabel={voice.micStatusLabel}
                    isNaturalPause={voice.isNaturalPause}
                    longSilenceNotice={voice.longSilenceNotice}
                    showHint={showHint}
                    setShowHint={setShowHint}
                    draft={draft}
                    setDraft={setDraft}
                    interimTranscript={liveInterim}
                    micError={micError}
                    ttsSupported={ttsSupported}
                    sttSupported={sttSupported}
                    isSpeaking={isSpeaking}
                    isMicMuted={!media.micEnabled}
                    isRealAIConfigured={engineStatus.isRealAIConfigured}
                    onSend={(txt) => void handleSend(txt)}
                    onReplayLast={handleReplayLastAI}
                    onInterruptSpeech={() => void interruptInterviewer()}
                    chatEndRef={chatEndRef}
                  />
                </div>
              </section>
            )}

            {/* Desktop Drag Resizer */}
            {!videoRailCollapsed && !isCodingFocused && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize video and coding panels"
                onMouseDown={() => setIsResizing(true)}
                className="group hidden w-3 shrink-0 cursor-col-resize items-center justify-center lg:flex"
              >
                <div
                  className={cn(
                    'flex h-12 w-1.5 items-center justify-center rounded-full bg-white/10 transition-colors group-hover:bg-[#7657F6]',
                    isResizing && 'bg-[#22D3EE]'
                  )}
                >
                  <GripVertical className="h-3.5 w-3.5 text-slate-400" />
                </div>
              </div>
            )}

            {/* Right: Integrated Coding Pad */}
            <section
              className={cn(
                'flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0E1526] lg:max-h-[calc(100vh-148px)]',
                mobileTab !== 'code' && 'hidden lg:flex'
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#11192D] px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <Code2 className="h-4 w-4 text-[#22D3EE]" />
                  <span className="text-xs font-semibold text-white">
                    Live Coding &amp; Architecture Pad ({config.language})
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={aiThinking}
                  onClick={() => void handleShareCodeSnapshot()}
                  className="h-8 border-white/15 bg-white/5 text-xs text-slate-200 hover:bg-white/10"
                >
                  Share Code for AI Review
                </Button>
              </div>

              <div className="flex-1 min-h-[380px]">
                <CodeEditorPanel
                  value={codeValue}
                  onChange={setCodeValue}
                  language={config.language}
                  height="100%"
                  forceDark
                />
              </div>

              <div className="border-t border-white/10 bg-[#10172A] px-4 py-2 text-[11px] text-slate-400 flex items-center justify-between gap-2">
                <span>
                  Adaptive Bar:{' '}
                  <strong className="text-slate-200">
                    {memory?.currentDifficulty ?? config.difficulty}
                  </strong>
                </span>
                <span>
                  {engineStatus.isRealAIConfigured
                    ? 'Connected to live backend AI interviewer'
                    : 'DEMO MODE · Contextual rule-based follow-ups'}
                </span>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Pinned Picture-in-Picture Interviewer Video so the AI Interviewer stays visible when left rail collapses */}
      {videoRailCollapsed && !isVideoFocused && (
        <div className="fixed bottom-20 right-5 z-20 hidden w-64 shadow-2xl lg:block">
          <InterviewerAvatar
            gender={avatarGender}
            isSpeaking={isSpeaking}
            isListening={isListening}
            isThinking={isBusyThinking}
            conversationState={voice.conversationState}
            avatarExpression={voice.avatarExpression}
            avatarSnapshot={voice.avatarSnapshot}
            onAttachVideoElement={attachAvatarVideoElement}
                  onAttachAudioElement={attachAvatarAudioElement}
            onReconnectAvatar={() => void reconnectAvatar()}
            speechEnergy={speechEnergy}
            visemeShape={visemeShape}
            onInterruptSpeech={() => void interruptInterviewer()}
            isExpanded={false}
            onToggleExpand={() => setVideoRailCollapsed(false)}
            variant="tile"
            compact
          />
        </div>
      )}

      {/* Google Meet Bottom Control Bar */}
      <MeetingControlBar
        sessionState={sessionState}
        cameraEnabled={media.cameraEnabled}
        micEnabled={media.micEnabled}
        cameraPermission={media.cameraPermission}
        micPermission={media.micPermission}
        speakerEnabled={speakerEnabled}
        isInterviewerSpeaking={isSpeaking}
        captionsEnabled={captionsEnabled}
        layoutMode={layoutMode}
        isFullscreen={isFullscreen}
        showCodingLayoutOption
        onToggleMic={() => void media.toggleMic()}
        onToggleCamera={() => void media.toggleCamera()}
        onToggleSpeaker={toggleSpeaker}
        onInterruptSpeech={() => void interruptInterviewer()}
        onToggleCaptions={toggleCaptions}
        onChangeLayout={(mode) => {
          setLayoutMode(mode);
          if (mode !== 'coding') setVideoRailCollapsed(false);
        }}
        onTogglePause={togglePause}
        onToggleFullscreen={() => void handleToggleFullscreen()}
        onRequestEndInterview={() => setEndDialogOpen(true)}
      />

      <ConfirmDialog
        open={endDialogOpen}
        onOpenChange={setEndDialogOpen}
        title="End Interview & Generate Evidence Report?"
        description="Ending the session now will immediately release your camera and microphone, stop voice output and avatar streaming, and generate an evidence-based 8-dimension competency report from your actual transcript."
        confirmLabel="End & View Report"
        destructive
        onConfirm={() => void handleEndInterview()}
      />
    </div>
  );
}

interface TechnicalChatPanelProps {
  personaName: string;
  latestTurn: StructuredAIInterviewerResponse | null;
  messages: InterviewTranscriptMessage[];
  aiThinking: boolean;
  conversationState: VoiceConversationState;
  micStatusLabel: string;
  isNaturalPause: boolean;
  longSilenceNotice: boolean;
  showHint: boolean;
  setShowHint: (fn: (v: boolean) => boolean) => void;
  draft: string;
  setDraft: (val: string) => void;
  interimTranscript: string;
  micError: string | null;
  ttsSupported: boolean;
  sttSupported: boolean;
  isSpeaking: boolean;
  isMicMuted: boolean;
  isRealAIConfigured: boolean;
  onSend: (override?: string) => void;
  onReplayLast: () => void;
  onInterruptSpeech: () => void;
  chatEndRef: React.RefObject<HTMLDivElement>;
}

function TechnicalChatPanel({
  personaName,
  latestTurn,
  messages,
  aiThinking,
  conversationState,
  micStatusLabel,
  isNaturalPause,
  longSilenceNotice,
  showHint,
  setShowHint,
  draft,
  setDraft,
  interimTranscript,
  micError,
  ttsSupported,
  sttSupported,
  isSpeaking,
  isMicMuted,
  isRealAIConfigured,
  onSend,
  onReplayLast,
  onInterruptSpeech,
  chatEndRef,
}: TechnicalChatPanelProps) {
  const isCandidateSpeaking = conversationState === 'CANDIDATE_SPEAKING';
  const isHandsFreeListening = conversationState === 'WAITING_FOR_CANDIDATE';
  const isRecovering = conversationState === 'RECOVERING';

  return (
    <>
      <div className="border-b border-white/10 bg-[#11192D] px-3.5 py-2 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
            <MessageSquare className="h-3.5 w-3.5 text-[#22D3EE]" />
            Conversation
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {latestTurn?.coachHint && (
              <button
                type="button"
                onClick={() => setShowHint((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/20"
              >
                <Lightbulb className="h-3 w-3" />
                {showHint ? 'Hide Hint' : 'Hint'}
              </button>
            )}

            {/* Authoritative Hands-Free Conversation & Mic Status Pill (NO manual Detect button!) */}
            <span
              title={getVoiceConversationStateLabel(conversationState)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold',
                isCandidateSpeaking
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                  : isHandsFreeListening && !isMicMuted && sttSupported
                    ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-300'
                    : isMicMuted
                      ? 'border-rose-500/45 bg-rose-500/15 text-rose-200'
                      : aiThinking
                        ? 'border-[#7657F6]/50 bg-[#7657F6]/15 text-[#C4B5FD]'
                        : 'border-white/15 bg-white/5 text-slate-300'
              )}
            >
              {isMicMuted ? (
                <MicOff className="h-3 w-3" />
              ) : (
                <Radio
                  className={cn(
                    'h-3 w-3',
                    (isCandidateSpeaking || isHandsFreeListening) && 'animate-pulse text-emerald-400'
                  )}
                />
              )}
              {micStatusLabel}
            </span>

            {isSpeaking ? (
              <button
                type="button"
                onClick={onInterruptSpeech}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-200"
              >
                <VolumeX className="h-3 w-3" />
                Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={onReplayLast}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-semibold text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <Volume2 className="h-3 w-3 text-[#22D3EE]" />
                Replay
              </button>
            )}
          </div>
        </div>

        {showHint && latestTurn?.coachHint && (
          <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
            Coach Tip: {latestTurn.coachHint}
          </p>
        )}
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={cn(
              'flex flex-col gap-1',
              msg.sender === 'candidate' ? 'items-end' : 'items-start'
            )}
          >
            <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
              <span className="font-semibold text-slate-300">
                {msg.sender === 'ai' ? personaName.split(' ')[0] : 'You'}
              </span>
              {msg.topic && (
                <>
                  <span>·</span>
                  <span className="text-[#C4B5FD]">{msg.topic}</span>
                </>
              )}
              <span>·</span>
              <span>{msg.timestamp}</span>
            </div>
            <div
              className={cn(
                'max-w-[92%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed',
                msg.sender === 'candidate'
                  ? 'rounded-br-sm bg-[#7657F6] text-white'
                  : 'rounded-bl-sm border border-white/10 bg-[#141D35] text-slate-100'
              )}
            >
              {msg.content}
            </div>
          </div>
        ))}
        {interimTranscript && (
          <div className="flex flex-col items-end gap-1">
            <span className="flex items-center gap-1 text-[10px] text-emerald-400">
              <Mic className="h-3 w-3 animate-pulse" />
              {isNaturalPause
                ? 'Natural pause detected — keep speaking or pause to submit...'
                : 'Speaking (auto-submits when you finish)...'}
            </span>
            <div className="max-w-[92%] rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs italic text-emerald-200">
              {interimTranscript}
            </div>
          </div>
        )}
        {isMicMuted && !isSpeaking && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
            Your microphone is muted — {personaName.split(' ')[0]} cannot hear you. Unmute in the
            bottom bar to speak, or type your response below.
          </div>
        )}
        {isRecovering && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
            Reconnecting voice channel — your interview context is preserved.
          </div>
        )}
        {longSilenceNotice && !interimTranscript && !aiThinking && !isSpeaking && !isMicMuted && (
          <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[11px] text-slate-300">
            Take your time — speak naturally whenever you&apos;re ready, or type your response below.
          </div>
        )}
        {aiThinking && (
          <div className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#141D35] px-3 py-2 text-xs text-slate-300">
            <Sparkles className="h-3.5 w-3.5 animate-pulse text-[#22D3EE]" />
            {conversationState === 'AI_THINKING'
              ? `${personaName.split(' ')[0]} is thinking about the next question...`
              : `${personaName.split(' ')[0]} is evaluating your answer...`}
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      <div className="border-t border-white/10 bg-[#11192D] p-3 space-y-2">
        {micError && (
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-200">
            {micError}
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {QUICK_REPLY_SAMPLES.map((sample, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setDraft(sample)}
                className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[10px] text-slate-300 hover:border-[#7657F6]/60 hover:text-white"
              >
                Sample #{idx + 1}
              </button>
            ))}
          </div>
          <span className="hidden items-center gap-1 text-[10px] text-slate-400 sm:inline-flex shrink-0">
            <Info className="h-3 w-3" />
            {sttSupported ? 'Hands-Free VAD' : 'Text Fallback'} · {ttsSupported ? 'Voice' : 'Text'} ·{' '}
            {isRealAIConfigured ? 'AI Live' : 'DEMO MODE'}
          </span>
        </div>

        <div className="flex gap-2">
          <Textarea
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                onSend();
              }
            }}
            placeholder={
              !isMicMuted && sttSupported
                ? 'Just speak naturally — or type a fallback answer here (Enter to send)...'
                : 'Type your technical answer here (Enter to send)...'
            }
            className="min-h-[54px] resize-none border-white/15 bg-[#080C17] text-xs text-white placeholder:text-slate-500"
          />
          <Button
            type="button"
            variant="gradient"
            className="h-auto px-3.5"
            disabled={!draft.trim() || aiThinking}
            onClick={() => onSend()}
            aria-label="Send response"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </>
  );
}
