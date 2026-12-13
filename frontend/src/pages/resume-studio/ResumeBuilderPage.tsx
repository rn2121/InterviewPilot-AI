import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Award,
  BookOpen,
  Briefcase,
  Check,
  Code2,
  Download,
  Eye,
  FileSearch,
  FileText,
  FolderGit2,
  GraduationCap,
  Info,
  Layers,
  Loader2,
  Palette,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Trophy,
  User,
  Wand2,
  X,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { ResumeA4Preview } from '@/features/resume-studio/ResumeA4Preview';
import {
  DEFAULT_STYLE_CONFIG,
  EMPTY_RESUME_DATA,
  resumeStudioService,
  type AiRewriteRequest,
  type AiRewriteResponse,
  type ResumeDetailView,
  type ResumeStructuredData,
  type ResumeStyleConfig,
  type ResumeTemplateView,
} from '@/services/resumeStudioService';
import { useToast } from '@/store/toastStore';
import { cn } from '@/utils/cn';

type EditorTab =
  | 'personalInfo'
  | 'summary'
  | 'workExperience'
  | 'education'
  | 'technicalSkills'
  | 'projects'
  | 'certifications'
  | 'achievements'
  | 'publications'
  | 'additionalInfo'
  | 'styling';

const SECTION_META: Record<
  string,
  { label: string; icon: typeof User; reorderable: boolean }
> = {
  personalInfo: { label: 'Personal Information', icon: User, reorderable: false },
  summary: { label: 'Professional Summary', icon: FileText, reorderable: true },
  workExperience: { label: 'Work Experience', icon: Briefcase, reorderable: true },
  education: { label: 'Education', icon: GraduationCap, reorderable: true },
  technicalSkills: { label: 'Technical Skills', icon: Code2, reorderable: true },
  projects: { label: 'Projects', icon: FolderGit2, reorderable: true },
  certifications: { label: 'Certifications', icon: Award, reorderable: true },
  achievements: { label: 'Achievements', icon: Trophy, reorderable: true },
  publications: { label: 'Publications', icon: BookOpen, reorderable: true },
  additionalInfo: { label: 'Additional Information', icon: Layers, reorderable: true },
  styling: { label: 'Template & Design', icon: Palette, reorderable: false },
};

const AI_ACTIONS: Array<{ key: AiRewriteRequest['action']; label: string }> = [
  { key: 'IMPROVE_WRITING', label: 'Improve Writing' },
  { key: 'REWRITE_PROFESSIONALLY', label: 'Rewrite Professionally' },
  { key: 'MAKE_CONCISE', label: 'Make Concise' },
  { key: 'IMPROVE_ACTION_VERBS', label: 'Action Verbs' },
  { key: 'IMPROVE_TECHNICAL', label: 'Technical Depth' },
  { key: 'HIGHLIGHT_ACHIEVEMENTS', label: 'Highlight Impact' },
  { key: 'IMPROVE_KEYWORDS', label: 'Keyword Relevance' },
];

const ACCENT_PRESETS = ['#6D28D9', '#1E293B', '#0F766E', '#1D4ED8', '#0EA5E9', '#312E81', '#B45309'];

const FRESHER_ORDER = [
  'summary',
  'education',
  'technicalSkills',
  'projects',
  'workExperience',
  'achievements',
  'certifications',
  'publications',
  'additionalInfo',
];

const EXPERIENCED_ORDER = [
  'summary',
  'workExperience',
  'technicalSkills',
  'projects',
  'achievements',
  'education',
  'certifications',
  'publications',
  'additionalInfo',
];

