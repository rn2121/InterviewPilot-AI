import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  Code2,
  Cpu,
  FileCheck2,
  FileText,
  Info,
  Loader2,
  Lock,
  Network,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  UserCheck,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { PurchaseModal, type CheckoutItem } from '@/components/common/PurchaseModal';
import { PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { ACTION_SEMANTICS } from '@/design/actionSemantics';
import type { ResumeSummary } from '@/services/managerialInterviewService';
import {
  realtimeInterviewService,
  type InterviewRoundType,
  type StandardizedRoundDefinition,
  type UnifiedEntryState,
} from '@/services/realtimeInterviewService';
import { useAppStore } from '@/store/appStore';
import { useToast } from '@/store/toastStore';
import { cn } from '@/utils/cn';
import { formatDateShort } from '@/utils/format';

const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXTS = ['.pdf', '.doc', '.docx'];

function extractSkillsCsv(resume: ResumeSummary | null): string {
  const src = resume?.confirmedProfile ?? resume?.parsedProfile;
  if (!src?.technicalBackground) return '';
  const tb = src.technicalBackground;
  const all = [
    ...(tb.languages ?? []),
    ...(tb.frameworks ?? []),
    ...(tb.databases ?? []),
    ...(tb.cloudPlatforms ?? []),
    ...(tb.tools ?? []),
  ];
  return Array.from(new Set(all.filter(Boolean))).join(', ');
}

function extractProjectsLines(resume: ResumeSummary | null): string {
  const src = resume?.confirmedProfile ?? resume?.parsedProfile;
  if (!src?.projects) return '';
  return src.projects
    .map((p) => (p.description ? `${p.name} — ${p.description}` : p.name))
    .filter(Boolean)
    .join('\n');
}

function extractAchievementsLines(resume: ResumeSummary | null): string {
  const src = resume?.confirmedProfile ?? resume?.parsedProfile;
  if (!src?.achievements) return '';
  return src.achievements
    .map((a) => a.statement)
    .filter(Boolean)
    .join('\n');
}

export default function MockInterviewDashboardPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const interviewCredits = useAppStore((s) => s.interviewCredits);
  const isProSubscriber = useAppStore((s) => s.isProSubscriber);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [entryState, setEntryState] = useState<UnifiedEntryState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [checkoutItem, setCheckoutItem] = useState<CheckoutItem | null>(null);

  // Step 1: Resume Upload & Confirmation state
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [editingResume, setEditingResume] = useState(false);

  // Editable parsed resume fields
  const [roleField, setRoleField] = useState('');
  const [experienceField, setExperienceField] = useState('');
  const [companiesField, setCompaniesField] = useState('');
  const [skillsField, setSkillsField] = useState('');
  const [projectsField, setProjectsField] = useState('');
  const [achievementsField, setAchievementsField] = useState('');

  // Step 2: Round preferences & launch state
  const [avatarGender, setAvatarGender] = useState<'female' | 'male'>('female');
  const [preferredLanguage, setPreferredLanguage] = useState('Java');
  const [maxViolations, setMaxViolations] = useState<number>(3);
  const [startingRound, setStartingRound] = useState<InterviewRoundType | null>(null);
  const [abandoningActive, setAbandoningActive] = useState(false);

  const populateResumeForm = useCallback((resume: ResumeSummary | null) => {
    const src = resume?.confirmedProfile ?? resume?.parsedProfile;
    setRoleField(src?.professionalProfile?.currentRole ?? '');
    setExperienceField(src?.professionalProfile?.totalExperience ?? '');
    setCompaniesField((src?.professionalProfile?.companies ?? []).join(', '));
    setSkillsField(extractSkillsCsv(resume));
    setProjectsField(extractProjectsLines(resume));
    setAchievementsField(extractAchievementsLines(resume));
  }, []);

  const fetchEntryState = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const state = await realtimeInterviewService.getEntryState();
      setEntryState(state);
      if (state.preferredLanguage) setPreferredLanguage(state.preferredLanguage);
      populateResumeForm(state.resume);
      if (state.resume && !state.resumeConfirmed) {
        setEditingResume(true);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load AI Mock Interview studio right now.'
      );
    } finally {
      setLoading(false);
    }
  }, [populateResumeForm]);

  useEffect(() => {
    void fetchEntryState();
  }, [fetchEntryState]);

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    const lower = file.name.toLowerCase();
    if (!ALLOWED_EXTS.some((ext) => lower.endsWith(ext))) {
      setUploadError('Unsupported file format. Please upload a PDF, DOC, or DOCX resume.');
      return;
    }
    if (file.size > MAX_RESUME_BYTES) {
      setUploadError('Resume exceeds the 5 MB size limit. Please upload a smaller PDF or DOCX file.');
      return;
    }

    setUploading(true);
    setUploadProgress(12);
    try {
      const uploaded = await realtimeInterviewService.uploadResume(file, (pct) =>
        setUploadProgress(pct)
      );
      populateResumeForm(uploaded);
      setEditingResume(true);
      toast({
        tone: 'success',
        title: 'Resume uploaded & parsed',
        description: 'Review your extracted background below and confirm to unlock interview rounds.',
      });
      await fetchEntryState();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to upload and parse resume.';
      setUploadError(msg);
      toast({ tone: 'error', title: 'Resume upload failed', description: msg });
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const handleConfirmResume = async () => {
    const resume = entryState?.resume;
    if (!resume) return;
    setConfirming(true);
    try {
      const splitCsv = (v: string) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      const splitLines = (v: string) =>
        v
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);

      await realtimeInterviewService.confirmResume(resume.id, {
        currentRole: roleField.trim() || entryState.targetRole,
        totalExperience: experienceField.trim() || entryState.experienceBand,
        companies: splitCsv(companiesField),
        skills: splitCsv(skillsField),
        projects: splitLines(projectsField),
        achievements: splitLines(achievementsField),
      });
      setEditingResume(false);
      toast({
        tone: 'success',
        title: 'Resume confirmed',
        description: 'All four specialized interview rounds are now unlocked.',
      });
      await fetchEntryState();
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Could not confirm resume',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setConfirming(false);
    }
  };

  const handleDeleteResume = async () => {
    const resume = entryState?.resume;
    if (!resume) return;
    try {
      await realtimeInterviewService.deleteResume(resume.id);
      setEditingResume(false);
      toast({ tone: 'default', title: 'Resume removed', description: 'Upload a new resume to begin.' });
      await fetchEntryState();
    } catch {
      toast({ tone: 'error', title: 'Could not remove resume' });
    }
  };

  const handleAbandonActive = async () => {
    if (!entryState?.activeSession) return;
    setAbandoningActive(true);
    try {
      await realtimeInterviewService.abandonSession(entryState.activeSession.id);
      toast({ tone: 'default', title: 'Previous session closed' });
      await fetchEntryState();
    } catch {
      toast({ tone: 'error', title: 'Could not abandon active session' });
    } finally {
      setAbandoningActive(false);
    }
  };

  const handleStartRound = async (round: StandardizedRoundDefinition) => {
    if (!entryState?.resumeConfirmed || !entryState.resume) {
      toast({
        tone: 'error',
        title: 'Resume confirmation required',
        description: 'Upload and confirm your resume in Step 1 before starting an interview round.',
      });
      return;
    }

    setStartingRound(round.id);
    try {
      const created = await realtimeInterviewService.createSession({
        roundType: round.id,
        resumeId: entryState.resume.id,
        role: entryState.targetRole,
        durationMinutes: round.defaultDurationMinutes,
        language: preferredLanguage,
        avatarGender,
        maxViolations,
        abandonExisting: false,
      });
      navigate(`/mock-interview/live/${created.interviewId}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to create interview session.';
      if (msg.toLowerCase().includes('credit') || msg.toLowerCase().includes('unlock')) {
        setCheckoutItem({
          itemId: 'interview-pack-5',
          itemTitle: 'AI Mock Interview 5-Pack',
          itemType: 'Interview Pack',
          amountInr: 499,
          description: 'Add 5 full-length AI mock interview sessions.',
        });
      }
      toast({ tone: 'error', title: 'Could not start round', description: msg });
    } finally {
      setStartingRound(null);
    }
  };

  if (loading) return <PageSkeleton />;
  if (loadError || !entryState) {
    return (
      <Card className="border-destructive/40 bg-destructive/5 p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-foreground">Unable to load AI Mock Interview</h2>
            <p className="text-xs text-muted-foreground">{loadError}</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void fetchEntryState()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      </Card>
    );
  }

  const resume = entryState.resume;
  const resumeConfirmed = entryState.resumeConfirmed;
  const reports = entryState.recentReports ?? [];
  const avgScore =
    reports.length > 0
      ? Math.round(reports.reduce((acc, r) => acc + (r.overallScore ?? 0), 0) / reports.length)
      : 0;

  const roundIcon = (id: InterviewRoundType) => {
    switch (id) {
      case 'DSA':
        return Code2;
      case 'LLD':
        return Cpu;
      case 'HLD':
        return Network;
      case 'MANAGERIAL':
        return UserCheck;
    }
  };

  const roundAccent = (id: InterviewRoundType) => {
    switch (id) {
      case 'DSA':
        return ACTION_SEMANTICS.practice;
      case 'LLD':
        return ACTION_SEMANTICS.learn;
      case 'HLD':
        return ACTION_SEMANTICS.interview;
      case 'MANAGERIAL':
        return ACTION_SEMANTICS.revision;
    }
  };

  return (
    <div className="space-y-6" data-testid="unified-mock-interview-studio">
      <PageHeader
        tone="coral"
        title="Real-Time AI Mock Interview Studio"
        description="A realistic one-to-one interview simulation calibrated to your resume and career stage — featuring live voice conversation, interactive coding & design canvases, and transparent integrity checks."
        motivation="Practice today. Walk into your next interview with confidence."
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'AI Mock Interview' },
        ]}
        badge={
          <Badge variant="accent" className="gap-1.5">
            <Sparkles className="h-3 w-3" />
            {entryState.profileType} · 4 Dedicated Rounds
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="gap-1.5 py-1.5">
              <Bot className="h-3.5 w-3.5 text-cyan-400" />
              {isProSubscriber ? 'Unlimited Pro Sessions' : `${interviewCredits} Credits Available`}
            </Badge>
            {!isProSubscriber && (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setCheckoutItem({
                    itemId: 'interview-pack-5',
                    itemTitle: 'AI Mock Interview 5-Pack',
                    itemType: 'Interview Pack',
                    amountInr: 499,
                    description: 'Add 5 full-length simulated AI mock interview credits.',
                  })
                }
              >
                Buy 5-Pack (₹499)
              </Button>
            )}
          </div>
        }
      />

      {/* Active Session Recovery Banner */}
      {entryState.activeSession && (
        <Card
          className="border-cyan-500/45 bg-cyan-500/[0.08]"
          data-testid="active-session-banner"
        >
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-500/40 bg-cyan-500/15 text-cyan-400">
                <Play className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Active {entryState.activeSession.roundType} Interview In Progress
                </p>
                <p className="text-xs text-muted-foreground">
                  State: {entryState.activeSession.lifecycleState} · Started{' '}
                  {formatDateShort(entryState.activeSession.startedAt)}. Resume your session or
                  close it before starting a different round.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                className={ACTION_SEMANTICS.interview.solidButton}
                onClick={() => navigate(`/mock-interview/live/${entryState.activeSession!.id}`)}
              >
                Resume Session
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={abandoningActive}
                onClick={handleAbandonActive}
              >
                {abandoningActive ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Close Session'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 2-Step Guided Progress Bar */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div
          className={cn(
            'flex items-center gap-3 rounded-xl border p-4 transition-all',
            resumeConfirmed
              ? 'border-emerald-500/40 bg-emerald-500/[0.06]'
              : 'border-cyan-500/50 bg-cyan-500/[0.08]'
          )}
        >
          <div
            className={cn(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold',
              resumeConfirmed
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-cyan-500 text-slate-950'
            )}
          >
            {resumeConfirmed ? <CheckCircle2 className="h-4 w-4" /> : '1'}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Step 1 · Required
            </p>
            <p className="text-sm font-semibold text-foreground">
              {resumeConfirmed ? `Resume Confirmed (${resume?.originalFilename})` : 'Upload & Confirm Your Resume'}
            </p>
          </div>
        </div>

        <div
          className={cn(
            'flex items-center gap-3 rounded-xl border p-4 transition-all',
            resumeConfirmed
              ? 'border-cyan-500/50 bg-cyan-500/[0.08]'
              : 'border-border bg-muted/20 opacity-70'
          )}
        >
          <div
            className={cn(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold',
              resumeConfirmed ? 'bg-cyan-500 text-slate-950' : 'bg-muted text-muted-foreground'
            )}
          >
            {resumeConfirmed ? '2' : <Lock className="h-3.5 w-3.5" />}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Step 2 · Round Isolation
            </p>
            <p className="text-sm font-semibold text-foreground">
              {resumeConfirmed ? 'Choose Interview Round & Launch' : 'Unlocks After Resume Confirmation'}
            </p>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* STEP 1: PREMIUM RESUME UPLOAD & PARSED PROFILE CONFIRMATION           */}
      {/* ===================================================================== */}
      <Card
        className="border-border shadow-sm"
        data-testid="interview-resume-step"
      >
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <FileText className="h-5 w-5 text-cyan-400" />
                Step 1: Resume Upload &amp; Background Verification
              </CardTitle>
              <CardDescription className="mt-1">
                Upload your latest resume (PDF, DOC, or DOCX up to 5 MB). Your background personalizes difficulty and context while each round stays strictly isolated to its domain.
              </CardDescription>
            </div>
            {resume && (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" />
                  Replace Resume
                </Button>
                {resumeConfirmed && !editingResume && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setEditingResume(true)}
                  >
                    Edit Parsed Details
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-muted-foreground hover:text-destructive"
                  onClick={handleDeleteResume}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="hidden"
            data-testid="resume-file-input"
            onChange={(e) => {
              void handleFileUpload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          {/* Drag & Drop Upload Zone (shown when no resume yet or actively uploading) */}
          {(!resume || uploading) && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                void handleFileUpload(e.dataTransfer.files?.[0]);
              }}
              className={cn(
                'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-all',
                dragActive
                  ? 'border-cyan-400 bg-cyan-500/10'
                  : 'border-border bg-muted/20 hover:border-cyan-500/50'
              )}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-500/35 bg-cyan-500/15 text-cyan-400">
                {uploading ? <Loader2 className="h-6 w-6 animate-spin" /> : <Upload className="h-6 w-6" />}
              </div>
              <h3 className="mt-3 text-base font-semibold text-foreground">
                {uploading ? 'Uploading & Parsing Resume...' : 'Drop your resume here, or browse files'}
              </h3>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">
                Supports PDF, DOC, and DOCX up to 5 MB. Extracts skills, technologies, projects,
                experience, education, and achievements for your confirmation.
              </p>

              {uploading ? (
                <div className="mt-4 w-full max-w-xs space-y-1.5">
                  <Progress value={uploadProgress} className="h-2" />
                  <p className="text-[11px] font-medium text-cyan-400">{uploadProgress}% processed</p>
                </div>
              ) : (
                <Button
                  type="button"
                  className={cn('mt-4 font-semibold', ACTION_SEMANTICS.interview.solidButton)}
                  onClick={() => fileInputRef.current?.click()}
                  data-testid="browse-resume-btn"
                >
                  <Upload className="h-4 w-4" />
                  Browse Resume File
                </Button>
              )}
            </div>
          )}

          {uploadError && (
            <div className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}

          {/* Uploaded Resume Summary & Editable Confirmation Form */}
          {resume && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/20 p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/15 text-emerald-500">
                    <FileCheck2 className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">{resume.originalFilename}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {Math.max(1, Math.round(resume.fileSizeBytes / 1024))} KB ·{' '}
                      {resume.extractedCharCount} chars extracted · Parser: {resume.analysisSource}
                    </p>
                  </div>
                </div>
                <Badge variant={resumeConfirmed ? 'accent' : 'secondary'}>
                  {resumeConfirmed ? 'Confirmed & Active' : 'Review & Confirm Required'}
                </Badge>
              </div>

              {(!resumeConfirmed || editingResume) ? (
                <div
                  className="rounded-xl border border-cyan-500/30 bg-cyan-500/[0.04] p-5 space-y-4"
                  data-testid="resume-confirmation-form"
                >
                  <div>
                    <h4 className="text-sm font-semibold text-foreground">
                      Verify &amp; Edit Extracted Background
                    </h4>
                    <p className="text-xs text-muted-foreground">
                      Correct any parsed fields before confirming so your AI interviewer has accurate context.
                    </p>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Current Role / Academic Standing</Label>
                      <Input
                        value={roleField}
                        onChange={(e) => setRoleField(e.target.value)}
                        placeholder="e.g., B.Tech CSE 4th Year or Backend Engineer"
                        data-testid="resume-role-input"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Experience / Graduation</Label>
                      <Input
                        value={experienceField}
                        onChange={(e) => setExperienceField(e.target.value)}
                        placeholder="e.g., Fresher (2027) or 3.5 years"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Companies / Organizations (comma-separated)</Label>
                      <Input
                        value={companiesField}
                        onChange={(e) => setCompaniesField(e.target.value)}
                        placeholder="e.g., Acme Corp, Campus Labs"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Skills &amp; Technologies (comma-separated)</Label>
                    <Input
                      value={skillsField}
                      onChange={(e) => setSkillsField(e.target.value)}
                      placeholder="Java, Spring Boot, React, PostgreSQL, Docker"
                      data-testid="resume-skills-input"
                    />
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Key Projects (one per line)</Label>
                      <Textarea
                        rows={3}
                        value={projectsField}
                        onChange={(e) => setProjectsField(e.target.value)}
                        placeholder="Distributed Order Pipeline — Spring Boot & Kafka"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Achievements &amp; Ownership Highlights (one per line)</Label>
                      <Textarea
                        rows={3}
                        value={achievementsField}
                        onChange={(e) => setAchievementsField(e.target.value)}
                        placeholder="Reduced API p99 latency by 40% across checkout service"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                    <p className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                      {resume.privacyNotice}
                    </p>
                    <Button
                      type="button"
                      disabled={confirming}
                      onClick={handleConfirmResume}
                      data-testid="confirm-resume-btn"
                      className={cn('font-semibold', ACTION_SEMANTICS.learn.solidButton)}
                    >
                      {confirming ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      Confirm Resume &amp; Unlock Rounds
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-3 text-xs">
                  <div className="rounded-xl border border-border bg-muted/20 p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Role / Background
                    </p>
                    <p className="mt-1 font-semibold text-foreground">{roleField || entryState.targetRole}</p>
                    <p className="text-muted-foreground">{experienceField || entryState.experienceBand}</p>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/20 p-3 sm:col-span-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Confirmed Skills &amp; Context
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {(skillsField ? skillsField.split(',') : ['Resume Confirmed']).slice(0, 10).map((sk) => (
                        <Badge key={sk.trim()} variant="outline" className="text-[10px]">
                          {sk.trim()}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ===================================================================== */}
      {/* STEP 2: SELECT INTERVIEW ROUND (4 STRICTLY ISOLATED ROUNDS)           */}
      {/* ===================================================================== */}
      <section className="space-y-4" data-testid="interview-round-selection">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-foreground">
              Step 2: Select Your Interview Round
            </h2>
            <p className="text-xs text-muted-foreground">
              Each round enforces strict domain isolation — its own question bank, interactive workspace, and evaluation rubric.
            </p>
          </div>

          {/* Session Preferences Strip */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1">
              <button
                type="button"
                onClick={() => setAvatarGender('female')}
                className={cn(
                  'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                  avatarGender === 'female' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                )}
              >
                Ananya (Female)
              </button>
              <button
                type="button"
                onClick={() => setAvatarGender('male')}
                className={cn(
                  'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                  avatarGender === 'male' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                )}
              >
                Arjun (Male)
              </button>
            </div>

            <select
              aria-label="Coding Language"
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value)}
              className="h-8 rounded-lg border border-border bg-card px-2.5 text-xs text-foreground"
            >
              {['Java', 'Python', 'JavaScript', 'C++'].map((lang) => (
                <option key={lang} value={lang}>
                  DSA Lang: {lang}
                </option>
              ))}
            </select>

            <select
              aria-label="Integrity Warning Threshold"
              value={maxViolations}
              onChange={(e) => setMaxViolations(Number(e.target.value))}
              className="h-8 rounded-lg border border-border bg-card px-2.5 text-xs text-foreground"
            >
              <option value={3}>Integrity Policy: Standard (3 warnings)</option>
              <option value={2}>Integrity Policy: Strict (2 warnings)</option>
            </select>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {entryState.rounds.map((round) => {
            const Icon = roundIcon(round.id);
            const sem = roundAccent(round.id);
            const isStarting = startingRound === round.id;

            return (
              <Card
                key={round.id}
                data-testid={`round-card-${round.id}`}
                className={cn(
                  'premium-card flex flex-col justify-between border transition-all',
                  resumeConfirmed ? sem.card : 'border-border bg-muted/15 opacity-75'
                )}
              >
                <CardHeader className="pb-3 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className={cn('flex h-10 w-10 items-center justify-center rounded-xl border', sem.badge)}>
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <CardTitle className="text-base">{round.name}</CardTitle>
                        <p className="text-[11px] font-medium text-muted-foreground">{round.subtitle}</p>
                      </div>
                    </div>
                    <Badge variant="outline" className="gap-1 text-[10px]">
                      <Clock className="h-3 w-3" />
                      {round.defaultDurationMinutes} min
                    </Badge>
                  </div>

                  <CardDescription className="text-xs leading-relaxed">
                    {round.description}
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="space-y-2 text-[11px]">
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>Difficulty:</span>
                      <span className="font-semibold text-foreground">{round.difficultyLabel}</span>
                    </div>
                    <div className="flex items-center justify-between text-muted-foreground">
                      <span>Format:</span>
                      <span className="text-right font-medium text-foreground">{round.formatSummary}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {round.evaluatedSkills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-md border border-border bg-background/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>

                  <Button
                    type="button"
                    disabled={!resumeConfirmed || startingRound !== null}
                    onClick={() => void handleStartRound(round)}
                    data-testid={`start-round-${round.id}`}
                    className={cn(
                      'w-full font-semibold',
                      resumeConfirmed ? sem.solidButton : 'bg-muted text-muted-foreground'
                    )}
                  >
                    {isStarting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Preparing {round.id} Session...
                      </>
                    ) : !resumeConfirmed ? (
                      <>
                        <Lock className="h-3.5 w-3.5" />
                        Confirm Resume First to Start
                      </>
                    ) : (
                      <>
                        Start {round.name}
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Transparent Provider Status Notice */}
      <Card className="border-border/70 bg-muted/20">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs text-muted-foreground">
          <div className="flex items-start gap-2">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
            <span>
              <strong>Active Engine:</strong> {entryState.providerStatus.llmProviderLabel} ·{' '}
              <strong>Avatar:</strong> {entryState.providerStatus.avatarProviderLabel} ·{' '}
              <strong>Voice:</strong>{' '}
              {entryState.providerStatus.backendVoiceConfigured
                ? 'Backend Whisper STT / OpenAI TTS + Browser Fallback'
                : 'Browser Speech Recognition & Synthesis + Text Fallback'}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Recent Interview History & Scorecards */}
      <Card className="border-border shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Trophy className="h-4 w-4 text-amber-400" />
                Recent Interview Reports ({reports.length})
              </CardTitle>
              <CardDescription className="text-xs">
                {reports.length > 0
                  ? `Average observed simulation score: ${avgScore}/100 across ${reports.length} completed round(s).`
                  : 'Complete your first interview round above to generate a detailed round-specific report.'}
              </CardDescription>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to="/reports">All Analytics</Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {reports.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              No completed AI mock interviews recorded yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {reports.slice(0, 6).map((rep) => (
                <Link
                  key={rep.id}
                  to={`/mock-interview/report/${rep.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/20 p-3.5 transition-colors hover:border-cyan-500/40"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-[10px]">
                        {rep.roundType || rep.config.type}
                      </Badge>
                      <span className="text-sm font-semibold text-foreground">{rep.config.role}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {formatDateShort(rep.completedAt)} · {rep.durationSpentMinutes} min ·{' '}
                      {rep.verdict}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm font-bold text-foreground">
                      {rep.overallScore}/100
                    </span>
                    <ArrowRight className="h-4 w-4 text-muted-foreground" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {checkoutItem && (
        <PurchaseModal
          item={checkoutItem}
          open={Boolean(checkoutItem)}
          onOpenChange={(open) => {
            if (!open) setCheckoutItem(null);
          }}
        />
      )}
    </div>
  );
}
