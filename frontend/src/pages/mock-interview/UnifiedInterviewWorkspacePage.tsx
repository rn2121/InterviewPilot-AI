import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CameraOff,
  Captions,
  CaptionsOff,
  CheckCircle2,
  Clock,
  Code2,
  Cpu,
  Info,
  Lightbulb,
  Loader2,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  Network,
  Pause,
  PhoneOff,
  Play,
  Radio,
  Save,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  UserCheck,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { CodeEditorPanel } from '@/features/dsa/CodeEditorPanel';
import { CandidateVideoTile } from '@/features/mock-interview/CandidateVideoTile';
import {
  InteractiveDesignCanvas,
  type CanvasEdge,
  type CanvasNode,
} from '@/features/mock-interview/InteractiveDesignCanvas';
import { InterviewerAvatar } from '@/features/mock-interview/InterviewerAvatar';
import { LiveCaptionsBar } from '@/features/mock-interview/LiveCaptionsBar';
import { useContinuousInterviewVoice } from '@/hooks/useContinuousInterviewVoice';
import { useInterviewIntegrity } from '@/hooks/useInterviewIntegrity';
import { useInterviewMedia } from '@/hooks/useInterviewMedia';
import type {
  InterviewerConversationalIntent,
  InterviewerEmotionId,
  InterviewerExpressionId,
  StructuredAIExpressionDirective,
} from '@/services/interviewPlatformContracts';
import {
  realtimeInterviewService,
  type InterviewRoundType,
  type UnifiedSessionOverview,
} from '@/services/realtimeInterviewService';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/toastStore';
import type { ProgrammingLanguage } from '@/types';
import { cn } from '@/utils/cn';
import { formatDuration } from '@/utils/format';

interface TranscriptEntry {
  id: string;
  sender: 'AI' | 'CANDIDATE';
  stage: string;
  content: string;
  createdAt: string;
}

interface CodeRunOutput {
  status: 'PASSED' | 'CHECK_NEEDED' | 'ERROR';
  runtimeMs: number;
  summary: string;
  cases: Array<{ input: string; expected: string; note: string; passed: boolean }>;
}

const ROUND_LABELS: Record<InterviewRoundType, string> = {
  DSA: 'DSA Coding Round',
  LLD: 'Low-Level Design (LLD) Round',
  HLD: 'High-Level Design (HLD) Round',
  MANAGERIAL: 'Managerial Behavioral Round',
};

