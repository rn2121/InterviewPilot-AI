import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Briefcase,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { InterviewerAvatar } from '@/features/mock-interview/InterviewerAvatar';
import { ApiClientError } from '@/services/apiClient';
import {
  isClientWorkingProfessional,
  MANAGERIAL_CATEGORIES,
  managerialInterviewService,
  type ManagerialSession,
} from '@/services/managerialInterviewService';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/toastStore';
import { formatDuration } from '@/utils/format';

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export default function ManagerialLivePage() {
  const { interviewId } = useParams<{ interviewId: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const { toast } = useToast();

  const [session, setSession] = useState<ManagerialSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [lastWasProbe, setLastWasProbe] = useState(false);
  const [readyToComplete, setReadyToComplete] = useState(false);

  // Timer & Voice
  const [remainingSeconds, setRemainingSeconds] = useState<number>(30 * 60);
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);

  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const speakText = useCallback(
    (text: string) => {
      if (!voiceOutputEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = 1.0;
        utter.onstart = () => setIsSpeaking(true);
        utter.onend = () => setIsSpeaking(false);
        utter.onerror = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utter);
      } catch {
        setIsSpeaking(false);
      }
    },
    [voiceOutputEnabled]
  );

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      recognitionRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (user && !isClientWorkingProfessional(user)) {
      navigate('/mock-interview', { replace: true });
      return;
    }
    if (!interviewId) {
      navigate('/mock-interview/managerial', { replace: true });
      return;
    }
    let cancelled = false;
    async function loadSession() {
      try {
        const data = await managerialInterviewService.getSession(interviewId!);
        if (cancelled) return;
        setSession(data);
        setRemainingSeconds(data.durationMinutes * 60);
        if (data.status === 'COMPLETED') {
          navigate(`/mock-interview/managerial/report/${data.interviewId}`, { replace: true });
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 403) {
          navigate('/mock-interview', { replace: true });
          return;
        }
        setError(err instanceof Error ? err.message : 'Unable to load managerial interview session.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadSession();
    return () => {
      cancelled = true;
    };
  }, [interviewId, navigate, user]);

  useEffect(() => {
    if (!session || session.status !== 'IN_PROGRESS') return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session?.transcript.length, submitting]);

  const toggleMicrophone = () => {
    if (typeof window === 'undefined') return;
    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      toast({
        title: 'Voice input not supported in this browser',
        description: 'You can continue typing your responses in the answer box below.',
      });
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const rec = new SpeechRecCtor();
    rec.lang = 'en-US';
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (event) => {
      let spoken = '';
      for (let i = 0; i < event.results.length; i++) {
        spoken += event.results[i][0]?.transcript ?? '';
      }
      if (spoken.trim()) {
        setAnswer((prev) => (prev.trim() ? `${prev.trim()} ${spoken.trim()}` : spoken.trim()));
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    recognitionRef.current = rec;
    rec.start();
    setIsListening(true);
  };

  const handleSubmitAnswer = async () => {
    if (!session || !answer.trim() || submitting) return;
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    }
    const textToSend = answer.trim();
    setSubmitting(true);
    setError(null);
    try {
      const turn = await managerialInterviewService.submitTurn(session.interviewId, textToSend);
      setAnswer('');
      setLastWasProbe(turn.probingMetricOrClaim);
      setReadyToComplete(turn.readyToComplete);

      const refreshed = await managerialInterviewService.getSession(session.interviewId);
      setSession(refreshed);
      speakText(`${turn.interviewerReaction} ${turn.question}`);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to submit response. Please retry.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteInterview = async () => {
    if (!session || completing) return;
    setCompleting(true);
    setError(null);
    try {
      const report = await managerialInterviewService.completeSession(session.interviewId);
      navigate(`/mock-interview/managerial/report/${report.reportId}`, { replace: true });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to finalize interview and generate report.'
      );
      setCompleting(false);
    }
  };

  const candidateResponseCount = useMemo(
    () => (session?.transcript ?? []).filter((m) => m.sender === 'CANDIDATE').length,
    [session?.transcript]
  );

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          Loading Managerial Interview workspace...
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-6 text-center">
        <AlertCircle className="h-10 w-10 text-red-400" />
        <p className="text-sm text-foreground">{error ?? 'Managerial interview session not found.'}</p>
        <Button variant="outline" onClick={() => navigate('/mock-interview/managerial')}>
          Back to Preparation
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-border bg-card/90 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/mock-interview')}
              className="gap-1.5 text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Studio
            </Button>
            <div className="h-5 w-px bg-border" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-sm font-semibold text-foreground">
                  Managerial Interview — {session.targetRole}
                </h1>
                <Badge variant="accent" className="text-[10px]">
                  {session.difficulty}
                </Badge>
                <Badge variant="outline" className="text-[10px]">
                  {session.verifiedExperienceBand}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Interviewer: {session.interviewerName} · Current Stage:{' '}
                <span className="font-medium text-foreground" data-testid="managerial-current-category">
                  {session.currentCategory}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 font-mono text-xs">
              <Clock className="h-3.5 w-3.5 text-[#22D3EE]" />
              <span>{formatDuration(remainingSeconds)}</span>
            </div>
            <Badge variant="secondary" className="font-mono text-xs" data-testid="managerial-question-counter">
              Q {session.questionsAsked} / {session.recommendedMaxQuestions}
            </Badge>
            <Button
              type="button"
              size="sm"
              variant={voiceOutputEnabled ? 'default' : 'outline'}
              onClick={() => setVoiceOutputEnabled((v) => !v)}
              title="Toggle spoken interviewer audio"
            >
              {voiceOutputEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => setShowEndConfirm(true)}
              disabled={completing}
              data-testid="end-managerial-interview-btn"
            >
              {completing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Square className="h-3.5 w-3.5" />
              )}
              End Interview
            </Button>
          </div>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="mx-auto grid w-full max-w-7xl flex-1 gap-4 p-4 lg:grid-cols-[330px_1fr]">
        {/* Left Sidebar: Avatar + Stage Tracker + Session Context */}
        <aside className="space-y-4">
          <div className="overflow-hidden rounded-2xl border border-border bg-card">
            <div className="h-60 w-full">
              <InterviewerAvatar
                gender={session.avatarGender}
                isSpeaking={isSpeaking}
                isListening={isListening}
                isThinking={submitting}
              />
            </div>
            <div className="space-y-2 border-t border-border p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">
                  {session.interviewerName}
                </span>
                <Badge variant={session.liveAiActive ? 'success' : 'secondary'} className="text-[10px]">
                  {session.liveAiActive ? 'Live AI Backend' : 'Resume-Grounded Mode'}
                </Badge>
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                {session.hasPeopleManagementSignals
                  ? 'Calibrated for Engineering Manager / People Leadership & technical decision-making.'
                  : 'Calibrated for Individual Contributor / Technical Lead ownership, influence & collaboration.'}
              </p>
            </div>
          </div>

          {/* 7-Category Managerial Progress */}
          <div className="rounded-2xl border border-border bg-card p-4">
            <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <Briefcase className="h-3.5 w-3.5 text-[#A78BFA]" />
              Managerial Rubric Coverage
            </p>
            <div className="space-y-1.5">
              {MANAGERIAL_CATEGORIES.map((cat) => {
                const isCurrent = session.currentCategory === cat;
                const isCovered = session.categoriesCovered.includes(cat);
                return (
                  <div
                    key={cat}
                    className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                      isCurrent
                        ? 'bg-primary/15 font-semibold text-foreground'
                        : isCovered
                          ? 'text-emerald-300'
                          : 'text-muted-foreground'
                    }`}
                  >
                    <span className="truncate">{cat}</span>
                    {isCurrent ? (
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" />
                    ) : isCovered ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-border" />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Honest Engine Notice */}
          <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/35 p-3 text-[11px] text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#22D3EE]" />
            <span>{session.providerNotice}</span>
          </div>
        </aside>

        {/* Right Main Panel: Live Conversational Transcript + Composer */}
        <section className="flex min-h-[540px] flex-col rounded-2xl border border-border bg-card">
          {/* Active Question / Probe Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-[11px]">
                Stage: {session.currentCategory}
              </Badge>
              {lastWasProbe && (
                <Badge variant="warning" className="gap-1 text-[11px]" data-testid="probing-badge">
                  <ShieldAlert className="h-3 w-3" />
                  Follow-Up Verification Probe
                </Badge>
              )}
            </div>
            {readyToComplete && (
              <Button
                type="button"
                size="sm"
                variant="gradient"
                onClick={() => setShowEndConfirm(true)}
              >
                Wrap Up &amp; View Report
              </Button>
            )}
          </div>

          {/* Transcript List */}
          <div className="flex-1 space-y-4 overflow-y-auto p-4" data-testid="managerial-transcript">
            {session.transcript.map((msg, idx) => {
              const isInterviewer = msg.sender === 'INTERVIEWER';
              return (
                <div
                  key={`${msg.turnIndex}-${idx}`}
                  className={`flex ${isInterviewer ? 'justify-start' : 'justify-end'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      isInterviewer
                        ? 'border border-border bg-muted/50 text-foreground'
                        : 'bg-primary text-primary-foreground'
                    }`}
                  >
                    <div className="mb-1 flex items-center gap-2 text-[10px] opacity-75">
                      <span className="font-semibold">
                        {isInterviewer ? session.interviewerName : 'You'}
                      </span>
                      <span>·</span>
                      <span>{msg.stage}</span>
                    </div>
                    <p className="whitespace-pre-line">{msg.messageText}</p>
                  </div>
                </div>
              );
            })}

            {submitting && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2 rounded-2xl border border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  {session.interviewerName} is evaluating your response and preparing the next
                  question...
                </div>
              </div>
            )}
            <div ref={transcriptEndRef} />
          </div>

          {/* Error Banner */}
          {error && (
            <div className="mx-4 mb-2 flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Answer Composer */}
          <div className="border-t border-border p-4">
            <div className="space-y-2.5">
              <Textarea
                rows={4}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    handleSubmitAnswer();
                  }
                }}
                placeholder="Share a structured, concrete answer (STAR: Situation, Task, your specific Actions & trade-offs, and verified Result)..."
                disabled={submitting || completing}
                data-testid="managerial-answer-input"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={isListening ? 'destructive' : 'outline'}
                    onClick={toggleMicrophone}
                    disabled={submitting || completing}
                  >
                    {isListening ? (
                      <>
                        <MicOff className="h-3.5 w-3.5" />
                        Stop Mic
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5" />
                        Voice Input
                      </>
                    )}
                  </Button>
                  <span className="text-[11px] text-muted-foreground">
                    Tip: Press Ctrl/⌘ + Enter to submit · {candidateResponseCount} response(s) recorded
                  </span>
                </div>
                <Button
                  type="button"
                  variant="gradient"
                  size="sm"
                  disabled={!answer.trim() || submitting || completing}
                  onClick={handleSubmitAnswer}
                  data-testid="managerial-send-answer-btn"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  Submit Answer
                </Button>
              </div>
            </div>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={showEndConfirm}
        onOpenChange={setShowEndConfirm}
        title="End Managerial Interview & Generate Report?"
        description={
          candidateResponseCount === 0
            ? 'You have not submitted any answers yet. Ending now will generate a minimal report noting insufficient evidence.'
            : `You have completed ${candidateResponseCount} response(s). Ending now will save your transcript and generate your full Managerial Interview Report.`
        }
        confirmLabel="End & Generate Report"
        cancelLabel="Continue Interview"
        onConfirm={handleCompleteInterview}
      />
    </div>
  );
}