function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export default function ResumeBuilderPage() {
  const { resumeId } = useParams<{ resumeId: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resume, setResume] = useState<ResumeDetailView | null>(null);
  const [templates, setTemplates] = useState<ResumeTemplateView[]>([]);

  // Live editable state
  const [title, setTitle] = useState('');
  const [targetRole, setTargetRole] = useState('Software Engineer');
  const [experienceMode, setExperienceMode] = useState<'FRESHER' | 'EXPERIENCED'>('FRESHER');
  const [templateId, setTemplateId] = useState('classic-ats');
  const [data, setData] = useState<ResumeStructuredData>(EMPTY_RESUME_DATA);
  const [styleConfig, setStyleConfig] = useState<ResumeStyleConfig>(DEFAULT_STYLE_CONFIG);
  const [sectionOrder, setSectionOrder] = useState<string[]>(FRESHER_ORDER);

  const [activeTab, setActiveTab] = useState<EditorTab>('personalInfo');
  const [mobilePane, setMobilePane] = useState<'sections' | 'editor' | 'preview'>('editor');
  const [previewZoom, setPreviewZoom] = useState(0.78);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [exporting, setExporting] = useState<'pdf' | 'docx' | null>(null);

  // AI Writing Assistant modal state
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResult, setAiResult] = useState<AiRewriteResponse | null>(null);
  const [aiApplyCallback, setAiApplyCallback] = useState<((approved: string) => void) | null>(null);

  useEffect(() => {
    if (!resumeId) return;
    setLoading(true);
    setError(null);
    Promise.all([
      resumeStudioService.getResume(resumeId),
      resumeStudioService.listTemplates(),
    ])
      .then(([detail, tpls]) => {
        setResume(detail);
        setTemplates(tpls);
        setTitle(detail.title);
        setTargetRole(detail.targetRole);
        setExperienceMode(detail.experienceMode === 'EXPERIENCED' ? 'EXPERIENCED' : 'FRESHER');
        setTemplateId(detail.templateId);
        setData(detail.structuredData ?? EMPTY_RESUME_DATA);
        setStyleConfig(detail.styleConfig ?? DEFAULT_STYLE_CONFIG);
        setSectionOrder(detail.sectionOrder?.length ? detail.sectionOrder : FRESHER_ORDER);
        setDirty(false);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load resume.');
      })
      .finally(() => setLoading(false));
  }, [resumeId]);

  const mutateData = (updater: (prev: ResumeStructuredData) => ResumeStructuredData) => {
    setData((prev) => updater(prev));
    setDirty(true);
  };

  const mutateStyle = (patch: Partial<ResumeStyleConfig>) => {
    setStyleConfig((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  };

  const handleSave = async (): Promise<boolean> => {
    if (!resumeId) return false;
    setSaving(true);
    try {
      const updated = await resumeStudioService.updateResume(resumeId, {
        title: title.trim() || 'Untitled Resume',
        targetRole: targetRole.trim() || 'Software Engineer',
        experienceMode,
        templateId,
        parsedConfirmed: true,
        structuredData: data,
        styleConfig,
        sectionOrder,
      });
      setResume(updated);
      setDirty(false);
      toast({ tone: 'success', title: 'Resume saved', description: 'All edits synced securely.' });
      return true;
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Unable to save resume.',
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async (format: 'pdf' | 'docx') => {
    if (!resumeId) return;
    if (dirty) {
      const savedOk = await handleSave();
      if (!savedOk) return;
    }
    setExporting(format);
    try {
      await (format === 'pdf'
        ? resumeStudioService.exportPdf(resumeId, title)
        : resumeStudioService.exportDocx(resumeId, title));
      toast({
        tone: 'success',
        title: `${format.toUpperCase()} exported`,
        description: `Verified text-selectable ${format.toUpperCase()} downloaded.`,
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: `${format.toUpperCase()} export failed`,
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setExporting(null);
    }
  };

  const moveSection = (key: string, dir: -1 | 1) => {
    setSectionOrder((prev) => {
      const idx = prev.indexOf(key);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
    setDirty(true);
  };

  const switchExperienceMode = (mode: 'FRESHER' | 'EXPERIENCED') => {
    setExperienceMode(mode);
    setSectionOrder(mode === 'EXPERIENCED' ? EXPERIENCED_ORDER : FRESHER_ORDER);
    setDirty(true);
    toast({
      tone: 'success',
      title: `Switched to ${mode === 'EXPERIENCED' ? 'Working Professional' : 'College Fresher'} layout`,
      description:
        mode === 'FRESHER'
          ? 'Education, Technical Skills, and Projects are now prioritized first.'
          : 'Professional Summary and Work Experience are now prioritized first.',
    });
  };

  const triggerAiRewrite = async (
    sectionKey: string,
    action: AiRewriteRequest['action'],
    originalText: string,
    onApprove: (approvedText: string) => void
  ) => {
    if (!resumeId) return;
    if (!originalText.trim()) {
      toast({
        tone: 'warning',
        title: 'Write a draft first',
        description: 'Enter your factual draft text first so AI can improve it without fabricating details.',
      });
      return;
    }
    setAiBusy(true);
    try {
      const verifiedSkills = data.technicalSkills.flatMap((g) => g.skills).join(', ');
      const res = await resumeStudioService.aiRewrite(resumeId, {
        sectionKey,
        action,
        originalText,
        targetRole,
        contextKeywords: verifiedSkills,
      });
      setAiResult(res);
      setAiApplyCallback(() => onApprove);
    } catch (err) {
      toast({
        tone: 'error',
        title: 'AI Writing Assistant failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setAiBusy(false);
    }
  };

  const renderAiToolbar = (
    sectionKey: string,
    currentText: string,
    onApprove: (approved: string) => void
  ) => (
    <div className="rounded-xl border border-primary/20 bg-[#F3E8FF]/45 p-3 dark:bg-violet-500/10">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[11px] font-bold text-primary">
          <Wand2 className="h-3.5 w-3.5" />
          AI Writing Assistant (Fact-Preserving)
        </span>
        {aiBusy && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {AI_ACTIONS.map((a) => (
          <button
            key={a.key}
            type="button"
            disabled={aiBusy}
            onClick={() => void triggerAiRewrite(sectionKey, a.key, currentText, onApprove)}
            className="rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-medium text-foreground transition-colors hover:border-primary/50 hover:text-primary disabled:opacity-50"
          >
            {a.label}
          </button>
        ))}
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="flex min-h-[420px] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !resume) {
    return (
      <Card className="studio-card p-8 text-center">
        <AlertCircle className="mx-auto h-10 w-10 text-destructive" />
        <h2 className="mt-3 text-base font-bold text-foreground">Resume not found</h2>
        <p className="mt-1 text-xs text-muted-foreground">{error}</p>
        <Button asChild className="mt-4" size="sm">
          <Link to="/resume-studio">Back to Resume Studio</Link>
        </Button>
      </Card>
    );
  }

  const moveBullet = (bullets: string[], idx: number, dir: -1 | 1): string[] => {
    const target = idx + dir;
    if (target < 0 || target >= bullets.length) return bullets;
    const next = [...bullets];
    const [b] = next.splice(idx, 1);
    next.splice(target, 0, b);
    return next;
  };

  return (
    <div className="space-y-4 pb-10">
      {/* =====================================================================
       * TOP BUILDER BAR
       * ===================================================================== */}
      <Card className="studio-card p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
            <Button asChild variant="ghost" size="icon-sm" title="Back to Resume Studio">
              <Link to="/resume-studio">
                <ArrowLeft className="h-4 w-4" />
              </Link>
            </Button>
            <Input
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setDirty(true);
              }}
              className="h-9 max-w-[230px] text-sm font-bold"
              placeholder="Resume Title"
            />
            <Input
              value={targetRole}
              onChange={(e) => {
                setTargetRole(e.target.value);
                setDirty(true);
              }}
              className="h-9 max-w-[200px] text-xs"
              placeholder="Target Role"
            />
            <div className="inline-flex rounded-xl border border-border bg-muted/40 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => switchExperienceMode('FRESHER')}
                className={cn(
                  'rounded-lg px-2.5 py-1 transition-colors',
                  experienceMode === 'FRESHER'
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                College Fresher
              </button>
              <button
                type="button"
                onClick={() => switchExperienceMode('EXPERIENCED')}
                className={cn(
                  'rounded-lg px-2.5 py-1 transition-colors',
                  experienceMode === 'EXPERIENCED'
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                Experienced
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={dirty ? 'gradient' : 'outline'}
              size="sm"
              onClick={() => void handleSave()}
              disabled={saving}
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {dirty ? 'Save Changes' : 'Saved'}
            </Button>
            <Button
              variant="subtle"
              size="sm"
              onClick={async () => {
                if (dirty) await handleSave();
                navigate(`/resume-studio/analyze?resumeId=${resume.id}`);
              }}
            >
              <FileSearch className="h-3.5 w-3.5" />
              ATS Audit
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleExport('pdf')}
              disabled={exporting !== null}
            >
              {exporting === 'pdf' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              PDF
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleExport('docx')}
              disabled={exporting !== null}
            >
              {exporting === 'docx' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              DOCX
            </Button>
          </div>
        </div>

        {/* Mobile / Tablet Pane Tabs */}
        <div className="mt-3 flex gap-1.5 border-t border-border/70 pt-3 xl:hidden">
          {(['sections', 'editor', 'preview'] as const).map((pane) => (
            <Button
              key={pane}
              size="sm"
              variant={mobilePane === pane ? 'gradient' : 'outline'}
              className="flex-1 capitalize"
              onClick={() => setMobilePane(pane)}
            >
              {pane === 'preview' && <Eye className="h-3.5 w-3.5" />}
              {pane}
            </Button>
          ))}
        </div>
      </Card>

      {/* =====================================================================
       * THREE-PANEL STUDIO WORKSPACE
       * ===================================================================== */}
      <div className="grid gap-4 xl:grid-cols-12">
        {/* LEFT PANEL: SECTION NAVIGATOR & REORDER */}
        <Card
          className={cn(
            'studio-card p-3.5 xl:col-span-3 xl:block',
            mobilePane === 'sections' ? 'block' : 'hidden'
          )}
        >
          <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Resume Sections
          </p>
          <div className="mt-2 space-y-1">
            {(['personalInfo', ...sectionOrder, 'styling'] as EditorTab[]).map((key) => {
              const meta = SECTION_META[key];
              if (!meta) return null;
              const Icon = meta.icon;
              const active = activeTab === key;
              const orderIdx = sectionOrder.indexOf(key);
              return (
                <div
                  key={key}
                  className={cn(
                    'flex items-center justify-between gap-1 rounded-xl px-2.5 py-2 text-xs font-medium transition-colors',
                    active
                      ? 'bg-[#F3E8FF] text-[#6D28D9] font-semibold dark:bg-[#192442] dark:text-[#F8FAFC]'
                      : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                  )}
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    onClick={() => {
                      setActiveTab(key);
                      setMobilePane('editor');
                    }}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{meta.label}</span>
                  </button>
                  {meta.reorderable && orderIdx >= 0 && (
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        aria-label={`Move ${meta.label} up`}
                        disabled={orderIdx === 0}
                        onClick={() => moveSection(key, -1)}
                        className="rounded p-0.5 hover:bg-background/80 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${meta.label} down`}
                        disabled={orderIdx === sectionOrder.length - 1}
                        onClick={() => moveSection(key, 1)}
                        className="rounded p-0.5 hover:bg-background/80 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>

        {/* CENTER PANEL: ACTIVE SECTION EDITOR */}
        <Card
          className={cn(
            'studio-card max-h-[80vh] overflow-y-auto p-5 xl:col-span-4 xl:block',
            mobilePane === 'editor' ? 'block' : 'hidden'
          )}
        >
          {/* PERSONAL INFO */}
          {activeTab === 'personalInfo' && (
            <div className="space-y-3.5">
              <h2 className="text-sm font-bold text-foreground">Personal Information</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-foreground">Full Name</label>
                  <Input
                    value={data.personalInfo.fullName}
                    onChange={(e) =>
                      mutateData((p) => ({
                        ...p,
                        personalInfo: { ...p.personalInfo, fullName: e.target.value },
                      }))
                    }
                    className="mt-1"
                    placeholder="Ritesh Ranka"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground">Headline</label>
                  <Input
                    value={data.personalInfo.headline}
                    onChange={(e) =>
                      mutateData((p) => ({
                        ...p,
                        personalInfo: { ...p.personalInfo, headline: e.target.value },
                      }))
                    }
                    className="mt-1"
                    placeholder="Java Backend Developer · Spring Boot"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground">Email</label>
                  <Input
                    value={data.personalInfo.email}
                    onChange={(e) =>
                      mutateData((p) => ({
                        ...p,
                        personalInfo: { ...p.personalInfo, email: e.target.value },
                      }))
                    }
                    className="mt-1"
                    placeholder="you@example.com"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground">Phone</label>
                  <Input
                    value={data.personalInfo.phone}
                    onChange={(e) =>
                      mutateData((p) => ({
                        ...p,
                        personalInfo: { ...p.personalInfo, phone: e.target.value },
                      }))
                    }
                    className="mt-1"
                    placeholder="+91 98765 43210"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground">Location</label>
                  <Input
                    value={data.personalInfo.location}
                    onChange={(e) =>
                      mutateData((p) => ({
                        ...p,
                        personalInfo: { ...p.personalInfo, location: e.target.value },
                      }))
                    }
                    className="mt-1"
                    placeholder="Bengaluru, India"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground">LinkedIn URL</label>
                  <Input
                    value={data.personalInfo.linkedin}
                    onChange={(e) =>
                      mutateData((p) => ({
                        ...p,
                        personalInfo: { ...p.personalInfo, linkedin: e.target.value },
                      }))
                    }
                    className="mt-1"
                    placeholder="linkedin.com/in/username"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground">GitHub URL</label>
                  <Input
                    value={data.personalInfo.github}
                    onChange={(e) =>
                      mutateData((p) => ({
                        ...p,
                        personalInfo: { ...p.personalInfo, github: e.target.value },
                      }))
                    }
                    className="mt-1"
                    placeholder="github.com/username"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground">Portfolio URL</label>
                  <Input
                    value={data.personalInfo.portfolio}
                    onChange={(e) =>
                      mutateData((p) => ({
                        ...p,
                        personalInfo: { ...p.personalInfo, portfolio: e.target.value },
                      }))
                    }
                    className="mt-1"
                    placeholder="https://yourportfolio.dev"
                  />
                </div>
              </div>
            </div>
          )}

          {/* PROFESSIONAL SUMMARY */}
          {activeTab === 'summary' && (
            <div className="space-y-3.5">
              <h2 className="text-sm font-bold text-foreground">Professional Summary</h2>
              <p className="text-xs text-muted-foreground">
                Write 2–3 concise sentences highlighting your verified core stack, background, and target role.
              </p>
              <Textarea
                rows={5}
                value={data.professionalSummary}
                onChange={(e) =>
                  mutateData((p) => ({ ...p, professionalSummary: e.target.value }))
                }
                placeholder="e.g., Computer Science graduate targeting Java Backend Developer roles with project experience in Spring Boot, PostgreSQL, and REST APIs."
              />
              {renderAiToolbar('summary', data.professionalSummary, (approved) =>
                mutateData((p) => ({ ...p, professionalSummary: approved }))
              )}
            </div>
          )}

          {/* WORK EXPERIENCE */}
          {activeTab === 'workExperience' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-foreground">
                    {experienceMode === 'FRESHER' ? 'Internships & Work Experience' : 'Work Experience'}
                  </h2>
                  {experienceMode === 'FRESHER' && (
                    <p className="text-[11px] text-muted-foreground">
                      Optional for college freshers — leave empty if you have no internships yet; Education &amp; Projects lead your resume.
                    </p>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    mutateData((p) => ({
                      ...p,
                      workExperience: [
                        ...p.workExperience,
                        {
                          id: uid(),
                          company: '',
                          role: '',
                          location: '',
                          startDate: '',
                          endDate: '',
                          current: false,
                          bullets: [''],
                        },
                      ],
                    }))
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Role
                </Button>
              </div>

              {data.workExperience.map((item, idx) => (
                <div key={item.id} className="space-y-3 rounded-2xl border border-border p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">Experience #{idx + 1}</span>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() =>
                        mutateData((p) => ({
                          ...p,
                          workExperience: p.workExperience.filter((x) => x.id !== item.id),
                        }))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <Input
                      value={item.role}
                      placeholder="Job Title / Role"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          workExperience: p.workExperience.map((x) =>
                            x.id === item.id ? { ...x, role: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Input
                      value={item.company}
                      placeholder="Company Name"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          workExperience: p.workExperience.map((x) =>
                            x.id === item.id ? { ...x, company: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Input
                      value={item.startDate}
                      placeholder="Start (e.g. Jun 2024)"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          workExperience: p.workExperience.map((x) =>
                            x.id === item.id ? { ...x, startDate: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Input
                      value={item.endDate}
                      placeholder="End (or Present)"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          workExperience: p.workExperience.map((x) =>
                            x.id === item.id ? { ...x, endDate: e.target.value } : x
                          ),
                        }))
                      }
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-muted-foreground">Bullet Points</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 px-2 text-[11px]"
                        onClick={() =>
                          mutateData((p) => ({
                            ...p,
                            workExperience: p.workExperience.map((x) =>
                              x.id === item.id ? { ...x, bullets: [...x.bullets, ''] } : x
                            ),
                          }))
                        }
                      >
                        <Plus className="h-3 w-3" />
                        Add Bullet
                      </Button>
                    </div>
                    {item.bullets.map((b, bIdx) => (
                      <div key={bIdx} className="flex items-start gap-1.5">
                        <Textarea
                          rows={2}
                          value={b}
                          className="text-xs"
                          placeholder="Action verb + what you built + verified technical impact..."
                          onChange={(e) =>
                            mutateData((p) => ({
                              ...p,
                              workExperience: p.workExperience.map((x) =>
                                x.id === item.id
                                  ? {
                                      ...x,
                                      bullets: x.bullets.map((old, i) => (i === bIdx ? e.target.value : old)),
                                    }
                                  : x
                              ),
                            }))
                          }
                        />
                        <div className="flex flex-col gap-0.5">
                          <button
                            type="button"
                            disabled={bIdx === 0}
                            onClick={() =>
                              mutateData((p) => ({
                                ...p,
                                workExperience: p.workExperience.map((x) =>
                                  x.id === item.id ? { ...x, bullets: moveBullet(x.bullets, bIdx, -1) } : x
                                ),
                              }))
                            }
                            className="rounded p-1 hover:bg-muted disabled:opacity-30"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={bIdx === item.bullets.length - 1}
                            onClick={() =>
                              mutateData((p) => ({
                                ...p,
                                workExperience: p.workExperience.map((x) =>
                                  x.id === item.id ? { ...x, bullets: moveBullet(x.bullets, bIdx, 1) } : x
                                ),
                              }))
                            }
                            className="rounded p-1 hover:bg-muted disabled:opacity-30"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              mutateData((p) => ({
                                ...p,
                                workExperience: p.workExperience.map((x) =>
                                  x.id === item.id
                                    ? { ...x, bullets: x.bullets.filter((_, i) => i !== bIdx) }
                                    : x
                                ),
                              }))
                            }
                            className="rounded p-1 text-destructive hover:bg-muted"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {renderAiToolbar(
                    'workExperience',
                    item.bullets.filter(Boolean).join('\n'),
                    (approved) =>
                      mutateData((p) => ({
                        ...p,
                        workExperience: p.workExperience.map((x) =>
                          x.id === item.id
                            ? {
                                ...x,
                                bullets: approved
                                  .split('\n')
                                  .map((l) => l.replace(/^[•\-*]\s*/, '').trim())
                                  .filter(Boolean),
                              }
                            : x
                        ),
                      }))
                  )}
                </div>
              ))}
            </div>
          )}

          {/* EDUCATION */}
          {activeTab === 'education' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-foreground">Education</h2>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    mutateData((p) => ({
                      ...p,
                      education: [
                        ...p.education,
                        {
                          id: uid(),
                          institution: '',
                          degree: '',
                          fieldOfStudy: '',
                          location: '',
                          startDate: '',
                          endDate: '',
                          gpa: '',
                          coursework: [],
                        },
                      ],
                    }))
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Education
                </Button>
              </div>

              {data.education.map((ed, idx) => (
                <div key={ed.id} className="space-y-2.5 rounded-2xl border border-border p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">Education #{idx + 1}</span>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() =>
                        mutateData((p) => ({
                          ...p,
                          education: p.education.filter((x) => x.id !== ed.id),
                        }))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <Input
                    value={ed.institution}
                    placeholder="University / College Name"
                    onChange={(e) =>
                      mutateData((p) => ({
                        ...p,
                        education: p.education.map((x) =>
                          x.id === ed.id ? { ...x, institution: e.target.value } : x
                        ),
                      }))
                    }
                  />
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <Input
                      value={ed.degree}
                      placeholder="Degree (e.g. B.Tech)"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          education: p.education.map((x) =>
                            x.id === ed.id ? { ...x, degree: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Input
                      value={ed.fieldOfStudy}
                      placeholder="Field (e.g. Computer Science)"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          education: p.education.map((x) =>
                            x.id === ed.id ? { ...x, fieldOfStudy: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Input
                      value={ed.startDate}
                      placeholder="Start Year"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          education: p.education.map((x) =>
                            x.id === ed.id ? { ...x, startDate: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Input
                      value={ed.endDate}
                      placeholder="End Year"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          education: p.education.map((x) =>
                            x.id === ed.id ? { ...x, endDate: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Input
                      value={ed.gpa}
                      placeholder="GPA / CGPA (optional)"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          education: p.education.map((x) =>
                            x.id === ed.id ? { ...x, gpa: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Input
                      value={ed.location}
                      placeholder="Location"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          education: p.education.map((x) =>
                            x.id === ed.id ? { ...x, location: e.target.value } : x
                          ),
                        }))
                      }
                    />
                  </div>
                  <Input
                    value={ed.coursework.join(', ')}
                    placeholder="Relevant Coursework (comma-separated, e.g. DSA, DBMS, OS, CN)"
                    onChange={(e) =>
                      mutateData((p) => ({
                        ...p,
                        education: p.education.map((x) =>
                          x.id === ed.id
                            ? {
                                ...x,
                                coursework: e.target.value
                                  .split(',')
                                  .map((c) => c.trim())
                                  .filter(Boolean),
                              }
                            : x
                        ),
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          )}

          {/* TECHNICAL SKILLS */}
          {activeTab === 'technicalSkills' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-foreground">Technical Skills</h2>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    mutateData((p) => ({
                      ...p,
                      technicalSkills: [
                        ...p.technicalSkills,
                        { id: uid(), category: 'Frameworks', skills: [] },
                      ],
                    }))
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Group
                </Button>
              </div>

              {data.technicalSkills.map((grp) => (
                <div key={grp.id} className="space-y-2 rounded-2xl border border-border p-3.5">
                  <div className="flex items-center gap-2">
                    <Input
                      value={grp.category}
                      placeholder="Category (e.g. Languages, Databases, Cloud)"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          technicalSkills: p.technicalSkills.map((x) =>
                            x.id === grp.id ? { ...x, category: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() =>
                        mutateData((p) => ({
                          ...p,
                          technicalSkills: p.technicalSkills.filter((x) => x.id !== grp.id),
                        }))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <Textarea
                    rows={2}
                    value={grp.skills.join(', ')}
                    placeholder="Comma-separated verified skills (e.g. Java, Spring Boot, PostgreSQL, Redis)"
                    className="text-xs"
                    onChange={(e) =>
                      mutateData((p) => ({
                        ...p,
                        technicalSkills: p.technicalSkills.map((x) =>
                          x.id === grp.id
                            ? {
                                ...x,
                                skills: e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              }
                            : x
                        ),
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          )}

          {/* PROJECTS */}
          {activeTab === 'projects' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-foreground">Projects</h2>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    mutateData((p) => ({
                      ...p,
                      projects: [
                        ...p.projects,
                        {
                          id: uid(),
                          name: '',
                          role: '',
                          techStack: '',
                          link: '',
                          startDate: '',
                          endDate: '',
                          bullets: [''],
                        },
                      ],
                    }))
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Project
                </Button>
              </div>

              {data.projects.map((proj, idx) => (
                <div key={proj.id} className="space-y-3 rounded-2xl border border-border p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">Project #{idx + 1}</span>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() =>
                        mutateData((p) => ({
                          ...p,
                          projects: p.projects.filter((x) => x.id !== proj.id),
                        }))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <Input
                      value={proj.name}
                      placeholder="Project Name"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          projects: p.projects.map((x) =>
                            x.id === proj.id ? { ...x, name: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Input
                      value={proj.techStack}
                      placeholder="Tech Stack (Java, React, PostgreSQL)"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          projects: p.projects.map((x) =>
                            x.id === proj.id ? { ...x, techStack: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Input
                      value={proj.link}
                      placeholder="GitHub / Live Demo Link"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          projects: p.projects.map((x) =>
                            x.id === proj.id ? { ...x, link: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Input
                      value={proj.startDate}
                      placeholder="Timeline (e.g. Jan 2025)"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          projects: p.projects.map((x) =>
                            x.id === proj.id ? { ...x, startDate: e.target.value } : x
                          ),
                        }))
                      }
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-muted-foreground">Project Bullets</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 px-2 text-[11px]"
                        onClick={() =>
                          mutateData((p) => ({
                            ...p,
                            projects: p.projects.map((x) =>
                              x.id === proj.id ? { ...x, bullets: [...x.bullets, ''] } : x
                            ),
                          }))
                        }
                      >
                        <Plus className="h-3 w-3" />
                        Add Bullet
                      </Button>
                    </div>
                    {proj.bullets.map((b, bIdx) => (
                      <div key={bIdx} className="flex items-start gap-1.5">
                        <Textarea
                          rows={2}
                          value={b}
                          className="text-xs"
                          placeholder="Explain architecture, APIs, database design, and verified results..."
                          onChange={(e) =>
                            mutateData((p) => ({
                              ...p,
                              projects: p.projects.map((x) =>
                                x.id === proj.id
                                  ? {
                                      ...x,
                                      bullets: x.bullets.map((old, i) => (i === bIdx ? e.target.value : old)),
                                    }
                                  : x
                              ),
                            }))
                          }
                        />
                        <div className="flex flex-col gap-0.5">
                          <button
                            type="button"
                            disabled={bIdx === 0}
                            onClick={() =>
                              mutateData((p) => ({
                                ...p,
                                projects: p.projects.map((x) =>
                                  x.id === proj.id ? { ...x, bullets: moveBullet(x.bullets, bIdx, -1) } : x
                                ),
                              }))
                            }
                            className="rounded p-1 hover:bg-muted disabled:opacity-30"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={bIdx === proj.bullets.length - 1}
                            onClick={() =>
                              mutateData((p) => ({
                                ...p,
                                projects: p.projects.map((x) =>
                                  x.id === proj.id ? { ...x, bullets: moveBullet(x.bullets, bIdx, 1) } : x
                                ),
                              }))
                            }
                            className="rounded p-1 hover:bg-muted disabled:opacity-30"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              mutateData((p) => ({
                                ...p,
                                projects: p.projects.map((x) =>
                                  x.id === proj.id
                                    ? { ...x, bullets: x.bullets.filter((_, i) => i !== bIdx) }
                                    : x
                                ),
                              }))
                            }
                            className="rounded p-1 text-destructive hover:bg-muted"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {renderAiToolbar(
                    'projects',
                    proj.bullets.filter(Boolean).join('\n'),
                    (approved) =>
                      mutateData((p) => ({
                        ...p,
                        projects: p.projects.map((x) =>
                          x.id === proj.id
                            ? {
                                ...x,
                                bullets: approved
                                  .split('\n')
                                  .map((l) => l.replace(/^[•\-*]\s*/, '').trim())
                                  .filter(Boolean),
                              }
                            : x
                        ),
                      }))
                  )}
                </div>
              ))}
            </div>
          )}

          {/* CERTIFICATIONS */}
          {activeTab === 'certifications' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-foreground">Certifications</h2>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    mutateData((p) => ({
                      ...p,
                      certifications: [
                        ...p.certifications,
                        { id: uid(), name: '', issuer: '', issueDate: '', credentialUrl: '' },
                      ],
                    }))
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Certification
                </Button>
              </div>
              {data.certifications.map((c) => (
                <div key={c.id} className="space-y-2 rounded-2xl border border-border p-3">
                  <div className="flex gap-2">
                    <Input
                      value={c.name}
                      placeholder="Certification Name"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          certifications: p.certifications.map((x) =>
                            x.id === c.id ? { ...x, name: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() =>
                        mutateData((p) => ({
                          ...p,
                          certifications: p.certifications.filter((x) => x.id !== c.id),
                        }))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      value={c.issuer}
                      placeholder="Issuer (e.g. AWS, Oracle)"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          certifications: p.certifications.map((x) =>
                            x.id === c.id ? { ...x, issuer: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Input
                      value={c.issueDate}
                      placeholder="Date (e.g. 2025)"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          certifications: p.certifications.map((x) =>
                            x.id === c.id ? { ...x, issueDate: e.target.value } : x
                          ),
                        }))
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ACHIEVEMENTS */}
          {activeTab === 'achievements' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-foreground">Achievements &amp; Hackathons</h2>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    mutateData((p) => ({
                      ...p,
                      achievements: [
                        ...p.achievements,
                        { id: uid(), title: '', description: '', date: '' },
                      ],
                    }))
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Achievement
                </Button>
              </div>
              {data.achievements.map((a) => (
                <div key={a.id} className="space-y-2 rounded-2xl border border-border p-3">
                  <div className="flex gap-2">
                    <Input
                      value={a.title}
                      placeholder="Achievement Title (e.g. Smart India Hackathon Finalist)"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          achievements: p.achievements.map((x) =>
                            x.id === a.id ? { ...x, title: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() =>
                        mutateData((p) => ({
                          ...p,
                          achievements: p.achievements.filter((x) => x.id !== a.id),
                        }))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <Textarea
                    rows={2}
                    value={a.description}
                    className="text-xs"
                    placeholder="Short factual detail..."
                    onChange={(e) =>
                      mutateData((p) => ({
                        ...p,
                        achievements: p.achievements.map((x) =>
                          x.id === a.id ? { ...x, description: e.target.value } : x
                        ),
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          )}

          {/* PUBLICATIONS */}
          {activeTab === 'publications' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-foreground">Publications</h2>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    mutateData((p) => ({
                      ...p,
                      publications: [
                        ...p.publications,
                        { id: uid(), title: '', venue: '', date: '', link: '' },
                      ],
                    }))
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Publication
                </Button>
              </div>
              {data.publications.map((pub) => (
                <div key={pub.id} className="space-y-2 rounded-2xl border border-border p-3">
                  <div className="flex gap-2">
                    <Input
                      value={pub.title}
                      placeholder="Paper / Article Title"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          publications: p.publications.map((x) =>
                            x.id === pub.id ? { ...x, title: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() =>
                        mutateData((p) => ({
                          ...p,
                          publications: p.publications.filter((x) => x.id !== pub.id),
                        }))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      value={pub.venue}
                      placeholder="Journal / Conference"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          publications: p.publications.map((x) =>
                            x.id === pub.id ? { ...x, venue: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Input
                      value={pub.date}
                      placeholder="Year"
                      onChange={(e) =>
                        mutateData((p) => ({
                          ...p,
                          publications: p.publications.map((x) =>
                            x.id === pub.id ? { ...x, date: e.target.value } : x
                          ),
                        }))
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ADDITIONAL INFO */}
          {activeTab === 'additionalInfo' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-foreground">Additional Information</h2>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    mutateData((p) => ({
                      ...p,
                      additionalInfo: [...p.additionalInfo, { id: uid(), label: '', value: '' }],
                    }))
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Entry
                </Button>
              </div>
              {data.additionalInfo.map((info) => (
                <div key={info.id} className="flex items-center gap-2">
                  <Input
                    value={info.label}
                    placeholder="Label (e.g. Languages)"
                    className="max-w-[140px]"
                    onChange={(e) =>
                      mutateData((p) => ({
                        ...p,
                        additionalInfo: p.additionalInfo.map((x) =>
                          x.id === info.id ? { ...x, label: e.target.value } : x
                        ),
                      }))
                    }
                  />
                  <Input
                    value={info.value}
                    placeholder="Value (e.g. English, Hindi)"
                    onChange={(e) =>
                      mutateData((p) => ({
                        ...p,
                        additionalInfo: p.additionalInfo.map((x) =>
                          x.id === info.id ? { ...x, value: e.target.value } : x
                        ),
                      }))
                    }
                  />
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() =>
                      mutateData((p) => ({
                        ...p,
                        additionalInfo: p.additionalInfo.filter((x) => x.id !== info.id),
                      }))
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          {/* TEMPLATE & DESIGN STYLING */}
          {activeTab === 'styling' && (
            <div className="space-y-4">
              <h2 className="text-sm font-bold text-foreground">Template, Typography &amp; Spacing</h2>

              <div>
                <label className="text-xs font-semibold text-foreground">Resume Template</label>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {templates.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      disabled={!tpl.unlocked}
                      onClick={() => {
                        setTemplateId(tpl.id);
                        mutateStyle({ accentColor: tpl.defaultAccent, fontFamily: tpl.defaultFont });
                      }}
                      className={cn(
                        'rounded-xl border p-2.5 text-left text-xs transition-all',
                        templateId === tpl.id
                          ? 'border-primary bg-primary/10 font-bold text-primary'
                          : 'border-border bg-background hover:border-primary/40',
                        !tpl.unlocked && 'opacity-50 cursor-not-allowed'
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate">{tpl.name}</span>
                        {tpl.isPremium && !tpl.unlocked && <Badge variant="warning" className="text-[9px]">PRO</Badge>}
                      </div>
                      <p className="mt-0.5 text-[10px] text-muted-foreground">ATS {tpl.atsScoreRating}%</p>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-foreground">Accent Color</label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {ACCENT_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => mutateStyle({ accentColor: c })}
                      className={cn(
                        'h-7 w-7 rounded-full border-2 transition-transform hover:scale-110',
                        styleConfig.accentColor === c ? 'border-foreground scale-110' : 'border-transparent'
                      )}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-foreground">Typography</label>
                  <select
                    value={styleConfig.fontFamily}
                    onChange={(e) => mutateStyle({ fontFamily: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground"
                  >
                    <option value="Inter">Modern Sans (Inter / Helvetica)</option>
                    <option value="Georgia">Classic Serif (Georgia / Times)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground">Font Size</label>
                  <select
                    value={styleConfig.fontSize}
                    onChange={(e) => mutateStyle({ fontSize: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground"
                  >
                    <option value="COMPACT">Compact (Fits more on 1 page)</option>
                    <option value="STANDARD">Standard</option>
                    <option value="COMFORTABLE">Comfortable</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-foreground">Section Spacing</label>
                  <select
                    value={styleConfig.spacing}
                    onChange={(e) => mutateStyle({ spacing: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-input bg-background px-3 py-2 text-xs text-foreground"
                  >
                    <option value="TIGHT">Tight</option>
                    <option value="BALANCED">Balanced</option>
                    <option value="RELAXED">Relaxed</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={styleConfig.showSectionDividers}
                    onChange={(e) => mutateStyle({ showSectionDividers: e.target.checked })}
                  />
                  <span>Show horizontal section dividers</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={styleConfig.compactHeader}
                    onChange={(e) => mutateStyle({ compactHeader: e.target.checked })}
                  />
                  <span>Use compact header height</span>
                </label>
              </div>
            </div>
          )}
        </Card>

        {/* RIGHT PANEL: LIVE A4 PREVIEW */}
        <Card
          className={cn(
            'studio-card flex max-h-[80vh] flex-col overflow-hidden xl:col-span-5 xl:flex',
            mobilePane === 'preview' ? 'flex' : 'hidden'
          )}
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <span className="text-xs font-bold text-foreground">Live A4 Resume Preview</span>
            <div className="flex items-center gap-1">
              {[0.68, 0.78, 0.92].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setPreviewZoom(z)}
                  className={cn(
                    'rounded-md px-2 py-0.5 text-[10px] font-semibold',
                    previewZoom === z
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-muted'
                  )}
                >
                  {Math.round(z * 100)}%
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 overflow-auto bg-muted/40 p-4">
            <ResumeA4Preview
              data={data}
              styleConfig={styleConfig}
              sectionOrder={sectionOrder}
              templateId={templateId}
              scale={previewZoom}
            />
          </div>
        </Card>
      </div>

      {/* =====================================================================
       * SIDE-BY-SIDE AI WRITING APPROVAL MODAL (ZERO AUTO-APPLY)
       * ===================================================================== */}
      {aiResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <Card className="max-h-[90vh] w-full max-w-3xl overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  <h3 className="text-base font-bold text-foreground">
                    Review Suggested Rewrite Before Applying
                  </h3>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {aiResult.liveAiUsed
                    ? `Generated via live AI (${aiResult.providerStatus})`
                    : 'Deterministic cleanup mode (no live AI API key configured)'}
                </p>
              </div>
              <Button size="icon-sm" variant="ghost" onClick={() => setAiResult(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            {aiResult.providerNotice && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/75 p-3 text-xs text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{aiResult.providerNotice}</span>
              </div>
            )}

            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-border bg-muted/30 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Original Version
                </p>
                <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-foreground">
                  {aiResult.originalText}
                </p>
              </div>
              <div className="rounded-xl border border-primary/30 bg-[#F3E8FF]/40 p-3.5 dark:bg-violet-500/10">
                <p className="text-[11px] font-bold uppercase tracking-wider text-primary">
                  Suggested Version (Editable)
                </p>
                <Textarea
                  rows={6}
                  value={aiResult.suggestedText}
                  onChange={(e) =>
                    setAiResult((prev) => (prev ? { ...prev, suggestedText: e.target.value } : prev))
                  }
                  className="mt-2 text-xs"
                />
              </div>
            </div>

            {aiResult.metricsToConfirm.length > 0 && (
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs text-sky-900 dark:border-cyan-500/25 dark:bg-cyan-500/10 dark:text-cyan-200">
                <p className="font-bold">Optional Metrics You Can Provide Yourself:</p>
                <ul className="mt-1 list-disc pl-5 space-y-0.5">
                  {aiResult.metricsToConfirm.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </div>
            )}

            <p className="text-[11px] text-muted-foreground">{aiResult.factPreservationNote}</p>

            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setAiResult(null)}>
                Discard
              </Button>
              <Button
                variant="gradient"
                size="sm"
                onClick={() => {
                  aiApplyCallback?.(aiResult.suggestedText);
                  setAiResult(null);
                  toast({
                    tone: 'success',
                    title: 'Approved rewrite applied',
                    description: 'Click Save Changes when ready to persist.',
                  });
                }}
              >
                <Check className="h-3.5 w-3.5" />
                Approve &amp; Apply
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