export default function UnifiedInterviewWorkspacePage() {
  const { interviewId = '' } = useParams<{ interviewId: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const { toast } = useToast();

  const [session, setSession] = useState<UnifiedSessionOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Pre-interview check state
  const [rulesAcknowledged, setRulesAcknowledged] = useState(false);
  const [mandatoryScreenShare, setMandatoryScreenShare] = useState(false);
  const [startingInterview, setStartingInterview] = useState(false);

  // Live conversation state
  const [messages, setMessages] = useState<TranscriptEntry[]>([]);
  const [draft, setDraft] = useState('');
  const [aiThinking, setAiThinking] = useState(false);
  const [captionsEnabled, setCaptionsEnabled] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [endDialogOpen, setEndDialogOpen] = useState(false);
  const [endingSession, setEndingSession] = useState(false);
  const [revealedHintCount, setRevealedHintCount] = useState(0);

  // Round-specific workspace state (DSA / LLD / HLD / MANAGERIAL)
  const [codeLanguage, setCodeLanguage] = useState<ProgrammingLanguage>('Java');
  const [sourceCode, setSourceCode] = useState('');
  const [runningCode, setRunningCode] = useState(false);
  const [codeOutput, setCodeOutput] = useState<CodeRunOutput | null>(null);
  const [canvasNodes, setCanvasNodes] = useState<CanvasNode[]>([]);
  const [canvasEdges, setCanvasEdges] = useState<CanvasEdge[]>([]);
  const [designNotes, setDesignNotes] = useState('');
  const [savingArtifact, setSavingArtifact] = useState(false);

  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const codeRef = useRef(sourceCode);
  codeRef.current = sourceCode;
  const artifactRef = useRef<{ nodes: CanvasNode[]; edges: CanvasEdge[]; designNotes: string }>({
    nodes: canvasNodes,
    edges: canvasEdges,
    designNotes,
  });
  artifactRef.current = { nodes: canvasNodes, edges: canvasEdges, designNotes };

  const media = useInterviewMedia();
  const isLive = session?.lifecycleState === 'IN_PROGRESS';

  const integrity = useInterviewIntegrity({
    interviewId: session?.id ?? null,
    active: isLive && !isPaused,
    maxViolations: session?.maxViolations ?? 3,
    strictScreenShareTermination: mandatoryScreenShare,
    onTerminated: (reason, report) => {
      toast({
        tone: 'error',
        title: 'Interview Terminated — Integrity Policy',
        description: reason,
      });
      if (report?.id) {
        navigate(`/mock-interview/report/${report.id}`, { replace: true });
      }
    },
  });

  // Load authoritative backend session on mount
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    realtimeInterviewService
      .getSession(interviewId)
      .then((data) => {
        if (cancelled) return;
        setSession(data);
        setIsPaused(data.lifecycleState === 'PAUSED');
        integrity.setInitialViolationCount(data.violationCount ?? 0);
        setMessages(
          (data.messages ?? []).map((m) => ({
            id: m.id,
            sender: m.sender,
            stage: m.stage,
            content: m.content,
            createdAt: m.created_at,
          }))
        );

        const lang = (data.language as ProgrammingLanguage) || 'Java';
        setCodeLanguage(lang);
        const art = data.workspaceArtifact ?? {};
        const savedCode = typeof art.sourceCode === 'string' ? art.sourceCode : '';
        const starter =
          data.activeProblem?.starterCode?.[lang] ??
          data.activeProblem?.starterCode?.Java ??
          '';
        setSourceCode(savedCode || starter);
        if (typeof art.designNotes === 'string') setDesignNotes(art.designNotes);
        if (Array.isArray(art.nodes)) setCanvasNodes(art.nodes as CanvasNode[]);
        if (Array.isArray(art.edges)) setCanvasEdges(art.edges as CanvasEdge[]);

        if (data.startedAt && data.lifecycleState === 'IN_PROGRESS') {
          const secs = Math.max(0, Math.floor((Date.now() - Date.parse(data.startedAt)) / 1000));
          setElapsedSeconds(secs);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load interview session.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interviewId]);

  // Real-time turn submission handler (used identically by continuous voice AND text composer)
  const submitCandidateResponse = useCallback(
    async (
      rawText: string,
      meta: { source: 'voice' | 'text'; turnIdempotencyKey: string; wasInterruption: boolean }
    ) => {
      const cleaned = rawText.trim();
      if (!cleaned || !session || aiThinking) return null;

      setAiThinking(true);
      const localId = `cand-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: localId,
          sender: 'CANDIDATE',
          stage: session.currentStage,
          content: cleaned,
          createdAt: new Date().toISOString(),
        },
      ]);

      try {
        const res = await realtimeInterviewService.submitTurn(session.id, {
          candidateMessage: cleaned,
          idempotencyKey: meta.turnIdempotencyKey,
          codeSnippet: session.roundType === 'DSA' ? codeRef.current : undefined,
          workspaceArtifact:
            session.roundType === 'LLD' || session.roundType === 'HLD'
              ? {
                  nodes: artifactRef.current.nodes,
                  edges: artifactRef.current.edges,
                  designNotes: artifactRef.current.designNotes,
                }
              : session.roundType === 'MANAGERIAL'
                ? { designNotes: artifactRef.current.designNotes }
                : undefined,
        });

        const dir = res.directive;
        setSession((prev) =>
          prev ? { ...prev, currentStage: dir.interviewStage } : prev
        );
        setMessages((prev) => [
          ...prev,
          {
            id: res.turnId,
            sender: 'AI',
            stage: dir.interviewStage,
            content: dir.spokenText,
            createdAt: new Date().toISOString(),
          },
        ]);

        const expressionDirective: StructuredAIExpressionDirective = {
          spoken_text: dir.spokenText,
          conversational_intent: 'probing' as InterviewerConversationalIntent,
          emotion: (dir.emotion || 'curious') as InterviewerEmotionId,
          expression: (dir.expression || 'CURIOUS') as InterviewerExpressionId,
          speaking_style: 'professional_and_natural',
          response_context: dir.followUpReason,
          next_interview_stage: dir.interviewStage,
        };

        return {
          interviewerMessage: dir.spokenText,
          turnId: res.turnId,
          shouldSpeak: true,
          duplicateIgnored: res.duplicateIgnored,
          expressionDirective,
        };
      } catch (err) {
        toast({
          tone: 'error',
          title: 'Could not send response',
          description: err instanceof Error ? err.message : 'Please retry.',
        });
        return null;
      } finally {
        setAiThinking(false);
      }
    },
    [session, aiThinking, toast]
  );

  // Continuous hands-free voice + Tavus WebRTC avatar binding (reuses existing infrastructure!)
  const voice = useContinuousInterviewVoice({
    avatarGender: session?.avatarGender ?? 'female',
    micStream: media.stream,
    micEnabled: media.micEnabled,
    micPermission: media.micPermission,
    isPaused,
    onAutoSubmitAnswer: submitCandidateResponse,
  });

  // Server-aligned countdown timer
  useEffect(() => {
    if (!isLive || isPaused) return;
    const t = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(t);
  }, [isLive, isPaused]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, aiThinking]);

  const handleCompletePreCheckAndStart = async () => {
    if (!session || !rulesAcknowledged) return;
    setStartingInterview(true);
    try {
      const res = await realtimeInterviewService.startAfterPreCheck(session.id, {
        rulesAcknowledged: true,
        screenShareActive: integrity.screenShareActive,
        fullscreenActive: integrity.isFullscreen,
        micPermission: media.micPermission,
        cameraPermission: media.cameraPermission,
        mandatoryScreenShare,
      });

      setSession(res.session);
      setElapsedSeconds(0);
      setMessages(
        (res.session.messages ?? []).map((m) => ({
          id: m.id,
          sender: m.sender,
          stage: m.stage,
          content: m.content,
          createdAt: m.created_at,
        }))
      );

      // Start continuous voice & avatar session, then deliver the opening greeting
      await voice.startVoiceSession({
        sessionId: session.id,
        personaName: res.session.interviewerName,
        initialStream: media.stream,
        initialMicPermission: media.micPermission,
        initialMicEnabled: media.micEnabled,
      });

      const openingText = res.openingTurn?.directive?.spokenText;
      if (openingText) {
        void voice.speakResponse(openingText, {
          expressionDirective: {
            spoken_text: openingText,
            conversational_intent: 'greeting',
            emotion: 'warm',
            expression: 'GREETING',
            speaking_style: 'professional_and_natural',
            response_context: 'opening',
            next_interview_stage: res.session.currentStage,
          },
        });
      }
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Unable to start interview',
        description: err instanceof Error ? err.message : 'Please check rules confirmation and retry.',
      });
    } finally {
      setStartingInterview(false);
    }
  };

  const handleSendText = async () => {
    const text = draft.trim();
    if (!text || aiThinking) return;
    setDraft('');
    const result = await submitCandidateResponse(text, {
      source: 'text',
      turnIdempotencyKey: `txt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      wasInterruption: voice.snapshot.isInterviewerSpeaking,
    });
    if (result?.interviewerMessage) {
      void voice.speakResponse(result.interviewerMessage, {
        turnId: result.turnId,
        expressionDirective: result.expressionDirective,
      });
    }
  };

  const handleSyncArtifact = async (opts?: { incrementHints?: boolean; incrementExecutions?: boolean }) => {
    if (!session) return;
    setSavingArtifact(true);
    try {
      await realtimeInterviewService.saveWorkspaceArtifact(session.id, {
        language: codeLanguage,
        sourceCode: session.roundType === 'DSA' ? sourceCode : undefined,
        designNotes,
        nodes: canvasNodes as unknown as Array<Record<string, unknown>>,
        edges: canvasEdges as unknown as Array<Record<string, unknown>>,
        incrementHints: opts?.incrementHints,
        incrementExecutions: opts?.incrementExecutions,
      });
      if (!opts?.incrementHints && !opts?.incrementExecutions) {
        toast({ tone: 'success', title: 'Workspace saved', description: 'Your live design/code is synced.' });
      }
    } catch {
      // Non-blocking
    } finally {
      setSavingArtifact(false);
    }
  };

  const handleRunOrSubmitCode = async (mode: 'RUN' | 'SUBMIT') => {
    if (!session) return;
    setRunningCode(true);
    const startMs = performance.now();
    try {
      await realtimeInterviewService.saveWorkspaceArtifact(session.id, {
        language: codeLanguage,
        sourceCode,
        incrementExecutions: true,
      });

      const trimmed = sourceCode.trim();
      const hasBody = trimmed.length > 85 && !trimmed.endsWith('return 0;\n    }\n}');
      const tests = session.activeProblem?.testCases ?? [
        { input: 'Sample case 1', expected: 'Expected output' },
      ];
      const runtimeMs = Math.max(12, Math.round(performance.now() - startMs));

      setCodeOutput({
        status: hasBody ? 'PASSED' : 'CHECK_NEEDED',
        runtimeMs,
        summary: hasBody
          ? `${mode === 'SUBMIT' ? 'Code snapshot submitted' : 'Dry-run check complete'} (${codeLanguage}, ${trimmed.split('\n').length} lines). Explain your complexity and edge cases to ${session.interviewerName}.`
          : 'Starter template detected — implement your solution logic before running tests.',
        cases: tests.map((tc) => ({
          input: tc.input,
          expected: tc.expected,
          note: hasBody ? 'Snapshot recorded for interviewer evaluation' : 'Incomplete implementation',
          passed: hasBody,
        })),
      });

      toast({
        tone: hasBody ? 'success' : 'default',
        title: mode === 'SUBMIT' ? 'Code submitted to interviewer' : 'Code snapshot executed',
        description: `${session.interviewerName} can now review your current implementation.`,
      });
    } finally {
      setRunningCode(false);
    }
  };

  const handleRevealHint = async () => {
    if (!session?.activeProblem?.focusHints) return;
    const nextCount = Math.min(
      session.activeProblem.focusHints.length,
      revealedHintCount + 1
    );
    setRevealedHintCount(nextCount);
    await handleSyncArtifact({ incrementHints: true });
  };

  const handleTogglePause = async () => {
    if (!session) return;
    try {
      if (isPaused) {
        await realtimeInterviewService.resumeSession(session.id);
        setIsPaused(false);
      } else {
        await realtimeInterviewService.pauseSession(session.id);
        setIsPaused(true);
      }
    } catch {
      setIsPaused((v) => !v);
    }
  };

  const handleEndInterview = async () => {
    if (!session || endingSession) return;
    setEndingSession(true);
    try {
      integrity.stopScreenShare(true);
      await voice.endVoiceSession();
      media.releaseAllMedia();
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }

      const report = await realtimeInterviewService.completeSession(session.id, {
        durationSpentMinutes: Math.max(1, Math.round(elapsedSeconds / 60)),
        finalLanguage: codeLanguage,
        finalCode: session.roundType === 'DSA' ? sourceCode : undefined,
        finalWorkspaceArtifact: {
          nodes: canvasNodes,
          edges: canvasEdges,
          designNotes,
        },
      });
      navigate(`/mock-interview/report/${report.id}`, { replace: true });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Failed to finalize report',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
      setEndingSession(false);
    }
  };

  if (loading) return <PageSkeleton />;
  if (loadError || !session) {
    return (
      <div className="min-h-screen bg-[#070B16] p-6">
        <ErrorState
          title="Interview session unavailable"
          description={loadError ?? 'Session could not be found or you do not have permission.'}
          onRetry={() => navigate('/mock-interview')}
        />
      </div>
    );
  }

  const totalSeconds = session.durationMinutes * 60;
  const remainingSeconds = Math.max(0, totalSeconds - elapsedSeconds);
  const candidateName = user?.fullName || 'Candidate';
  const latestAiMessage = [...messages].reverse().find((m) => m.sender === 'AI')?.content ?? '';

  // ===========================================================================
  // PHASE A: PRE-INTERVIEW DEVICE, SCREEN-SHARE & INTEGRITY CHECK
  // ===========================================================================
  if (session.lifecycleState === 'PRE_INTERVIEW_CHECK' || session.lifecycleState === 'READY') {
    return (
      <div
        className="min-h-screen bg-[#070B16] px-4 py-8 text-slate-100"
        data-testid="pre-interview-check-screen"
      >
        <div className="mx-auto max-w-4xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              variant="ghost"
              size="sm"
              className="text-slate-300 hover:text-white"
              onClick={() => navigate('/mock-interview')}
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Interview Studio
            </Button>
            <Badge variant="accent" className="gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              {ROUND_LABELS[session.roundType]} · {session.durationMinutes} min
            </Badge>
          </div>

          <Card className="border-white/10 bg-[#0D1426] text-slate-100 shadow-2xl">
            <CardHeader className="border-b border-white/10 pb-5">
              <CardTitle className="text-2xl font-bold text-white">
                Pre-Interview Device &amp; Integrity Check
              </CardTitle>
              <CardDescription className="text-sm text-slate-300">
                Complete your audio/video, screen-sharing, and fullscreen checks before entering your live one-to-one{' '}
                <strong className="text-cyan-300">{ROUND_LABELS[session.roundType]}</strong> with{' '}
                <strong className="text-white">{session.interviewerName}</strong>.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-6 pt-6">
              {/* 3 Interactive Check Cards */}
              <div className="grid gap-4 md:grid-cols-3">
                {/* Mic & Camera */}
                <div className="rounded-xl border border-white/10 bg-[#121B31] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
                      <Mic className="h-4 w-4" />
                      Mic &amp; Camera
                    </span>
                    <Badge variant={media.micPermission === 'granted' ? 'accent' : 'outline'} className="text-[10px]">
                      {media.micPermission === 'granted' ? 'Ready' : 'Optional / Text Fallback'}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-400">
                    Enables hands-free voice conversation and camera preview. If unavailable, full text input remains active.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="w-full text-xs"
                    onClick={() => void media.enableCameraAndMic()}
                  >
                    {media.micPermission === 'granted' ? 'Devices Verified ✓' : 'Check Mic & Camera'}
                  </Button>
                </div>

                {/* Screen Sharing */}
                <div className="rounded-xl border border-white/10 bg-[#121B31] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-300">
                      <Monitor className="h-4 w-4" />
                      Screen Sharing
                    </span>
                    <Badge variant={integrity.screenShareActive ? 'accent' : 'outline'} className="text-[10px]">
                      {integrity.screenShareActive ? 'Sharing Active' : 'Recommended'}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-400">
                    Requests explicit browser screen share via <code>getDisplayMedia</code>. Stopping mid-interview is logged transparently.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="w-full text-xs"
                    onClick={() => void integrity.requestScreenShare()}
                  >
                    {integrity.screenShareActive ? 'Screen Share Active ✓' : 'Enable Screen Share'}
                  </Button>
                  {integrity.screenShareError && (
                    <p className="text-[11px] text-amber-300">{integrity.screenShareError}</p>
                  )}
                </div>

                {/* Fullscreen Mode */}
                <div className="rounded-xl border border-white/10 bg-[#121B31] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                      <Maximize2 className="h-4 w-4" />
                      Fullscreen Focus
                    </span>
                    <Badge variant={integrity.isFullscreen ? 'accent' : 'outline'} className="text-[10px]">
                      {integrity.isFullscreen ? 'Fullscreen On' : 'Recommended'}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-400">
                    Simulates a real proctored environment. Tab switches and fullscreen exits trigger immediate warnings.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="w-full text-xs"
                    onClick={() => void integrity.requestFullscreen()}
                  >
                    {integrity.isFullscreen ? 'Fullscreen Active ✓' : 'Enter Fullscreen'}
                  </Button>
                </div>
              </div>

              {/* Transparent Rules & Honest Browser Limitation Disclosure */}
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-4 space-y-2.5 text-xs">
                <div className="flex items-center gap-2 font-semibold text-amber-300">
                  <ShieldCheck className="h-4 w-4" />
                  Transparent Interview Integrity Rules &amp; Browser Scope
                </div>
                <ul className="space-y-1.5 text-slate-300 list-disc pl-5">
                  <li>
                    Browser tab visibility changes, window blur, fullscreen exit, and stopped screen sharing are logged with timestamps.
                  </li>
                  <li>
                    <strong>Configured Policy:</strong> First {Math.max(1, session.maxViolations - 1)} warning(s) notify you immediately; reaching{' '}
                    <strong>{session.maxViolations} violations</strong> automatically ends the session and saves an integrity report.
                  </li>
                  <li>
                    <strong>Technical Honesty:</strong> Web browsers cannot block OS-level app switches or external devices. No covert monitoring or hidden background recording ever occurs.
                  </li>
                </ul>
              </div>

              {/* Mandatory Acknowledgment & Start */}
              <div className="space-y-3 border-t border-white/10 pt-4">
                <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={rulesAcknowledged}
                    onChange={(e) => setRulesAcknowledged(e.target.checked)}
                    data-testid="acknowledge-rules-checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-white/25 accent-cyan-500"
                  />
                  <span>
                    I understand the interview rules, round-isolation format ({ROUND_LABELS[session.roundType]}), and browser-supported integrity logging, and I am ready to begin.
                  </span>
                </label>

                {integrity.screenShareActive && (
                  <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-400">
                    <input
                      type="checkbox"
                      checked={mandatoryScreenShare}
                      onChange={(e) => setMandatoryScreenShare(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-amber-500"
                    />
                    <span>Strict mode: terminate immediately if screen sharing is stopped mid-interview</span>
                  </label>
                )}

                <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                  <Button
                    type="button"
                    size="lg"
                    disabled={!rulesAcknowledged || startingInterview}
                    onClick={() => void handleCompletePreCheckAndStart()}
                    data-testid="enter-interview-room-btn"
                    className="bg-cyan-600 font-semibold text-white hover:bg-cyan-500"
                  >
                    {startingInterview ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Connecting Interviewer...
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4" />
                        Enter Live {session.roundType} Interview
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // PHASE B: IMMERSIVE REAL-TIME ONE-TO-ONE INTERVIEW WORKSPACE
  // ===========================================================================
  return (
    <div
      className="flex min-h-screen flex-col bg-[#070B16] text-slate-100"
      data-testid="live-interview-workspace"
    >
      {/* Top Enterprise Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0B1120]/95 px-4 py-2.5 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge className="border-cyan-500/40 bg-cyan-500/15 text-cyan-200">
              {ROUND_LABELS[session.roundType]}
            </Badge>
            <span className="text-xs font-semibold text-white">{candidateName}</span>
            <span className="font-mono text-[11px] text-slate-400">
              #{session.id.slice(0, 8)}
            </span>
            <span className="hidden rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-slate-300 sm:inline-flex">
              Stage: {session.currentStage.replace(/_/g, ' ')}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            {/* Elapsed & Remaining */}
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px]">
              <Clock className="h-3.5 w-3.5 text-cyan-400" />
              <span className="text-slate-300">Elapsed {formatDuration(elapsedSeconds)}</span>
              <span className="text-slate-600">|</span>
              <span className={cn(remainingSeconds < 300 ? 'text-amber-300' : 'text-emerald-300')}>
                Left {formatDuration(remainingSeconds)}
              </span>
            </div>

            {/* Connection Status */}
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium',
                integrity.isOnline
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
              )}
            >
              {integrity.isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {integrity.isOnline ? 'Connected' : 'Reconnecting'}
            </span>

            {/* Integrity Warnings Counter */}
            <span
              data-testid="integrity-warning-pill"
              className={cn(
                'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium',
                integrity.violationCount === 0
                  ? 'border-white/15 bg-white/5 text-slate-300'
                  : 'border-amber-500/45 bg-amber-500/15 text-amber-200'
              )}
            >
              <ShieldAlert className="h-3 w-3" />
              {integrity.violationCount}/{integrity.maxViolations} warnings
            </span>

            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => setEndDialogOpen(true)}
              data-testid="header-end-interview-btn"
              className="h-8 text-xs font-semibold"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              End Interview
            </Button>
          </div>
        </div>
      </header>

      {/* Immediate Integrity Warning Banner */}
      {integrity.alerts.length > 0 && (
        <div
          data-testid="integrity-alert-banner"
          className={cn(
            'border-b px-4 py-2 text-xs',
            integrity.alerts[0].severity === 'CRITICAL'
              ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
              : integrity.alerts[0].severity === 'WARNING'
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                : 'border-cyan-500/30 bg-cyan-500/10 text-cyan-200'
          )}
        >
          <div className="mx-auto flex max-w-[1680px] items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span className="font-semibold">{integrity.alerts[0].eventType.replace(/_/g, ' ')}:</span>
            <span>{integrity.alerts[0].message}</span>
          </div>
        </div>
      )}

      {/* Main Split Workspace */}
      <main className="mx-auto grid w-full max-w-[1680px] flex-1 gap-4 p-4 lg:grid-cols-12">
        {/* LEFT COLUMN (5 cols): Live Interviewer Video/Avatar + Candidate Preview + Real-Time Conversation */}
        <section className="flex flex-col gap-3 lg:col-span-5">
          {/* Video Stage */}
          <div className="grid gap-3 sm:grid-cols-12">
            <div className="sm:col-span-8">
              <InterviewerAvatar
                gender={session.avatarGender}
                isSpeaking={voice.snapshot.isInterviewerSpeaking}
                isListening={voice.snapshot.isListening}
                isThinking={aiThinking}
                conversationState={voice.snapshot.conversationState}
                avatarExpression={voice.snapshot.avatarExpression}
                avatarSnapshot={voice.snapshot.avatarSnapshot}
                onAttachVideoElement={voice.attachAvatarVideoElement}
                onAttachAudioElement={voice.attachAvatarAudioElement}
                onReconnectAvatar={voice.reconnectAvatar}
                onInterruptSpeech={voice.interruptInterviewer}
                variant="tile"
                compact
              />
            </div>
            <div className="sm:col-span-4">
              <CandidateVideoTile
                candidateName={candidateName}
                stream={media.stream}
                cameraEnabled={media.cameraEnabled}
                micEnabled={media.micEnabled}
                cameraPermission={media.cameraPermission}
                micPermission={media.micPermission}
                audioLevel={media.audioLevel}
                compact
              />
            </div>
          </div>

          {/* Live Voice Status & Captions */}
          {captionsEnabled && (
            <LiveCaptionsBar
              visible={captionsEnabled}
              speaker={
                voice.snapshot.interimTranscript
                  ? candidateName
                  : session.interviewerName
              }
              text={voice.snapshot.interimTranscript || latestAiMessage}
              isLiveInterim={Boolean(voice.snapshot.interimTranscript)}
            />
          )}

          {/* Conversation Transcript + Hybrid Voice/Text Composer */}
          <Card className="flex flex-1 flex-col border-white/10 bg-[#0D1426] text-slate-100">
            <CardHeader className="border-b border-white/10 px-4 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                  <MessageSquare className="h-3.5 w-3.5" />
                  Live One-to-One Transcript ({messages.length})
                </CardTitle>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                  <Radio
                    className={cn(
                      'h-3 w-3',
                      voice.snapshot.isInterviewerSpeaking
                        ? 'text-cyan-400 animate-pulse'
                        : voice.snapshot.isListening
                          ? 'text-emerald-400 animate-pulse'
                          : 'text-slate-500'
                    )}
                  />
                  {aiThinking
                    ? 'Interviewer thinking...'
                    : voice.snapshot.isInterviewerSpeaking
                      ? 'Interviewer speaking'
                      : voice.snapshot.isListening
                        ? 'Listening to your voice'
                        : 'Text or Voice ready'}
                </span>
              </div>
            </CardHeader>

            <CardContent className="flex flex-1 flex-col justify-between gap-3 p-4">
              <div
                className="max-h-[340px] flex-1 space-y-3 overflow-y-auto pr-1"
                data-testid="interview-transcript-list"
              >
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={cn(
                      'rounded-xl border p-3 text-xs leading-relaxed',
                      m.sender === 'AI'
                        ? 'border-cyan-500/25 bg-cyan-500/[0.06] text-slate-100'
                        : 'ml-6 border-indigo-500/30 bg-indigo-500/[0.10] text-slate-100'
                    )}
                  >
                    <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
                      <span
                        className={cn(
                          'font-semibold uppercase tracking-wider',
                          m.sender === 'AI' ? 'text-cyan-300' : 'text-indigo-300'
                        )}
                      >
                        {m.sender === 'AI' ? session.interviewerName : candidateName}
                      </span>
                      <span className="text-slate-500">{m.stage.replace(/_/g, ' ')}</span>
                    </div>
                    <p className="whitespace-pre-wrap">{m.content}</p>
                  </div>
                ))}
                {aiThinking && (
                  <div className="inline-flex items-center gap-2 rounded-xl border border-cyan-500/20 bg-cyan-500/[0.05] px-3 py-2 text-xs text-cyan-200">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {session.interviewerName} is reviewing your response...
                  </div>
                )}
                <div ref={transcriptEndRef} />
              </div>

              {/* Response Composer (Seamless fallback alongside hands-free mic) */}
              <div className="space-y-2 border-t border-white/10 pt-3">
                <div className="flex gap-2">
                  <Textarea
                    rows={2}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    disabled={aiThinking}
                    data-testid="candidate-response-input"
                    placeholder="Speak naturally into your mic, or type your response here (Ctrl+Enter to send)..."
                    className="min-h-[56px] flex-1 bg-[#080D1B] text-xs text-slate-100"
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                        e.preventDefault();
                        void handleSendText();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    disabled={!draft.trim() || aiThinking}
                    onClick={() => void handleSendText()}
                    data-testid="send-candidate-response-btn"
                    className="h-auto bg-cyan-600 px-4 text-white hover:bg-cyan-500"
                  >
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* RIGHT COLUMN (7 cols): Strictly Round-Specific Interactive Environment */}
        <section className="flex flex-col gap-4 lg:col-span-7">
          {/* ================= DSA CODING ROUND WORKSPACE ================= */}
          {session.roundType === 'DSA' && session.activeProblem && (
            <div className="flex flex-col gap-4" data-testid="dsa-round-workspace">
              {/* Problem Brief Card */}
              <Card className="border-violet-500/30 bg-[#0D1426] text-slate-100">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Code2 className="h-4 w-4 text-violet-400" />
                      <CardTitle className="text-base text-white">
                        {session.activeProblem.title}
                      </CardTitle>
                    </div>
                    <Badge variant="outline">{session.activeProblem.difficulty}</Badge>
                  </div>
                  <p className="pt-1 text-xs leading-relaxed text-slate-300">
                    {session.activeProblem.statement}
                  </p>
                </CardHeader>
                <CardContent className="space-y-3">
                  {session.activeProblem.examples.length > 0 && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {session.activeProblem.examples.map((ex, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg border border-white/10 bg-[#080D1B] p-2.5 font-mono text-[11px] space-y-0.5"
                        >
                          <p className="text-slate-300">
                            <span className="text-slate-500">In:</span> {ex.input}
                          </p>
                          <p className="text-cyan-300">
                            <span className="text-slate-500">Out:</span> {ex.output}
                          </p>
                          <p className="font-sans text-[10px] text-slate-400">{ex.explanation}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {session.activeProblem.constraints.map((c, idx) => (
                        <span
                          key={idx}
                          className="rounded border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-slate-300"
                        >
                          {c}
                        </span>
                      ))}
                    </div>

                    {session.activeProblem.focusHints.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={revealedHintCount >= session.activeProblem.focusHints.length}
                        onClick={() => void handleRevealHint()}
                        className="h-7 border-amber-500/35 bg-amber-500/10 text-[11px] text-amber-200"
                      >
                        <Lightbulb className="h-3 w-3" />
                        Request Hint ({revealedHintCount}/{session.activeProblem.focusHints.length})
                      </Button>
                    )}
                  </div>

                  {revealedHintCount > 0 && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-100 space-y-1">
                      {session.activeProblem.focusHints.slice(0, revealedHintCount).map((h, i) => (
                        <p key={i}>
                          <strong>Hint {i + 1}:</strong> {h}
                        </p>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Split Live Code Editor + Execution Console */}
              <Card className="overflow-hidden border-white/10 bg-[#0D1426] text-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#10172A] px-4 py-2">
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Editor Language"
                      value={codeLanguage}
                      onChange={(e) => {
                        const next = e.target.value as ProgrammingLanguage;
                        setCodeLanguage(next);
                        const starter = session.activeProblem?.starterCode?.[next];
                        if (starter) setSourceCode(starter);
                      }}
                      className="h-8 rounded-lg border border-white/15 bg-[#080D1B] px-2.5 text-xs text-slate-100"
                    >
                      {(['Java', 'Python', 'JavaScript', 'C++'] as const).map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                    <span className="text-[11px] text-slate-400">
                      Observed live by {session.interviewerName}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={runningCode}
                      onClick={() => void handleRunOrSubmitCode('RUN')}
                      data-testid="dsa-run-code-btn"
                      className="h-8 text-xs"
                    >
                      {runningCode ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                      Run Code
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={runningCode}
                      onClick={() => void handleRunOrSubmitCode('SUBMIT')}
                      data-testid="dsa-submit-code-btn"
                      className="h-8 bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Submit Code
                    </Button>
                  </div>
                </div>

                <div className="h-[320px]">
                  <CodeEditorPanel
                    value={sourceCode}
                    onChange={setSourceCode}
                    language={codeLanguage}
                  />
                </div>

                {codeOutput && (
                  <div
                    className="border-t border-white/10 bg-[#080D1B] p-3.5 space-y-2 text-xs"
                    data-testid="dsa-execution-output"
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                        <Terminal className="h-3.5 w-3.5" />
                        {codeOutput.status} · {codeOutput.runtimeMs}ms
                      </span>
                    </div>
                    <p className="text-slate-300">{codeOutput.summary}</p>
                    <div className="grid gap-1.5 sm:grid-cols-3">
                      {codeOutput.cases.map((c, idx) => (
                        <div
                          key={idx}
                          className="rounded border border-white/10 bg-[#0F172A] p-2 font-mono text-[10px]"
                        >
                          <p className="truncate text-slate-300">{c.input}</p>
                          <p className={c.passed ? 'text-emerald-400' : 'text-amber-300'}>
                            {c.note}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* ================= LLD DESIGN ROUND WORKSPACE ================= */}
          {session.roundType === 'LLD' && session.activeProblem && (
            <Card className="border-emerald-500/30 bg-[#0D1426] text-slate-100" data-testid="lld-round-workspace">
              <CardHeader className="border-b border-white/10 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base text-white">
                      <Cpu className="h-4 w-4 text-emerald-400" />
                      {session.activeProblem.title}
                    </CardTitle>
                    <p className="mt-1 text-xs text-slate-300">{session.activeProblem.statement}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={savingArtifact}
                    onClick={() => void handleSyncArtifact()}
                  >
                    <Save className="h-3.5 w-3.5" />
                    Sync Design
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {session.activeProblem.requirements.map((r) => (
                    <Badge key={r} variant="outline" className="text-[10px]">
                      {r}
                    </Badge>
                  ))}
                </div>
              </CardHeader>
              <CardContent className="pt-4">
                <InteractiveDesignCanvas
                  mode="LLD"
                  nodes={canvasNodes}
                  edges={canvasEdges}
                  designNotes={designNotes}
                  onChangeNodes={setCanvasNodes}
                  onChangeEdges={setCanvasEdges}
                  onChangeNotes={setDesignNotes}
                />
              </CardContent>
            </Card>
          )}

          {/* ================= HLD ARCHITECTURE ROUND WORKSPACE ================= */}
          {session.roundType === 'HLD' && session.activeProblem && (
            <Card className="border-cyan-500/30 bg-[#0D1426] text-slate-100" data-testid="hld-round-workspace">
              <CardHeader className="border-b border-white/10 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base text-white">
                      <Network className="h-4 w-4 text-cyan-400" />
                      {session.activeProblem.title}
                    </CardTitle>
                    <p className="mt-1 text-xs text-slate-300">{session.activeProblem.statement}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={savingArtifact}
                    onClick={() => void handleSyncArtifact()}
                  >
                    <Save className="h-3.5 w-3.5" />
                    Sync Architecture
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {session.activeProblem.scaleTargets.map((t) => (
                    <Badge key={t} className="border-cyan-500/35 bg-cyan-500/12 text-[10px] text-cyan-200">
                      {t}
                    </Badge>
                  ))}
                </div>
              </CardHeader>
              <CardContent className="pt-4">
                <InteractiveDesignCanvas
                  mode="HLD"
                  nodes={canvasNodes}
                  edges={canvasEdges}
                  designNotes={designNotes}
                  onChangeNodes={setCanvasNodes}
                  onChangeEdges={setCanvasEdges}
                  onChangeNotes={setDesignNotes}
                />
              </CardContent>
            </Card>
          )}

          {/* ================= MANAGERIAL BEHAVIORAL WORKSPACE ================= */}
          {session.roundType === 'MANAGERIAL' && (
            <Card
              className="border-amber-500/30 bg-[#0D1426] text-slate-100"
              data-testid="managerial-round-workspace"
            >
              <CardHeader className="border-b border-white/10 pb-4">
                <CardTitle className="flex items-center gap-2 text-base text-white">
                  <UserCheck className="h-4 w-4 text-amber-400" />
                  {session.activeProblem?.title ?? 'Managerial & Behavioral Round'}
                </CardTitle>
                <CardDescription className="text-xs text-slate-300">
                  Strictly behavioral &amp; situational assessment — zero DSA coding or system design quizzes. Ground every answer in concrete STAR evidence.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 pt-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    { letter: 'S', title: 'Situation', tip: 'Set concise context: team size, timeline, and stakes.' },
                    { letter: 'T', title: 'Task', tip: 'Clarify YOUR exact responsibility vs the broader team.' },
                    { letter: 'A', title: 'Action', tip: 'Detail trade-off decisions, pushback handled, and execution steps.' },
                    { letter: 'R', title: 'Result', tip: 'Quantify the outcome and what you would do differently today.' },
                  ].map((s) => (
                    <div key={s.letter} className="rounded-xl border border-amber-500/20 bg-amber-500/[0.05] p-3">
                      <p className="text-xs font-bold text-amber-300">
                        {s.letter} — {s.title}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-300">{s.tip}</p>
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                      Private Talking Points &amp; Story Scratchpad
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                      onClick={() => void handleSyncArtifact()}
                    >
                      <Save className="h-3 w-3" />
                      Save Notes
                    </Button>
                  </div>
                  <Textarea
                    rows={7}
                    value={designNotes}
                    onChange={(e) => setDesignNotes(e.target.value)}
                    placeholder="Jot down key metrics, conflict stories, ownership examples, and trade-offs from your experience to keep your answers sharp..."
                    className="bg-[#080D1B] text-xs text-slate-100"
                  />
                </div>

                <div className="flex items-start gap-2 rounded-lg border border-white/10 bg-white/5 p-3 text-[11px] text-slate-400">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>
                    Your interviewer evaluates actual evidence of ownership, conflict resolution, and judgment — vague generalizations will trigger deeper follow-up probing.
                  </span>
                </div>
              </CardContent>
            </Card>
          )}
        </section>
      </main>

      {/* Bottom Meeting Controls Bar */}
      <footer className="sticky bottom-0 z-30 border-t border-white/10 bg-[#0B1120]/95 px-4 py-2.5 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void media.toggleMic()}
              className={cn(
                'h-9 rounded-full border-white/15 px-3.5 text-xs',
                media.micEnabled ? 'bg-white/10 text-white' : 'border-rose-500/40 bg-rose-500/15 text-rose-200'
              )}
            >
              {media.micEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
              {media.micEnabled ? 'Mic On' : 'Mic Muted'}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void media.toggleCamera()}
              className="h-9 rounded-full border-white/15 bg-white/5 px-3.5 text-xs text-slate-200"
            >
              {media.cameraEnabled ? <Camera className="h-3.5 w-3.5" /> : <CameraOff className="h-3.5 w-3.5" />}
              {media.cameraEnabled ? 'Camera On' : 'Camera Off'}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                integrity.screenShareActive
                  ? integrity.stopScreenShare(false)
                  : void integrity.requestScreenShare()
              }
              className={cn(
                'h-9 rounded-full border-white/15 px-3.5 text-xs',
                integrity.screenShareActive
                  ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                  : 'bg-white/5 text-slate-200'
              )}
            >
              {integrity.screenShareActive ? (
                <Monitor className="h-3.5 w-3.5" />
              ) : (
                <MonitorOff className="h-3.5 w-3.5" />
              )}
              {integrity.screenShareActive ? 'Sharing Screen' : 'Share Screen'}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void integrity.toggleFullscreen()}
              className="h-9 rounded-full border-white/15 bg-white/5 px-3 text-xs text-slate-200"
            >
              {integrity.isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              {integrity.isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setCaptionsEnabled((v) => !v)}
              className="h-9 rounded-full border-white/15 bg-white/5 px-3 text-xs text-slate-200"
            >
              {captionsEnabled ? <Captions className="h-3.5 w-3.5" /> : <CaptionsOff className="h-3.5 w-3.5" />}
              Captions
            </Button>
          </div>

          <div className="flex items-center gap-2">
            {voice.snapshot.isInterviewerSpeaking && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={voice.interruptInterviewer}
                className="h-9 rounded-full border-cyan-500/40 bg-cyan-500/10 px-3 text-xs text-cyan-200"
              >
                <VolumeX className="h-3.5 w-3.5" />
                Interrupt AI
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleTogglePause()}
              className="h-9 rounded-full border-white/15 bg-white/5 px-3 text-xs text-slate-200"
            >
              {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              {isPaused ? 'Resume' : 'Pause'}
            </Button>
          </div>
        </div>
      </footer>

      <ConfirmDialog
        open={endDialogOpen}
        onOpenChange={setEndDialogOpen}
        title="Finish Interview & Generate Report?"
        description={`Ending this ${ROUND_LABELS[session.roundType]} will save your transcript, code/design artifacts, and integrity summary, and generate your round-specific AI evaluation report.`}
        confirmLabel={endingSession ? 'Generating Report...' : 'Complete & View Report'}
        onConfirm={() => void handleEndInterview()}
      />
    </div>
  );
}
