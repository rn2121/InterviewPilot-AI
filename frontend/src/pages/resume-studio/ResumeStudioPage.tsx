import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eye,
  FileSearch,
  FileText,
  FolderOpen,
  GitCompare,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Target,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { ResumeA4Preview } from '@/features/resume-studio/ResumeA4Preview';
import {
  resumeStudioService,
  type ResumeDetailView,
  type ResumeStudioDashboardView,
  type ResumeSummaryCard,
  type ResumeVersionComparisonView,
} from '@/services/resumeStudioService';
import { useToast } from '@/store/toastStore';
import { cn } from '@/utils/cn';

function formatRelativeDate(iso: string | null): string {
  if (!iso) return 'Not yet';
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export default function ResumeStudioPage() {
  const navigate = useNavigate();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState<ResumeStudioDashboardView | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Quick modals & actions
  const [creatingBlank, setCreatingBlank] = useState(false);
  const [previewResume, setPreviewResume] = useState<ResumeDetailView | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const [renamingCard, setRenamingCard] = useState<ResumeSummaryCard | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [renameRole, setRenameRole] = useState('');
  const [savingRename, setSavingRename] = useState(false);

  const [compareOpen, setCompareOpen] = useState(false);
  const [compareLeftId, setCompareLeftId] = useState('');
  const [compareRightId, setCompareRightId] = useState('');
  const [compareLoading, setCompareLoading] = useState(false);
  const [comparison, setComparison] = useState<ResumeVersionComparisonView | null>(null);

  const [exportingId, setExportingId] = useState<string | null>(null);

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await resumeStudioService.getDashboard();
      setDashboard(data);
      if (data.recentResumes.length >= 2 && !compareLeftId) {
        setCompareLeftId(data.recentResumes[0].id);
        setCompareRightId(data.recentResumes[1].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Resume Studio.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleQuickCreate = async () => {
    setCreatingBlank(true);
    try {
      const expMode = dashboard?.experienceMode ?? 'FRESHER';
      const targetRole = dashboard?.targetJobRole ?? 'Software Engineer';
      const created = await resumeStudioService.createResume({
        title: `${targetRole} Resume`,
        targetRole,
        experienceMode: expMode,
        templateId: expMode === 'FRESHER' ? 'college-fresher' : 'classic-ats',
      });
      toast({
        tone: 'success',
        title: 'New resume created',
        description: `Opening ${created.title} in Resume Builder.`,
      });
      navigate(`/resume-studio/builder/${created.id}`);
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Could not create resume',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setCreatingBlank(false);
    }
  };

  const handlePreview = async (id: string) => {
    setLoadingPreview(true);
    try {
      const detail = await resumeStudioService.getResume(id);
      setPreviewResume(detail);
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Unable to load preview',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleDuplicate = async (card: ResumeSummaryCard) => {
    try {
      const dup = await resumeStudioService.duplicateResume(card.id, {
        title: `${card.title} (Copy)`,
      });
      toast({
        tone: 'success',
        title: 'Resume duplicated',
        description: `Created "${dup.title}" as an independent version.`,
      });
      await loadDashboard();
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Duplicate failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleSaveRename = async () => {
    if (!renamingCard || !renameTitle.trim()) return;
    setSavingRename(true);
    try {
      await resumeStudioService.updateResume(renamingCard.id, {
        title: renameTitle.trim(),
        targetRole: renameRole.trim() || renamingCard.targetRole,
      });
      toast({ tone: 'success', title: 'Resume updated', description: 'Title and target role saved.' });
      setRenamingCard(null);
      await loadDashboard();
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Rename failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSavingRename(false);
    }
  };

  const handleDelete = async (card: ResumeSummaryCard) => {
    const confirmed = window.confirm(
      `Delete "${card.title}" permanently? This removes its saved version, analyses, and any uploaded original file.`
    );
    if (!confirmed) return;
    try {
      await resumeStudioService.deleteResume(card.id);
      toast({ tone: 'success', title: 'Resume deleted', description: `"${card.title}" has been removed.` });
      await loadDashboard();
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleExport = async (card: ResumeSummaryCard, format: 'pdf' | 'docx') => {
    setExportingId(`${card.id}-${format}`);
    try {
      await (format === 'pdf'
        ? resumeStudioService.exportPdf(card.id, card.title)
        : resumeStudioService.exportDocx(card.id, card.title));
      toast({
        tone: 'success',
        title: `${format.toUpperCase()} downloaded`,
        description: `Verified text-selectable ${format.toUpperCase()} exported for "${card.title}".`,
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: `${format.toUpperCase()} export failed`,
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setExportingId(null);
    }
  };

  const handleRunComparison = async () => {
    if (!compareLeftId || !compareRightId || compareLeftId === compareRightId) {
      toast({
        tone: 'warning',
        title: 'Choose two different versions',
        description: 'Select two distinct saved resumes to compare.',
      });
      return;
    }
    setCompareLoading(true);
    try {
      const res = await resumeStudioService.compareResumes(compareLeftId, compareRightId);
      setComparison(res);
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Comparison failed',
        description: err instanceof Error ? err.message : 'Unable to compare versions.',
      });
    } finally {
      setCompareLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[420px] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !dashboard) {
    return (
      <Card className="studio-card p-8 text-center">
        <AlertCircle className="mx-auto h-10 w-10 text-destructive" />
        <h2 className="mt-3 text-lg font-bold text-foreground">Unable to load Resume Studio</h2>
        <p className="mt-1 text-sm text-muted-foreground">{error}</p>
        <Button className="mt-4" onClick={() => void loadDashboard()}>
          Retry
        </Button>
      </Card>
    );
  }

  const resumes = dashboard.recentResumes;

  return (
    <div className="space-y-6 pb-10">
      {/* =====================================================================
       * 1. WELCOME HERO SECTION
       * ===================================================================== */}
      <section className="relative overflow-hidden rounded-3xl border border-border/80 bg-gradient-to-br from-[#F3E8FF]/90 via-card to-card p-6 sm:p-8 dark:from-[#192442] dark:via-[#141D35] dark:to-[#0D1428]">
        <div className="grid items-center gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-background/80 px-3 py-1 text-xs font-semibold text-primary">
              <Sparkles className="h-3.5 w-3.5" />
              AI Resume Studio · {dashboard.experienceMode === 'EXPERIENCED' ? 'Experienced Track' : 'College Fresher Track'}
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
              Build a Resume That Opens Opportunities.
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Your next opportunity starts with a strong resume. Analyze your existing PDF or DOCX,
              discover explainable ATS improvements, match real job descriptions, and build
              recruiter-ready resumes with PDF &amp; DOCX export.
            </p>
            <div className="flex flex-wrap gap-2.5 pt-2">
              <Button asChild variant="gradient" size="lg">
                <Link to="/resume-studio/analyze">
                  <Upload className="h-4 w-4" />
                  Analyze Existing Resume
                </Link>
              </Button>
              <Button
                variant="outline"
                size="lg"
                onClick={handleQuickCreate}
                disabled={creatingBlank}
              >
                {creatingBlank ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4 text-primary" />}
                Build from Scratch
              </Button>
              <Button asChild variant="subtle" size="lg">
                <Link to="/resume-studio/jd-match">
                  <Target className="h-4 w-4" />
                  Match Job Description
                </Link>
              </Button>
            </div>
          </div>

          <div className="lg:col-span-4">
            <div className="rounded-2xl border border-border/80 bg-card/90 p-4 shadow-sm backdrop-blur">
              <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                <span>Latest ATS Compatibility</span>
                <Badge variant={dashboard.latestAtsScore != null && dashboard.latestAtsScore >= 75 ? 'success' : 'secondary'}>
                  {dashboard.latestAtsScore != null ? `${dashboard.latestAtsScore}/100` : 'Not Analyzed'}
                </Badge>
              </div>
              <Progress value={dashboard.latestAtsScore ?? 0} className="mt-2.5 h-2" />
              <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                <span>Target Role</span>
                <span className="font-semibold text-foreground">{dashboard.targetJobRole}</span>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
                <span>Pending Improvements</span>
                <span className="font-semibold text-foreground">{dashboard.totalPendingImprovements}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Honest AI Provider Status Banner */}
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs',
          dashboard.aiStatus.liveAiConfigured
            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-200'
            : 'border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200'
        )}
      >
        <div className="flex items-center gap-2.5">
          {dashboard.aiStatus.liveAiConfigured ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          )}
          <span>{dashboard.aiStatus.statusMessage}</span>
        </div>
        <Badge variant="outline" className="shrink-0">
          {dashboard.aiStatus.liveAiConfigured
            ? `${dashboard.aiStatus.activeProvider} · ${dashboard.aiStatus.activeModel}`
            : 'Deterministic ATS Mode'}
        </Badge>
      </div>

      {/* =====================================================================
       * 2. THREE PROMINENT PRIMARY ACTIONS + QUICK TEMPLATES
       * ===================================================================== */}
      <section className="grid gap-4 md:grid-cols-3">
        <Card className="studio-card group flex flex-col justify-between p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40">
          <div>
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F3E8FF] text-[#6D28D9] dark:bg-violet-500/15 dark:text-[#A78BFA]">
              <FileSearch className="h-5 w-5" />
            </span>
            <h2 className="mt-4 text-base font-bold text-foreground">Analyze Existing Resume</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Upload your PDF or DOCX, confirm parsed fields, and get an explainable ATS score with
              section-by-section improvements you can accept or edit.
            </p>
          </div>
          <Button asChild variant="outline" size="sm" className="mt-4 w-full justify-between">
            <Link to="/resume-studio/analyze">
              Upload &amp; Analyze
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </Card>

        <Card className="studio-card group flex flex-col justify-between p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40">
          <div>
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 dark:bg-cyan-500/15 dark:text-[#22D3EE]">
              <Layers className="h-5 w-5" />
            </span>
            <h2 className="mt-4 text-base font-bold text-foreground">Build a New Resume</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Choose from 8 genuinely distinct ATS-ready templates for Freshers, Backend, Full Stack,
              and Experienced engineers with live A4 preview.
            </p>
          </div>
          <Button asChild variant="outline" size="sm" className="mt-4 w-full justify-between">
            <Link to="/resume-studio/templates">
              Browse 8 Templates
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </Card>

        <Card className="studio-card group flex flex-col justify-between p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40">
          <div>
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-[#34D399]">
              <Target className="h-5 w-5" />
            </span>
            <h2 className="mt-4 text-base font-bold text-foreground">Job Description Match</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Paste any job posting to inspect exact skill overlap, keyword coverage, and experience
              gaps — without ever fabricating skills.
            </p>
          </div>
          <Button asChild variant="outline" size="sm" className="mt-4 w-full justify-between">
            <Link to="/resume-studio/jd-match">
              Match a Job Posting
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </Card>
      </section>

      {/* =====================================================================
       * 3. RESUME OVERVIEW STATS
       * ===================================================================== */}
      <section className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="studio-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Saved Resumes</p>
          <p className="mt-2 text-2xl font-extrabold text-foreground">{dashboard.totalSavedResumes}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">Role-tailored versions stored privately</p>
        </Card>
        <Card className="studio-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Latest ATS Score</p>
          <p className="mt-2 text-2xl font-extrabold text-foreground">
            {dashboard.latestAtsScore != null ? `${dashboard.latestAtsScore}/100` : '—'}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">Transparent 8-criterion rubric</p>
        </Card>
        <Card className="studio-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Last Modified</p>
          <p className="mt-2 truncate text-sm font-bold text-foreground">
            {dashboard.lastModifiedResumeTitle ?? 'No resumes yet'}
          </p>
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            {formatRelativeDate(dashboard.lastModifiedAt)}
          </p>
        </Card>
        <Card className="studio-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Open Suggestions</p>
          <p className="mt-2 text-2xl font-extrabold text-foreground">
            {dashboard.totalPendingImprovements}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">Section-level improvements pending</p>
        </Card>
      </section>

      {/* =====================================================================
       * 4. MY SAVED RESUMES (MULTI-VERSION MANAGEMENT)
       * ===================================================================== */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-foreground">My Saved Resumes</h2>
            <p className="text-xs text-muted-foreground">
              Maintain tailored versions for Backend, Full Stack, SWE, or Internship applications.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {resumes.length >= 2 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setComparison(null);
                  setCompareOpen(true);
                }}
              >
                <GitCompare className="h-3.5 w-3.5" />
                Compare Versions
              </Button>
            )}
            <Button variant="gradient" size="sm" onClick={handleQuickCreate} disabled={creatingBlank}>
              <Plus className="h-3.5 w-3.5" />
              New Version
            </Button>
          </div>
        </div>

        {resumes.length === 0 ? (
          <Card className="studio-card flex flex-col items-center justify-center p-10 text-center">
            <FolderOpen className="h-10 w-10 text-primary/70" />
            <h3 className="mt-3 text-base font-bold text-foreground">No saved resumes yet</h3>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              Upload your current PDF/DOCX to run a detailed ATS analysis, or pick one of our 8
              templates to build a polished resume step by step.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <Button asChild variant="gradient" size="sm">
                <Link to="/resume-studio/analyze">
                  <Upload className="h-3.5 w-3.5" />
                  Upload Resume
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link to="/resume-studio/templates">
                  <Layers className="h-3.5 w-3.5" />
                  Choose Template
                </Link>
              </Button>
            </div>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {resumes.map((r) => (
              <Card key={r.id} className="studio-card flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-bold text-foreground">{r.title}</h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {r.targetRole} · {r.templateName}
                      </p>
                    </div>
                    <Badge
                      variant={
                        r.latestAtsScore == null
                          ? 'secondary'
                          : r.latestAtsScore >= 75
                            ? 'success'
                            : 'warning'
                      }
                      className="shrink-0"
                    >
                      {r.latestAtsScore != null ? `ATS ${r.latestAtsScore}` : 'Unscored'}
                    </Badge>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Badge variant="outline" className="text-[10px]">
                      {r.experienceMode === 'EXPERIENCED' ? 'Experienced' : 'Fresher'}
                    </Badge>
                    <Badge variant="outline" className="text-[10px]">
                      {r.sourceType === 'UPLOADED' ? 'Uploaded' : r.sourceType === 'DUPLICATED' ? 'Duplicated' : 'Builder'}
                    </Badge>
                    {r.pendingSuggestionsCount > 0 && (
                      <Badge variant="warning" className="text-[10px]">
                        {r.pendingSuggestionsCount} suggestion{r.pendingSuggestionsCount > 1 ? 's' : ''}
                      </Badge>
                    )}
                  </div>

                  <p className="mt-3 text-[11px] text-muted-foreground">
                    Updated {formatRelativeDate(r.updatedAt)}
                    {r.originalFileName ? ` · Source: ${r.originalFileName}` : ''}
                  </p>
                </div>

                <div className="mt-4 space-y-2 border-t border-border/70 pt-3.5">
                  <div className="flex gap-2">
                    <Button asChild size="sm" variant="gradient" className="flex-1">
                      <Link to={`/resume-studio/builder/${r.id}`}>
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </Link>
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handlePreview(r.id)}
                      disabled={loadingPreview}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Preview
                    </Button>
                    <Button asChild size="sm" variant="subtle">
                      <Link to={`/resume-studio/analyze?resumeId=${r.id}`}>
                        <FileSearch className="h-3.5 w-3.5" />
                        Audit
                      </Link>
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => void handleExport(r, 'pdf')}
                        disabled={exportingId === `${r.id}-pdf`}
                      >
                        <Download className="h-3 w-3" />
                        PDF
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => void handleExport(r, 'docx')}
                        disabled={exportingId === `${r.id}-docx`}
                      >
                        <FileText className="h-3 w-3" />
                        DOCX
                      </Button>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        title="Rename version"
                        onClick={() => {
                          setRenamingCard(r);
                          setRenameTitle(r.title);
                          setRenameRole(r.targetRole);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        title="Duplicate version"
                        onClick={() => void handleDuplicate(r)}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        title="Delete version"
                        className="text-destructive hover:text-destructive"
                        onClick={() => void handleDelete(r)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* =====================================================================
       * 5. PERSONALIZED RECOMMENDATIONS (EVIDENCE-BASED)
       * ===================================================================== */}
      {dashboard.recommendations.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-base font-bold text-foreground">Recommended Next Steps</h2>
            <p className="text-xs text-muted-foreground">
              Actionable improvements grounded directly in your saved resumes.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {dashboard.recommendations.map((rec) => (
              <Card key={rec.id} className="studio-card flex flex-col justify-between p-4">
                <div>
                  <Badge
                    variant={
                      rec.severity === 'HIGH'
                        ? 'warning'
                        : rec.severity === 'MEDIUM'
                          ? 'secondary'
                          : 'outline'
                    }
                    className="text-[10px]"
                  >
                    {rec.severity}
                  </Badge>
                  <h3 className="mt-2.5 text-sm font-bold text-foreground">{rec.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{rec.description}</p>
                </div>
                <Button asChild variant="outline" size="sm" className="mt-3.5 w-full justify-between">
                  <Link to={rec.actionRoute}>
                    {rec.actionLabel}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Rename Modal */}
      {renamingCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <Card className="w-full max-w-md p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-foreground">Rename Resume Version</h3>
              <Button size="icon-sm" variant="ghost" onClick={() => setRenamingCard(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="text-xs font-semibold text-foreground">Resume Title</label>
                <Input
                  value={renameTitle}
                  onChange={(e) => setRenameTitle(e.target.value)}
                  className="mt-1"
                  placeholder="e.g. Java Backend Developer Resume"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-foreground">Target Job Role</label>
                <Input
                  value={renameRole}
                  onChange={(e) => setRenameRole(e.target.value)}
                  className="mt-1"
                  placeholder="e.g. Java Backend Developer"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setRenamingCard(null)}>
                Cancel
              </Button>
              <Button variant="gradient" size="sm" onClick={() => void handleSaveRename()} disabled={savingRename}>
                {savingRename && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Changes
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Live Preview Modal */}
      {previewResume && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <div>
                <h3 className="text-sm font-bold text-foreground">{previewResume.title}</h3>
                <p className="text-xs text-muted-foreground">{previewResume.targetRole}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button asChild size="sm" variant="gradient">
                  <Link to={`/resume-studio/builder/${previewResume.id}`}>Open in Builder</Link>
                </Button>
                <Button size="icon-sm" variant="ghost" onClick={() => setPreviewResume(null)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto bg-muted/40 p-6">
              <ResumeA4Preview
                data={previewResume.structuredData}
                styleConfig={previewResume.styleConfig}
                sectionOrder={previewResume.sectionOrder}
                templateId={previewResume.templateId}
              />
            </div>
          </div>
        </div>
      )}

      {/* Compare Versions Modal */}
      {compareOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm">
          <Card className="max-h-[90vh] w-full max-w-3xl overflow-y-auto p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-foreground">Compare Two Resume Versions</h3>
              <Button size="icon-sm" variant="ghost" onClick={() => setCompareOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-foreground">Version A (Baseline)</label>
                <select
                  value={compareLeftId}
                  onChange={(e) => setCompareLeftId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground"
                >
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title} ({r.targetRole})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-foreground">Version B (Compare Against)</label>
                <select
                  value={compareRightId}
                  onChange={(e) => setCompareRightId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground"
                >
                  {resumes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title} ({r.targetRole})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mt-4">
              <Button variant="gradient" size="sm" onClick={() => void handleRunComparison()} disabled={compareLoading}>
                {compareLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <GitCompare className="h-3.5 w-3.5" />}
                Compare Selected Versions
              </Button>
            </div>

            {comparison && (
              <div className="mt-5 space-y-4 border-t border-border pt-4 text-xs">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-border p-3">
                    <p className="font-bold text-foreground">{comparison.left.title}</p>
                    <p className="text-muted-foreground">
                      ATS: {comparison.left.latestAtsScore ?? 'Unscored'} · Exp: {comparison.leftExperienceCount} · Projects: {comparison.leftProjectCount}
                    </p>
                  </div>
                  <div className="rounded-xl border border-border p-3">
                    <p className="font-bold text-foreground">{comparison.right.title}</p>
                    <p className="text-muted-foreground">
                      ATS: {comparison.right.latestAtsScore ?? 'Unscored'} · Exp: {comparison.rightExperienceCount} · Projects: {comparison.rightProjectCount}
                    </p>
                  </div>
                </div>

                <div>
                  <h4 className="font-bold text-foreground">Key Differences</h4>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5 text-muted-foreground">
                    {comparison.keyDifferences.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-border p-3">
                    <p className="font-semibold text-foreground">Shared Skills ({comparison.sharedSkills.length})</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {comparison.sharedSkills.map((s) => (
                        <Badge key={s} variant="secondary" className="text-[10px]">
                          {s}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border p-3">
                    <p className="font-semibold text-foreground">Only in A ({comparison.onlyInLeftSkills.length})</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {comparison.onlyInLeftSkills.map((s) => (
                        <Badge key={s} variant="outline" className="text-[10px]">
                          {s}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border p-3">
                    <p className="font-semibold text-foreground">Only in B ({comparison.onlyInRightSkills.length})</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {comparison.onlyInRightSkills.map((s) => (
                        <Badge key={s} variant="outline" className="text-[10px]">
                          {s}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
