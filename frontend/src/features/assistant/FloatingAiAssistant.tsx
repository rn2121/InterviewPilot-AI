import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Code2,
  Compass,
  FileText,
  Lightbulb,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  aiAssistantService,
  type AssistantStatusView,
  type DsaHelpResponse,
  type PersonalizedRoadmapView,
  type ResumeAnalysisReportView,
  type ResumeInterviewQuestionsResponse,
} from '@/services/aiAssistantService';
import { isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import {
  useAiAssistantStore,
  type AssistantTab,
  type DsaAssistMode,
} from '@/store/aiAssistantStore';
import { useToast } from '@/store/toastStore';
import { cn } from '@/utils/cn';

const DSA_MODES: Array<{ key: DsaAssistMode; label: string; hint: string }> = [
  { key: 'HINT', label: 'Hint Mode', hint: 'Small nudge, no spoilers' },
  { key: 'APPROACH', label: 'Approach', hint: 'Algorithm & Big-O' },
  { key: 'FULL_SOLUTION', label: 'Full Solution', hint: 'Annotated code & edge cases' },
  { key: 'DEBUG', label: 'Debug Code', hint: 'Analyze errors & fixes' },
];

const SUPPORTED_LANGS = ['Python', 'Java', 'C++', 'JavaScript', 'TypeScript'] as const;

/**
 * Contextual Workspace Helper Drawer (DSA Helper, Resume Lab, Personalized Roadmap).
 * Opens only when triggered programmatically from DSA Workspace or Career Roadmap.
 */
export function FloatingAiAssistant() {
  const { toast } = useToast();
  const hasLiveBackend = isBackendApiEnabled() && Boolean(tokenStorage.get());

  const { open, activeTab, dsaMode, dsaContext, setOpen, setActiveTab } = useAiAssistantStore();

  const [status, setStatus] = useState<AssistantStatusView | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  // DSA Helper state
  const [selectedDsaMode, setSelectedDsaMode] = useState<DsaAssistMode>(dsaMode);
  const [dsaStatement, setDsaStatement] = useState('');
  const [dsaLang, setDsaLang] = useState<string>('Python');
  const [dsaCodeInput, setDsaCodeInput] = useState('');
  const [dsaErrorInput, setDsaErrorInput] = useState('');
  const [dsaLoading, setDsaLoading] = useState(false);
  const [dsaReply, setDsaReply] = useState<DsaHelpResponse | null>(null);

  // Resume Lab state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [resumeLoading, setResumeLoading] = useState(false);
  const [uploadingResume, setUploadingResume] = useState(false);
  const [resumeReport, setResumeReport] = useState<ResumeAnalysisReportView | null>(null);
  const [editingResume, setEditingResume] = useState(false);
  const [editRole, setEditRole] = useState('');
  const [editExp, setEditExp] = useState('');
  const [editSkillsCsv, setEditSkillsCsv] = useState('');
  const [editProjectsLines, setEditProjectsLines] = useState('');
  const [resumeQuestions, setResumeQuestions] = useState<ResumeInterviewQuestionsResponse | null>(null);
  const [loadingQuestions, setLoadingQuestions] = useState(false);

  // Roadmap Builder state
  const [roadmapLoading, setRoadmapLoading] = useState(false);
  const [generatingRoadmap, setGeneratingRoadmap] = useState(false);
  const [roadmap, setRoadmap] = useState<PersonalizedRoadmapView | null>(null);
  const [roadmapTargetRole, setRoadmapTargetRole] = useState('');
  const [roadmapExp, setRoadmapExp] = useState('');
  const [roadmapLang, setRoadmapLang] = useState('Java');

  useEffect(() => {
    setSelectedDsaMode(dsaMode);
    if (dsaContext) {
      setDsaStatement(dsaContext.problemStatement || dsaContext.problemTitle || '');
      if (dsaContext.language) setDsaLang(dsaContext.language);
      setDsaCodeInput(dsaContext.userCode || '');
      setDsaErrorInput(dsaContext.compilerOutput || dsaContext.executionStatus || '');
      setDsaReply(null);
    }
  }, [dsaContext, dsaMode]);

  useEffect(() => {
    if (!open || !hasLiveBackend) return;
    void aiAssistantService
      .getStatus()
      .then((s) => {
        setStatus(s);
        if (!roadmapTargetRole && s.targetRole) setRoadmapTargetRole(s.targetRole);
        if (!roadmapExp && s.experienceBand) setRoadmapExp(s.experienceBand);
        if (s.preferredLanguage) setRoadmapLang(s.preferredLanguage);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hasLiveBackend]);

  useEffect(() => {
    if (!open || !hasLiveBackend) return;
    if (activeTab === 'resume' && !resumeReport) {
      setResumeLoading(true);
      void aiAssistantService
        .getResumeAnalysis()
        .then((rep) => {
          setResumeReport(rep);
          if (rep) hydrateResumeEditFields(rep);
        })
        .catch(() => {})
        .finally(() => setResumeLoading(false));
    } else if (activeTab === 'roadmap' && !roadmap) {
      setRoadmapLoading(true);
      void aiAssistantService
        .getPersonalizedRoadmap()
        .then(setRoadmap)
        .catch(() => {})
        .finally(() => setRoadmapLoading(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeTab, hasLiveBackend]);

  const hydrateResumeEditFields = (rep: ResumeAnalysisReportView) => {
    setEditRole(rep.extractedFacts.currentRole || '');
    setEditExp(rep.extractedFacts.totalExperience || '');
    setEditSkillsCsv(
      Array.from(
        new Set([
          ...rep.extractedFacts.languages,
          ...rep.extractedFacts.frameworks,
          ...rep.extractedFacts.databases,
        ])
      ).join(', ')
    );
    setEditProjectsLines(rep.extractedFacts.projects.join('\n'));
  };

  const handleCopy = (text: string, id: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  const handleRunDsaHelp = async (modeOverride?: DsaAssistMode) => {
    const mode = modeOverride ?? selectedDsaMode;
    setSelectedDsaMode(mode);
    if (!dsaContext?.problemId && !dsaStatement.trim()) {
      toast({
        tone: 'warning',
        title: 'Provide a DSA problem',
        description: 'Open a DSA problem or paste a problem statement below.',
      });
      return;
    }
    setDsaLoading(true);
    try {
      const res = await aiAssistantService.dsaHelp({
        mode,
        problemId: dsaContext?.problemId,
        problemStatement: dsaStatement.trim() || undefined,
        language: dsaLang,
        userCode: dsaCodeInput || undefined,
        customInput: dsaContext?.customInput || undefined,
        compilerOutput: dsaErrorInput || dsaContext?.compilerOutput || undefined,
        executionStatus: dsaContext?.executionStatus || undefined,
      });
      setDsaReply(res);
    } catch (err) {
      toast({
        tone: 'error',
        title: 'DSA Helper failed',
        description: err instanceof Error ? err.message : 'Unable to analyze DSA problem.',
      });
    } finally {
      setDsaLoading(false);
    }
  };

  const handleUploadResumeFile = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.pdf') && !lower.endsWith('.docx')) {
      toast({
        tone: 'error',
        title: 'Unsupported resume format',
        description: 'Please upload a valid PDF or DOCX resume (max 5 MB).',
      });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({
        tone: 'error',
        title: 'File too large',
        description: 'Resume files must be 5 MB or smaller.',
      });
      return;
    }
    setUploadingResume(true);
    setResumeQuestions(null);
    try {
      const report = await aiAssistantService.uploadResume(file);
      setResumeReport(report);
      hydrateResumeEditFields(report);
      setEditingResume(false);
      toast({
        tone: 'success',
        title: 'Resume uploaded & analyzed!',
        description: `Extracted facts from ${report.filename} securely.`,
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Resume upload failed',
        description: err instanceof Error ? err.message : 'Could not parse resume.',
      });
    } finally {
      setUploadingResume(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmResumeCorrections = async () => {
    if (!resumeReport) return;
    setUploadingResume(true);
    try {
      const updated = await aiAssistantService.confirmResume(resumeReport.resumeId, {
        currentRole: editRole.trim(),
        totalExperience: editExp.trim(),
        skills: editSkillsCsv
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        projects: editProjectsLines
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setResumeReport(updated);
      setEditingResume(false);
      toast({ tone: 'success', title: 'Extracted resume profile confirmed & saved' });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Could not save corrections',
        description: err instanceof Error ? err.message : 'Try again.',
      });
    } finally {
      setUploadingResume(false);
    }
  };

  const handleDeleteResume = async () => {
    if (!resumeReport) return;
    setUploadingResume(true);
    try {
      await aiAssistantService.deleteResume(resumeReport.resumeId);
      setResumeReport(null);
      setResumeQuestions(null);
      toast({ tone: 'success', title: 'Resume permanently removed from private storage' });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Could not remove resume',
        description: err instanceof Error ? err.message : 'Try again.',
      });
    } finally {
      setUploadingResume(false);
    }
  };

  const handleGenerateResumeQuestions = async () => {
    setLoadingQuestions(true);
    try {
      const res = await aiAssistantService.generateResumeInterviewQuestions('MIXED');
      setResumeQuestions(res);
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Unable to generate questions',
        description: err instanceof Error ? err.message : 'Upload a resume first.',
      });
    } finally {
      setLoadingQuestions(false);
    }
  };

  const handleGenerateRoadmap = async () => {
    setGeneratingRoadmap(true);
    try {
      const res = await aiAssistantService.generatePersonalizedRoadmap({
        targetRole: roadmapTargetRole.trim() || undefined,
        experienceLevel: roadmapExp.trim() || undefined,
        primaryLanguage: roadmapLang,
      });
      setRoadmap(res);
      toast({
        tone: 'success',
        title: 'Personalized Roadmap Ready!',
        description: `${res.totalStages} adaptive stages (${res.completedStages} completed preserved).`,
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Roadmap generation failed',
        description: err instanceof Error ? err.message : 'Try again.',
      });
    } finally {
      setGeneratingRoadmap(false);
    }
  };

  const handleToggleRoadmapStage = async (stageId: string, nextCompleted: boolean) => {
    try {
      const res = await aiAssistantService.toggleRoadmapStage(stageId, nextCompleted);
      setRoadmap(res);
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Unable to update milestone',
        description: err instanceof Error ? err.message : 'Try again.',
      });
    }
  };

  const handleMoveStage = async (index: number, delta: -1 | 1) => {
    if (!roadmap) return;
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= roadmap.stages.length) return;
    const ids = roadmap.stages.map((s) => s.id);
    [ids[index], ids[nextIdx]] = [ids[nextIdx], ids[index]];
    try {
      const res = await aiAssistantService.reorderRoadmapStages(ids);
      setRoadmap(res);
    } catch {
      // ignore
    }
  };

  if (!hasLiveBackend || !open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/35 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <aside
        role="dialog"
        aria-label="InterviewPilot Workspace Tools"
        data-testid="ai-assistant-panel"
        className={cn(
          'flex h-full w-full flex-col border-l border-border bg-card shadow-2xl transition-[max-width] duration-200',
          expanded ? 'max-w-[860px]' : 'max-w-[560px]'
        )}
      >
        {/* Panel Header */}
        <div className="studio-hero-purple flex items-center justify-between gap-2 border-b border-border px-4 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-md">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm sm:text-base font-bold text-foreground">
                Workspace Tools
              </h2>
              <p className="truncate text-[11px] text-muted-foreground">
                DSA Helper · Resume Analysis · Personalized Roadmap
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={expanded ? 'Compact panel' : 'Expand panel'}
              onClick={() => setExpanded((v) => !v)}
              className="hidden sm:inline-flex"
            >
              {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label="Close Workspace Tools"
              onClick={() => setOpen(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Workflow Navigation Strip */}
        <div className="flex gap-1 overflow-x-auto border-b border-border bg-muted/35 px-3 py-2">
          {(
            [
              { id: 'dsa', label: 'DSA Helper', icon: Code2 },
              { id: 'resume', label: 'Resume Lab', icon: FileText },
              { id: 'roadmap', label: 'Roadmap Builder', icon: Compass },
            ] as Array<{ id: AssistantTab; label: string; icon: typeof Code2 }>
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`ai-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all',
                  active
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-card hover:text-foreground'
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* ==================== TAB 1: DSA HELPER ==================== */}
        {activeTab === 'dsa' && (
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            <div className="space-y-2">
              <p className="text-xs font-bold text-foreground">Choose Progressive Learning Mode</p>
              <div className="grid grid-cols-2 gap-2">
                {DSA_MODES.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    data-testid={`dsa-ai-mode-${m.key.toLowerCase()}`}
                    onClick={() => setSelectedDsaMode(m.key)}
                    className={cn(
                      'rounded-xl border-2 px-3 py-2 text-left text-xs transition-all',
                      selectedDsaMode === m.key
                        ? 'border-primary bg-primary/12 text-foreground'
                        : 'border-border bg-card text-muted-foreground hover:border-primary/40'
                    )}
                  >
                    <p className="font-bold text-foreground">{m.label}</p>
                    <p className="text-[10px] text-muted-foreground">{m.hint}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-muted-foreground">Language</label>
                <Select value={dsaLang} onValueChange={setDsaLang}>
                  <SelectTrigger className="h-10 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SUPPORTED_LANGS.map((l) => (
                      <SelectItem key={l} value={l}>
                        {l}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-muted-foreground">Active Problem</label>
                <div className="flex h-10 items-center truncate rounded-xl border border-border bg-muted/40 px-3 text-xs font-semibold text-foreground">
                  {dsaContext?.problemTitle || (dsaContext?.problemId ? dsaContext.problemId : 'Custom Statement')}
                </div>
              </div>
            </div>

            {!dsaContext?.problemId && (
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-muted-foreground">
                  DSA Problem Statement
                </label>
                <Textarea
                  rows={3}
                  value={dsaStatement}
                  onChange={(e) => setDsaStatement(e.target.value)}
                  placeholder="Paste any DSA problem statement or open a problem in DSA Practice..."
                  className="text-xs"
                />
              </div>
            )}

            {(selectedDsaMode === 'DEBUG' || dsaCodeInput) && (
              <div className="space-y-2">
                <label className="text-[11px] font-semibold text-muted-foreground">
                  Your Code (optional for Hint/Approach, helpful for Debug)
                </label>
                <Textarea
                  rows={4}
                  value={dsaCodeInput}
                  onChange={(e) => setDsaCodeInput(e.target.value)}
                  placeholder="Paste your code here..."
                  className="font-mono text-xs"
                />
                {selectedDsaMode === 'DEBUG' && (
                  <Input
                    value={dsaErrorInput}
                    onChange={(e) => setDsaErrorInput(e.target.value)}
                    placeholder="Compiler error / runtime error / Wrong Answer details..."
                    className="h-10 text-xs"
                  />
                )}
              </div>
            )}

            <Button
              size="default"
              variant="indigo"
              className="w-full"
              disabled={dsaLoading}
              onClick={() => void handleRunDsaHelp()}
              data-testid="dsa-ai-submit-btn"
            >
              {dsaLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Analyzing...
                </>
              ) : (
                <>
                  <Lightbulb className="h-4 w-4" /> Get {DSA_MODES.find((x) => x.key === selectedDsaMode)?.label}
                </>
              )}
            </Button>

            {dsaReply && (
              <div className="space-y-3 rounded-2xl border border-border bg-muted/30 p-4 text-xs" data-testid="dsa-ai-result">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="accent">{dsaReply.mode.replace('_', ' ')}</Badge>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    Time {dsaReply.timeComplexity} · Space {dsaReply.spaceComplexity}
                  </span>
                </div>

                <div className="whitespace-pre-wrap leading-relaxed text-foreground">
                  {dsaReply.explanation}
                </div>

                {dsaReply.hints.length > 0 && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-3 space-y-1">
                    <p className="font-bold text-amber-800 dark:text-amber-200">Hints</p>
                    {dsaReply.hints.map((h, i) => (
                      <p key={i}>• {h}</p>
                    ))}
                  </div>
                )}

                {dsaReply.algorithmSteps.length > 0 && (
                  <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/[0.06] p-3 space-y-1">
                    <p className="font-bold text-indigo-800 dark:text-indigo-200">Step-by-Step Direction</p>
                    {dsaReply.algorithmSteps.map((s, i) => (
                      <p key={i}>{s}</p>
                    ))}
                  </div>
                )}

                {dsaReply.codeSnippet && (
                  <div className="keep-dark-surface overflow-hidden rounded-xl border border-slate-700 bg-[#0B1224]">
                    <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 text-[11px] text-slate-300">
                      <span className="font-mono">{dsaReply.language}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(dsaReply.codeSnippet!, 'dsa-code')}
                        className="inline-flex items-center gap-1 rounded px-2 py-0.5 hover:bg-slate-700"
                      >
                        {copiedId === 'dsa-code' ? 'Copied' : 'Copy Code'}
                      </button>
                    </div>
                    <pre className="keep-dark-surface overflow-x-auto p-3 font-mono text-[11px] text-slate-100">
                      {dsaReply.codeSnippet}
                    </pre>
                  </div>
                )}

                {dsaReply.edgeCases.length > 0 && (
                  <div className="space-y-1">
                    <p className="font-bold text-foreground">Key Edge Cases</p>
                    <ul className="space-y-0.5 text-muted-foreground">
                      {dsaReply.edgeCases.map((e, i) => (
                        <li key={i}>• {e}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <p className="rounded-lg border border-border bg-card px-2.5 py-2 text-[11px] text-muted-foreground">
                  {dsaReply.verificationDisclaimer}
                </p>
                {dsaReply.disclaimer && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">{dsaReply.disclaimer}</p>
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 2: RESUME LAB ==================== */}
        {activeTab === 'resume' && (
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/25 bg-[#F3E8FF]/60 px-3.5 py-2.5 text-xs dark:bg-violet-500/10">
              <div className="min-w-0">
                <p className="font-bold text-foreground">AI Resume Studio</p>
                <p className="text-[11px] text-muted-foreground">
                  Build, compare versions, match JDs &amp; export PDF/DOCX.
                </p>
              </div>
              <Button asChild size="sm" variant="gradient" onClick={() => setOpen(false)}>
                <Link to="/resume-studio">
                  Open Studio
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </Button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="hidden"
              data-testid="ai-resume-file-input"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUploadResumeFile(f);
              }}
            />

            <div className="rounded-2xl border-2 border-dashed border-violet-500/35 bg-violet-500/[0.06] p-4 text-center space-y-2.5">
              <Upload className="mx-auto h-6 w-6 text-violet-600 dark:text-violet-300" />
              <p className="text-xs font-bold text-foreground">
                {resumeReport ? `Active Resume: ${resumeReport.filename}` : 'Upload Your Resume (PDF or DOCX)'}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Stored privately in owner-only backend storage (max 5 MB). Never publicly exposed.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  size="sm"
                  variant="gradient"
                  disabled={uploadingResume}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {uploadingResume ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Processing...
                    </>
                  ) : resumeReport ? (
                    'Replace Resume'
                  ) : (
                    'Upload PDF / DOCX'
                  )}
                </Button>
                {resumeReport && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEditingResume((v) => !v)}
                    >
                      {editingResume ? 'Cancel Edit' : 'Review & Edit Facts'}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={uploadingResume}
                      onClick={() => void handleDeleteResume()}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-500" /> Remove
                    </Button>
                  </>
                )}
              </div>
            </div>

            {resumeLoading && (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" /> Loading resume analysis...
              </div>
            )}

            {resumeReport && editingResume && (
              <div className="space-y-2.5 rounded-2xl border border-indigo-500/30 bg-indigo-500/[0.06] p-4 text-xs">
                <p className="font-bold text-foreground">Correct Extracted Resume Facts</p>
                <Input
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value)}
                  placeholder="Current / Target Role"
                  className="h-9 text-xs"
                />
                <Input
                  value={editExp}
                  onChange={(e) => setEditExp(e.target.value)}
                  placeholder="Total Experience (e.g. Fresher or 3 years)"
                  className="h-9 text-xs"
                />
                <Input
                  value={editSkillsCsv}
                  onChange={(e) => setEditSkillsCsv(e.target.value)}
                  placeholder="Technical skills (comma-separated)"
                  className="h-9 text-xs"
                />
                <Textarea
                  rows={3}
                  value={editProjectsLines}
                  onChange={(e) => setEditProjectsLines(e.target.value)}
                  placeholder="Projects (one per line)"
                  className="text-xs"
                />
                <Button
                  size="sm"
                  variant="emerald"
                  disabled={uploadingResume}
                  onClick={() => void handleConfirmResumeCorrections()}
                >
                  Save &amp; Refresh Analysis
                </Button>
              </div>
            )}

            {resumeReport && (
              <div className="space-y-3 text-xs" data-testid="ai-resume-report">
                <div className="rounded-2xl border border-sky-500/30 bg-sky-500/[0.06] p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sky-800 dark:text-sky-200">
                      Extracted Resume Facts (From Your Document)
                    </span>
                    <Badge variant="outline">{resumeReport.status}</Badge>
                  </div>
                  <p className="text-foreground/90">{resumeReport.resumeSummary}</p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {[
                      ...resumeReport.extractedFacts.languages,
                      ...resumeReport.extractedFacts.frameworks,
                      ...resumeReport.extractedFacts.databases,
                      ...resumeReport.extractedFacts.cloudAndInfra,
                    ].map((s) => (
                      <Badge key={s} variant="secondary" className="text-[11px]">
                        {s}
                      </Badge>
                    ))}
                  </div>
                  {resumeReport.extractedFacts.projects.length > 0 && (
                    <p className="text-[11px] text-muted-foreground">
                      <strong className="text-foreground">Projects:</strong>{' '}
                      {resumeReport.extractedFacts.projects.join(' · ')}
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.06] p-4 space-y-1.5">
                  <p className="font-bold text-emerald-800 dark:text-emerald-200">Strengths</p>
                  {resumeReport.strengths.map((s, i) => (
                    <p key={i}>• {s}</p>
                  ))}
                </div>

                <div className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.07] p-4 space-y-1.5">
                  <p className="font-bold text-amber-800 dark:text-amber-200">
                    Missing Skills &amp; Improvement Suggestions
                  </p>
                  {resumeReport.missingSkills.map((s, i) => (
                    <p key={i}>• <strong>Skill Gap:</strong> {s}</p>
                  ))}
                  {resumeReport.improvementSuggestions.map((s, i) => (
                    <p key={`imp-${i}`}>• {s}</p>
                  ))}
                </div>

                <div className="rounded-2xl border border-border bg-muted/30 p-4 space-y-1.5">
                  <p className="font-bold text-foreground">Suggested Target Roles &amp; Prep</p>
                  <div className="flex flex-wrap gap-1.5 pb-1">
                    {resumeReport.suggestedTargetRoles.map((r) => (
                      <Badge key={r} variant="accent">{r}</Badge>
                    ))}
                  </div>
                  {resumeReport.interviewPrepRecommendations.map((r, i) => (
                    <p key={i} className="text-muted-foreground">• {r}</p>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="indigo"
                    disabled={loadingQuestions}
                    onClick={() => void handleGenerateResumeQuestions()}
                  >
                    {loadingQuestions ? 'Generating...' : 'Generate Resume Interview Questions'}
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link to="/mock-interview" onClick={() => setOpen(false)}>
                      Choose Interview Round →
                    </Link>
                  </Button>
                </div>

                {resumeQuestions && (
                  <div className="space-y-2 rounded-2xl border border-indigo-500/30 bg-indigo-500/[0.06] p-4">
                    <p className="font-bold text-indigo-800 dark:text-indigo-200">
                      Tailored Resume-Based Questions
                    </p>
                    {resumeQuestions.questions.map((q, i) => (
                      <div key={i} className="rounded-xl border border-border bg-card p-3 space-y-1">
                        <Badge variant="outline" className="text-[10px]">{q.category}</Badge>
                        <p className="font-semibold text-foreground">{q.question}</p>
                        <p className="text-[11px] text-muted-foreground">Follow-up: {q.followUp}</p>
                      </div>
                    ))}
                  </div>
                )}

                {resumeReport.disclaimer && (
                  <p className="text-[11px] text-muted-foreground">{resumeReport.disclaimer}</p>
                )}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: PERSONALIZED CAREER ROADMAP ==================== */}
        {activeTab === 'roadmap' && (
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/[0.06] p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-foreground">
                  Personalize From Your Profile {status?.hasUploadedResume ? '+ Resume' : ''}
                </p>
                <Badge variant="outline">{status?.profileType || 'Active Profile'}</Badge>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  value={roadmapTargetRole}
                  onChange={(e) => setRoadmapTargetRole(e.target.value)}
                  placeholder="Target Role (e.g., Java Backend Engineer)"
                  className="h-9 text-xs"
                />
                <Select value={roadmapLang} onValueChange={setRoadmapLang}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SUPPORTED_LANGS.map((l) => (
                      <SelectItem key={l} value={l}>
                        {l}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <Button
                size="default"
                variant="gradient"
                className="w-full"
                disabled={generatingRoadmap}
                onClick={() => void handleGenerateRoadmap()}
                data-testid="ai-generate-roadmap-btn"
              >
                {generatingRoadmap ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Generating Roadmap...
                  </>
                ) : roadmap ? (
                  <>
                    <RefreshCw className="h-4 w-4" /> Refresh Roadmap (Preserves Progress)
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" /> Generate Personalized Roadmap
                  </>
                )}
              </Button>
            </div>

            {roadmapLoading && (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" /> Loading roadmap...
              </div>
            )}

            {roadmap && (
              <div className="space-y-3 text-xs" data-testid="ai-personalized-roadmap">
                <div className="rounded-xl border border-border bg-muted/35 p-3.5 space-y-2">
                  <p className="leading-relaxed text-foreground">{roadmap.summary}</p>
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span>
                      {roadmap.completedStages}/{roadmap.totalStages} milestones completed
                    </span>
                    <span className="font-bold text-primary">{roadmap.progressPercent}%</span>
                  </div>
                  <Progress value={roadmap.progressPercent} className="h-2" />
                </div>

                {roadmap.stages.map((st, idx) => (
                  <div
                    key={st.id}
                    className={cn(
                      'rounded-xl border p-3.5 space-y-2 transition-colors',
                      st.completed
                        ? 'border-emerald-500/35 bg-emerald-500/[0.07]'
                        : 'border-border bg-card'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleRoadmapStage(st.id, !st.completed)}
                          className="mt-0.5 shrink-0"
                          aria-label={`Toggle stage ${st.title}`}
                        >
                          <CheckCircle2
                            className={cn(
                              'h-4 w-4',
                              st.completed ? 'text-emerald-500' : 'text-muted-foreground/50 hover:text-primary'
                            )}
                          />
                        </button>
                        <div className="min-w-0">
                          <p className="font-bold text-foreground">
                            {st.order}. {st.title}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {st.category} · {st.estimatedEffort}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => void handleMoveStage(idx, -1)}
                          className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"
                          aria-label="Move stage up"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === roadmap.stages.length - 1}
                          onClick={() => void handleMoveStage(idx, 1)}
                          className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"
                          aria-label="Move stage down"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="text-muted-foreground leading-relaxed">{st.objective}</p>
                    <div className="flex flex-wrap gap-1">
                      {st.topics.map((t) => (
                        <span
                          key={t}
                          className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-foreground"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      <strong className="text-foreground">Project:</strong> {st.recommendedProject}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <Link
                        to={st.actionHref}
                        onClick={() => setOpen(false)}
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                      >
                        Open Module <ArrowRight className="h-3 w-3" />
                      </Link>
                    </div>
                  </div>
                ))}

                {roadmap.disclaimer && (
                  <p className="text-[11px] text-muted-foreground">{roadmap.disclaimer}</p>
                )}
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
