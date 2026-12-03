import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Cpu,
  History,
  Lightbulb,
  Play,
  RotateCcw,
  Save,
  Send,
  Terminal,
  XCircle,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { BookmarkButton } from '@/components/common/BookmarkButton';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { INTERVIEW_LANGUAGES } from '@/data/mockInterviewData';
import { CodeEditorPanel } from '@/features/dsa/CodeEditorPanel';
import { ApiClientError, isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { platformService } from '@/services/platformService';
import { useAppStore } from '@/store/appStore';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/toastStore';
import type { DSASubmission, ProgrammingLanguage } from '@/types';
import { formatRelativeTime } from '@/utils/format';

interface ExecutionOutputView {
  mode: 'run' | 'submit';
  status: string;
  runtimeMs: number;
  memoryMb: number;
  executionEngine: string;
  cases: Array<{
    id: string;
    input: string;
    expected: string;
    actual: string;
    passed: boolean;
  }>;
  note: string;
}

export default function DSAWorkspacePage() {
  const { problemId = 'dsa-1' } = useParams<{ problemId: string }>();
  const user = useAuthStore((s) => s.user);
  const dsaSubmissions = useAppStore((s) => s.dsaSubmissions);
  const recordDSASubmission = useAppStore((s) => s.recordDSASubmission);
  const { toast } = useToast();

  const { data: problem, isLoading } = useQuery({
    queryKey: ['dsa-problem', problemId],
    queryFn: () => platformService.getDSAProblemById(problemId),
  });

  const [language, setLanguage] = useState<ProgrammingLanguage>(
    user?.preferredLanguage ?? 'Java'
  );
  const [code, setCode] = useState('');
  const [showHint, setShowHint] = useState(false);
  const [running, setRunning] = useState(false);
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [consoleTab, setConsoleTab] = useState<'cases' | 'output'>('cases');
  const [output, setOutput] = useState<ExecutionOutputView | null>(null);
  const [snapshots, setSnapshots] = useState<
    Array<{ id: string; problemId: string; language: string; sourceCode: string; savedAt: string }>
  >([]);
  const hasLiveBackend = isBackendApiEnabled() && Boolean(tokenStorage.get());

  const { data: remoteSubmissions, refetch: refetchRemoteSubmissions } = useQuery({
    queryKey: ['dsa-submissions', problemId],
    queryFn: () => platformService.getDSASubmissions(problemId),
    enabled: hasLiveBackend,
  });

  useEffect(() => {
    if (!hasLiveBackend) return;
    void platformService
      .listDSASnapshots(problemId)
      .then((list) => setSnapshots(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, [problemId, hasLiveBackend]);

  useEffect(() => {
    if (problem) {
      setCode(problem.starterCode[language] ?? problem.starterCode.Java);
      setOutput(null);
      setShowHint(false);
    }
  }, [problem, language]);

  if (isLoading) return <PageSkeleton />;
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
      ? remoteSubmissions.items.map((s) => ({
          id: s.id,
          problemId: s.problemId,
          problemTitle: s.problemTitle,
          language: (s.language as ProgrammingLanguage) || language,
          status:
            s.status === 'ACCEPTED' || s.status === 'Accepted'
              ? 'Accepted'
              : s.status === 'TIME_LIMIT_EXCEEDED'
                ? 'Time Limit Exceeded'
                : 'Wrong Answer',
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

  // Routes execution strictly to backend Judge0 service; never fabricates Accepted on failure!
  const executeCode = async (mode: 'run' | 'submit') => {
    setRunning(true);
    setConsoleTab('output');

    if (!hasLiveBackend) {
      setRunning(false);
      setOutput({
        mode,
        status: 'Execution Unavailable',
        runtimeMs: 0,
        memoryMb: 0,
        executionEngine: 'UNAVAILABLE',
        cases: [],
        note: 'Backend execution requires an authenticated session connected to the Spring Boot + Judge0 API.',
      });
      toast({
        tone: 'warning',
        title: 'Backend required for code execution',
        description: 'Sign in against the backend API to run or submit code.',
      });
      return;
    }

    try {
      const res = (await (mode === 'run'
        ? platformService.runDSACode(problem.id, language, code)
        : platformService.submitDSACode(problem.id, language, code))) as {
        submissionId?: string;
        status?: string;
        runtimeMs?: number;
        memoryMb?: number;
        passedCases?: number;
        totalCases?: number;
        executionEngine?: string;
        message?: string;
        results?: Array<{
          testCaseId?: string;
          input?: string;
          expectedOutput?: string;
          actualOutput?: string;
          passed?: boolean;
          hidden?: boolean;
          stderr?: string;
        }>;
      };

      const normalizedStatus = res.status || 'UNKNOWN';
      const isAccepted = normalizedStatus === 'ACCEPTED' || normalizedStatus === 'Accepted';
      const cases = (res.results ?? []).map((r, idx) => ({
        id: r.testCaseId || `tc-${idx + 1}`,
        input: r.hidden ? '[Hidden test case]' : (r.input ?? ''),
        expected: r.hidden ? '[Hidden]' : (r.expectedOutput ?? ''),
        actual: r.actualOutput || r.stderr || (r.passed ? r.expectedOutput ?? '' : 'No output'),
        passed: Boolean(r.passed),
      }));

      setOutput({
        mode,
        status: isAccepted ? 'Accepted' : normalizedStatus.replace(/_/g, ' '),
        runtimeMs: Number(res.runtimeMs ?? 0),
        memoryMb: Number(res.memoryMb ?? 0),
        executionEngine: res.executionEngine ?? 'JUDGE0',
        cases,
        note:
          res.message ||
          `Executed via backend engine (${res.executionEngine ?? 'JUDGE0'}): ${res.passedCases ?? 0}/${res.totalCases ?? cases.length} cases passed.`,
      });

      if (mode === 'submit') {
        recordDSASubmission({
          id: res.submissionId || `sub_${Date.now()}`,
          problemId: problem.id,
          problemTitle: problem.title,
          language,
          status: isAccepted
            ? 'Accepted'
            : normalizedStatus === 'TIME_LIMIT_EXCEEDED'
              ? 'Time Limit Exceeded'
              : 'Wrong Answer',
          runtimeMs: Number(res.runtimeMs ?? 0),
          memoryMb: Number(res.memoryMb ?? 0),
          passedCases: Number(res.passedCases ?? 0),
          totalCases: Number(res.totalCases ?? cases.length),
          code,
          submittedAt: new Date().toISOString(),
        });
        void refetchRemoteSubmissions();
        toast({
          tone: isAccepted ? 'success' : 'warning',
          title: isAccepted ? 'Submission Accepted!' : `Submission: ${normalizedStatus.replace(/_/g, ' ')}`,
          description: `${res.passedCases ?? 0}/${res.totalCases ?? cases.length} test cases passed (${res.executionEngine ?? 'Judge0'}).`,
        });
      }
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : 'Code execution engine (Judge0) is unavailable or returned an error.';
      setOutput({
        mode,
        status: 'Execution Error',
        runtimeMs: 0,
        memoryMb: 0,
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
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold tracking-tight text-foreground">
              {problem.number}. {problem.title}
            </h1>
            <DifficultyBadge difficulty={problem.difficulty} />
          </div>
        </div>

        <div className="flex items-center gap-2">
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
            {hasLiveBackend ? 'Backend Judge0 Execution' : 'Offline Preview'}
          </Badge>
        </div>
      </div>

      {/* Split Coding IDE Layout */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left Pane: Problem Details & Submission History */}
        <Card className="lg:col-span-5 flex flex-col">
          <Tabs defaultValue="description" className="flex h-full flex-col">
            <div className="border-b border-border px-4 pt-3 pb-2">
              <TabsList className="w-full justify-start">
                <TabsTrigger value="description">Description</TabsTrigger>
                <TabsTrigger value="submissions">
                  <History className="h-3.5 w-3.5" />
                  Submissions ({problemSubmissions.length})
                </TabsTrigger>
                <TabsTrigger value="snapshots">
                  <Save className="h-3.5 w-3.5" />
                  Snapshots ({snapshots.length})
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent
              value="description"
              className="mt-0 flex-1 space-y-5 overflow-y-auto p-5 max-h-[640px]"
            >
              <div className="flex flex-wrap gap-1.5">
                {problem.topics.map((t) => (
                  <Badge key={t} variant="secondary">
                    {t}
                  </Badge>
                ))}
                {problem.companies.map((c) => (
                  <Badge key={c} variant="outline">
                    {c}
                  </Badge>
                ))}
              </div>

              <p className="text-sm leading-7 text-foreground/90">{problem.description}</p>

              {/* Examples */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Examples
                </h3>
                {problem.examples.map((ex, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-border bg-[#0A0F1E] p-3.5 font-mono text-xs space-y-1.5"
                  >
                    <p>
                      <span className="text-muted-foreground">Input: </span>
                      <span className="text-foreground">{ex.input}</span>
                    </p>
                    <p>
                      <span className="text-muted-foreground">Output: </span>
                      <span className="text-[#22D3EE]">{ex.output}</span>
                    </p>
                    <p className="font-sans text-muted-foreground">{ex.explanation}</p>
                  </div>
                ))}
              </div>

              {/* Constraints */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Constraints
                </h3>
                <ul className="space-y-1.5 font-mono text-xs text-muted-foreground">
                  {problem.constraints.map((c, idx) => (
                    <li key={idx}>• {c}</li>
                  ))}
                </ul>
              </div>

              {/* Target Complexity + Collapsible Hint */}
              <div className="rounded-xl border border-border bg-[#0F172A]/75 p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-muted-foreground">Target Complexity</span>
                  <span className="font-mono font-semibold text-[#C4B5FD]">
                    Time {problem.timeComplexityHint} · Space {problem.spaceComplexityHint}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="px-0 text-amber-300 hover:bg-transparent hover:text-amber-200"
                  onClick={() => setShowHint((v) => !v)}
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  {showHint ? 'Hide Optimal Approach' : 'Reveal Optimal Approach Hint'}
                </Button>
                {showHint && (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {problem.approachSummary}
                  </p>
                )}
              </div>
            </TabsContent>

            <TabsContent
              value="submissions"
              className="mt-0 flex-1 space-y-3 overflow-y-auto p-5 max-h-[640px]"
            >
              {problemSubmissions.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  No submissions yet for this problem. Click Submit after testing your code.
                </p>
              ) : (
                problemSubmissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="rounded-xl border border-border bg-[#0F172A]/75 p-3.5 space-y-2"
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
                      <span className="font-medium text-foreground">{sub.language}</span>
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
              className="mt-0 flex-1 space-y-3 overflow-y-auto p-5 max-h-[640px]"
            >
              {snapshots.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  No saved snapshots yet. Click Save Snapshot above the editor to checkpoint your code.
                </p>
              ) : (
                snapshots.map((snap) => (
                  <div
                    key={snap.id}
                    className="rounded-xl border border-border bg-[#0F172A]/75 p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="secondary">{snap.language}</Badge>
                      <span className="text-[11px] text-muted-foreground">
                        {formatRelativeTime(snap.savedAt)}
                      </span>
                    </div>
                    <pre className="max-h-24 overflow-hidden rounded-lg bg-[#0A0F1E] p-2 font-mono text-[11px] text-muted-foreground">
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
          </Tabs>
        </Card>

        {/* Right Pane: Code Editor + Console */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          {/* Code Editor Card */}
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-[#10172A] px-4 py-2.5">
              <div className="flex items-center gap-2.5">
                <Select
                  value={language}
                  onValueChange={(v) => setLanguage(v as ProgrammingLanguage)}
                >
                  <SelectTrigger className="h-8 w-36 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INTERVIEW_LANGUAGES.map((lang) => (
                      <SelectItem key={lang} value={lang}>
                        {lang}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setCode(problem.starterCode[language] ?? '')}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </Button>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={savingSnapshot}
                  onClick={() => void handleSaveSnapshot()}
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingSnapshot ? 'Saving...' : 'Save Snapshot'}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={running}
                  onClick={() => void executeCode('run')}
                >
                  <Play className="h-3.5 w-3.5 text-[#22D3EE]" />
                  {running ? 'Running...' : 'Run'}
                </Button>
                <Button
                  size="sm"
                  variant="gradient"
                  disabled={running}
                  onClick={() => void executeCode('submit')}
                >
                  <Send className="h-3.5 w-3.5" />
                  Submit
                </Button>
              </div>
            </div>

            <CodeEditorPanel
              value={code}
              onChange={setCode}
              language={language}
              height="370px"
            />
          </Card>

          {/* Bottom Console & Test Cases Card */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between border-b border-border py-3">
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={consoleTab === 'cases' ? 'secondary' : 'ghost'}
                  onClick={() => setConsoleTab('cases')}
                >
                  Test Cases ({problem.testCases.filter((tc) => !tc.isHidden).length})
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
                <Badge variant={output.status === 'Accepted' ? 'success' : 'destructive'}>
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
                        className="rounded-xl border border-border bg-[#0A0F1E] p-3 font-mono text-xs space-y-1"
                      >
                        <p className="text-[11px] font-sans font-semibold text-muted-foreground">
                          Case {idx + 1}
                        </p>
                        <p className="text-foreground">Input: {tc.input}</p>
                        <p className="text-[#22D3EE]">Expected: {tc.expectedOutput}</p>
                      </div>
                    ))}
                </div>
              ) : !output ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  Click <strong>Run</strong> to test sample cases or <strong>Submit</strong> to log
                  a full simulated evaluation.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-[#0F172A] px-3.5 py-2.5 text-xs">
                    <span className="flex items-center gap-2 font-semibold text-foreground">
                      {output.status === 'Accepted' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <XCircle className="h-4 w-4 text-rose-400" />
                      )}
                      {output.mode === 'submit' ? 'Submission' : 'Sample Run'}: {output.status}
                    </span>
                    <span className="font-mono text-muted-foreground">
                      Runtime: {output.runtimeMs} ms · Memory: {output.memoryMb} MB
                    </span>
                  </div>

                  <div className="space-y-2">
                    {output.cases.map((c, idx) => (
                      <div
                        key={c.id}
                        className="rounded-lg border border-border bg-[#0A0F1E] p-3 font-mono text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-sans font-semibold text-foreground">
                            Test Case #{idx + 1}
                          </span>
                          <span className={c.passed ? 'text-emerald-400' : 'text-rose-400'}>
                            {c.passed ? 'PASSED' : 'FAILED'}
                          </span>
                        </div>
                        <p className="text-muted-foreground">Input: {c.input}</p>
                        <p className="text-[#22D3EE]">Expected: {c.expected}</p>
                        <p className="text-foreground">Output: {c.actual}</p>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground">{output.note}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
