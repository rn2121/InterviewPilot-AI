import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Edit3,
  FileSearch,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  resumeStudioService,
  type ResumeAnalysisView,
  type ResumeDetailView,
  type ResumeSummaryCard,
  type SectionSuggestionView,
} from '@/services/resumeStudioService';
import { useToast } from '@/store/toastStore';
import { cn } from '@/utils/cn';

const TARGET_ROLES = [
  'Software Engineer',
  'Java Backend Developer',
  'Full Stack Developer',
  'Frontend Developer',
  'Data Engineer',
  'DevOps Engineer',
];

export default function ResumeAnalyzePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const resumeIdParam = searchParams.get('resumeId');
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [savedResumes, setSavedResumes] = useState<ResumeSummaryCard[]>([]);
  const [activeResume, setActiveResume] = useState<ResumeDetailView | null>(null);
  const [analysis, setAnalysis] = useState<ResumeAnalysisView | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadRole, setUploadRole] = useState('Software Engineer');
  const [dragging, setDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [savingConfirm, setSavingConfirm] = useState(false);

  // Parsed confirmation quick-edit state
  const [confirmName, setConfirmName] = useState('');
  const [confirmEmail, setConfirmEmail] = useState('');
  const [confirmPhone, setConfirmPhone] = useState('');
  const [confirmRole, setConfirmRole] = useState('Software Engineer');
  const [confirmSummary, setConfirmSummary] = useState('');
  const [confirmSkillsCsv, setConfirmSkillsCsv] = useState('');

  // Suggestion editing
  const [editingSugId, setEditingSugId] = useState<string | null>(null);
  const [editingSugText, setEditingSugText] = useState('');
  const [updatingSugId, setUpdatingSugId] = useState<string | null>(null);

  const hydrateConfirmFields = (res: ResumeDetailView) => {
    setConfirmName(res.structuredData.personalInfo.fullName ?? '');
    setConfirmEmail(res.structuredData.personalInfo.email ?? '');
    setConfirmPhone(res.structuredData.personalInfo.phone ?? '');
    setConfirmRole(res.targetRole ?? 'Software Engineer');
    setConfirmSummary(res.structuredData.professionalSummary ?? '');
    const allSkills = res.structuredData.technicalSkills.flatMap((g) => g.skills);
    setConfirmSkillsCsv(Array.from(new Set(allSkills)).join(', '));
  };

  useEffect(() => {
    void resumeStudioService.listResumes().then(setSavedResumes).catch(() => {});
  }, []);

  useEffect(() => {
    if (!resumeIdParam) return;
    void resumeStudioService
      .getResume(resumeIdParam)
      .then((detail) => {
        setActiveResume(detail);
        setAnalysis(detail.latestAnalysis);
        hydrateConfirmFields(detail);
      })
      .catch(() => {});
  }, [resumeIdParam]);

  const handleFileSelected = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.pdf') && !lower.endsWith('.docx')) {
      toast({
        tone: 'error',
        title: 'Unsupported file type',
        description: 'Please upload a PDF or DOCX resume file.',
      });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({
        tone: 'error',
        title: 'File exceeds 5 MB limit',
        description: 'Compress or export a smaller PDF/DOCX file (max 5 MB).',
      });
      return;
    }

    setUploading(true);
    try {
      const resp = await resumeStudioService.uploadResume(file, uploadRole);
      setActiveResume(resp.resume);
      setAnalysis(null);
      hydrateConfirmFields(resp.resume);
      setSearchParams({ resumeId: resp.resume.id });
      const list = await resumeStudioService.listResumes();
      setSavedResumes(list);
      toast({
        tone: 'success',
        title: 'Resume uploaded & parsed',
        description: `Extracted ${resp.extractedCharCount} characters. Please confirm parsed fields below.`,
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Upload & parsing failed',
        description: err instanceof Error ? err.message : 'Unable to parse uploaded file.',
      });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmAndAnalyze = async () => {
    if (!activeResume) return;
    setSavingConfirm(true);
    try {
      const skillsList = confirmSkillsCsv
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const updatedSkills =
        skillsList.length > 0
          ? activeResume.structuredData.technicalSkills.length > 1
            ? activeResume.structuredData.technicalSkills
            : [{ id: 'sk-main', category: 'Technical Skills', skills: skillsList }]
          : activeResume.structuredData.technicalSkills;

      const updated = await resumeStudioService.updateResume(activeResume.id, {
        targetRole: confirmRole.trim() || activeResume.targetRole,
        parsedConfirmed: true,
        structuredData: {
          ...activeResume.structuredData,
          personalInfo: {
            ...activeResume.structuredData.personalInfo,
            fullName: confirmName.trim(),
            email: confirmEmail.trim(),
            phone: confirmPhone.trim(),
          },
          professionalSummary: confirmSummary.trim(),
          technicalSkills: updatedSkills,
        },
      });
      setActiveResume(updated);

      setAnalyzing(true);
      const report = await resumeStudioService.analyzeResume(updated.id);
      setAnalysis(report);
      toast({
        tone: 'success',
        title: 'ATS & Quality Analysis Complete',
        description: `Calculated explainable ATS score: ${report.atsScore}/100.`,
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Analysis failed',
        description: err instanceof Error ? err.message : 'Unable to analyze resume.',
      });
    } finally {
      setSavingConfirm(false);
      setAnalyzing(false);
    }
  };

  const handleRunAnalysisOnly = async () => {
    if (!activeResume) return;
    setAnalyzing(true);
    try {
      const report = await resumeStudioService.analyzeResume(activeResume.id);
      setAnalysis(report);
      toast({
        tone: 'success',
        title: 'Fresh analysis complete',
        description: `Updated ATS score: ${report.atsScore}/100.`,
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Analysis failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSuggestionAction = async (
    sug: SectionSuggestionView,
    action: 'ACCEPT' | 'REJECT' | 'EDIT',
    editedContent?: string
  ) => {
    if (!activeResume) return;
    setUpdatingSugId(sug.id);
    try {
      const updated = await resumeStudioService.updateSuggestion(activeResume.id, sug.id, {
        action,
        editedContent,
      });
      setAnalysis((prev) =>
        prev
          ? {
              ...prev,
              suggestions: prev.suggestions.map((s) => (s.id === sug.id ? updated : s)),
            }
          : prev
      );
      setEditingSugId(null);
      toast({
        tone: 'success',
        title:
          action === 'ACCEPT'
            ? 'Suggestion accepted'
            : action === 'EDIT'
              ? 'Custom edit applied'
              : 'Suggestion dismissed',
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setUpdatingSugId(null);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Button asChild variant="ghost" size="sm" className="-ml-2 mb-1 text-xs text-muted-foreground">
            <Link to="/resume-studio">
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Resume Studio
            </Link>
          </Button>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
            Resume Upload &amp; ATS Analysis
          </h1>
          <p className="text-xs text-muted-foreground">
            Upload a PDF or DOCX, confirm parsed fields accurately, and receive an explainable ATS &amp; quality audit.
          </p>
        </div>

        {savedResumes.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Or audit saved version:</span>
            <select
              value={activeResume?.id ?? ''}
              onChange={(e) => {
                if (e.target.value) setSearchParams({ resumeId: e.target.value });
              }}
              className="rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground"
            >
              <option value="">Select saved resume...</option>
              {savedResumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} ({r.targetRole})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* =====================================================================
       * STEP 1: DRAG & DROP PDF/DOCX UPLOADER
       * ===================================================================== */}
      <Card
        className={cn(
          'studio-card border-2 border-dashed p-6 transition-colors',
          dragging ? 'border-primary bg-primary/5' : 'border-border'
        )}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void handleFileSelected(f);
        }}
      >
        <div className="flex flex-col items-center justify-between gap-4 md:flex-row">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#F3E8FF] text-[#6D28D9] dark:bg-violet-500/15 dark:text-[#A78BFA]">
              {uploading ? <Loader2 className="h-6 w-6 animate-spin" /> : <Upload className="h-6 w-6" />}
            </div>
            <div>
              <h2 className="text-sm font-bold text-foreground">
                Drop your PDF or DOCX resume here, or browse your device
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Max 5 MB · Stored privately (never public) · Original file preserved separately · Text-based PDFs &amp; Word DOCX supported.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={uploadRole}
              onChange={(e) => setUploadRole(e.target.value)}
              className="rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground"
            >
              {TARGET_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFileSelected(f);
              }}
            />
            <Button
              variant="gradient"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? 'Parsing...' : 'Browse File'}
            </Button>
          </div>
        </div>
      </Card>

      {/* =====================================================================
       * STEP 2: CONFIRM PARSED INFORMATION BEFORE ANALYSIS
       * ===================================================================== */}
      {activeResume && (
        <Card className="studio-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-foreground">
                  Confirm Extracted Details — {activeResume.title}
                </h2>
                <Badge variant={activeResume.parsedConfirmed ? 'success' : 'warning'}>
                  {activeResume.parsedConfirmed ? 'Confirmed' : 'Review Required'}
                </Badge>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                We never invent missing resume information. Verify or correct extracted fields below before running ATS analysis.
              </p>
            </div>
            <div className="flex gap-2">
              <Button asChild variant="outline" size="sm">
                <Link to={`/resume-studio/builder/${activeResume.id}`}>
                  <Edit3 className="h-3.5 w-3.5" />
                  Open Full Editor
                </Link>
              </Button>
              <Button
                variant="gradient"
                size="sm"
                onClick={() => void handleConfirmAndAnalyze()}
                disabled={savingConfirm || analyzing}
              >
                {savingConfirm || analyzing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileSearch className="h-3.5 w-3.5" />
                )}
                Confirm &amp; Run ATS Analysis
              </Button>
            </div>
          </div>

          {activeResume.parsingWarnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/75 p-3.5 text-xs text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" />
                Parser Notes ({activeResume.parsingWarnings.length})
              </p>
              <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                {activeResume.parsingWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="text-xs font-semibold text-foreground">Full Name</label>
              <Input
                value={confirmName}
                onChange={(e) => setConfirmName(e.target.value)}
                className="mt-1"
                placeholder="Not detected — enter full name"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-foreground">Email</label>
              <Input
                value={confirmEmail}
                onChange={(e) => setConfirmEmail(e.target.value)}
                className="mt-1"
                placeholder="email@example.com"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-foreground">Phone</label>
              <Input
                value={confirmPhone}
                onChange={(e) => setConfirmPhone(e.target.value)}
                className="mt-1"
                placeholder="+91 ..."
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-foreground">Target Role</label>
              <Input
                value={confirmRole}
                onChange={(e) => setConfirmRole(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-foreground">Professional Summary</label>
              <Textarea
                rows={3}
                value={confirmSummary}
                onChange={(e) => setConfirmSummary(e.target.value)}
                className="mt-1 text-xs"
                placeholder="Concise 2–3 line factual summary (leave blank if none yet)"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-foreground">
                Verified Technical Skills (comma-separated)
              </label>
              <Textarea
                rows={3}
                value={confirmSkillsCsv}
                onChange={(e) => setConfirmSkillsCsv(e.target.value)}
                className="mt-1 text-xs"
                placeholder="Java, Spring Boot, PostgreSQL, React..."
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span>Experience entries: <strong className="text-foreground">{activeResume.structuredData.workExperience.length}</strong></span>
            <span>Education entries: <strong className="text-foreground">{activeResume.structuredData.education.length}</strong></span>
            <span>Projects: <strong className="text-foreground">{activeResume.structuredData.projects.length}</strong></span>
            <span>Certifications: <strong className="text-foreground">{activeResume.structuredData.certifications.length}</strong></span>
          </div>
        </Card>
      )}

      {/* =====================================================================
       * STEP 3: EXPLAINABLE ATS & QUALITY ANALYSIS REPORT
       * ===================================================================== */}
      {analysis && (
        <div className="space-y-5">
          {/* Provider Notice if Deterministic Mode */}
          {analysis.providerNotice && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/75 p-4 text-xs text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{analysis.providerNotice}</p>
            </div>
          )}

          {/* Top Score Summary Card */}
          <Card className="studio-card p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-5">
                <div className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-2xl border-2 border-primary/30 bg-[#F3E8FF]/60 dark:bg-violet-500/15">
                  <span className="text-3xl font-black text-primary">{analysis.atsScore}</span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    out of 100
                  </span>
                </div>
                <div className="max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-extrabold text-foreground">
                      Explainable ATS Compatibility Report
                    </h2>
                    <Badge variant={analysis.liveAiUsed ? 'success' : 'secondary'}>
                      {analysis.liveAiUsed
                        ? `AI Enhanced (${analysis.aiProvider})`
                        : 'Deterministic Structural Rubric'}
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {analysis.executiveSummary}
                  </p>
                </div>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleRunAnalysisOnly()}
                disabled={analyzing}
              >
                <RefreshCw className={cn('h-3.5 w-3.5', analyzing && 'animate-spin')} />
                Re-run Audit
              </Button>
            </div>

            {/* Methodology & Disclaimer */}
            <div className="mt-5 rounded-xl border border-border/80 bg-muted/40 p-3.5 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">Scoring Methodology &amp; ATS Notice: </span>
              {analysis.methodologyNote}
            </div>

            {/* 8-Criterion Transparent Breakdown */}
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {analysis.atsBreakdown.map((c) => {
                const pct = Math.round((c.score / Math.max(1, c.maxScore)) * 100);
                return (
                  <div key={c.key} className="rounded-xl border border-border/80 bg-background/60 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-foreground">{c.label}</span>
                      <span className="text-xs font-extrabold text-primary">
                        {c.score}/{c.maxScore}
                      </span>
                    </div>
                    <Progress value={pct} className="mt-2 h-1.5" />
                    <p className="mt-2 text-[11px] leading-snug text-muted-foreground">{c.explanation}</p>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Section-Wise Scores */}
          <Card className="studio-card p-6">
            <h3 className="text-sm font-bold text-foreground">Section-Wise Scores</h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {analysis.sectionScores.map((sec) => (
                <div key={sec.sectionKey} className="rounded-xl border border-border/80 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">{sec.sectionLabel}</span>
                    <Badge
                      variant={
                        sec.status === 'STRONG'
                          ? 'success'
                          : sec.status === 'GOOD'
                            ? 'secondary'
                            : 'warning'
                      }
                    >
                      {sec.score}%
                    </Badge>
                  </div>
                  <Progress value={sec.score} className="mt-2 h-1.5" />
                  <p className="mt-1.5 text-[11px] text-muted-foreground">{sec.summary}</p>
                </div>
              ))}
            </div>
          </Card>

          {/* Strengths, Critical Issues & Improvement Opportunities */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="studio-card p-5">
              <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                Strengths ({analysis.strengths.length})
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-muted-foreground">
                {analysis.strengths.map((s, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="studio-card p-5">
              <h3 className="flex items-center gap-2 text-sm font-bold text-rose-700 dark:text-rose-400">
                <AlertCircle className="h-4 w-4" />
                Critical Issues ({analysis.criticalIssues.length})
              </h3>
              {analysis.criticalIssues.length === 0 ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  No critical structural blockers detected!
                </p>
              ) : (
                <ul className="mt-3 space-y-2 text-xs text-muted-foreground">
                  {analysis.criticalIssues.map((c, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                      <span>{c}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="studio-card p-5">
              <h3 className="flex items-center gap-2 text-sm font-bold text-primary">
                <Sparkles className="h-4 w-4" />
                Improvement Opportunities ({analysis.improvementOpportunities.length})
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-muted-foreground">
                {analysis.improvementOpportunities.map((imp, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    <span>{imp}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          {/* Keyword Analysis (Strict Verified vs Verify-Before-Adding Separation) */}
          <Card className="studio-card p-6 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-foreground">Keyword &amp; Language Analysis</h3>
              <p className="text-xs text-muted-foreground">
                Existing skills detected on your resume are strictly separated from role keywords you should verify before adding.
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4 dark:border-emerald-500/20 dark:bg-emerald-500/5">
                <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  Existing Relevant Keywords ({analysis.keywordAnalysis.existingKeywords.length})
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {analysis.keywordAnalysis.existingKeywords.length > 0 ? (
                    analysis.keywordAnalysis.existingKeywords.map((k) => (
                      <Badge key={k} variant="success" className="text-[11px]">
                        {k}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">None matched target role yet.</span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-4 dark:border-amber-500/20 dark:bg-amber-500/5">
                <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
                  Missing Role Keywords — Verify If You Have These ({analysis.keywordAnalysis.missingKeywordsToVerify.length})
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Only add skills you actually know and can demonstrate in interviews. Never fabricate skills.
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {analysis.keywordAnalysis.missingKeywordsToVerify.map((k) => (
                    <Badge key={k} variant="outline" className="text-[11px]">
                      {k}
                    </Badge>
                  ))}
                </div>
              </div>
            </div>

            {(analysis.keywordAnalysis.strongActionVerbsUsed.length > 0 ||
              analysis.keywordAnalysis.weakPhrasesDetected.length > 0 ||
              analysis.formattingIssues.length > 0) && (
              <div className="grid gap-4 md:grid-cols-2 text-xs">
                <div>
                  <p className="font-semibold text-foreground">Strong Action Verbs Detected</p>
                  <p className="mt-1 text-muted-foreground">
                    {analysis.keywordAnalysis.strongActionVerbsUsed.length > 0
                      ? analysis.keywordAnalysis.strongActionVerbsUsed.join(', ')
                      : 'Start bullets with verbs like Designed, Built, Optimized, Implemented.'}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-foreground">Formatting &amp; Readability Notes</p>
                  <p className="mt-1 text-muted-foreground">
                    {analysis.formattingIssues.length > 0
                      ? analysis.formattingIssues.join(' • ')
                      : 'No formatting blockers detected.'}
                  </p>
                </div>
              </div>
            )}
          </Card>

          {/* Interactive Section-Level Suggestions (Accept / Reject / Manual Edit) */}
          <Card className="studio-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Section-Level Improvement Suggestions ({analysis.suggestions.length})
                </h3>
                <p className="text-xs text-muted-foreground">
                  Accept, reject, or manually customize each recommendation. Your decisions are saved.
                </p>
              </div>
            </div>

            {analysis.suggestions.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No section-level issues flagged in this analysis run.
              </p>
            ) : (
              <div className="space-y-3">
                {analysis.suggestions.map((sug) => {
                  const isEditing = editingSugId === sug.id;
                  const busy = updatingSugId === sug.id;
                  return (
                    <div key={sug.id} className="rounded-2xl border border-border p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-foreground">{sug.sectionLabel}</span>
                          <Badge
                            variant={
                              sug.priority === 'HIGH'
                                ? 'destructive'
                                : sug.priority === 'MEDIUM'
                                  ? 'warning'
                                  : 'secondary'
                            }
                            className="text-[10px]"
                          >
                            {sug.priority} PRIORITY
                          </Badge>
                        </div>
                        <Badge
                          variant={
                            sug.status === 'ACCEPTED' || sug.status === 'EDITED'
                              ? 'success'
                              : sug.status === 'REJECTED'
                                ? 'outline'
                                : 'secondary'
                          }
                        >
                          {sug.status}
                        </Badge>
                      </div>

                      {sug.detectedIssues.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {sug.detectedIssues.map((iss, idx) => (
                            <span
                              key={idx}
                              className="rounded-lg bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
                            >
                              {iss}
                            </span>
                          ))}
                        </div>
                      )}

                      <p className="text-xs text-muted-foreground">{sug.explanation}</p>
                      <p className="text-xs font-medium text-foreground">
                        Recommendation: {sug.suggestedImprovement}
                      </p>

                      {sug.suggestedReplacement && !isEditing && (
                        <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs">
                          <span className="font-semibold text-primary">Suggested Draft: </span>
                          <span className="text-foreground">{sug.appliedContent ?? sug.suggestedReplacement}</span>
                        </div>
                      )}

                      {isEditing && (
                        <div className="space-y-2">
                          <Textarea
                            rows={3}
                            value={editingSugText}
                            onChange={(e) => setEditingSugText(e.target.value)}
                            className="text-xs"
                          />
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant="gradient"
                              disabled={busy || !editingSugText.trim()}
                              onClick={() => void handleSuggestionAction(sug, 'EDIT', editingSugText)}
                            >
                              Save Custom Edit
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setEditingSugId(null)}>
                              Cancel
                            </Button>
                          </div>
                        </div>
                      )}

                      {!isEditing && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void handleSuggestionAction(sug, 'ACCEPT')}
                          >
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            Accept
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => {
                              setEditingSugId(sug.id);
                              setEditingSugText(
                                sug.appliedContent ?? sug.suggestedReplacement ?? sug.currentContent ?? ''
                              );
                            }}
                          >
                            <Edit3 className="h-3.5 w-3.5 text-primary" />
                            Edit Manually
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => void handleSuggestionAction(sug, 'REJECT')}
                          >
                            <X className="h-3.5 w-3.5 text-muted-foreground" />
                            Dismiss
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Privacy Guarantee Footer */}
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>
              Your resume and analysis history are isolated strictly to your account and never exposed via public URLs.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
