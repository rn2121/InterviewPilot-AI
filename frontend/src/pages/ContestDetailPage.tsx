import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  EyeOff,
  Flame,
  History,
  Lightbulb,
  Lock,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trophy,
  XCircle,
} from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ResizableSplitPane } from '@/components/common/ResizableSplitPane';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CodeEditorPanel } from '@/features/dsa/CodeEditorPanel';
import { ApiClientError } from '@/services/apiClient';
import { platformService } from '@/services/platformService';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/toastStore';
import type { ProgrammingLanguage } from '@/types';
import { cn } from '@/utils/cn';
import { formatDateShort } from '@/utils/format';

type ContestDetail = Awaited<ReturnType<typeof platformService.getContestDetail>>;
type LeaderboardEntry = Awaited<ReturnType<typeof platformService.getContestLeaderboard>>[number];
type SubmissionRow = Awaited<ReturnType<typeof platformService.getMyContestSubmissions>>[number];
type ContestPostSummary = Awaited<ReturnType<typeof platformService.getContestSummary>>;
type RunResponse = Awaited<ReturnType<typeof platformService.runContestProblem>>;

const CONTEST_LANGUAGES: ProgrammingLanguage[] = [
  'Java',
  'Python',
  'C++',
  'JavaScript',
  'TypeScript',
];

const PROBLEM_LETTERS = ['A', 'B', 'C', 'D'] as const;

