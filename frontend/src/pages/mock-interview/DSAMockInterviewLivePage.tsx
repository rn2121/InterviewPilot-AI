import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  GripVertical,
  HelpCircle,
  History,
  Info,
  Lightbulb,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Radio,
  RotateCcw,
  Send,
  Sparkles,
  Terminal,
  Upload,
  Video,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { LockedContentGate } from '@/components/common/LockedContentGate';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  DSA_INTERVIEW_LANGUAGES,
  DSA_INTERVIEW_STAGES,
  INTERVIEWER_PERSONAS,
  normalizeDSALanguage,
  selectDSAProblemForConfig,
  type DSASupportedLanguage,
} from '@/data/dsaInterviewScripts';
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
import {
  executeProtectedDSACode,
  requestProtectedGuidingHint,
} from '@/services/dsaProblemBankService';
import { sanitizeCodeEventForInterviewer } from '@/services/interviewContextService';
import { interviewOrchestrator } from '@/services/interviewOrchestrator';
import type {
  CodeExecutionResult,
  CodeExecutionStatus,
  CodeSnapshot,
  DSAInterviewStageId,
  InterviewMemoryContext,
  StructuredAIInterviewerResponse,
  VoiceConversationState,
} from '@/services/interviewPlatformContracts';
import {
  getInterviewSessionStateLabel,
  isDSAProblemRevealedStage,
  isInterviewLobbyState,
  shouldRunCodingRoundTimer,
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

const FALLBACK_DSA_CONFIG: InterviewConfig = {
  role: 'Software Engineer',
  experience: '2–4 years',
  type: 'DSA',
  difficulty: 'Medium',
  durationMinutes: 45,
  language: 'Java',
  topics: ['Arrays & Strings', 'Problem Solving'],
  avatarGender: 'female',
};

type WorkspaceBottomTab = 'testcases' | 'console' | 'history';
type ProblemDrawerTab = 'scenario' | 'stages';
type MobileSectionTab = 'video' | 'problem' | 'code';

export default function DSAMockInterviewLivePage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const recordInterviewReport = useAppStore((s) => s.recordInterviewReport);
  const { canAccessContent } = useContentAccess();
  const { toast } = useToast();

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

  const config = useMemo<InterviewConfig>(() => {
    const saved = storage.get<InterviewConfig>('active_interview_config', FALLBACK_DSA_CONFIG);
    return {
      ...FALLBACK_DSA_CONFIG,
      ...saved,
      type: 'DSA',
      language: normalizeDSALanguage(saved.language),
    };
  }, []);

  const candidateName = user?.fullName?.trim() || 'Candidate';
  // Candidate-safe projection ONLY — contains ZERO referenceSolution, hiddenTestCases, hints, or Big-O answers
  const problem = useMemo(() => selectDSAProblemForConfig(config), [config]);
  const persona = INTERVIEWER_PERSONAS[avatarGender];
  const engineStatus = useMemo(() => getInterviewerEngineStatus(), []);

  // Real local browser camera + microphone hook (never auto-requests before explicit user click)
  const media = useInterviewMedia();
  const videoSessionRef = useRef(createVideoSessionService());
  const roomContainerRef = useRef<HTMLDivElement | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);

  // Conversation-First 11-Stage DSA State
  const [memory, setMemory] = useState<InterviewMemoryContext | null>(null);
  const [latestTurn, setLatestTurn] = useState<StructuredAIInterviewerResponse | null>(null);
  const [currentStage, setCurrentStage] = useState<DSAInterviewStageId>('WELCOME');
  const [completedStages, setCompletedStages] = useState<DSAInterviewStageId[]>([]);
  const [messages, setMessages] = useState<InterviewTranscriptMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [aiThinking, setAiThinking] = useState(false);
  const [avatarExpanded, setAvatarExpanded] = useState(false);

  // Explicit opt-in guiding hints (NEVER displayed automatically!)
  const [requestedHints, setRequestedHints] = useState<string[]>([]);
  const [hasMoreHints, setHasMoreHints] = useState(true);

  // Blank Monaco Coding Workspace (ONLY minimal function signatures — ZERO solutions!)
  const [language, setLanguage] = useState<DSASupportedLanguage>(
    normalizeDSALanguage(config.language)
  );
  const [codeByLang, setCodeByLang] = useState<Record<DSASupportedLanguage, string>>(() => ({
    ...problem.starterCodeByLanguage,
  }));
  const [executionStatus, setExecutionStatus] = useState<CodeExecutionStatus>('Idle');
  const [latestExecution, setLatestExecution] = useState<CodeExecutionResult | null>(null);
  const [codeSnapshots, setCodeSnapshots] = useState<CodeSnapshot[]>([]);
  const [bottomTab, setBottomTab] = useState<WorkspaceBottomTab>('testcases');
  const [selectedCaseIndex, setSelectedCaseIndex] = useState(0);

  // Multi-panel resizable / collapsible UX state
  const [leftWidthPct, setLeftWidthPct] = useState(40);
  const [isResizing, setIsResizing] = useState(false);
  const [videoRailCollapsed, setVideoRailCollapsed] = useState(false);
  const [problemDrawerOpen, setProblemDrawerOpen] = useState(true);
  const [problemDrawerTab, setProblemDrawerTab] = useState<ProblemDrawerTab>('scenario');
  const [mobileTab, setMobileTab] = useState<MobileSectionTab>('video');
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Dual Timers:
  // 1) Overall interview countdown (starts in IN_PROGRESS)
  // 2) Coding round timer (strictly 00:00 / Not Started until PROBLEM_REVEAL!)
  const [overallRemainingSeconds, setOverallRemainingSeconds] = useState(
    config.durationMinutes * 60
  );
  const [codingElapsedSeconds, setCodingElapsedSeconds] = useState(0);

  const [endDialogOpen, setEndDialogOpen] = useState(false);
  const [endingSession, setEndingSession] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const releaseMediaRef = useRef(media.releaseAllMedia);
  releaseMediaRef.current = media.releaseAllMedia;

  const isProblemRevealed = isDSAProblemRevealedStage(currentStage);
  const currentStageMeta =
    DSA_INTERVIEW_STAGES.find((s) => s.id === currentStage) ?? DSA_INTERVIEW_STAGES[0];
  const currentStageIdx = DSA_INTERVIEW_STAGES.findIndex((s) => s.id === currentStage);
  const progressPct = Math.round(((currentStageIdx + 1) / DSA_INTERVIEW_STAGES.length) * 100);
  const currentCode = codeByLang[language];

  // Fresh state refs so hands-free VAD auto-submissions never read stale closures
  const currentStageRef = useRef(currentStage);
  currentStageRef.current = currentStage;
  const isProblemRevealedRef = useRef(isProblemRevealed);
  isProblemRevealedRef.current = isProblemRevealed;
  const languageRef = useRef(language);
  languageRef.current = language;
  const currentCodeRef = useRef(currentCode);
  currentCodeRef.current = currentCode;
  const latestExecutionRef = useRef(latestExecution);
  latestExecutionRef.current = latestExecution;
  const overallRemainingRef = useRef(overallRemainingSeconds);
  overallRemainingRef.current = overallRemainingSeconds;
  const activeTopicRef = useRef(memory?.activeTopic);
  activeTopicRef.current = memory?.activeTopic;

  const markStageDone = useCallback((stageId: DSAInterviewStageId) => {
    setCompletedStages((prev) => (prev.includes(stageId) ? prev : [...prev, stageId]));
  }, []);

  /**
   * Authoritative Turn Pipeline shared by BOTH Hands-Free Voice Auto-Submit AND Text Fallback.
   */
  const handleOrchestratedCandidateTurn = useCallback(
    async (
      transcript: string,
      meta: { source: 'voice' | 'text'; turnIdempotencyKey: string; wasInterruption: boolean }
    ) => {
      const activeSid = sessionId ?? activeSessionIdRef.current;
      const cleanText = transcript.trim();
      if (!cleanText || !activeSid) return null;

      const stageSnapshot = currentStageRef.current;
      const stageMeta =
        DSA_INTERVIEW_STAGES.find((s) => s.id === stageSnapshot) ?? DSA_INTERVIEW_STAGES[0];
      const nowLabel = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `cand_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          sender: 'candidate',
          stage: meta.wasInterruption ? `${stageMeta.shortLabel} (Interrupted)` : stageMeta.shortLabel,
          content: cleanText,
          timestamp: nowLabel,
          topic: activeTopicRef.current,
        },
      ]);
      setAiThinking(true);
      markStageDone(stageSnapshot);

      const sanitizedCodeCtx = isProblemRevealedRef.current
        ? sanitizeCodeEventForInterviewer({
            problemTitle: problem.title,
            problemStatement: problem.problemStatement,
            language: languageRef.current,
            sourceCode: currentCodeRef.current,
            executionResult: latestExecutionRef.current,
          })
        : undefined;

      try {
        const result = await interviewOrchestrator.submitCandidateAnswer({
          sessionId: activeSid,
          candidateMessage: cleanText,
          remainingMinutes: Math.max(0, Math.ceil(overallRemainingRef.current / 60)),
          codeContext: sanitizedCodeCtx,
          turnIdempotencyKey: meta.turnIdempotencyKey,
        });

        if (result.duplicateIgnored) {
          return { duplicateIgnored: true };
        }

        if (result.response && result.memory) {
          setMemory(result.memory);
          setLatestTurn(result.response);

          const matchedStage = DSA_INTERVIEW_STAGES.find(
            (s) => s.id === result.response!.nextInterviewStage
          );
          if (matchedStage) {
            setCurrentStage(matchedStage.id);
            if (matchedStage.id === 'INTERVIEW_CLOSING') {
              markStageDone('INTERVIEW_CLOSING');
            }
            if (matchedStage.id === 'PROBLEM_REVEAL' && !isProblemRevealedRef.current) {
              setProblemDrawerOpen(true);
              setProblemDrawerTab('scenario');
              toast({
                title: 'Coding Scenario Revealed',
                description:
                  'Read the real-world scenario carefully and ask any clarifying questions before coding.',
              });
            }
          }

          const aiTimestamp = new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          });
          setMessages((prev) => [
            ...prev,
            {
              id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              sender: 'ai',
              stage: matchedStage?.shortLabel ?? result.response!.topic,
              content: result.response!.interviewerMessage,
              timestamp: aiTimestamp,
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
    [markStageDone, problem.problemStatement, problem.title, sessionId, toast]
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
    onAutoSubmitAnswer: handleOrchestratedCandidateTurn,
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

  // Initialize into Pre-Interview Lobby (`DEVICE_SETUP`) on mount — NO timers start yet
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

  // Sync local media stream to IVideoSessionService whenever camera/mic changes
  useEffect(() => {
    videoSessionRef.current.attachLocalStream(media.stream);
    if (sessionState === 'IN_PROGRESS' || sessionState === 'PAUSED') {
      setVideoSnapshot(videoSessionRef.current.getSnapshot());
    }
  }, [media.stream, sessionState, setVideoSnapshot]);

  // Overall Interview Timer runs ONLY while sessionState === 'IN_PROGRESS'
  useEffect(() => {
    if (!shouldRunInterviewTimer(sessionState)) return;
    const timer = window.setInterval(() => {
      setOverallRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sessionState]);

  // Coding Round Timer starts STRICTLY when PROBLEM_REVEAL / coding round begins!
  useEffect(() => {
    if (!shouldRunCodingRoundTimer(sessionState, currentStage)) return;
    const timer = window.setInterval(() => {
      setCodingElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sessionState, currentStage]);

  // Fullscreen listener sync
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Desktop split-pane drag resizer
  useEffect(() => {
    if (!isResizing) return;
    const handleMove = (e: MouseEvent) => {
      const container = roomContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const rawPct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftWidthPct(Math.max(28, Math.min(58, Math.round(rawPct))));
    };
    const handleUp = () => setIsResizing(false);
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [isResizing]);

  // Auto-scroll transcript
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isBusyThinking, liveInterim]);

  const appendInterviewerMessage = useCallback(
    (
      stageLabel: string,
      content: string,
      shouldSpeak = true,
      expressionDirective?: StructuredAIInterviewerResponse['expressionDirective']
    ) => {
      const nowLabel = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          sender: 'ai',
          stage: stageLabel,
          content,
          timestamp: nowLabel,
        },
      ]);
      if (shouldSpeak) {
        void speakResponse(content, { expressionDirective });
      }
    },
    [speakResponse]
  );

  // One Click on Join Interview -> Request Mic Once -> Start Continuous Voice + Avatar -> Opening Greeting
  const handleJoinInterviewNow = async () => {
    if (sessionState === 'CONNECTING' || sessionState === 'IN_PROGRESS') return;

    stopPreviewLobbyVoice();
    const localId = `dsa_room_${Date.now()}`;
    activeSessionIdRef.current = localId;
    beginConnecting(localId);

    // Explicit user click on Join Interview: ensure microphone is initialized once (graceful text fallback if denied)
    const micReady = await media.ensureMicrophoneReadyForInterview();

    const { response, memory: initialMemory } = await interviewOrchestrator.startInterview({
      sessionId: localId,
      candidateName,
      interviewerName: persona.name,
      avatarGender,
      config: { ...config, avatarGender, language },
      problemContext: {
        problemId: problem.id,
        title: problem.title,
        scenarioTitle: problem.story.scenarioTitle,
        realWorldBackground: problem.story.realWorldBackground,
        statement: problem.problemStatement,
        difficulty: problem.difficulty,
      },
    });

    const avatarRoomId = interviewOrchestrator.getBackendInterviewId(localId) ?? localId;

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
    setCurrentStage('WELCOME');
    setCompletedStages([]);
    setRequestedHints([]);
    setHasMoreHints(true);
    setCodingElapsedSeconds(0);

    const nowLabel = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    setMessages([
      {
        id: `ai_welcome_${Date.now()}`,
        sender: 'ai',
        stage: 'Welcome',
        content: response.interviewerMessage,
        timestamp: nowLabel,
        questionType: response.questionType,
        topic: response.topic,
        difficulty: response.difficulty,
      },
    ]);

    enterInProgress(snapshot);
    // Speak opening question -> listening automatically activates right after AI finishes!
    void speakResponse(response.interviewerMessage, {
      turnId: 'opening_welcome',
      expressionDirective: response.expressionDirective,
    });
  };

  const handleLeaveLobby = () => {
    stopPreviewLobbyVoice();
    cleanupSpeech();
    media.releaseAllMedia();
    void videoSessionRef.current.disconnect();
    resetSession();
    navigate('/mock-interview/dsa/configure');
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

  // Text Fallback Entry Point — routes through the exact same orchestrator & duplicate guards as hands-free voice
  const handleSendCandidateMessage = async (overrideText?: string) => {
    const text = (overrideText ?? draft).trim();
    if (!text || isBusyThinking) return;
    if (!overrideText) setDraft('');
    await submitTextFallback(text);
  };

  const handleExecuteCode = async (mode: 'run' | 'submit') => {
    const activeSid = sessionId ?? activeSessionIdRef.current;
    if (!isProblemRevealed || executionStatus === 'Running') return;
    setExecutionStatus('Running');
    setBottomTab('console');

    // Protected execution bridge keeps hiddenTestCases strictly outside the candidate UI
    const result = await executeProtectedDSACode({
      problemId: problem.id,
      language,
      sourceCode: currentCode,
      mode,
    });

    setLatestExecution(result);
    setExecutionStatus(result.status);

    const snapshot: CodeSnapshot = {
      id: `snap_${Date.now()}`,
      timestamp: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      language,
      code: currentCode,
      action: mode === 'run' ? 'Run' : 'Submit',
      status: result.status,
      passedSummary: result.compiled
        ? `${result.passedCount}/${result.totalCount} cases`
        : 'Compile error',
    };
    setCodeSnapshots((prev) => [snapshot, ...prev]);

    markStageDone('PROBLEM_REVEAL');
    markStageDone('APPROACH_DISCUSSION');
    markStageDone('CODING');
    if (currentStageIdx < 8) {
      setCurrentStage('TESTING_AND_DEBUGGING');
    }

    if (!activeSid) return;

    setAiThinking(true);
    window.setTimeout(async () => {
      const reviewResult = await interviewOrchestrator.handleCodeEvent({
        sessionId: activeSid,
        problemTitle: problem.title,
        problemStatement: problem.problemStatement,
        language,
        sourceCode: currentCode,
        action: mode,
        executionResult: result,
        remainingMinutes: Math.max(0, Math.ceil(overallRemainingSeconds / 60)),
      });

      if (reviewResult.response && reviewResult.memory) {
        setMemory(reviewResult.memory);
        setLatestTurn(reviewResult.response);

        const matchedStage = DSA_INTERVIEW_STAGES.find(
          (s) => s.id === reviewResult.response!.nextInterviewStage
        );
        if (matchedStage) {
          markStageDone('TESTING_AND_DEBUGGING');
          setCurrentStage(matchedStage.id);
        }

        appendInterviewerMessage(
          matchedStage?.shortLabel ?? reviewResult.response.topic,
          reviewResult.response.interviewerMessage,
          true,
          reviewResult.response.expressionDirective
        );
      }
      setAiThinking(false);
    }, 450);
  };

  /**
   * Explicit opt-in guiding hint — NEVER triggered automatically.
   * Requests a Socratic question from the protected service without naming algorithms or pasting code.
   */
  const handleExplicitRequestHint = () => {
    if (!isProblemRevealed || !hasMoreHints) return;
    const { hint, remainingHints } = requestProtectedGuidingHint(
      problem.id,
      requestedHints.length
    );
    setRequestedHints((prev) => [...prev, hint]);
    setHasMoreHints(remainingHints > 0);
    appendInterviewerMessage('Guiding Question', `Here's a guiding question to help you think it through: ${hint}`, true);
  };

  const handleReplayLastAI = () => {
    const lastAI = [...messages].reverse().find((m) => m.sender === 'ai');
    if (!lastAI) return;
    if (!speakerEnabled) {
      toggleSpeaker();
    }
    void speakResponse(lastAI.content);
  };

  const handleEndInterview = async () => {
    if (endingSession) return;
    setEndingSession(true);
    beginEnding();

    // Guaranteed release of ALL speech synthesis, speech recognition, VAD, live avatar stream, webcam & mic tracks
    await endVoiceSession();
    media.releaseAllMedia();
    await videoSessionRef.current.disconnect();
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    }

    const activeSid = sessionId ?? activeSessionIdRef.current;
    const elapsedMinutes = Math.max(
      1,
      Math.round((config.durationMinutes * 60 - overallRemainingSeconds) / 60)
    );

    const report = activeSid
      ? await interviewOrchestrator.evaluateCompletedInterview({
          sessionId: activeSid,
          durationSpentMinutes: elapsedMinutes,
          finalCode: isProblemRevealed ? currentCode : '',
          finalLanguage: language,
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
        title: 'Evidence-Based DSA Scorecard Ready',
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

  // Entitlement gate (protected before lobby or room)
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
          title="DSA Live Interview Studio Locked"
          description="You have no remaining AI Mock Interview credits. Unlock the 5-Interview Pack (₹499) or upgrade to InterviewPilot Pro to enter the Video & Coding Interview Room."
          backHref="/mock-interview"
          backLabel="Back to Mock Interview Studio"
          ctaLabel="Unlock 5-Interview Pack · ₹499"
          checkoutOverride={{
            itemId: 'interview-pack-5',
            itemTitle: 'AI Mock Interview 5-Pack',
            itemType: 'Interview Pack',
            contentType: 'interview_pack',
            amountInr: 499,
            description: 'Adds 5 full-length DSA & Technical AI Mock Interview credits immediately.',
            onStartActionLabel: 'Open Pre-Interview Lobby',
          }}
        >
          <div />
        </LockedContentGate>
      </div>
    );
  }

  // Pre-Interview Lobby (ZERO timers ticking, ZERO problem disclosure)
  if (isInterviewLobbyState(sessionState) || sessionState === 'CONNECTING') {
    return (
      <InterviewLobby
        candidateName={candidateName}
        config={{ ...config, language, avatarGender }}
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
            `Hi ${candidateName.split(' ')[0]}, I'm ${persona.name}. Looking forward to chatting with you in our interview today.`
          )
        }
      />
    );
  }

  const timerUrgent = overallRemainingSeconds <= 60;
  const timerWarning = overallRemainingSeconds > 60 && overallRemainingSeconds <= 300;
  const statusBadgeVariant =
    executionStatus === 'Accepted'
      ? 'success'
      : executionStatus === 'Compilation Error' || executionStatus === 'Wrong Answer'
        ? 'destructive'
        : executionStatus === 'Running'
          ? 'accent'
          : 'outline';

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
  const isCodingFocused = layoutMode === 'coding' && isProblemRevealed;
  const canRequestGuidingHint =
    isProblemRevealed &&
    hasMoreHints &&
    (currentStage === 'APPROACH_DISCUSSION' ||
      currentStage === 'CODING' ||
      currentStage === 'TESTING_AND_DEBUGGING');

  return (
    <div className="dark flex min-h-screen w-full flex-col bg-[#080C17] text-slate-100">
      {/* =================================================================== */}
      {/* TOP GOOGLE MEET-STYLE ROOM HEADER (DUAL OVERALL + CODING TIMERS)    */}
      {/* =================================================================== */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0B1120]/95 px-3 py-2.5 backdrop-blur-xl sm:px-5">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#7657F6] to-[#22D3EE] text-white shadow-glow">
              <Code2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="truncate text-xs font-bold text-white sm:text-sm">
                  {config.role} · DSA Live Interview
                </h1>
                <Badge
                  variant={engineStatus.isRealAIConfigured ? 'success' : 'warning'}
                  className="text-[10px]"
                  title={engineStatus.providerSummary}
                >
                  {engineStatus.shortBadge}
                </Badge>
                <Badge
                  variant="outline"
                  className="hidden border-white/15 bg-white/5 text-[10px] text-slate-200 sm:inline-flex"
                >
                  {getInterviewSessionStateLabel(sessionState)}
                </Badge>
              </div>
              <p className="truncate text-[11px] text-slate-400">
                Stage {currentStageMeta.number}/{DSA_INTERVIEW_STAGES.length}:{' '}
                <span className="font-medium text-slate-200">{currentStageMeta.label}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Compact Round Progress Bar */}
            <div className="hidden w-32 items-center gap-2 xl:flex">
              <Progress
                value={progressPct}
                className="h-1.5 bg-white/10"
                indicatorClassName="bg-gradient-to-r from-[#7657F6] to-[#22D3EE]"
              />
              <span className="font-mono text-[11px] font-bold text-[#22D3EE]">{progressPct}%</span>
            </div>

            {/* Collapse / Expand Left Video Rail Button (Desktop Split / Coding) */}
            {!isVideoFocused && isProblemRevealed && (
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

            {/* Separate Coding Round Timer (Does NOT start during intro conversation!) */}
            <div
              aria-label="Coding round timer"
              title="Coding round timer begins only after the introductory conversation finishes and the scenario is revealed."
              className={cn(
                'hidden items-center gap-1.5 rounded-xl border px-2.5 py-1.5 font-mono text-[11px] font-semibold sm:flex',
                isProblemRevealed
                  ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-300'
                  : 'border-white/10 bg-white/5 text-slate-400'
              )}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>
                {isProblemRevealed
                  ? `Coding ${formatDuration(codingElapsedSeconds)}`
                  : 'Coding: Pending Intro'}
              </span>
            </div>

            {/* Overall Interview Countdown Timer */}
            <div
              aria-label="Remaining interview time"
              className={cn(
                'flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-xs font-bold sm:text-sm',
                sessionState === 'PAUSED'
                  ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                  : timerUrgent
                    ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                    : timerWarning
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                      : 'border-[#7657F6]/40 bg-[#7657F6]/15 text-[#22D3EE]'
              )}
            >
              <Clock className="h-3.5 w-3.5" />
              {formatDuration(overallRemainingSeconds)}
              {sessionState === 'PAUSED' && (
                <span className="ml-1 text-[10px] uppercase tracking-wider">Paused</span>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Tab Switcher (< lg) — Problem & Code tabs stay hidden until problem is revealed */}
        {isProblemRevealed && (
          <div className="mt-2.5 flex items-center gap-1.5 lg:hidden">
            {(
              [
                { id: 'video', label: 'Video & Chat', icon: Video },
                { id: 'problem', label: 'Scenario', icon: BookOpen },
                { id: 'code', label: 'Code Editor', icon: Code2 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMobileTab(tab.id)}
                  className={cn(
                    'flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors',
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
        )}
      </header>

      {/* =================================================================== */}
      {/* MAIN STUDIO WORKSPACE (PRE-REVEAL CONVERSATION vs POST-REVEAL IDE)  */}
      {/* =================================================================== */}
      <main
        ref={roomContainerRef}
        className="mx-auto flex w-full max-w-[1680px] flex-1 flex-col gap-3 p-3 sm:p-4 lg:flex-row lg:gap-0 lg:overflow-hidden"
      >
        {isVideoFocused ? (
          /* ================= VIDEO-FOCUSED FULL MEET STAGE ================= */
          <div className="grid flex-1 gap-4 lg:grid-cols-12">
            <div className="flex flex-col justify-between gap-4 lg:col-span-8">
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

              {isProblemRevealed ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0E1526] px-4 py-3 text-xs">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Active Engineering Scenario
                    </p>
                    <p className="truncate font-bold text-white">{problem.story.scenarioTitle}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="gradient"
                    onClick={() => setLayoutMode('split')}
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    Open Coding Workspace
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#0E1526] px-4 py-3 text-xs text-slate-300">
                  <Lock className="h-4 w-4 shrink-0 text-[#A78BFA]" />
                  <span>
                    Introductory conversation in progress — your coding scenario will appear after
                    the interviewer finishes the introduction.
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0E1526] lg:col-span-4 lg:max-h-[calc(100vh-148px)]">
              <ConversationPanel
                personaName={persona.name}
                messages={messages}
                aiThinking={isBusyThinking}
                conversationState={voice.conversationState}
                micStatusLabel={voice.micStatusLabel}
                isNaturalPause={voice.isNaturalPause}
                longSilenceNotice={voice.longSilenceNotice}
                interimTranscript={liveInterim}
                micError={micError}
                ttsSupported={ttsSupported}
                sttSupported={sttSupported}
                isSpeaking={isSpeaking}
                isMicMuted={!media.micEnabled}
                draft={draft}
                setDraft={setDraft}
                stageNumber={currentStageMeta.number}
                sampleReply={currentStageMeta.sampleCandidateReply}
                isRealAIConfigured={engineStatus.isRealAIConfigured}
                onSend={(txt) => void handleSendCandidateMessage(txt)}
                onReplayLast={handleReplayLastAI}
                onInterruptSpeech={() => void interruptInterviewer()}
                chatEndRef={chatEndRef}
              />
            </div>
          </div>
        ) : !isProblemRevealed ? (
          /* ================= PRE-REVEAL CONVERSATION-FIRST STAGE =========== */
          <div className="grid flex-1 gap-4 lg:grid-cols-12">
            {/* Left / Center (7 cols): Video Tiles + Captions + Conversation Transcript */}
            <section className="flex flex-col gap-3 lg:col-span-7 lg:max-h-[calc(100vh-148px)]">
              <div className={cn('grid gap-3', avatarExpanded ? 'grid-cols-1' : 'sm:grid-cols-2')}>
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

              <div className="flex min-h-[280px] flex-1 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0E1526]">
                <ConversationPanel
                  personaName={persona.name}
                  messages={messages}
                  aiThinking={isBusyThinking}
                  conversationState={voice.conversationState}
                  micStatusLabel={voice.micStatusLabel}
                  isNaturalPause={voice.isNaturalPause}
                  longSilenceNotice={voice.longSilenceNotice}
                  interimTranscript={liveInterim}
                  micError={micError}
                  ttsSupported={ttsSupported}
                  sttSupported={sttSupported}
                  isSpeaking={isSpeaking}
                  isMicMuted={!media.micEnabled}
                  draft={draft}
                  setDraft={setDraft}
                  stageNumber={currentStageMeta.number}
                  sampleReply={currentStageMeta.sampleCandidateReply}
                  isRealAIConfigured={engineStatus.isRealAIConfigured}
                  onSend={(txt) => void handleSendCandidateMessage(txt)}
                  onReplayLast={handleReplayLastAI}
                  onInterruptSpeech={() => void interruptInterviewer()}
                  chatEndRef={chatEndRef}
                />
              </div>
            </section>

            {/* Right (5 cols): Neutral Pre-Reveal Placeholder + 11-Stage Roadmap (ZERO problem details!) */}
            <section className="flex flex-col gap-4 lg:col-span-5 lg:max-h-[calc(100vh-148px)] lg:overflow-y-auto">
              <div className="rounded-2xl border border-dashed border-[#7657F6]/40 bg-[#0E1526] p-6 text-center space-y-3">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#7657F6]/35 bg-[#7657F6]/15 text-[#C4B5FD]">
                  <Code2 className="h-6 w-6" />
                </div>
                <Badge variant="outline" className="border-white/15 bg-white/5 text-[10px] text-slate-200">
                  {currentStageMeta.label}
                </Badge>
                <h2 className="text-base font-bold text-white">
                  Coding challenge will appear after the introduction
                </h2>
                <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-400">
                  Just like a real engineering interview, {persona.name.split(' ')[0]} will start
                  with a brief greeting and background conversation before introducing a real-world
                  coding scenario and unlocking the blank {language} editor.
                </p>
                <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#080C17] px-3.5 py-1.5 text-[11px] text-slate-300">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  Coding timer starts automatically when the scenario is revealed
                </div>
              </div>

              {/* 11-Stage Conversation-First Roadmap */}
              <div className="rounded-2xl border border-white/10 bg-[#0E1526] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Interview Flow (11 Stages)
                  </h3>
                  <Badge variant="outline" className="border-white/15 text-[10px] text-slate-300">
                    Stage {currentStageMeta.number} of {DSA_INTERVIEW_STAGES.length}
                  </Badge>
                </div>

                <div className="grid gap-1.5 sm:grid-cols-2">
                  {DSA_INTERVIEW_STAGES.map((stage) => {
                    const isDone = completedStages.includes(stage.id);
                    const isActive = stage.id === currentStage;
                    return (
                      <div
                        key={stage.id}
                        className={cn(
                          'flex items-center gap-2 rounded-xl border px-2.5 py-2 text-xs transition-colors',
                          isActive
                            ? 'border-[#7657F6]/70 bg-[#7657F6]/18 text-white'
                            : isDone
                              ? 'border-emerald-500/30 bg-emerald-500/8 text-emerald-300'
                              : 'border-white/8 bg-[#080C17]/60 text-slate-400'
                        )}
                      >
                        {isDone && !isActive ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        ) : (
                          <span
                            className={cn(
                              'flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold',
                              isActive
                                ? 'bg-[#7657F6] text-white'
                                : 'border border-white/15 text-slate-400'
                            )}
                          >
                            {stage.number}
                          </span>
                        )}
                        <span className="truncate font-medium">{stage.shortLabel}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          </div>
        ) : (
          /* ================= POST-REVEAL SPLIT / CODING WORKSPACE ========== */
          <>
            {/* LEFT PANEL: Video Tiles + Captions + Timeline + Conversation Transcript */}
            {!videoRailCollapsed && (
              <section
                style={
                  {
                    '--interview-left-w': `${isCodingFocused ? 28 : leftWidthPct}%`,
                  } as CSSProperties
                }
                className={cn(
                  'flex flex-col gap-2.5 lg:w-[var(--interview-left-w)] lg:max-h-[calc(100vh-148px)] lg:shrink-0',
                  mobileTab !== 'video' && 'hidden lg:flex'
                )}
              >
                <div
                  className={cn(
                    'grid gap-2.5',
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

                <div className="flex min-h-[250px] flex-1 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0E1526]">
                  <ConversationPanel
                    personaName={persona.name}
                    messages={messages}
                    aiThinking={isBusyThinking}
                    conversationState={voice.conversationState}
                    micStatusLabel={voice.micStatusLabel}
                    isNaturalPause={voice.isNaturalPause}
                    longSilenceNotice={voice.longSilenceNotice}
                    interimTranscript={liveInterim}
                    micError={micError}
                    ttsSupported={ttsSupported}
                    sttSupported={sttSupported}
                    isSpeaking={isSpeaking}
                    isMicMuted={!media.micEnabled}
                    draft={draft}
                    setDraft={setDraft}
                    stageNumber={currentStageMeta.number}
                    sampleReply={currentStageMeta.sampleCandidateReply}
                    isRealAIConfigured={engineStatus.isRealAIConfigured}
                    onSend={(txt) => void handleSendCandidateMessage(txt)}
                    onReplayLast={handleReplayLastAI}
                    onInterruptSpeech={() => void interruptInterviewer()}
                    chatEndRef={chatEndRef}
                  />
                </div>
              </section>
            )}

            {/* Desktop Drag Resizer Handle */}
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

            {/* RIGHT / MAIN PANEL: Story-Based Scenario + Blank Monaco Editor + Console */}
            <section
              className={cn(
                'flex min-w-0 flex-1 flex-col gap-3 lg:max-h-[calc(100vh-148px)] lg:overflow-hidden',
                mobileTab === 'video' && 'hidden lg:flex'
              )}
            >
              {/* Story-Based Problem Presentation (ZERO algorithm tags, ZERO complexity leaks, ZERO auto-hints!) */}
              <div
                className={cn(
                  'overflow-hidden rounded-2xl border border-white/10 bg-[#0E1526]',
                  mobileTab === 'code' && 'hidden lg:block'
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#11192D] px-3.5 py-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setProblemDrawerTab('scenario');
                        setProblemDrawerOpen(true);
                      }}
                      className={cn(
                        'rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors',
                        problemDrawerTab === 'scenario' && problemDrawerOpen
                          ? 'bg-[#7657F6]/20 text-[#C4B5FD]'
                          : 'text-slate-400 hover:text-white'
                      )}
                    >
                      Scenario · {problem.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProblemDrawerTab('stages');
                        setProblemDrawerOpen(true);
                      }}
                      className={cn(
                        'rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors',
                        problemDrawerTab === 'stages' && problemDrawerOpen
                          ? 'bg-[#7657F6]/20 text-[#C4B5FD]'
                          : 'text-slate-400 hover:text-white'
                      )}
                    >
                      Stages ({completedStages.length}/{DSA_INTERVIEW_STAGES.length})
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {/* Explicit opt-in guiding hint button — NEVER automatic! */}
                    {canRequestGuidingHint && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[11px] text-amber-300 hover:bg-amber-500/10"
                        onClick={handleExplicitRequestHint}
                        title="Ask the interviewer for a gentle guiding question without revealing the answer"
                      >
                        <Lightbulb className="h-3.5 w-3.5" />
                        Ask Guiding Question
                      </Button>
                    )}

                    <button
                      type="button"
                      onClick={() => setProblemDrawerOpen((v) => !v)}
                      aria-label={
                        problemDrawerOpen ? 'Collapse scenario panel' : 'Expand scenario panel'
                      }
                      className="hidden h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:bg-white/10 lg:flex"
                    >
                      {problemDrawerOpen ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {problemDrawerOpen && (
                  <div className="max-h-[255px] overflow-y-auto p-3.5 text-xs space-y-3">
                    {problemDrawerTab === 'scenario' ? (
                      <>
                        {/* 1. Scenario Title & Real-World Story */}
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-sm font-bold text-white">
                              {problem.story.scenarioTitle}
                            </h2>
                            <Badge
                              variant={
                                problem.difficulty === 'Easy'
                                  ? 'success'
                                  : problem.difficulty === 'Medium'
                                    ? 'warning'
                                    : 'destructive'
                              }
                              className="text-[10px]"
                            >
                              {problem.difficulty}
                            </Badge>
                          </div>
                          <p className="leading-relaxed text-slate-200">
                            {problem.story.realWorldBackground}
                          </p>
                          <p className="leading-relaxed text-slate-300">
                            {problem.story.engineeringContext}
                          </p>
                        </div>

                        {/* 2. Candidate's Task */}
                        <div className="rounded-xl border border-[#7657F6]/30 bg-[#7657F6]/10 p-3 space-y-1">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#C4B5FD]">
                            Your Task
                          </p>
                          <p className="leading-relaxed text-slate-100">
                            {problem.story.candidateTask}
                          </p>
                        </div>

                        {/* 3. Input / Output Descriptions */}
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="rounded-xl border border-white/10 bg-[#080C17] p-2.5 space-y-1">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Input
                            </p>
                            <p className="text-[11px] leading-relaxed text-slate-200">
                              {problem.inputDescription}
                            </p>
                          </div>
                          <div className="rounded-xl border border-white/10 bg-[#080C17] p-2.5 space-y-1">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Output
                            </p>
                            <p className="text-[11px] leading-relaxed text-slate-200">
                              {problem.outputDescription}
                            </p>
                          </div>
                        </div>

                        {/* 4. Examples */}
                        <div className="grid gap-2 md:grid-cols-2">
                          {problem.examples.map((ex, idx) => (
                            <div
                              key={idx}
                              className="rounded-xl border border-white/10 bg-[#080C17] p-2.5 font-mono text-[11px] space-y-1"
                            >
                              <p>
                                <span className="text-slate-400">Example {idx + 1} Input: </span>
                                <span className="text-slate-100">{ex.input}</span>
                              </p>
                              <p>
                                <span className="text-slate-400">Output: </span>
                                <span className="text-[#22D3EE]">{ex.output}</span>
                              </p>
                              <p className="font-sans text-[10px] text-slate-400">
                                {ex.explanation}
                              </p>
                            </div>
                          ))}
                        </div>

                        {/* 5. Domain Constraints Only (ZERO complexity hints!) */}
                        <div className="space-y-1">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Constraints
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {problem.constraints.map((c) => (
                              <code
                                key={c}
                                className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-slate-300"
                              >
                                {c}
                              </code>
                            ))}
                          </div>
                        </div>

                        {/* 6. Optional Clarification Prompts (Click to ask interviewer in chat) */}
                        {problem.optionalClarifications.length > 0 && (
                          <div className="space-y-1.5 border-t border-white/10 pt-2.5">
                            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              <HelpCircle className="h-3 w-3 text-[#22D3EE]" />
                              Optional Clarification Questions You Can Ask
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {problem.optionalClarifications.map((q) => (
                                <button
                                  key={q}
                                  type="button"
                                  onClick={() => setDraft(q)}
                                  className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-left text-[10px] text-slate-300 transition-colors hover:border-[#7657F6]/60 hover:text-white"
                                >
                                  {q}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Explicitly requested guiding questions only (empty by default!) */}
                        {requestedHints.length > 0 && (
                          <div className="space-y-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                              Requested Guiding Questions
                            </p>
                            {requestedHints.map((h, i) => (
                              <p key={i} className="text-[11px] leading-relaxed">
                                {i + 1}. {h}
                              </p>
                            ))}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {DSA_INTERVIEW_STAGES.map((stage) => {
                          const isDone = completedStages.includes(stage.id);
                          const isActive = stage.id === currentStage;
                          return (
                            <div
                              key={stage.id}
                              className={cn(
                                'flex items-start gap-2 rounded-xl border px-2.5 py-2 text-xs',
                                isActive
                                  ? 'border-[#7657F6]/60 bg-[#7657F6]/15 text-white'
                                  : isDone
                                    ? 'border-emerald-500/30 bg-emerald-500/8 text-emerald-300'
                                    : 'border-white/10 bg-white/3 text-slate-400'
                              )}
                            >
                              {isDone && !isActive ? (
                                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                              ) : (
                                <span
                                  className={cn(
                                    'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold',
                                    isActive
                                      ? 'bg-[#7657F6] text-white'
                                      : 'border border-white/20 text-slate-400'
                                  )}
                                >
                                  {stage.number}
                                </span>
                              )}
                              <div className="min-w-0">
                                <p className="font-semibold leading-snug">{stage.label}</p>
                                {isActive && (
                                  <p className="mt-0.5 text-[10px] text-slate-300">
                                    {stage.description}
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Integrated Blank Monaco Editor + Test Cases / Console / Code History */}
              <div
                className={cn(
                  'flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0E1526]',
                  mobileTab === 'problem' && 'hidden lg:flex'
                )}
              >
                {/* Coding Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#11192D] px-3.5 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      role="group"
                      aria-label="Coding language selector"
                      className="inline-flex rounded-lg border border-white/10 bg-[#080C17] p-0.5"
                    >
                      {DSA_INTERVIEW_LANGUAGES.map((lang) => (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => setLanguage(lang)}
                          className={cn(
                            'rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors',
                            language === lang
                              ? 'bg-[#7657F6] text-white'
                              : 'text-slate-400 hover:text-white'
                          )}
                        >
                          {lang}
                        </button>
                      ))}
                    </div>

                    <Badge variant={statusBadgeVariant} className="text-[10px]">
                      {executionStatus === 'Running' ? 'Running...' : executionStatus}
                    </Badge>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      title="Reset blank function signature for selected language"
                      aria-label="Reset starter signature"
                      className="text-slate-300 hover:bg-white/10 hover:text-white"
                      onClick={() => {
                        setCodeByLang((prev) => ({
                          ...prev,
                          [language]: problem.starterCodeByLanguage[language],
                        }));
                        toast({
                          title: 'Blank signature restored',
                          description: `Reset ${language} starter signature.`,
                        });
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={executionStatus === 'Running'}
                      onClick={() => void handleExecuteCode('run')}
                      className="h-8 border-white/15 bg-white/5 text-xs text-white hover:bg-white/10"
                    >
                      <Play className="h-3.5 w-3.5 text-emerald-400" />
                      Run Code
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="gradient"
                      disabled={executionStatus === 'Running'}
                      onClick={() => void handleExecuteCode('submit')}
                      className="h-8 text-xs"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Submit
                    </Button>
                  </div>
                </div>

                {/* Blank Monaco Code Editor */}
                <div className="min-h-[240px] flex-1 border-b border-white/10">
                  <CodeEditorPanel
                    value={currentCode}
                    onChange={(val) =>
                      setCodeByLang((prev) => ({
                        ...prev,
                        [language]: val,
                      }))
                    }
                    language={language}
                    height={problemDrawerOpen ? '290px' : '425px'}
                    forceDark
                  />
                </div>

                {/* Bottom Tabs: Test Cases | Output Console | Code History */}
                <div className="flex items-center justify-between border-b border-white/10 bg-[#10172A] px-3 py-1.5">
                  <div className="flex items-center gap-1 overflow-x-auto">
                    <button
                      type="button"
                      onClick={() => setBottomTab('testcases')}
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors',
                        bottomTab === 'testcases'
                          ? 'bg-[#7657F6]/20 text-[#C4B5FD]'
                          : 'text-slate-400 hover:text-white'
                      )}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Sample Cases ({problem.sampleTestCases.length})
                    </button>

                    <button
                      type="button"
                      onClick={() => setBottomTab('console')}
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors',
                        bottomTab === 'console'
                          ? 'bg-[#7657F6]/20 text-[#C4B5FD]'
                          : 'text-slate-400 hover:text-white'
                      )}
                    >
                      <Terminal className="h-3.5 w-3.5" />
                      Output Console
                    </button>

                    <button
                      type="button"
                      onClick={() => setBottomTab('history')}
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors',
                        bottomTab === 'history'
                          ? 'bg-[#7657F6]/20 text-[#C4B5FD]'
                          : 'text-slate-400 hover:text-white'
                      )}
                    >
                      <History className="h-3.5 w-3.5" />
                      Code History ({codeSnapshots.length})
                    </button>
                  </div>
                </div>

                {/* Drawer Body */}
                <div className="h-[190px] overflow-y-auto bg-[#080C17] p-3.5">
                  {bottomTab === 'testcases' && (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {problem.sampleTestCases.map((tc, idx) => (
                          <button
                            key={tc.id}
                            type="button"
                            onClick={() => setSelectedCaseIndex(idx)}
                            className={cn(
                              'rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors',
                              selectedCaseIndex === idx
                                ? 'border-[#7657F6] bg-[#7657F6]/20 text-white'
                                : 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                            )}
                          >
                            {tc.label}
                          </button>
                        ))}
                        <span className="ml-auto text-[10px] text-slate-400">
                          +{problem.hiddenTestCaseCount} protected hidden cases on Submit
                        </span>
                      </div>

                      {problem.sampleTestCases[selectedCaseIndex] && (
                        <div className="grid gap-2 rounded-xl border border-white/10 bg-[#0E1526] p-3 text-xs sm:grid-cols-2">
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Input
                            </p>
                            <code className="mt-1 block rounded-lg bg-[#080C17] px-2.5 py-1.5 font-mono text-[11px] text-slate-100">
                              {problem.sampleTestCases[selectedCaseIndex].input}
                            </code>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Expected Output
                            </p>
                            <code className="mt-1 block rounded-lg bg-[#080C17] px-2.5 py-1.5 font-mono text-[11px] text-[#22D3EE]">
                              {problem.sampleTestCases[selectedCaseIndex].expectedOutput}
                            </code>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {bottomTab === 'console' && (
                    <div className="space-y-2.5">
                      {executionStatus === 'Running' ? (
                        <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
                          <Sparkles className="h-4 w-4 animate-spin text-[#22D3EE]" />
                          Running simulated {language} syntax &amp; test suite...
                        </div>
                      ) : !latestExecution ? (
                        <div className="flex flex-col items-center justify-center py-8 text-center">
                          <Terminal className="h-5 w-5 text-slate-500" />
                          <p className="mt-2 text-xs font-semibold text-slate-200">
                            No execution output yet
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            Write your solution in the blank editor and click Run Code or Submit.
                          </p>
                        </div>
                      ) : !latestExecution.compiled ? (
                        <div className="space-y-2">
                          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 space-y-1">
                            <div className="flex items-center gap-2 text-xs font-bold text-rose-300">
                              <AlertCircle className="h-4 w-4 shrink-0" />
                              Simulated Compilation Error (Line {latestExecution.errorLine ?? 1})
                            </div>
                            <pre className="whitespace-pre-wrap font-mono text-[11px] text-rose-200">
                              {latestExecution.compilerMessage}
                            </pre>
                          </div>
                          <p className="text-[10px] text-slate-400">{latestExecution.disclaimer}</p>
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0E1526] px-3 py-2 text-xs">
                            <div className="flex items-center gap-2">
                              {latestExecution.status === 'Accepted' ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                              ) : (
                                <XCircle className="h-4 w-4 text-rose-400" />
                              )}
                              <span
                                className={cn(
                                  'font-bold',
                                  latestExecution.status === 'Accepted'
                                    ? 'text-emerald-400'
                                    : 'text-rose-400'
                                )}
                              >
                                {latestExecution.status}
                              </span>
                              <span className="text-slate-400">
                                ({latestExecution.passedCount}/{latestExecution.totalCount} passed)
                              </span>
                            </div>
                            <span className="font-mono text-[11px] text-slate-400">
                              ~{latestExecution.runtimeMs} ms · ~{latestExecution.memoryMb} MB
                            </span>
                          </div>

                          <div className="space-y-1.5">
                            {latestExecution.caseResults.map((cr) => (
                              <div
                                key={cr.testCaseId}
                                className={cn(
                                  'rounded-xl border p-2.5 text-[11px] space-y-1',
                                  cr.passed
                                    ? 'border-emerald-500/25 bg-emerald-500/5'
                                    : 'border-rose-500/30 bg-rose-500/8'
                                )}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-semibold text-slate-100">{cr.label}</span>
                                  <Badge variant={cr.passed ? 'success' : 'destructive'}>
                                    {cr.passed ? 'Passed' : 'Failed'} · {cr.runtimeMs}ms
                                  </Badge>
                                </div>
                                <div className="flex flex-wrap gap-3 font-mono text-[10px] text-slate-300">
                                  <span>Expected: {cr.expectedOutput}</span>
                                  <span>Actual: {cr.actualOutput}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                          <p className="text-[10px] text-slate-400">{latestExecution.disclaimer}</p>
                        </div>
                      )}
                    </div>
                  )}

                  {bottomTab === 'history' && (
                    <div className="space-y-2">
                      {codeSnapshots.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-8 text-center">
                          <History className="h-5 w-5 text-slate-500" />
                          <p className="mt-2 text-xs font-semibold text-slate-200">
                            No code snapshots yet
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            Each Run Code or Submit saves a restorable snapshot here.
                          </p>
                        </div>
                      ) : (
                        codeSnapshots.map((snap) => (
                          <div
                            key={snap.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0E1526] px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge variant="outline" className="text-[10px]">
                                  {snap.action}
                                </Badge>
                                <span className="font-semibold text-white">{snap.language}</span>
                                <Badge
                                  variant={
                                    snap.status === 'Accepted'
                                      ? 'success'
                                      : snap.status === 'Compilation Error' ||
                                          snap.status === 'Wrong Answer'
                                        ? 'destructive'
                                        : 'secondary'
                                  }
                                  className="text-[10px]"
                                >
                                  {snap.status}
                                </Badge>
                              </div>
                              <p className="mt-0.5 text-[10px] text-slate-400">
                                {snap.timestamp} · {snap.passedSummary}
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 border-white/15 bg-white/5 text-xs text-slate-200 hover:bg-white/10"
                              onClick={() => {
                                const targetLang = normalizeDSALanguage(snap.language);
                                setLanguage(targetLang);
                                setCodeByLang((prev) => ({
                                  ...prev,
                                  [targetLang]: snap.code,
                                }));
                                toast({
                                  title: 'Snapshot restored',
                                  description: `Loaded ${targetLang} code from ${snap.timestamp}.`,
                                });
                              }}
                            >
                              Restore
                            </Button>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Pinned Picture-in-Picture Interviewer Video so the AI Interviewer remains visible while coding */}
      {videoRailCollapsed && isProblemRevealed && !isVideoFocused && (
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

      {/* =================================================================== */}
      {/* GOOGLE MEET-INSPIRED BOTTOM TOOLBAR                                 */}
      {/* =================================================================== */}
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
        showCodingLayoutOption={isProblemRevealed}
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

      {/* End Interview Confirmation Dialog */}
      <ConfirmDialog
        open={endDialogOpen}
        onOpenChange={setEndDialogOpen}
        title="End DSA Interview & Generate Evidence Report?"
        description="Ending this session will immediately turn off your camera and microphone, stop voice synthesis and avatar streaming, and generate your evidence-based competency report."
        confirmLabel="End & View Scorecard"
        destructive
        onConfirm={() => void handleEndInterview()}
      />
    </div>
  );
}

/* ========================================================================== */
/* Reusable Hands-Free Live Conversation & Transcript Panel                   */
/* ========================================================================== */

interface ConversationPanelProps {
  personaName: string;
  messages: InterviewTranscriptMessage[];
  aiThinking: boolean;
  conversationState: VoiceConversationState;
  micStatusLabel: string;
  isNaturalPause: boolean;
  longSilenceNotice: boolean;
  interimTranscript: string;
  micError: string | null;
  ttsSupported: boolean;
  sttSupported: boolean;
  isSpeaking: boolean;
  isMicMuted: boolean;
  draft: string;
  setDraft: (val: string) => void;
  stageNumber: number;
  sampleReply: string;
  isRealAIConfigured: boolean;
  onSend: (override?: string) => void;
  onReplayLast: () => void;
  onInterruptSpeech: () => void;
  chatEndRef: React.RefObject<HTMLDivElement>;
}

function ConversationPanel({
  personaName,
  messages,
  aiThinking,
  conversationState,
  micStatusLabel,
  isNaturalPause,
  longSilenceNotice,
  interimTranscript,
  micError,
  ttsSupported,
  sttSupported,
  isSpeaking,
  isMicMuted,
  draft,
  setDraft,
  stageNumber,
  sampleReply,
  isRealAIConfigured,
  onSend,
  onReplayLast,
  onInterruptSpeech,
  chatEndRef,
}: ConversationPanelProps) {
  const isCandidateSpeaking = conversationState === 'CANDIDATE_SPEAKING';
  const isHandsFreeListening = conversationState === 'WAITING_FOR_CANDIDATE';
  const isRecovering = conversationState === 'RECOVERING';

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#11192D] px-3.5 py-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
          <MessageSquare className="h-3.5 w-3.5 text-[#22D3EE]" />
          Live Transcript
        </span>

        <div className="flex items-center gap-1.5">
          {/* Authoritative Hands-Free Conversation & Mic Status Indicator (NO manual Detect button!) */}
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
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25"
            >
              <VolumeX className="h-3 w-3" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={onReplayLast}
              title="Replay interviewer prompt aloud"
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-semibold text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <Volume2 className="h-3 w-3 text-[#22D3EE]" />
              Replay
            </button>
          )}
        </div>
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
              <span>·</span>
              <span>{msg.stage}</span>
              <span>·</span>
              <span>{msg.timestamp}</span>
            </div>
            <div
              className={cn(
                'max-w-[94%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed',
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
              : `${personaName.split(' ')[0]} is processing your response...`}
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
          <button
            type="button"
            onClick={() => setDraft(sampleReply)}
            className="truncate rounded-md border border-white/10 bg-white/5 px-2 py-1 text-left text-[10px] text-slate-300 transition-colors hover:border-[#7657F6]/60 hover:text-white"
          >
            Insert Stage {stageNumber} sample reply →
          </button>
          <span className="hidden items-center gap-1 text-[10px] text-slate-400 sm:inline-flex">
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
                ? 'Just speak naturally — or type a fallback response here (Enter to send)...'
                : 'Type your response here (Enter to send)...'
            }
            className="min-h-[54px] resize-none border-white/15 bg-[#080C17] text-xs text-white placeholder:text-slate-500"
          />
          <Button
            type="button"
            variant="gradient"
            className="h-auto px-3"
            disabled={!draft.trim() || aiThinking}
            onClick={() => onSend()}
            aria-label="Send candidate response"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </>
  );
}
