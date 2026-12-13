import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Cpu,
  History,
  Lightbulb,
  Lock,
  Maximize2,
  Minimize2,
  NotebookPen,
  Play,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trophy,
  Wand2,
  XCircle,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { BookmarkButton } from '@/components/common/BookmarkButton';
import { LockedContentGate } from '@/components/common/LockedContentGate';
import { ResizableSplitPane } from '@/components/common/ResizableSplitPane';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { TopicNotesCard } from '@/components/common/TopicNotesCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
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
import { ApiClientError, isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { platformService } from '@/services/platformService';
import { useAppStore } from '@/store/appStore';
import { useAiAssistantStore } from '@/store/aiAssistantStore';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/toastStore';
import type { DSASubmission, ProgrammingLanguage } from '@/types';
import { formatRelativeTime } from '@/utils/format';
import { getDsaOutcomeMotivation } from '@/utils/motivation';

/** Verified languages supported by both Local Sandbox and Judge0 execution providers */
const SUPPORTED_DSA_LANGUAGES: ProgrammingLanguage[] = [
  'Java',
  'C++',
  'Python',
  'JavaScript',
  'TypeScript',
];

interface ExecutionOutputView {
  mode: 'run' | 'submit';
  status: string;
  compiled: boolean;
  compilerOutput: string;
  runtimeMs: number;
  memoryMb: number;
  passedCases: number;
  totalCases: number;
  executionEngine: string;
  cases: Array<{
    id: string;
    hidden: boolean;
    input: string;
    expected: string;
    actual: string;
    passed: boolean;
    runtimeMs: number;
    statusLabel: string;
  }>;
  note: string;
}

function mapSubmissionStatus(raw: string): DSASubmission['status'] {
  const s = (raw || '').toLowerCase();
  if (s === 'accepted') return 'Accepted';
  if (s.includes('time limit')) return 'Time Limit Exceeded';
  if (s.includes('runtime')) return 'Runtime Error';
  return 'Wrong Answer';
}

export default function DSAWorkspacePage() {
  const { problemId = 'dsa-1' } = useParams<{ problemId: string }>();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const dsaSubmissions = useAppStore((s) => s.dsaSubmissions);
  const recordDSASubmission = useAppStore((s) => s.recordDSASubmission);
  const { toast } = useToast();

  const [editorialRevealed, setEditorialRevealed] = useState(false);

  const { data: problem, isLoading, error: problemError, refetch: refetchProblem } = useQuery({
    queryKey: ['dsa-problem', problemId, editorialRevealed],
    queryFn: () =>
      platformService.getDSAProblemById(problemId, { revealEditorial: editorialRevealed }),
    retry: (count, err) => !(err instanceof ApiClientError && err.status === 402) && count < 1,
  });

  const initialLang: ProgrammingLanguage =
    user?.preferredLanguage && SUPPORTED_DSA_LANGUAGES.includes(user.preferredLanguage)
      ? user.preferredLanguage
      : 'Java';

  const [language, setLanguage] = useState<ProgrammingLanguage>(initialLang);
  const [code, setCode] = useState('');
  const [customInput, setCustomInput] = useState('');
  const [useCustomInput, setUseCustomInput] = useState(false);
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2 | 3>(0);
  const [paneFocus, setPaneFocus] = useState<'split' | 'description' | 'editor'>('split');
  const [formatTrigger, setFormatTrigger] = useState(0);
  const [running, setRunning] = useState(false);
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [consoleTab, setConsoleTab] = useState<'cases' | 'custom' | 'output'>('cases');
  const [output, setOutput] = useState<ExecutionOutputView | null>(null);
  const [snapshots, setSnapshots] = useState<
    Array<{ id: string; problemId: string; language: string; sourceCode: string; savedAt: string }>
  >([]);
  const hasLiveBackend = isBackendApiEnabled() && Boolean(tokenStorage.get());

  const { data: remoteSubmissions, refetch: refetchRemoteSubmissions } = useQuery({
    queryKey: ['dsa-submissions', problemId],
    queryFn: () => platformService.getDSASubmissions(problemId),
    enabled: hasLiveBackend && Boolean(problem),
  });

  useEffect(() => {
    if (!hasLiveBackend || !problem) return;
    void platformService
      .listDSASnapshots(problemId)
      .then((list) => setSnapshots(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, [problemId, hasLiveBackend, problem]);

  const loadedEditorKeyRef = useRef<string>('');

  useEffect(() => {
    setEditorialRevealed(false);
    setHintLevel(0);
  }, [problemId]);

  useEffect(() => {
    if (!problem) return;
    const editorKey = `${problem.id}:${language}`;
    if (loadedEditorKeyRef.current === editorKey) return;
    loadedEditorKeyRef.current = editorKey;
    setCode(problem.starterCode[language] ?? problem.starterCode.Java ?? '');
    setOutput(null);
    setHintLevel(0);
  }, [problem, language]);

  // Passively keep AI Assistant context synced with active DSA problem, code, and compiler output
  useEffect(() => {
    if (!problem) return;
    const store = useAiAssistantStore.getState();
    store.setPageContext({
      moduleContext: 'DSA',
      route: `/dsa/${problem.id}`,
      topicTitle: problem.title,
      problemId: problem.id,
    });
    store.setDsaContext({
      problemId: problem.id,
      problemTitle: problem.title,
      problemStatement: problem.description,
      language,
      userCode: code,
      customInput: useCustomInput ? customInput : '',
      compilerOutput: output?.compilerOutput || '',
      executionStatus: output?.status || '',
    });
  }, [problem, language, code, useCustomInput, customInput, output]);

  useEffect(() => {
    return () => {
      const store = useAiAssistantStore.getState();
      store.setPageContext(null);
      store.setDsaContext(null);
    };
  }, []);

  if (isLoading) return <PageSkeleton />;

  // Paid DSA problem locked on backend -> show real PurchaseModal gate instead of wrong fallback
  if (problemError instanceof ApiClientError && problemError.status === 402) {
    return (
      <LockedContentGate
        forceLocked
        onUnlockedSuccess={() => {
          void refetchProblem();
        }}
        content={{
          contentId: problemId,
          contentType: 'dsa_problem',
          title: `DSA Problem (${problemId})`,
          isFree: false,
          priceInr: 49,
        }}
        title="Unlock Premium DSA Problem"
        description={
          problemError.message ||
          'This premium DSA coding challenge is locked. Complete test checkout to unlock editor access and full hidden test case evaluation.'
        }
        backHref="/dsa"
        backLabel="Back to DSA Practice"
      >
        <div />
      </LockedContentGate>
    );
  }

  if (!problem) {
    return (
      <ErrorState
        title="Coding problem not found"
        description="Return to the DSA directory to choose a problem."
      />
    );
  }

  const problemSubmissions: DSASubmission[] =
    hasLiveBackend && remoteSubmissions?.items && remoteSubmissions.items.length > 0
      ? remoteSubmissions.items
          .filter((s) => !s.mode || s.mode.toUpperCase() === 'SUBMIT')
          .map((s) => ({
            id: s.id,
            problemId: s.problemId,
            problemTitle: s.problemTitle,
            language: (s.language as ProgrammingLanguage) || language,
            status: mapSubmissionStatus(s.status),
            runtimeMs: s.runtimeMs ?? 0,
            memoryMb: Number(s.memoryMb ?? 0),
            passedCases: s.passedCases ?? 0,
            totalCases: s.totalCases ?? 0,
            code: '',
            submittedAt: s.submittedAt,
          }))
      : dsaSubmissions.filter((s) => s.problemId === problem.id);

  const handleSaveSnapshot = async () => {
    if (!hasLiveBackend) {
      toast({
        tone: 'warning',
        title: 'Backend required',
        description: 'Sign in with the live backend to persist code snapshots.',
      });
      return;
    }
    setSavingSnapshot(true);
    try {
      const saved = await platformService.saveDSASnapshot(problem.id, language, code);
      setSnapshots((prev) => [saved, ...prev]);
      toast({
        tone: 'success',
        title: 'Snapshot saved',
        description: `Saved ${language} snapshot to your workspace history.`,
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Could not save snapshot',
        description: err instanceof ApiClientError ? err.message : 'Unable to save snapshot right now.',
      });
    } finally {
      setSavingSnapshot(false);
    }
  };

  // Routes execution strictly to backend execution provider; never fabricates Accepted on failure!
  const executeCode = async (mode: 'run' | 'submit') => {
    if (!code || !code.trim()) {
      setConsoleTab('output');
      setOutput({
        mode,
        status: 'Validation Error',
        compiled: false,
        compilerOutput: 'Source code cannot be empty. Write your solution in the editor before clicking Run or Submit.',
        runtimeMs: 0,
        memoryMb: 0,
        passedCases: 0,
        totalCases: 0,
        executionEngine: 'CLIENT_VALIDATION',
        cases: [],
        note: 'Please enter valid source code before running.',
      });
      toast({
        tone: 'warning',
        title: 'Empty code submission',
        description: 'Write your solution before clicking Run or Submit.',
      });
      return;
    }

    if (!SUPPORTED_DSA_LANGUAGES.includes(language)) {
      toast({
        tone: 'error',
        title: 'Unsupported language',
        description: `Select one of: ${SUPPORTED_DSA_LANGUAGES.join(', ')}.`,
      });
      return;
    }

    setRunning(true);
    setConsoleTab('output');

    if (!hasLiveBackend) {
      setRunning(false);
      setOutput({
        mode,
        status: 'Execution Unavailable',
        compiled: false,
        compilerOutput: 'Backend execution requires an authenticated session connected to the Spring Boot execution API.',
        runtimeMs: 0,
        memoryMb: 0,
        passedCases: 0,
        totalCases: 0,
        executionEngine: 'UNAVAILABLE',
        cases: [],
        note: 'Sign in against the backend API to run or submit code.',
      });
      toast({
        tone: 'warning',
        title: 'Backend required for code execution',
        description: 'Sign in against the backend API to run or submit code.',
      });
      return;
    }

    try {
      const res = await (mode === 'run'
        ? platformService.runDSACode(
            problem.id,
            language,
            code,
            useCustomInput ? customInput : undefined
          )
        : platformService.submitDSACode(problem.id, language, code));

      const normalizedStatus = res.status || 'UNKNOWN';
      const isAccepted =
        normalizedStatus === 'ACCEPTED' ||
        normalizedStatus === 'Accepted' ||
        normalizedStatus === 'Executed';

      const cases = (res.caseResults ?? []).map((r, idx) => ({
        id: r.testCaseId || `tc-${idx + 1}`,
        hidden: Boolean(r.hidden),
        input: r.hidden ? '[Hidden test case]' : (r.input ?? ''),
        expected: r.hidden ? '[Hidden]' : (r.expectedOutput ?? ''),
        actual: r.hidden
          ? r.passed
            ? 'Passed'
            : r.statusLabel || 'Failed'
          : (r.actualOutput ?? ''),
        passed: Boolean(r.passed),
        runtimeMs: Number(r.runtimeMs ?? 0),
        statusLabel: r.statusLabel || (r.passed ? 'Accepted' : 'Failed'),
      }));

      const displayStatus = isAccepted
        ? normalizedStatus === 'Executed'
          ? 'Executed'
          : 'Accepted'
        : normalizedStatus.replace(/_/g, ' ');

      setOutput({
        mode,
        status: displayStatus,
        compiled: Boolean(res.compiled),
        compilerOutput: res.compilerOutput || '',
        runtimeMs: Number(res.runtimeMs ?? 0),
        memoryMb: Number(res.memoryMb ?? 0),
        passedCases: Number(res.passedCases ?? 0),
        totalCases: Number(res.totalCases ?? cases.length),
        executionEngine: res.executionEngine ?? 'LOCAL_SANDBOX',
        cases,
        note:
          res.notice ||
          (normalizedStatus === 'Executed'
            ? `Custom input executed via ${res.executionEngine} in ${res.runtimeMs ?? 0} ms.`
            : `Evaluated via ${res.executionEngine}: ${res.passedCases ?? 0}/${res.totalCases ?? cases.length} test cases passed.`),
      });

      if (mode === 'submit') {
        recordDSASubmission({
          id: res.submissionId || `sub_${Date.now()}`,
          problemId: problem.id,
          problemTitle: problem.title,
          language,
          status: mapSubmissionStatus(normalizedStatus),
          runtimeMs: Number(res.runtimeMs ?? 0),
          memoryMb: Number(res.memoryMb ?? 0),
          passedCases: Number(res.passedCases ?? 0),
          totalCases: Number(res.totalCases ?? cases.length),
          code,
          submittedAt: res.submittedAt || new Date().toISOString(),
        });
        void refetchRemoteSubmissions();
        void queryClient.invalidateQueries({ queryKey: ['dsa-topics'] });
        void queryClient.invalidateQueries({ queryKey: ['dsa-problems-paged'] });
        void queryClient.invalidateQueries({ queryKey: ['dsa-problem', problem.id] });
        void queryClient.invalidateQueries({ queryKey: ['workspace-module-progress', 'DSA'] });
        void queryClient.invalidateQueries({ queryKey: ['personalized-workspace-dashboard'] });
        void queryClient.invalidateQueries({ queryKey: ['workspace-dashboard'] });
        const encouragement = getDsaOutcomeMotivation(isAccepted, problemSubmissions.length + 1);
        toast({
          tone: isAccepted ? 'success' : 'warning',
          title: isAccepted ? encouragement : `Submission: ${displayStatus}`,
          description: isAccepted
            ? `${res.passedCases ?? 0}/${res.totalCases ?? cases.length} test cases passed (${res.executionEngine}).`
            : `${res.passedCases ?? 0}/${res.totalCases ?? cases.length} cases passed. ${encouragement}`,
        });
      }
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Code execution engine is unavailable or returned an error.';
      setOutput({
        mode,
        status: 'Execution Error',
        compiled: false,
        compilerOutput: msg,
        runtimeMs: 0,
        memoryMb: 0,
        passedCases: 0,
        totalCases: 0,
        executionEngine: 'UNAVAILABLE',
        cases: [],
        note: msg,
      });
      toast({
        tone: 'error',
        title: 'Execution failed',
        description: msg,
      });
    } finally {
      setRunning(false);
    }
  };

  const handleAskAiAboutProblem = (preferredMode?: 'HINT' | 'APPROACH' | 'FULL_SOLUTION' | 'DEBUG') => {
    const failedRun =
      output &&
      output.status !== 'Accepted' &&
      output.status !== 'Executed' &&
      output.status !== 'Validation Error';
    const mode = preferredMode ?? (failedRun ? 'DEBUG' : 'HINT');
    useAiAssistantStore.getState().openDsaHelper(
      {
        problemId: problem.id,
        problemTitle: problem.title,
        problemStatement: problem.description,
        language,
        userCode: code,
        customInput: useCustomInput ? customInput : '',
        compilerOutput: output?.compilerOutput || '',
        executionStatus: output?.status || '',
      },
      mode
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Workspace Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button asChild variant="outline" size="sm">
            <Link to="/dsa">
              <ArrowLeft className="h-3.5 w-3.5" />
              All Problems
            </Link>
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-bold tracking-tight text-foreground">
              {problem.number}. {problem.title}
            </h1>
            <DifficultyBadge difficulty={problem.difficulty} />
            {problem.estimatedMinutes ? (
              <Badge variant="outline" className="gap-1 text-[11px]">
                <Clock className="h-3 w-3 text-cyan-400" /> ~{problem.estimatedMinutes} min
              </Badge>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden lg:inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setPaneFocus(paneFocus === 'description' ? 'split' : 'description')}
              className={`rounded-md px-2 py-1 font-medium transition-colors ${paneFocus === 'description' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              title="Expand problem description"
            >
              <Maximize2 className="inline h-3 w-3 mr-1" />
              {paneFocus === 'description' ? 'Split View' : 'Expand Statement'}
            </button>
            <button
              type="button"
              onClick={() => setPaneFocus(paneFocus === 'editor' ? 'split' : 'editor')}
              className={`rounded-md px-2 py-1 font-medium transition-colors ${paneFocus === 'editor' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              title="Focus code editor"
            >
              <Minimize2 className="inline h-3 w-3 mr-1" />
              {paneFocus === 'editor' ? 'Split View' : 'Focus Editor'}
            </button>
          </div>
          <Button
            type="button"
            size="sm"
            variant="gradient"
            data-testid="dsa-ask-ai-btn"
            onClick={() => handleAskAiAboutProblem()}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Ask AI About This Problem
          </Button>
          <BookmarkButton
            size="sm"
            item={{
              id: `dsa-${problem.id}`,
              title: `${problem.title} (${problem.difficulty})`,
              module: 'DSA',
              subtitle: problem.topics.join(', '),
              href: `/dsa/${problem.id}`,
            }}
          />
          <Badge variant="outline" className="hidden sm:inline-flex">
            {hasLiveBackend ? 'Live Code Execution' : 'Offline Preview'}
          </Badge>
        </div>
      </div>

      {/* Resizable LeetCode-Style Split Coding IDE Layout */}
      <ResizableSplitPane
        storageKey="ip_dsa_workspace_split"
        defaultLeftPercent={42}
        minLeftPercent={28}
        maxLeftPercent={62}
        focusMode={paneFocus === 'description' ? 'left' : paneFocus === 'editor' ? 'right' : 'split'}
        left={
          <Card className="flex h-full flex-col border-border/90 shadow-soft">
            <Tabs defaultValue="description" className="flex h-full flex-col">
              <div className="border-b border-border bg-muted/35 px-3 pt-3 pb-2">
                <TabsList className="w-full justify-start flex-wrap h-auto gap-1">
                  <TabsTrigger value="description" className="px-3 py-1.5 text-xs font-semibold">
                    Description
                  </TabsTrigger>
                  <TabsTrigger value="editorial" className="px-3 py-1.5 text-xs font-semibold">
                    <BookOpen className="h-3.5 w-3.5" />
                    Editorial
                  </TabsTrigger>
                  <TabsTrigger value="submissions" className="px-3 py-1.5 text-xs font-semibold">
                    <History className="h-3.5 w-3.5" />
                    Submissions ({problemSubmissions.length})
                  </TabsTrigger>
                  <TabsTrigger value="snapshots" className="px-3 py-1.5 text-xs font-semibold">
                    <Save className="h-3.5 w-3.5" />
                    Snapshots ({snapshots.length})
                  </TabsTrigger>
                  <TabsTrigger value="notes" data-testid="dsa-notes-tab" className="px-3 py-1.5 text-xs font-semibold">
                    <NotebookPen className="h-3.5 w-3.5" />
                    Notes
                  </TabsTrigger>
                </TabsList>
              </div>

              <TabsContent
                value="description"
                className="mt-0 flex-1 space-y-5 overflow-y-auto p-5 lg:max-h-[760px]"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  {problem.userStatus === 'SOLVED' && (
                    <Badge variant="success" className="gap-1">
                      <CheckCircle2 className="h-3 w-3" /> Solved
                    </Badge>
                  )}
                  {problem.topics.map((t) => (
                    <Badge key={t} variant="secondary" className="font-medium">
                      {t}
                    </Badge>
                  ))}
                  {problem.companies.map((c) => (
                    <Badge key={c} variant="outline" className="text-[11px]">
                      {c}
                    </Badge>
                  ))}
                </div>

                {/* Problem Statement + Structured Input / Output Format */}
                {(() => {
                  const raw = problem.description || '';
                  const inputIdx = raw.indexOf('**Input Format**');
                  const outputIdx = raw.indexOf('**Output Format**');
                  const statement = inputIdx >= 0 ? raw.slice(0, inputIdx).trim() : raw;
                  const inputFmt =
                    problem.inputFormat?.trim() ||
                    (inputIdx >= 0
                      ? raw
                          .slice(inputIdx + '**Input Format**'.length, outputIdx >= 0 ? outputIdx : undefined)
                          .trim()
                      : null);
                  const outputFmt =
                    problem.outputFormat?.trim() ||
                    (outputIdx >= 0 ? raw.slice(outputIdx + '**Output Format**'.length).trim() : null);
                  return (
                    <div className="space-y-4">
                      <p className="whitespace-pre-line text-sm leading-7 text-foreground/95">
                        {statement}
                      </p>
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

                {/* Examples */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Examples
                  </h3>
                  {problem.examples.map((ex, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-border bg-muted/40 p-3.5 font-mono text-xs space-y-2"
                    >
                      <p className="font-sans text-[11px] font-bold uppercase tracking-wider text-primary">
                        Example {idx + 1}
                      </p>
                      <div>
                        <span className="font-sans text-muted-foreground font-semibold">Input: </span>
                        <pre className="mt-0.5 whitespace-pre-wrap text-foreground">{ex.input}</pre>
                      </div>
                      <div>
                        <span className="font-sans text-muted-foreground font-semibold">Output: </span>
                        <pre className="mt-0.5 whitespace-pre-wrap text-emerald-700 dark:text-emerald-300">{ex.output}</pre>
                      </div>
                      {ex.explanation && (
                        <p className="font-sans text-xs leading-relaxed text-muted-foreground">
                          <strong className="text-foreground">Explanation:</strong> {ex.explanation}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {/* Constraints */}
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Constraints
                  </h3>
                  <ul className="space-y-1.5 rounded-xl border border-border/80 bg-muted/25 p-3.5 font-mono text-xs text-muted-foreground">
                    {problem.constraints.map((c, idx) => (
                      <li key={idx}>• {c}</li>
                    ))}
                  </ul>
                </div>

                {/* Edge Cases & Acceptance Criteria */}
                {problem.edgeCases && problem.edgeCases.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300">
                      Edge Cases to Consider
                    </h3>
                    <ul className="space-y-1.5 rounded-xl border border-amber-500/25 bg-amber-500/[0.05] p-3.5 text-xs text-foreground/90">
                      {problem.edgeCases.map((ec, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                          <span>{ec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {problem.acceptanceCriteria && problem.acceptanceCriteria.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-300">
                      Acceptance Criteria
                    </h3>
                    <ul className="space-y-1.5 rounded-xl border border-cyan-500/20 bg-cyan-500/[0.04] p-3.5 text-xs text-muted-foreground">
                      {problem.acceptanceCriteria.map((ac, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-500" />
                          <span>{ac}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Progressive Hints (3 levels) & Complexity Guide */}
                <div className="rounded-xl border border-violet-500/30 bg-violet-500/[0.06] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-violet-700 dark:text-violet-300">
                      Progressive Hints (3 Stages)
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      Target: Time {problem.timeComplexityHint} · Space {problem.spaceComplexityHint}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid="dsa-hint-step-1"
                      className="border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 hover:bg-amber-500/20"
                      onClick={() => setHintLevel((lvl) => (lvl >= 1 ? 0 : 1))}
                    >
                      <Lightbulb className="h-3.5 w-3.5" />
                      {hintLevel >= 1 ? 'Hide Hints' : 'Hint 1: Understand'}
                    </Button>
                    {hintLevel >= 1 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        data-testid="dsa-hint-step-2"
                        className="border-violet-500/40 bg-violet-500/10 text-violet-800 dark:text-violet-200 hover:bg-violet-500/20"
                        onClick={() => setHintLevel((lvl) => (lvl >= 2 ? 1 : 2))}
                      >
                        {hintLevel >= 2 ? 'Hide Hint 2' : 'Hint 2: Approach'}
                      </Button>
                    )}
                    {hintLevel >= 2 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        data-testid="dsa-hint-step-3"
                        className="border-cyan-500/40 bg-cyan-500/10 text-cyan-800 dark:text-cyan-200 hover:bg-cyan-500/20"
                        onClick={() => setHintLevel((lvl) => (lvl === 3 ? 2 : 3))}
                      >
                        {hintLevel === 3 ? 'Hide Hint 3' : 'Hint 3: Key Insight'}
                      </Button>
                    )}
                  </div>

                  {hintLevel >= 1 && (
                    <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.08] p-3 text-xs leading-relaxed text-foreground/90">
                      <p className="font-semibold text-amber-800 dark:text-amber-300">
                        Hint 1 — Understand the Problem:
                      </p>
                      <p className="mt-1">
                        {problem.hints?.[0] ||
                          `Trace Example 1 carefully and verify what invariant ${problem.title} asks you to maintain.`}
                      </p>
                    </div>
                  )}

                  {hintLevel >= 2 && (
                    <div className="rounded-lg border border-violet-500/25 bg-violet-500/[0.09] p-3 text-xs leading-relaxed text-foreground/90">
                      <p className="font-semibold text-violet-800 dark:text-violet-200">
                        Hint 2 — Suggested Approach:
                      </p>
                      <p className="mt-1">
                        {problem.hints?.[1] ||
                          `Use ${problem.topics.join(', ')} to eliminate redundant brute-force scans.`}
                      </p>
                    </div>
                  )}

                  {hintLevel >= 3 && (
                    <div className="rounded-lg border border-cyan-500/25 bg-cyan-500/[0.09] p-3 text-xs leading-relaxed text-foreground/90">
                      <p className="font-semibold text-cyan-800 dark:text-cyan-200">
                        Hint 3 — Key Algorithmic Insight:
                      </p>
                      <p className="mt-1">
                        {problem.hints?.[2] ||
                          `Maintain the core invariant to hit ${problem.timeComplexityHint} time and ${problem.spaceComplexityHint} space.`}
                      </p>
                    </div>
                  )}
                </div>

                {/* Similar Questions */}
                {problem.similarProblems && problem.similarProblems.length > 0 && (
                  <div className="space-y-2.5 border-t border-border/70 pt-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Similar Interview Questions
                    </h3>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {problem.similarProblems.map((sp) => (
                        <Link
                          key={sp.id}
                          to={`/dsa/${sp.id}`}
                          className="studio-card flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-card/85 px-3.5 py-2.5 text-xs hover:border-primary/45"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">
                              {sp.problemNumber}. {sp.title}
                            </p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {sp.topics.slice(0, 2).join(' · ')}
                            </p>
                          </div>
                          <DifficultyBadge difficulty={sp.difficulty} />
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </TabsContent>

              <TabsContent
                value="editorial"
                className="mt-0 flex-1 space-y-4 overflow-y-auto p-5 lg:max-h-[760px]"
              >
                {problem.approachSummary || problem.editorialMarkdown ? (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.08] p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="h-4 w-4" />
                          Editorial &amp; Optimal Approach
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {problem.userStatus === 'SOLVED' ? 'Solved' : 'Explicitly Revealed'}
                        </Badge>
                      </div>
                      <p className="whitespace-pre-line text-sm leading-7 text-foreground/95">
                        {problem.editorialMarkdown || problem.approachSummary}
                      </p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 text-xs">
                      <div className="rounded-xl border border-border bg-muted/35 p-3.5">
                        <p className="font-semibold text-muted-foreground">Expected Time Complexity</p>
                        <p className="mt-1 font-mono text-sm font-bold text-foreground">
                          {problem.timeComplexityHint}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border bg-muted/35 p-3.5">
                        <p className="font-semibold text-muted-foreground">Expected Space Complexity</p>
                        <p className="mt-1 font-mono text-sm font-bold text-foreground">
                          {problem.spaceComplexityHint}
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-violet-500/25 bg-violet-500/[0.06] p-6 text-center space-y-3">
                    <Lock className="mx-auto h-7 w-7 text-violet-600 dark:text-violet-300" />
                    <h3 className="text-sm font-bold text-foreground">
                      Full Editorial Hidden Until Requested or Solved
                    </h3>
                    <p className="mx-auto max-w-sm text-xs leading-relaxed text-muted-foreground">
                      Try the 3 progressive hints in Description first to maximize interview retention. If you are stuck, you can explicitly reveal the full editorial walkthrough below.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid="dsa-reveal-editorial-btn"
                      onClick={() => setEditorialRevealed(true)}
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      Reveal Full Editorial
                    </Button>
                  </div>
                )}
              </TabsContent>

              <TabsContent
                value="submissions"
                className="mt-0 flex-1 space-y-3 overflow-y-auto p-5 lg:max-h-[760px]"
              >
                {problemSubmissions.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    No submissions yet for this problem. Click Submit Code after testing your solution.
                  </p>
                ) : (
                  problemSubmissions.map((sub) => (
                    <div
                      key={sub.id}
                      className="rounded-xl border border-border bg-muted/35 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <Badge variant={sub.status === 'Accepted' ? 'success' : 'destructive'}>
                          {sub.status}
                        </Badge>
                        <span className="text-[11px] text-muted-foreground">
                          {formatRelativeTime(sub.submittedAt)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <span className="font-semibold text-foreground">{sub.language}</span>
                        <span>
                          {sub.passedCases}/{sub.totalCases} cases
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" /> {sub.runtimeMs} ms
                        </span>
                        <span className="flex items-center gap-1">
                          <Cpu className="h-3 w-3" /> {sub.memoryMb} MB
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </TabsContent>

              <TabsContent
                value="snapshots"
                className="mt-0 flex-1 space-y-3 overflow-y-auto p-5 lg:max-h-[760px]"
              >
                {snapshots.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    No saved snapshots yet. Click Save Snapshot above the editor to checkpoint your code.
                  </p>
                ) : (
                  snapshots.map((snap) => (
                    <div
                      key={snap.id}
                      className="rounded-xl border border-border bg-muted/35 p-3.5 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="secondary">{snap.language}</Badge>
                        <span className="text-[11px] text-muted-foreground">
                          {formatRelativeTime(snap.savedAt)}
                        </span>
                      </div>
                      <pre className="max-h-24 overflow-hidden rounded-lg bg-muted/60 p-2 font-mono text-[11px] text-muted-foreground">
                        {snap.sourceCode}
                      </pre>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setLanguage(snap.language as ProgrammingLanguage);
                          setCode(snap.sourceCode);
                          toast({ tone: 'success', title: 'Snapshot restored into editor' });
                        }}
                      >
                        Restore Snapshot
                      </Button>
                    </div>
                  ))
                )}
              </TabsContent>

              <TabsContent
                value="notes"
                className="mt-0 flex-1 overflow-y-auto p-4 lg:max-h-[760px]"
              >
                <TopicNotesCard
                  moduleKey="DSA"
                  topicKey={problem.id}
                  topicTitle={`${problem.number}. ${problem.title}`}
                  placeholder={`Record your intuition, edge cases, time/space complexity notes, or mistakes to avoid for ${problem.title}...`}
                />
              </TabsContent>
            </Tabs>
          </Card>
        }
        right={
          <div className="flex flex-col gap-4">
            {/* Code Editor Card */}
            <Card className="overflow-hidden border-border/90 shadow-soft">
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border bg-muted/40 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <Select
                    value={language}
                    onValueChange={(v) => setLanguage(v as ProgrammingLanguage)}
                  >
                    <SelectTrigger className="h-10 w-40 text-xs font-semibold">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SUPPORTED_DSA_LANGUAGES.map((lang) => (
                        <SelectItem key={lang} value={lang}>
                          {lang}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setFormatTrigger((n) => n + 1)}
                    title="Format Code (Shift+Alt+F)"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    Format
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setCode(problem.starterCode[language] ?? '')}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={savingSnapshot}
                    onClick={() => void handleSaveSnapshot()}
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingSnapshot ? 'Saving...' : 'Snapshot'}
                  </Button>
                </div>

                {/* Large, Prominent Color-Distinguished Run Code (Indigo) & Submit Code (Emerald) Buttons */}
                <div className="flex items-center gap-2.5">
                  <Button
                    size="default"
                    variant="indigo"
                    disabled={running}
                    onClick={() => void executeCode('run')}
                    data-testid="dsa-run-btn"
                  >
                    <Play className="h-4 w-4" />
                    {running ? 'Running...' : useCustomInput ? 'Run Custom' : 'Run Code'}
                  </Button>
                  <Button
                    size="default"
                    variant="emerald"
                    disabled={running}
                    onClick={() => void executeCode('submit')}
                    data-testid="dsa-submit-btn"
                  >
                    <Send className="h-4 w-4" />
                    {running ? 'Evaluating...' : 'Submit Code'}
                  </Button>
                </div>
              </div>

              <CodeEditorPanel
                value={code}
                onChange={setCode}
                language={language}
                height={paneFocus === 'editor' ? '560px' : '460px'}
                onRunShortcut={() => void executeCode('run')}
                onSubmitShortcut={() => void executeCode('submit')}
                formatTrigger={formatTrigger}
              />
            </Card>

          {/* Bottom Console & Test Cases Card */}
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  variant={consoleTab === 'cases' ? 'secondary' : 'ghost'}
                  onClick={() => setConsoleTab('cases')}
                >
                  Sample Cases ({problem.testCases.filter((tc) => !tc.isHidden).length})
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
                  Output Console
                </Button>
              </div>
              {output && (
                <Badge
                  variant={
                    output.status === 'Accepted' || output.status === 'Executed'
                      ? 'success'
                      : 'destructive'
                  }
                >
                  {output.status} · {output.runtimeMs} ms
                </Badge>
              )}
            </CardHeader>

            <CardContent className="p-4">
              {consoleTab === 'cases' ? (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {problem.testCases
                    .filter((tc) => !tc.isHidden)
                    .map((tc, idx) => (
                      <div
                        key={tc.id}
                        className="rounded-xl border border-border bg-muted/35 p-3 font-mono text-xs space-y-1.5"
                      >
                        <p className="text-[11px] font-sans font-semibold text-muted-foreground">
                          Sample Case {idx + 1}
                        </p>
                        <div>
                          <span className="text-[10px] font-sans uppercase text-muted-foreground">Input:</span>
                          <pre className="mt-0.5 whitespace-pre-wrap text-foreground">{tc.input}</pre>
                        </div>
                        <div>
                          <span className="text-[10px] font-sans uppercase text-muted-foreground">Expected:</span>
                          <pre className="mt-0.5 whitespace-pre-wrap text-emerald-600 dark:text-emerald-400">{tc.expectedOutput}</pre>
                        </div>
                      </div>
                    ))}
                </div>
              ) : consoleTab === 'custom' ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useCustomInput}
                        onChange={(e) => setUseCustomInput(e.target.checked)}
                        className="h-4 w-4 rounded border-border accent-primary"
                      />
                      Use custom stdin when clicking Run
                    </label>
                    {problem.testCases[0] && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setCustomInput(problem.testCases[0].input);
                          setUseCustomInput(true);
                        }}
                      >
                        Load Sample #1 Input
                      </Button>
                    )}
                  </div>
                  <Textarea
                    value={customInput}
                    onChange={(e) => {
                      setCustomInput(e.target.value);
                      if (e.target.value.trim() && !useCustomInput) setUseCustomInput(true);
                    }}
                    placeholder="Enter custom stdin matching the problem's sample input format..."
                    rows={4}
                    className="font-mono text-xs"
                  />
                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={running}
                      onClick={() => {
                        setUseCustomInput(true);
                        void executeCode('run');
                      }}
                    >
                      <Play className="h-3.5 w-3.5 text-emerald-500" />
                      Run with Custom Input
                    </Button>
                  </div>
                </div>
              ) : !output ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  Click <strong>Run</strong> to execute against sample cases (or custom input), or{' '}
                  <strong>Submit</strong> to evaluate all public and hidden test cases on the server.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs">
                    <span className="flex items-center gap-2 font-semibold text-foreground">
                      {output.status === 'Accepted' || output.status === 'Executed' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      ) : (
                        <XCircle className="h-4 w-4 text-rose-500" />
                      )}
                      {output.mode === 'submit' ? 'Submission' : 'Run Result'}: {output.status}
                      {output.totalCases > 0 && output.status !== 'Executed' && (
                        <span className="text-muted-foreground font-normal">
                          ({output.passedCases}/{output.totalCases} passed)
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-muted-foreground">
                      {output.runtimeMs} ms · {output.memoryMb} MB · {output.executionEngine}
                    </span>
                  </div>

                  {output.compilerOutput && (
                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/8 p-3.5 text-xs">
                      <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-400">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {output.compiled ? 'Runtime / Error Output (stderr)' : 'Compiler Output'}
                      </div>
                      <pre className="max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-rose-800 dark:text-rose-200">
                        {output.compilerOutput}
                      </pre>
                    </div>
                  )}

                  {output.cases.length > 0 && (
                    <div className="space-y-2">
                      {output.cases.map((c, idx) => (
                        <div
                          key={c.id}
                          className="rounded-xl border border-border bg-muted/25 p-3 font-mono text-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-1.5 font-sans font-semibold text-foreground">
                              {c.hidden && <Lock className="h-3 w-3 text-muted-foreground" />}
                              {c.id === 'custom-input'
                                ? 'Custom Input Execution'
                                : c.hidden
                                  ? `Hidden Test Case #${idx + 1}`
                                  : `Sample Case #${idx + 1}`}
                            </span>
                            <span
                              className={
                                c.passed
                                  ? 'font-sans font-semibold text-emerald-600 dark:text-emerald-400'
                                  : 'font-sans font-semibold text-rose-600 dark:text-rose-400'
                              }
                            >
                              {c.passed ? 'PASSED' : c.statusLabel.toUpperCase()} ({c.runtimeMs} ms)
                            </span>
                          </div>
                          {c.hidden ? (
                            <p className="font-sans text-[11px] text-muted-foreground">
                              Hidden test case inputs and expected outputs are evaluated server-side and kept private.
                            </p>
                          ) : (
                            <>
                              <div>
                                <span className="font-sans text-[10px] uppercase text-muted-foreground">Input: </span>
                                <span className="whitespace-pre-wrap text-muted-foreground">{c.input}</span>
                              </div>
                              {c.expected && (
                                <div>
                                  <span className="font-sans text-[10px] uppercase text-muted-foreground">Expected: </span>
                                  <span className="whitespace-pre-wrap text-emerald-600 dark:text-emerald-400">{c.expected}</span>
                                </div>
                              )}
                              <div>
                                <span className="font-sans text-[10px] uppercase text-muted-foreground">Stdout: </span>
                                <span className="whitespace-pre-wrap text-foreground">{c.actual || '(no output)'}</span>
                              </div>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {/* Contextual Encouraging Post-Attempt Coaching Feedback */}
                  {output.status === 'Accepted' && output.mode === 'submit' ? (
                    <div className="rounded-xl border border-emerald-500/35 bg-gradient-to-r from-emerald-500/12 via-teal-500/8 to-transparent p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-300">
                          <Trophy className="h-4 w-4" />
                          Awesome work! All {output.totalCases} test cases passed.
                        </div>
                        <span className="font-mono text-xs text-emerald-700 dark:text-emerald-300">
                          {output.runtimeMs} ms · {output.memoryMb} MB
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-foreground/90">
                        You nailed <strong>{problem.title}</strong> ({problem.topics.join(', ')}). Check the{' '}
                        <strong>Editorial</strong> tab to compare against the{' '}
                        <span className="font-mono">{problem.timeComplexityHint}</span> optimal approach.
                      </p>
                      {problem.similarProblems && problem.similarProblems[0] && (
                        <div className="pt-1">
                          <Button asChild size="sm" variant="emerald">
                            <Link to={`/dsa/${problem.similarProblems[0].id}`}>
                              Next Challenge: {problem.similarProblems[0].title}
                              <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : output.status !== 'Accepted' && output.status !== 'Executed' ? (
                    <div className="rounded-xl border border-amber-500/35 bg-amber-500/[0.08] p-4 space-y-2 text-xs">
                      <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-200">
                        <Sparkles className="h-4 w-4" />
                        Keep going — every debug pass builds stronger intuition!
                      </div>
                      <p className="leading-relaxed text-foreground/90">
                        <strong>What happened ({output.status}):</strong>{' '}
                        {output.status === 'Compilation Error'
                          ? 'Your code has a syntax or type error before execution. Review the compiler diagnostics below.'
                          : output.status === 'Runtime Error'
                            ? 'Your program crashed during execution (check array bounds, null references, or input parsing).'
                            : output.status === 'Time Limit Exceeded'
                              ? `Your solution exceeded the time budget. Look for an ${problem.timeComplexityHint} optimization.`
                              : `Your code ran cleanly (${output.passedCases}/${output.totalCases} passed), but at least one edge case produced a different output.`}
                      </p>
                      <p className="text-muted-foreground">
                        <strong className="text-foreground">Hint &amp; Concept to Revise:</strong>{' '}
                        {problem.hints?.[0] || `Revisit ${problem.topics[0] || 'core algorithm invariants'} and trace boundary inputs step-by-step.`}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="gradient"
                          data-testid="dsa-debug-with-ai-btn"
                          onClick={() => handleAskAiAboutProblem('DEBUG')}
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Debug My Code with AI
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleAskAiAboutProblem('APPROACH')}
                        >
                          Explain Optimal Approach
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  <p className="text-[11px] text-muted-foreground">{output.note}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
        }
      />
    </div>
  );
}