function formatTimer(totalSeconds: number): string {
  if (totalSeconds <= 0) return '00:00:00';
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function draftStorageKey(contestId: string, problemId: string, language: string): string {
  return `ip_contest_draft:${contestId}:${problemId}:${language}`;
}

function readDraft(contestId: string, problemId: string, language: string): string | null {
  try {
    return window.localStorage.getItem(draftStorageKey(contestId, problemId, language));
  } catch {
    return null;
  }
}

function saveDraft(contestId: string, problemId: string, language: string, code: string): void {
  try {
    window.localStorage.setItem(draftStorageKey(contestId, problemId, language), code);
  } catch {
    // ignore storage quota errors
  }
}

export default function ContestDetailPage({ lockedMode = false }: { lockedMode?: boolean } = {}) {
  const { contestId = '' } = useParams<{ contestId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const currentUser = useAuthStore((s) => s.user);
  const { toast } = useToast();

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [integrityWarnings, setIntegrityWarnings] = useState(0);
  const [lastIntegrityAlert, setLastIntegrityAlert] = useState<string | null>(null);
  const [showRulesConsent, setShowRulesConsent] = useState(lockedMode);
  const serverDraftsRef = useRef<Map<string, string>>(new Map());
  const draftTimerRef = useRef<number | null>(null);

  const initialTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<string>(
    initialTab === 'leaderboard' || initialTab === 'submissions' || initialTab === 'results'
      ? initialTab
      : 'problems'
  );

  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<ContestDetail | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRow[]>([]);
  const [postSummary, setPostSummary] = useState<ContestPostSummary | null>(null);
  const [tickOffset, setTickOffset] = useState(0);

  const [selectedOrder, setSelectedOrder] = useState(1);
  const [problemStatement, setProblemStatement] = useState<Awaited<
    ReturnType<typeof platformService.getDSAProblemById>
  > | null>(null);

  const initialLang: ProgrammingLanguage =
    currentUser?.preferredLanguage && CONTEST_LANGUAGES.includes(currentUser.preferredLanguage)
      ? currentUser.preferredLanguage
      : 'Python';
  const [language, setLanguage] = useState<ProgrammingLanguage>(initialLang);
  const [code, setCode] = useState('');
  const [customInput, setCustomInput] = useState('');
  const [useCustomInput, setUseCustomInput] = useState(false);
  const [consoleTab, setConsoleTab] = useState<'cases' | 'custom' | 'output'>('cases');
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0);
  const [running, setRunning] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [runResult, setRunResult] = useState<RunResponse | null>(null);
  const [submitBanner, setSubmitBanner] = useState<{
    status: string;
    pointsAwarded: number;
    passedCases: number;
    totalCases: number;
    runtimeMs: number;
    memoryMb: number;
    executionEngine: string;
  } | null>(null);

  const loadedSlotRef = useRef<string>('');

  const loadContest = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [det, lb, subs, sum, drafts, events] = await Promise.all([
        platformService.getContestDetail(contestId),
        platformService.getContestLeaderboard(contestId).catch(() => []),
        platformService.getMyContestSubmissions(contestId).catch(() => []),
        platformService.getContestSummary(contestId).catch(() => null),
        platformService.listContestDrafts(contestId).catch(() => []),
        platformService.listContestIntegrityEvents(contestId).catch(() => []),
      ]);
      setDetail(det);
      setLeaderboard(lb);
      setSubmissions(subs);
      setPostSummary(sum);
      setTickOffset(0);
      const draftMap = new Map<string, string>();
      for (const d of drafts) {
        draftMap.set(`${d.problemId}:${d.language}`, d.sourceCode);
      }
      serverDraftsRef.current = draftMap;
      if (events.length > 0) {
        setIntegrityWarnings(Math.max(...events.map((e) => e.warningNumber)));
      }
    } catch {
      if (!silent) setDetail(null);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void loadContest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contestId]);

  useEffect(() => {
    const id = window.setInterval(() => setTickOffset((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const activeProblemSlot =
    detail?.problems.find((p) => p.problemOrder === selectedOrder) ?? detail?.problems[0] ?? null;

  // Load problem statement & restore saved draft per (contestId, problemId, language)
  useEffect(() => {
    if (!activeProblemSlot || activeProblemSlot.problemId === 'locked-until-start') {
      setProblemStatement(null);
      return;
    }
    const key = `${contestId}:${activeProblemSlot.problemId}:${language}`;
    if (loadedSlotRef.current === key) return;
    loadedSlotRef.current = key;

    let active = true;
    void platformService
      .getDSAProblemById(activeProblemSlot.problemId)
      .then((prob) => {
        if (!active) return;
        setProblemStatement(prob);
        setHintLevel(0);
        setRunResult(null);
        setSubmitBanner(null);
        if (prob) {
          const serverDraft = serverDraftsRef.current.get(`${activeProblemSlot.problemId}:${language}`);
          const saved = serverDraft ?? readDraft(contestId, activeProblemSlot.problemId, language);
          const starter = prob.starterCode[language] ?? prob.starterCode.Java ?? '';
          setCode(saved !== null ? saved : starter);
        }
      })
      .catch(() => {
        if (active) setProblemStatement(null);
      });

    return () => {
      active = false;
    };
  }, [contestId, activeProblemSlot?.problemId, language]);

  const handleCodeChange = (nextCode: string) => {
    setCode(nextCode);
    if (activeProblemSlot && activeProblemSlot.problemId !== 'locked-until-start') {
      saveDraft(contestId, activeProblemSlot.problemId, language, nextCode);
      serverDraftsRef.current.set(`${activeProblemSlot.problemId}:${language}`, nextCode);
      if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = window.setTimeout(() => {
        void platformService
          .saveContestDraft(contestId, activeProblemSlot.problemId, language, nextCode)
          .catch(() => {});
      }, 900);
    }
  };

  // Transparent browser-supported focus & fullscreen integrity monitoring during LIVE contests
  const isLiveContestNow = detail?.summary.status === 'LIVE';
  useEffect(() => {
    if (!detail || !isLiveContestNow) return;
    const logEvent = (eventType: string, details: string, warnMessage?: string) => {
      void platformService
        .recordContestIntegrityEvent(detail.summary.id, eventType, details)
        .then((res) => {
          setIntegrityWarnings(res.warningNumber);
          if (warnMessage) {
            setLastIntegrityAlert(
              `${warnMessage} (Warning ${res.warningNumber}/${res.maxWarnings}). Your drafts and submissions remain safely preserved.`
            );
          }
        })
        .catch(() => {});
    };

    const onFullscreenChange = () => {
      const activeFs = Boolean(document.fullscreenElement);
      setIsFullscreen(activeFs);
      if (!activeFs) {
        logEvent(
          'FULLSCREEN_EXITED',
          'Participant exited fullscreen mode during live contest',
          'Fullscreen mode exited'
        );
      } else {
        logEvent('FULLSCREEN_ENTERED', 'Participant entered fullscreen contest mode');
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        logEvent(
          'TAB_HIDDEN',
          'Contest browser tab became hidden',
          'Tab switch detected'
        );
      }
    };

    const onBlur = () => {
      logEvent(
        'WINDOW_BLUR',
        'Contest browser window lost focus',
        'Window focus lost'
      );
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onBlur);
    };
  }, [detail?.summary.id, isLiveContestNow]);

  const requestFullscreenWithConsent = async () => {
    setShowRulesConsent(false);
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      toast({
        tone: 'warning',
        title: 'Fullscreen unavailable',
        description: 'Your browser blocked fullscreen entry. You can still compete normally.',
      });
    }
  };

  const handleRegister = async () => {
    if (!detail) return;
    setRegistering(true);
    try {
      await platformService.registerContest(detail.summary.id);
      await loadContest(true);
      toast({
        tone: 'success',
        title: detail.summary.status === 'LIVE' ? 'Joined Live Contest!' : 'Registered for contest',
        description: 'Your submissions are now eligible for official server leaderboard scoring.',
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Registration failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to register.',
      });
    } finally {
      setRegistering(false);
    }
  };

  const handleExecute = async (mode: 'run' | 'submit') => {
    if (!detail || !activeProblemSlot) return;
    if (!code.trim()) {
      toast({ tone: 'warning', title: 'Editor is empty', description: 'Write your solution before running.' });
      return;
    }
    setRunning(true);
    setConsoleTab('output');
    try {
      if (mode === 'run') {
        setSubmitBanner(null);
        const res = await platformService.runContestProblem(
          detail.summary.id,
          activeProblemSlot.problemOrder,
          language,
          code,
          useCustomInput ? customInput : undefined
        );
        setRunResult(res);
      } else {
        setRunResult(null);
        const res = await platformService.submitContestProblem(
          detail.summary.id,
          activeProblemSlot.problemOrder,
          language,
          code
        );
        setSubmitBanner({
          status: res.status,
          pointsAwarded: res.pointsAwarded,
          passedCases: res.passedCases,
          totalCases: res.totalCases,
          runtimeMs: res.runtimeMs,
          memoryMb: res.memoryMb,
          executionEngine: res.executionEngine,
        });
        toast({
          tone: res.status === 'Accepted' ? 'success' : res.pointsAwarded > 0 ? 'warning' : 'error',
          title: `Problem ${PROBLEM_LETTERS[res.problemOrder - 1] ?? res.problemOrder}: ${res.status}`,
          description: `${res.pointsAwarded} pts awarded (${res.passedCases}/${res.totalCases} cases passed).`,
        });
        await loadContest(true);
      }
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Execution failed. Verify your code and contest status.';
      toast({ tone: 'error', title: 'Contest execution error', description: msg });
    } finally {
      setRunning(false);
    }
  };

  const remainingSeconds = useMemo(() => {
    if (!detail) return 0;
    const base =
      detail.summary.status === 'LIVE'
        ? detail.summary.secondsRemaining
        : detail.summary.secondsUntilStart;
    return Math.max(0, base - tickOffset);
  }, [detail, tickOffset]);

  if (loading) return <PageSkeleton />;
  if (!detail) {
    return (
      <ErrorState
        title="Weekly contest not found"
        description="Return to the Weekly Contests hub to select an active or archived contest."
      />
    );
  }

  const { summary } = detail;
  const isLive = summary.status === 'LIVE' && remainingSeconds > 0;
  const isCompleted = summary.status === 'COMPLETED' || (summary.status === 'LIVE' && remainingSeconds === 0);
  const solvedCount = detail.problems.filter((p) => p.userStatus === 'SOLVED').length;
  const myTotalPoints = postSummary?.totalPoints ?? detail.problems.reduce((acc, p) => acc + p.pointsAwarded, 0);

  const maxWarnings = summary.violationPolicy?.maxWarnings ?? 3;

  return (
    <div
      className={cn(
        'space-y-4 pb-6',
        lockedMode && 'min-h-screen bg-background px-4 py-4 sm:px-6'
      )}
    >
      {/* Transparent Full-Screen Contest Mode Consent Modal */}
      {showRulesConsent && isLive && (
        <Card className="border-2 border-indigo-500/45 bg-gradient-to-br from-indigo-950/90 via-slate-950/95 to-purple-950/90 p-5 text-slate-100 shadow-xl keep-dark-surface">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2 max-w-3xl">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300">
                <ShieldCheck className="h-4 w-4" />
                Dedicated Contest Mode · Transparent Integrity Policy
              </div>
              <h2 className="text-base font-bold text-white">
                Enter Full-Screen Focus Arena for {summary.title}
              </h2>
              <p className="text-xs leading-relaxed text-slate-300">
                Browser-supported focus monitoring records fullscreen exits, browser tab switches, and focus changes with timestamps (up to {maxWarnings} configured warnings). As a standard web app, InterviewPilot cannot lock your operating system — rules are enforced transparently, and exiting fullscreen will <strong>never delete your code drafts or submissions</strong>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Button size="default" variant="emerald" onClick={() => void requestFullscreenWithConsent()}>
                <Maximize2 className="h-4 w-4" />
                Consent &amp; Enter Fullscreen
              </Button>
              <Button size="sm" variant="outline" onClick={() => setShowRulesConsent(false)}>
                Continue Without Fullscreen
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Integrity Warning Alert Banner (never destroys code or submissions) */}
      {lastIntegrityAlert && isLive && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/45 bg-amber-500/12 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200"
          data-testid="contest-integrity-warning"
        >
          <span className="flex items-center gap-2 font-medium">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-500" />
            {lastIntegrityAlert}
          </span>
          <div className="flex items-center gap-2">
            {!isFullscreen && (
              <Button size="sm" variant="outline" onClick={() => void requestFullscreenWithConsent()}>
                Re-enter Fullscreen
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setLastIntegrityAlert(null)}>
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {/* Authoritative Contest Arena Top Bar */}
      <div className="studio-hero-purple flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3.5 shadow-soft sm:px-5">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <Button asChild size="sm" variant="outline">
            <Link to="/contests">
              <ArrowLeft className="h-4 w-4" />
              {lockedMode ? 'Exit Contest Mode' : 'Contests'}
            </Link>
          </Button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-base font-bold text-foreground sm:text-lg">
                {summary.title}
              </h1>
              <Badge
                variant={isLive ? 'success' : isCompleted ? 'secondary' : 'accent'}
                className="font-semibold"
              >
                {isLive ? 'LIVE' : isCompleted ? 'ENDED' : summary.status.replace('_', ' ')}
              </Badge>
              {lockedMode && (
                <Badge variant="outline" className="border-cyan-500/40 bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 text-[10px]">
                  <Lock className="mr-1 h-3 w-3" /> Locked Contest Mode
                </Badge>
              )}
              {isLive && (
                <Badge
                  variant={integrityWarnings >= maxWarnings ? 'destructive' : 'outline'}
                  className="text-[10px]"
                  title="Browser-supported focus & fullscreen monitoring warnings"
                >
                  <EyeOff className="mr-1 h-3 w-3" />
                  Focus Warnings: {integrityWarnings}/{maxWarnings}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {solvedCount}/{detail.problems.length} Solved · {myTotalPoints} pts
              {postSummary?.rank ? ` · Rank #${postSummary.rank}/${postSummary.totalParticipants}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!lockedMode && isLive && (
            <Button asChild size="sm" variant="indigo">
              <Link to={`/contests/${summary.id}/arena`}>
                <Maximize2 className="h-3.5 w-3.5" />
                Locked Arena Mode
              </Link>
            </Button>
          )}
          {lockedMode && isLive && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (document.fullscreenElement) {
                  void document.exitFullscreen().catch(() => {});
                } else {
                  void requestFullscreenWithConsent();
                }
              }}
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            </Button>
          )}
          {/* Authoritative Server-Synced Countdown */}
          <div
            className={cn(
              'flex items-center gap-2 rounded-xl border px-3.5 py-2 font-mono text-sm font-bold',
              isLive
                ? remainingSeconds < 300
                  ? 'border-rose-500/45 bg-rose-500/12 text-rose-700 dark:text-rose-300'
                  : 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                : 'border-border bg-card/90 text-foreground'
            )}
            data-testid="contest-server-timer"
          >
            <Clock className="h-4 w-4" />
            <span>
              {isCompleted
                ? 'Contest Ended'
                : isLive
                  ? `Remaining ${formatTimer(remainingSeconds)}`
                  : `Starts in ${formatTimer(remainingSeconds)}`}
            </span>
          </div>

          {!summary.registered && (summary.status === 'REGISTRATION_OPEN' || isLive) && (
            <Button
              size="default"
              variant="coral"
              disabled={registering}
              onClick={() => void handleRegister()}
            >
              <Flame className="h-4 w-4" />
              {registering ? 'Joining...' : isLive ? 'Join Live Contest' : 'Register'}
            </Button>
          )}

          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setActiveTab('leaderboard');
              setSearchParams({ tab: 'leaderboard' });
            }}
          >
            <Trophy className="h-4 w-4 text-amber-500" />
            Leaderboard ({leaderboard.length})
          </Button>
        </div>
      </div>

      {/* Main Navigation Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => {
          setActiveTab(val);
          setSearchParams({ tab: val });
        }}
      >
        <TabsList className="flex-wrap h-auto gap-1 p-1.5">
          <TabsTrigger value="problems" className="px-4 py-2 text-xs font-semibold">
            Contest Arena (4 Problems)
          </TabsTrigger>
          <TabsTrigger value="leaderboard" className="px-4 py-2 text-xs font-semibold">
            <Trophy className="h-3.5 w-3.5" />
            Leaderboard ({leaderboard.length})
          </TabsTrigger>
          <TabsTrigger value="submissions" className="px-4 py-2 text-xs font-semibold">
            <History className="h-3.5 w-3.5" />
            My Submissions ({submissions.length})
          </TabsTrigger>
          <TabsTrigger value="results" className="px-4 py-2 text-xs font-semibold">
            <Award className="h-3.5 w-3.5" />
            {isCompleted ? 'Results & Editorials' : 'Score Summary'}
          </TabsTrigger>
        </TabsList>

        {/* ==================== 1. DEDICATED SPLIT-PANE ARENA ==================== */}
        <TabsContent value="problems" className="space-y-4 mt-4">
          {/* 4 Problem Switcher Bar (Drafts preserved automatically on switch) */}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {detail.problems.map((p) => {
              const letter = PROBLEM_LETTERS[p.problemOrder - 1] ?? String(p.problemOrder);
              const isSelected = selectedOrder === p.problemOrder;
              return (
                <button
                  key={p.contestProblemId}
                  type="button"
                  onClick={() => setSelectedOrder(p.problemOrder)}
                  className={cn(
                    'studio-card rounded-xl border-2 p-3.5 text-left transition-all',
                    isSelected
                      ? 'border-primary bg-gradient-to-br from-primary/14 via-card to-indigo-500/8 shadow-sm'
                      : 'border-border bg-card hover:border-primary/45'
                  )}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-mono font-bold text-primary">
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-primary/15 text-xs">
                        {letter}
                      </span>
                      {p.difficultySlot}
                    </span>
                    <Badge
                      variant={
                        p.userStatus === 'SOLVED'
                          ? 'success'
                          : p.pointsAwarded > 0
                            ? 'accent'
                            : 'secondary'
                      }
                    >
                      {p.pointsAwarded > 0 ? `${p.pointsAwarded}/${p.points}` : `${p.points} pts`}
                    </Badge>
                  </div>
                  <p className="mt-2 truncate text-sm font-bold text-foreground">{p.title}</p>
                  <p className="mt-0.5 text-[11px] font-medium text-muted-foreground">
                    Status:{' '}
                    <span
                      className={cn(
                        p.userStatus === 'SOLVED' && 'text-emerald-600 dark:text-emerald-400 font-semibold'
                      )}
                    >
                      {p.userStatus}
                    </span>
                  </p>
                </button>
              );
            })}
          </div>

          {activeProblemSlot?.problemId === 'locked-until-start' ? (
            <Card className="studio-hero-blue border p-10 text-center space-y-3">
              <Clock className="mx-auto h-10 w-10 text-primary" />
              <h3 className="text-lg font-bold text-foreground">
                Problem Statements Unlock When the Contest Goes LIVE
              </h3>
              <p className="mx-auto max-w-lg text-sm text-muted-foreground">
                To keep rankings fair, all 4 story-based problem statements remain encrypted on the server until the official start time ({summary.timezone}).
              </p>
              {!summary.registered && summary.status === 'REGISTRATION_OPEN' && (
                <div className="pt-2">
                  <Button size="lg" variant="gradient" onClick={() => void handleRegister()}>
                    Register Now
                  </Button>
                </div>
              )}
            </Card>
          ) : (
            <ResizableSplitPane
              storageKey="ip_contest_arena_split"
              defaultLeftPercent={44}
              minLeftPercent={30}
              maxLeftPercent={62}
              left={
                <Card className="flex h-full flex-col border-border/90 shadow-soft">
                  <CardHeader className="border-b border-border bg-muted/35 pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="outline" className="border-primary/35 bg-primary/10 text-primary font-bold">
                        Problem {PROBLEM_LETTERS[(activeProblemSlot?.problemOrder ?? 1) - 1]} · {activeProblemSlot?.points} pts
                      </Badge>
                      <Badge variant="secondary">{activeProblemSlot?.difficultySlot}</Badge>
                    </div>
                    <CardTitle className="mt-2 text-lg">
                      {problemStatement?.title ?? activeProblemSlot?.title}
                    </CardTitle>
                    {problemStatement?.topics && problemStatement.topics.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {problemStatement.topics.map((t) => (
                          <Badge key={t} variant="outline" className="text-[11px]">
                            {t}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </CardHeader>

                  <CardContent className="flex-1 space-y-5 overflow-y-auto p-5 lg:max-h-[720px]">
                    {/* Story Statement + Structured Input / Output Format */}
                    {(() => {
                      const raw = problemStatement?.description ?? '';
                      const inputIdx = raw.indexOf('**Input Format**');
                      const outputIdx = raw.indexOf('**Output Format**');
                      const story = inputIdx >= 0 ? raw.slice(0, inputIdx).trim() : raw;
                      const inputFmt =
                        inputIdx >= 0
                          ? raw
                              .slice(inputIdx + '**Input Format**'.length, outputIdx >= 0 ? outputIdx : undefined)
                              .trim()
                          : null;
                      const outputFmt =
                        outputIdx >= 0 ? raw.slice(outputIdx + '**Output Format**'.length).trim() : null;
                      return (
                        <div className="space-y-4">
                          <div className="whitespace-pre-line text-sm leading-7 text-foreground/95">
                            {story}
                          </div>
                          {(inputFmt || outputFmt) && (
                            <div className="grid gap-3 sm:grid-cols-2">
                              {inputFmt && (
                                <div className="rounded-xl border border-sky-500/25 bg-sky-500/[0.06] p-3.5 text-xs">
                                  <p className="font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                                    Input Format
                                  </p>
                                  <p className="mt-1.5 whitespace-pre-line leading-relaxed text-foreground/90">
                                    {inputFmt}
                                  </p>
                                </div>
                              )}
                              {outputFmt && (
                                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3.5 text-xs">
                                  <p className="font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                                    Output Format
                                  </p>
                                  <p className="mt-1.5 whitespace-pre-line leading-relaxed text-foreground/90">
                                    {outputFmt}
                                  </p>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Worked Examples */}
                    {problemStatement?.examples && problemStatement.examples.length > 0 && (
                      <div className="space-y-3">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          Worked Examples
                        </h3>
                        {problemStatement.examples.map((ex, i) => (
                          <div
                            key={i}
                            className="rounded-xl border border-border bg-muted/40 p-3.5 font-mono text-xs space-y-2"
                          >
                            <p className="font-sans text-[11px] font-bold uppercase tracking-wider text-primary">
                              Example {i + 1}
                            </p>
                            <div>
                              <span className="font-sans font-semibold text-muted-foreground">Input:</span>
                              <pre className="mt-0.5 whitespace-pre-wrap text-foreground">{ex.input}</pre>
                            </div>
                            <div>
                              <span className="font-sans font-semibold text-muted-foreground">Output:</span>
                              <pre className="mt-0.5 whitespace-pre-wrap text-emerald-700 dark:text-emerald-300">
                                {ex.output}
                              </pre>
                            </div>
                            {ex.explanation && (
                              <p className="font-sans text-xs leading-relaxed text-muted-foreground">
                                <strong className="text-foreground">Explanation:</strong> {ex.explanation}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Constraints */}
                    {problemStatement?.constraints && problemStatement.constraints.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          Constraints
                        </h3>
                        <ul className="space-y-1 rounded-xl border border-border/80 bg-muted/25 p-3.5 font-mono text-xs text-muted-foreground">
                          {problemStatement.constraints.map((c, idx) => (
                            <li key={idx}>• {c}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Progressive Hints */}
                    {problemStatement?.hints && problemStatement.hints.length > 0 && (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-amber-800 dark:text-amber-200">
                            Analytical Hints
                          </span>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            Expected: {problemStatement.timeComplexityHint} · {problemStatement.spaceComplexityHint}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setHintLevel((l) => (l >= 1 ? 0 : 1))}
                          >
                            <Lightbulb className="h-3.5 w-3.5" />
                            {hintLevel >= 1 ? 'Hide Hint' : 'Show Hint 1'}
                          </Button>
                          {hintLevel >= 1 && problemStatement.hints.length > 1 && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setHintLevel((l) => (l === 2 ? 1 : 2))}
                            >
                              {hintLevel === 2 ? 'Hide Hint 2' : 'Show Hint 2'}
                            </Button>
                          )}
                        </div>
                        {hintLevel >= 1 && (
                          <p className="text-xs leading-relaxed text-foreground/90">
                            <strong>Hint 1:</strong> {problemStatement.hints[0]}
                          </p>
                        )}
                        {hintLevel === 2 && problemStatement.hints[1] && (
                          <p className="text-xs leading-relaxed text-foreground/90">
                            <strong>Hint 2:</strong> {problemStatement.hints[1]}
                          </p>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              }
              right={
                <div className="flex flex-col gap-4">
                  {/* Large Code Editor Card */}
                  <Card className="overflow-hidden border-border/90 shadow-soft">
                    <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border bg-muted/40 px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Select
                          value={language}
                          onValueChange={(v) => setLanguage(v as ProgrammingLanguage)}
                        >
                          <SelectTrigger className="h-10 w-40 text-xs font-semibold">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {CONTEST_LANGUAGES.map((lang) => (
                              <SelectItem key={lang} value={lang}>
                                {lang}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const starter =
                              problemStatement?.starterCode[language] ??
                              problemStatement?.starterCode.Java ??
                              '';
                            handleCodeChange(starter);
                          }}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reset
                        </Button>
                        <span className="hidden text-[11px] text-muted-foreground xl:inline">
                          Draft auto-saved per problem
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <Button
                          size="default"
                          variant="indigo"
                          disabled={running}
                          onClick={() => void handleExecute('run')}
                          data-testid="contest-run-btn"
                        >
                          <Play className="h-4 w-4" />
                          {running ? 'Running...' : useCustomInput ? 'Run Custom' : 'Run Code'}
                        </Button>
                        <Button
                          size="default"
                          variant="emerald"
                          disabled={running || !isLive || !summary.registered}
                          onClick={() => void handleExecute('submit')}
                          data-testid="contest-submit-btn"
                          title={
                            !isLive
                              ? 'Scored submissions are accepted only while contest is LIVE'
                              : !summary.registered
                                ? 'Click Join Live Contest first to submit'
                                : 'Evaluate against all public & hidden test cases'
                          }
                        >
                          <Send className="h-4 w-4" />
                          Submit Code
                        </Button>
                      </div>
                    </div>

                    {!summary.registered && isLive && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-900 dark:text-amber-200">
                        <span>Join this live contest to unlock scored submissions and leaderboard ranking.</span>
                        <Button size="sm" variant="amber" onClick={() => void handleRegister()}>
                          Join Contest Now
                        </Button>
                      </div>
                    )}

                    <CodeEditorPanel
                      value={code}
                      onChange={handleCodeChange}
                      language={language}
                      height="430px"
                    />
                  </Card>

                  {/* Bottom Console: Sample Cases / Custom Input / Output */}
                  <Card className="border-border/90 shadow-soft">
                    <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          size="sm"
                          variant={consoleTab === 'cases' ? 'secondary' : 'ghost'}
                          onClick={() => setConsoleTab('cases')}
                        >
                          Sample Cases ({problemStatement?.testCases?.length ?? 0})
                        </Button>
                        <Button
                          size="sm"
                          variant={consoleTab === 'custom' ? 'secondary' : 'ghost'}
                          onClick={() => setConsoleTab('custom')}
                        >
                          Custom Input {useCustomInput ? '• On' : ''}
                        </Button>
                        <Button
                          size="sm"
                          variant={consoleTab === 'output' ? 'secondary' : 'ghost'}
                          onClick={() => setConsoleTab('output')}
                        >
                          <Terminal className="h-3.5 w-3.5" />
                          Execution Output
                        </Button>
                      </div>
                      {submitBanner && (
                        <Badge
                          variant={
                            submitBanner.status === 'Accepted'
                              ? 'success'
                              : submitBanner.pointsAwarded > 0
                                ? 'accent'
                                : 'destructive'
                          }
                        >
                          {submitBanner.status} · +{submitBanner.pointsAwarded} pts
                        </Badge>
                      )}
                    </CardHeader>

                    <CardContent className="p-4">
                      {consoleTab === 'cases' ? (
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          {(problemStatement?.testCases ?? []).map((tc, idx) => (
                            <div
                              key={tc.id}
                              className="rounded-xl border border-border bg-muted/35 p-3 font-mono text-xs space-y-1.5"
                            >
                              <p className="font-sans text-[11px] font-bold text-muted-foreground">
                                Sample Case #{idx + 1}
                              </p>
                              <div>
                                <span className="font-sans text-[10px] uppercase text-muted-foreground">Input:</span>
                                <pre className="mt-0.5 whitespace-pre-wrap text-foreground">{tc.input}</pre>
                              </div>
                              <div>
                                <span className="font-sans text-[10px] uppercase text-muted-foreground">Expected:</span>
                                <pre className="mt-0.5 whitespace-pre-wrap text-emerald-700 dark:text-emerald-300">
                                  {tc.expectedOutput}
                                </pre>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : consoleTab === 'custom' ? (
                        <div className="space-y-3">
                          <label className="flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                            <input
                              type="checkbox"
                              checked={useCustomInput}
                              onChange={(e) => setUseCustomInput(e.target.checked)}
                              className="h-4 w-4 rounded border-border accent-primary"
                            />
                            Use custom stdin when clicking Run Code
                          </label>
                          <Textarea
                            value={customInput}
                            onChange={(e) => {
                              setCustomInput(e.target.value);
                              if (e.target.value.trim() && !useCustomInput) setUseCustomInput(true);
                            }}
                            placeholder="Enter custom test input matching the problem's exact Input Format..."
                            rows={4}
                            className="font-mono text-xs"
                          />
                        </div>
                      ) : submitBanner ? (
                        <div className="space-y-3">
                          <div
                            className={cn(
                              'flex flex-wrap items-center justify-between gap-2 rounded-xl border p-4 text-xs',
                              submitBanner.status === 'Accepted'
                                ? 'border-emerald-500/35 bg-emerald-500/12'
                                : submitBanner.pointsAwarded > 0
                                  ? 'border-amber-500/35 bg-amber-500/10'
                                  : 'border-rose-500/35 bg-rose-500/10'
                            )}
                          >
                            <div className="flex items-center gap-2 font-bold text-foreground">
                              {submitBanner.status === 'Accepted' ? (
                                <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <XCircle className="h-5 w-5 text-rose-600 dark:text-rose-400" />
                              )}
                              <span>
                                Submission Verdict: {submitBanner.status} ({submitBanner.passedCases}/
                                {submitBanner.totalCases} test cases passed)
                              </span>
                            </div>
                            <span className="font-mono font-bold text-primary">
                              {submitBanner.pointsAwarded} pts · {submitBanner.runtimeMs} ms ·{' '}
                              {submitBanner.executionEngine}
                            </span>
                          </div>
                          {submitBanner.status === 'Accepted' ? (
                            <p className="text-xs text-emerald-700 dark:text-emerald-300">
                              <Sparkles className="mr-1 inline h-3.5 w-3.5" />
                              Points locked onto the official server leaderboard! Move on to the next contest problem whenever you&apos;re ready.
                            </p>
                          ) : (
                            <p className="text-xs text-muted-foreground">
                              Hidden edge cases are kept private during the contest. Check constraints, 64-bit integer overflow, and boundary inputs, then re-test with Custom Input.
                            </p>
                          )}
                        </div>
                      ) : runResult ? (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs">
                            <span className="flex items-center gap-2 font-bold text-foreground">
                              {runResult.status === 'Accepted' || runResult.status === 'Executed' ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                              ) : (
                                <XCircle className="h-4 w-4 text-rose-500" />
                              )}
                              Sample Run: {runResult.status} ({runResult.passedCases}/{runResult.totalCases})
                            </span>
                            <span className="font-mono text-muted-foreground">
                              {runResult.runtimeMs} ms · {runResult.executionEngine}
                            </span>
                          </div>

                          {runResult.compilerOutput && (
                            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs">
                              <div className="mb-1 flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-300">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                {runResult.compiled ? 'Runtime / Stderr Output' : 'Compiler Output'}
                              </div>
                              <pre className="max-h-40 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-rose-800 dark:text-rose-200">
                                {runResult.compilerOutput}
                              </pre>
                            </div>
                          )}

                          {(runResult.caseResults ?? []).map((c, idx) => (
                            <div
                              key={c.testCaseId || idx}
                              className="rounded-xl border border-border bg-muted/25 p-3 font-mono text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between font-sans">
                                <span className="font-semibold text-foreground">
                                  {c.testCaseId === 'custom-input' ? 'Custom Input' : `Sample Case #${idx + 1}`}
                                </span>
                                <span
                                  className={cn(
                                    'font-bold',
                                    c.passed
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  )}
                                >
                                  {c.passed ? 'PASSED' : c.statusLabel} ({c.runtimeMs} ms)
                                </span>
                              </div>
                              {c.input && <p className="text-muted-foreground">Input: {c.input}</p>}
                              {c.expectedOutput && (
                                <p className="text-emerald-700 dark:text-emerald-300">
                                  Expected: {c.expectedOutput}
                                </p>
                              )}
                              <p className="text-foreground">Stdout: {c.actualOutput || '(empty)'}</p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="py-5 text-center text-xs text-muted-foreground">
                          Click <strong>Run Code</strong> to test against sample cases or custom input, then click <strong>Submit Code</strong> for official server evaluation.
                        </p>
                      )}
                    </CardContent>
                  </Card>
                </div>
              }
            />
          )}
        </TabsContent>

        {/* ==================== 2. SERVER-AUTHORITATIVE LEADERBOARD ==================== */}
        <TabsContent value="leaderboard" className="mt-4">
          <Card className="border-border/90 shadow-soft">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Trophy className="h-5 w-5 text-amber-500" />
                Official Contest Leaderboard
              </CardTitle>
              <CardDescription>{detail.scoringRulesSummary}</CardDescription>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              {leaderboard.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  No participants ranked yet. Register and submit a solution to appear on the leaderboard!
                </p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Rank</th>
                      <th className="px-4 py-3">Participant</th>
                      <th className="px-4 py-3">Solved</th>
                      <th className="px-4 py-3">Total Points</th>
                      <th className="px-4 py-3">Penalty Time</th>
                      <th className="px-4 py-3">Last AC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {leaderboard.map((row) => {
                      const isMe = currentUser?.id === row.userId;
                      return (
                        <tr
                          key={row.userId}
                          className={cn(
                            'hover:bg-muted/30 transition-colors',
                            isMe && 'bg-primary/[0.08] font-semibold'
                          )}
                        >
                          <td className="px-4 py-3 font-mono font-bold text-primary">#{row.rank}</td>
                          <td className="px-4 py-3 font-medium text-foreground">
                            {row.username}{' '}
                            {isMe && (
                              <Badge variant="outline" className="ml-1.5 text-[10px]">
                                You
                              </Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono">{row.problemsSolved} / 4</td>
                          <td className="px-4 py-3 font-mono font-bold text-emerald-700 dark:text-emerald-300">
                            {row.totalPoints}
                          </td>
                          <td className="px-4 py-3 font-mono text-muted-foreground">
                            {row.totalPenaltyMinutes} min
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {row.lastAcceptedAt ? formatDateShort(row.lastAcceptedAt) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ==================== 3. MY SUBMISSIONS ==================== */}
        <TabsContent value="submissions" className="mt-4">
          <Card className="border-border/90 shadow-soft">
            <CardHeader>
              <CardTitle className="text-base">My Contest Submissions</CardTitle>
              <CardDescription>
                Server-evaluated history for {summary.title}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {submissions.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No contest submissions yet.
                </p>
              ) : (
                submissions.map((s) => (
                  <div
                    key={s.submissionId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/35 px-4 py-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-bold text-foreground">
                        Problem {PROBLEM_LETTERS[s.problemOrder - 1] ?? s.problemOrder}: {s.problemTitle}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {s.language} · {s.passedCases}/{s.totalCases} cases · {s.runtimeMs} ms ·{' '}
                        {s.executionEngine} · {formatDateShort(s.submittedAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          s.status === 'Accepted'
                            ? 'success'
                            : s.pointsAwarded > 0
                              ? 'accent'
                              : 'destructive'
                        }
                      >
                        {s.status}
                      </Badge>
                      <Badge variant="outline" className="font-mono font-bold">
                        +{s.pointsAwarded} pts
                      </Badge>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ==================== 4. POST-CONTEST RESULTS & EDITORIALS ==================== */}
        <TabsContent value="results" className="space-y-5 mt-4">
          {postSummary && (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card className="studio-hero-purple border p-5">
                  <p className="text-xs font-semibold text-muted-foreground">Final Score</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-primary">
                    {postSummary.totalPoints}{' '}
                    <span className="text-sm font-medium text-muted-foreground">
                      / {postSummary.maxPossiblePoints}
                    </span>
                  </p>
                </Card>
                <Card className="studio-hero-amber border p-5">
                  <p className="text-xs font-semibold text-muted-foreground">Leaderboard Rank</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-amber-700 dark:text-amber-300">
                    {postSummary.rank ? `#${postSummary.rank}` : 'Unranked'}
                    {postSummary.totalParticipants > 0 && (
                      <span className="text-sm font-medium text-muted-foreground">
                        {' '}
                        / {postSummary.totalParticipants}
                      </span>
                    )}
                  </p>
                </Card>
                <Card className="studio-hero-emerald border p-5">
                  <p className="text-xs font-semibold text-muted-foreground">Problems Solved</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-700 dark:text-emerald-300">
                    {postSummary.problemsSolved} / {postSummary.totalProblems}
                  </p>
                </Card>
                <Card className="studio-hero-blue border p-5">
                  <p className="text-xs font-semibold text-muted-foreground">Penalty Time</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-sky-700 dark:text-sky-300">
                    {postSummary.totalPenaltyMinutes} min
                  </p>
                </Card>
              </div>

              {/* Performance Insights & Recommended Revision Topics */}
              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="border-border/90 p-5 space-y-2.5">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
                    <Sparkles className="h-4 w-4 text-primary" />
                    Performance Insights
                  </h3>
                  <ul className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
                    {postSummary.performanceInsights.map((ins, i) => (
                      <li key={i}>• {ins}</li>
                    ))}
                  </ul>
                </Card>

                <Card className="border-border/90 p-5 space-y-2.5">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
                    <BookOpen className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    Recommended Topics for Revision
                  </h3>
                  {postSummary.recommendedRevisionTopics.length === 0 ? (
                    <p className="text-xs text-emerald-700 dark:text-emerald-300">
                      Every problem solved! Explore harder DSA challenges or the next Weekly Contest.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {postSummary.recommendedRevisionTopics.map((topic) => (
                        <Link
                          key={topic}
                          to={`/dsa?topic=${encodeURIComponent(topic)}`}
                          className="rounded-full border border-emerald-500/35 bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                        >
                          Revise {topic} →
                        </Link>
                      ))}
                    </div>
                  )}
                </Card>
              </div>

              {/* Per-Problem Summary & Post-Contest Editorials */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-foreground">
                  Problem-by-Problem Breakdown &amp; Editorials
                </h3>
                {postSummary.problemResults.map((pr) => (
                  <Card key={pr.problemOrder} className="border-border/90 p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="font-mono font-bold">
                          Problem {PROBLEM_LETTERS[pr.problemOrder - 1] ?? pr.problemOrder}
                        </Badge>
                        <h4 className="text-sm font-bold text-foreground">{pr.title}</h4>
                        <Badge variant="secondary">{pr.difficultySlot}</Badge>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <Badge
                          variant={
                            pr.status === 'SOLVED'
                              ? 'success'
                              : pr.status === 'PARTIAL'
                                ? 'accent'
                                : 'outline'
                          }
                        >
                          {pr.status}
                        </Badge>
                        <span className="font-mono font-bold text-primary">
                          {pr.bestPointsAwarded}/{pr.maxPoints} pts
                        </span>
                      </div>
                    </div>

                    {pr.editorial ? (
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.07] p-4 space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-emerald-700 dark:text-emerald-300">
                            Official Editorial
                          </span>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            Time: {pr.expectedTimeComplexity} · Space: {pr.expectedSpaceComplexity}
                          </span>
                        </div>
                        <p className="leading-relaxed text-foreground/95">{pr.editorial}</p>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/35 px-3.5 py-2.5 text-xs text-muted-foreground">
                        <Lock className="h-3.5 w-3.5" />
                        Editorial will unlock automatically once this contest finishes.
                      </div>
                    )}
                  </Card>
                ))}
              </div>
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
