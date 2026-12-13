import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Clock,
  Edit3,
  FileCheck2,
  FileText,
  Info,
  Layers,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { ApiClientError } from '@/services/apiClient';
import {
  isClientWorkingProfessional,
  managerialInterviewService,
  type ManagerialEligibility,
  type ResumeProfileData,
  type ResumeSummary,
} from '@/services/managerialInterviewService';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/toastStore';

const MAX_FILE_BYTES = 5 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function splitCsv(val: string): string[] {
  return val
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function ManagerialPrepPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [checkingAccess, setCheckingAccess] = useState(true);
  const [eligibility, setEligibility] = useState<ManagerialEligibility | null>(null);
  const [resume, setResume] = useState<ResumeSummary | null>(null);
  const [editedProfile, setEditedProfile] = useState<ResumeProfileData | null>(null);
  const [isEditingProfile, setIsEditingProfile] = useState(false);

  // Upload states
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  // Configuration states
  const [difficulty, setDifficulty] = useState<'Moderate' | 'Advanced'>('Moderate');
  const [durationMinutes, setDurationMinutes] = useState<20 | 30 | 45>(30);
  const [targetRole, setTargetRole] = useState('');
  const [avatarGender, setAvatarGender] = useState<'female' | 'male'>('female');
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const syncFromResume = useCallback(
    (summary: ResumeSummary | null) => {
      setResume(summary);
      if (!summary) {
        setEditedProfile(null);
        return;
      }
      const activeProfile = summary.confirmedProfile ?? summary.parsedProfile;
      setEditedProfile(activeProfile);
      const extractedRole = activeProfile.professionalProfile?.currentRole;
      if (extractedRole && !extractedRole.startsWith('Not explicitly')) {
        setTargetRole(extractedRole);
      } else if (user?.targetRole) {
        setTargetRole(user.targetRole);
      } else {
        setTargetRole('Senior Software Engineer');
      }
    },
    [user?.targetRole]
  );

  useEffect(() => {
    // Immediate client-side redirect for College Students (backed by backend 403)
    if (user && !isClientWorkingProfessional(user)) {
      navigate('/mock-interview', { replace: true });
      return;
    }

    let cancelled = false;
    async function load() {
      try {
        const elig = await managerialInterviewService.getEligibility();
        if (cancelled) return;
        if (!elig.eligible) {
          navigate('/mock-interview', { replace: true });
          return;
        }
        setEligibility(elig);
        const existing = await managerialInterviewService.getCurrentResume();
        if (cancelled) return;
        syncFromResume(existing);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 403) {
          navigate('/mock-interview', { replace: true });
          return;
        }
        setUploadError(
          err instanceof Error ? err.message : 'Unable to verify Managerial Interview eligibility.'
        );
      } finally {
        if (!cancelled) setCheckingAccess(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [navigate, syncFromResume, user]);

  const handleFileSelected = async (file: File | null | undefined) => {
    if (!file) return;
    setUploadError(null);
    setStartError(null);

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.pdf') && !lower.endsWith('.docx')) {
      setUploadError('Unsupported file type. Please upload your resume in PDF or DOCX format.');
      return;
    }
    if (file.size === 0) {
      setUploadError('The selected file is empty. Please upload a readable PDF or DOCX resume.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setUploadError('File exceeds the 5 MB size limit. Please upload a smaller PDF or DOCX file.');
      return;
    }

    setUploading(true);
    setUploadProgress(10);
    try {
      const uploaded = await managerialInterviewService.uploadResume(file, (pct) => {
        setUploadProgress(pct);
      });
      syncFromResume(uploaded);
      setIsEditingProfile(false);
      toast({
        title: 'Resume analyzed successfully',
        description: `Extracted ${uploaded.extractedCharCount.toLocaleString()} characters from ${uploaded.originalFilename}. Review your profile below.`,
        tone: 'success',
      });
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.message
          : 'Could not read or analyze this resume. Please verify it is not corrupted or password-protected.';
      setUploadError(message);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveResume = async () => {
    if (!resume) return;
    setRemoving(true);
    setUploadError(null);
    setStartError(null);
    try {
      await managerialInterviewService.deleteResume(resume.id);
      syncFromResume(null);
      setIsEditingProfile(false);
      toast({
        title: 'Resume removed',
        description: 'Your uploaded resume has been permanently deleted from private storage.',
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to remove resume.');
    } finally {
      setRemoving(false);
    }
  };

  const allSkillsFlat = useMemo(() => {
    if (!editedProfile?.technicalBackground) return [];
    const tb = editedProfile.technicalBackground;
    return [
      ...(tb.languages ?? []),
      ...(tb.frameworks ?? []),
      ...(tb.databases ?? []),
      ...(tb.cloudPlatforms ?? []),
      ...(tb.infrastructure ?? []),
      ...(tb.tools ?? []),
    ];
  }, [editedProfile]);

  const handleConfirmAndStart = async () => {
    if (!resume || !editedProfile) return;
    if (!targetRole.trim()) {
      setStartError('Please enter your Target Role before starting the interview.');
      return;
    }
    setStarting(true);
    setStartError(null);
    try {
      const confirmed = await managerialInterviewService.confirmResume(resume.id, editedProfile);
      setResume(confirmed);
      const session = await managerialInterviewService.startSession({
        resumeId: confirmed.id,
        difficulty,
        durationMinutes,
        targetRole: targetRole.trim(),
        avatarGender,
        interviewerName: avatarGender === 'male' ? 'Vikram Deshmukh' : 'Meera Nair',
      });
      navigate(`/mock-interview/managerial/live/${session.interviewId}`);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 503) {
        setStartError(err.message);
      } else {
        setStartError(
          err instanceof Error ? err.message : 'Unable to start Managerial Interview session.'
        );
      }
    } finally {
      setStarting(false);
    }
  };

  if (checkingAccess) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          Verifying Working Professional eligibility...
        </div>
      </div>
    );
  }

  if (!eligibility?.eligible) {
    return null;
  }

  const activeStep = !resume ? 1 : isEditingProfile ? 2 : 3;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Prepare Your Managerial Interview"
        description="Upload your latest resume so the AI interviewer can understand your professional background and conduct a personalized interview."
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'AI Mock Interview', href: '/mock-interview' },
          { label: 'Managerial Interview Round' },
        ]}
        badge={
          <Badge variant="accent">
            <Briefcase className="h-3 w-3" />
            {eligibility.normalizedExperienceTier ?? 'Working Professional'}
          </Badge>
        }
      />

      {/* Stepper Header */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { step: 1, label: 'Step 1: Upload Resume', sub: 'PDF or DOCX (private storage)' },
          { step: 2, label: 'Step 2: Review Analysis', sub: 'Verify facts & edit if needed' },
          { step: 3, label: 'Step 3: Configure & Start', sub: 'Difficulty, duration & role' },
        ].map((item) => {
          const completed = (item.step === 1 && Boolean(resume)) || (item.step === 2 && Boolean(resume?.confirmed));
          const active = activeStep === item.step;
          return (
            <div
              key={item.step}
              className={`rounded-xl border px-4 py-3 transition-colors ${
                completed
                  ? 'border-emerald-500/40 bg-emerald-500/5'
                  : active
                    ? 'border-primary/60 bg-primary/10'
                    : 'border-border bg-card/60'
              }`}
            >
              <div className="flex items-center gap-2">
                {completed ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/20 text-[11px] font-bold text-primary">
                    {item.step}
                  </span>
                )}
                <p className="text-xs font-semibold text-foreground">{item.label}</p>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">{item.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Step 1: Resume Upload */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Upload className="h-4 w-4 text-[#22D3EE]" />
                Step 1 — Resume Upload
              </CardTitle>
              <CardDescription>
                Supported formats: PDF and DOCX (max 5 MB). Password-protected, corrupted, or blank
                documents are rejected automatically.
              </CardDescription>
            </div>
            <Badge variant="outline" className="gap-1 text-[11px]">
              <Lock className="h-3 w-3 text-emerald-400" />
              Private Storage · Never in localStorage
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="hidden"
            data-testid="managerial-resume-input"
            onChange={(e) => handleFileSelected(e.target.files?.[0])}
          />

          {!resume ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFileSelected(e.dataTransfer.files?.[0]);
              }}
              className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-muted/30 px-6 py-10 text-center transition-colors hover:border-primary/50"
            >
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <FileText className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold text-foreground">
                Drag and drop your resume here, or click to browse
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                PDF (.pdf) or Microsoft Word (.docx) · Maximum 5 MB · Text-based resume required
              </p>
              <Button
                type="button"
                variant="gradient"
                size="sm"
                className="mt-4"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Uploading & Analyzing...
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    Choose Resume (PDF / DOCX)
                  </>
                )}
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                  <FileCheck2 className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-foreground" data-testid="uploaded-resume-name">
                      {resume.originalFilename}
                    </p>
                    <Badge variant="success">Upload Success</Badge>
                    <Badge variant="outline">{resume.fileExtension.toUpperCase()}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatBytes(resume.fileSizeBytes)} · {resume.extractedCharCount.toLocaleString()}{' '}
                    characters extracted · Analysis:{' '}
                    {resume.analysisSource === 'real_ai_backend'
                      ? 'AI Resume Analyzer'
                      : 'Verified Text Parser'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={uploading || removing}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Replace Resume
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={uploading || removing}
                  onClick={handleRemoveResume}
                  className="text-red-400 hover:text-red-300"
                >
                  {removing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  Remove Resume
                </Button>
              </div>
            </div>
          )}

          {uploading && (
            <div className="space-y-1.5" data-testid="upload-progress">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Uploading securely and extracting resume structure...</span>
                <span className="font-mono font-semibold text-foreground">{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-primary to-[#22D3EE] transition-all duration-200"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          {uploadError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{uploadError}</span>
            </div>
          )}

          <p className="flex items-start gap-2 text-[11px] text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>
              {resume?.privacyNotice ??
                'Your resume is stored privately on the backend for interview personalization only. No public download link is created, and sensitive resume content is never cached in browser localStorage.'}
            </span>
          </p>
        </CardContent>
      </Card>

      {/* Step 2: Resume Analysis Preview */}
      {resume && editedProfile && (
        <Card data-testid="resume-analysis-preview">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <UserCheck className="h-4 w-4 text-[#A78BFA]" />
                  Your Professional Profile
                </CardTitle>
                <CardDescription>
                  Review the facts extracted from your resume. Correct anything that looks inaccurate
                  before starting so the interviewer stays grounded in your real experience.
                </CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant={isEditingProfile ? 'default' : 'outline'}
                onClick={() => setIsEditingProfile((v) => !v)}
              >
                <Edit3 className="h-3.5 w-3.5" />
                {isEditingProfile ? 'Done Editing' : 'Edit Extracted Details'}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            {isEditingProfile ? (
              <div className="grid gap-4 rounded-xl border border-primary/35 bg-primary/5 p-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Current Role</label>
                  <Input
                    value={editedProfile.professionalProfile.currentRole}
                    onChange={(e) =>
                      setEditedProfile({
                        ...editedProfile,
                        professionalProfile: {
                          ...editedProfile.professionalProfile,
                          currentRole: e.target.value,
                        },
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">
                    Resume Experience Summary
                  </label>
                  <Input
                    value={editedProfile.professionalProfile.totalExperience}
                    onChange={(e) =>
                      setEditedProfile({
                        ...editedProfile,
                        professionalProfile: {
                          ...editedProfile.professionalProfile,
                          totalExperience: e.target.value,
                        },
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">
                    Companies (comma-separated)
                  </label>
                  <Input
                    value={editedProfile.professionalProfile.companies.join(', ')}
                    onChange={(e) =>
                      setEditedProfile({
                        ...editedProfile,
                        professionalProfile: {
                          ...editedProfile.professionalProfile,
                          companies: splitCsv(e.target.value),
                        },
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">
                    Primary Technical Skills (comma-separated)
                  </label>
                  <Input
                    value={editedProfile.technicalBackground.languages.join(', ')}
                    onChange={(e) =>
                      setEditedProfile({
                        ...editedProfile,
                        technicalBackground: {
                          ...editedProfile.technicalBackground,
                          languages: splitCsv(e.target.value),
                        },
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5 md:col-span-2">
                  <label className="text-xs font-medium text-foreground">
                    Major Projects (one per line: Project Name — Brief description)
                  </label>
                  <Textarea
                    rows={3}
                    value={editedProfile.projects
                      .map((p) => `${p.name} — ${p.description}`)
                      .join('\n')}
                    onChange={(e) => {
                      const nextProjects = e.target.value
                        .split('\n')
                        .map((line) => line.trim())
                        .filter(Boolean)
                        .map((line) => {
                          const [name, desc] = line.split(/\s*[—–-]\s*/, 2);
                          return {
                            name: name.trim(),
                            description: (desc ?? name).trim(),
                            technicalContributions: [line],
                            architectureDecisions: [],
                            challenges: [],
                            outcomes: [],
                          };
                        });
                      setEditedProfile({ ...editedProfile, projects: nextProjects });
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Profile Summary
                  </p>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Current Role</dt>
                      <dd className="text-right font-semibold text-foreground">
                        {editedProfile.professionalProfile.currentRole}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Experience (Resume)</dt>
                      <dd className="text-right font-medium text-foreground">
                        {editedProfile.professionalProfile.totalExperience}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Companies</dt>
                      <dd className="text-right font-medium text-foreground">
                        {editedProfile.professionalProfile.companies.length > 0
                          ? editedProfile.professionalProfile.companies.join(', ')
                          : 'Not explicitly extracted'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Track Calibration</dt>
                      <dd>
                        <Badge variant="outline">
                          {editedProfile.ownershipLeadership.hasPeopleManagementSignals
                            ? 'Engineering Management / People Lead'
                            : 'Individual Contributor / Technical Lead'}
                        </Badge>
                      </dd>
                    </div>
                  </dl>

                  {allSkillsFlat.length > 0 && (
                    <div className="pt-2">
                      <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                        Technical Skills Extracted
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {allSkillsFlat.slice(0, 14).map((skill) => (
                          <Badge key={skill} variant="secondary" className="text-[11px]">
                            {skill}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Major Projects & Ownership Areas
                  </p>
                  {editedProfile.projects.length > 0 ? (
                    <ul className="space-y-2 text-xs">
                      {editedProfile.projects.slice(0, 4).map((proj, idx) => (
                        <li key={`${proj.name}-${idx}`} className="rounded-lg border border-border/70 bg-card/60 p-2.5">
                          <p className="font-semibold text-foreground">{proj.name}</p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">{proj.description}</p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      No separate project headings detected. Click &ldquo;Edit Extracted Details&rdquo; to add 1–2
                      major projects if you&apos;d like deeper project probing.
                    </p>
                  )}

                  {editedProfile.achievements.length > 0 && (
                    <div className="pt-1">
                      <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                        Quantified Claims Identified
                      </p>
                      <ul className="space-y-1.5 text-[11px]">
                        {editedProfile.achievements.slice(0, 3).map((ach, i) => (
                          <li key={i} className="flex items-start justify-between gap-2 text-muted-foreground">
                            <span>• {ach.statement}</span>
                            <Badge variant="outline" className="shrink-0 text-[10px]">
                              {ach.metric}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Explicit Facts vs Inferences vs Missing Information */}
            <div className="grid gap-3 lg:grid-cols-3">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
                <p className="text-xs font-semibold text-emerald-300">Explicit Resume Facts</p>
                <ul className="mt-2 space-y-1.5 text-[11px] text-muted-foreground">
                  {editedProfile.explicitFacts.map((f, i) => (
                    <li key={i}>• {f}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5">
                <p className="text-xs font-semibold text-amber-300">Inferences Needing Confirmation</p>
                <ul className="mt-2 space-y-1.5 text-[11px] text-muted-foreground">
                  {editedProfile.inferencesNeedingConfirmation.map((f, i) => (
                    <li key={i}>• {f}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-border bg-muted/35 p-3.5">
                <p className="text-xs font-semibold text-foreground">Not Specified in Resume</p>
                <ul className="mt-2 space-y-1.5 text-[11px] text-muted-foreground">
                  {editedProfile.missingInformation.map((f, i) => (
                    <li key={i}>• {f}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Potential Interview Discussion Topics */}
            {editedProfile.potentialDiscussionAreas.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Potential Interview Discussion Topics
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {editedProfile.potentialDiscussionAreas.map((topic, i) => (
                    <div key={i} className="rounded-xl border border-border bg-card/70 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-foreground">{topic.topic}</p>
                        <Badge variant="outline" className="text-[10px]">
                          {topic.category}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">{topic.reason}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Step 3: Managerial Interview Configuration */}
      {resume && editedProfile && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Layers className="h-4 w-4 text-[#22D3EE]" />
              Step 3 — Managerial Interview Configuration
            </CardTitle>
            <CardDescription>
              Customize the difficulty, duration, and target role. Your verified experience tier is
              enforced automatically from your profile.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Target Role</label>
                <Input
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  placeholder="e.g., Senior Backend Engineer, Tech Lead"
                  data-testid="managerial-target-role-input"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">
                  Target Experience Level (Verified Profile)
                </label>
                <div className="flex h-10 items-center justify-between rounded-xl border border-border bg-muted/40 px-3 text-xs">
                  <span className="font-semibold text-foreground">
                    {eligibility.normalizedExperienceTier}
                  </span>
                  <Badge variant="outline" className="text-[10px]">
                    Verified
                  </Badge>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-foreground">Interview Difficulty</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['Moderate', 'Advanced'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setDifficulty(lvl)}
                      className={`rounded-xl border px-3 py-2.5 text-left text-xs transition-all ${
                        difficulty === lvl
                          ? 'border-primary bg-primary/15 text-foreground'
                          : 'border-border bg-muted/30 text-muted-foreground hover:border-primary/40'
                      }`}
                    >
                      <p className="font-semibold">{lvl}</p>
                      <p className="mt-0.5 text-[10px] opacity-80">
                        {lvl === 'Moderate'
                          ? 'Balanced leadership, ownership & behavioral depth'
                          : 'High-bar trade-off probing & senior ambiguity'}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-foreground">Interview Duration</label>
                <div className="grid grid-cols-3 gap-2">
                  {([20, 30, 45] as const).map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setDurationMinutes(mins)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all ${
                        durationMinutes === mins
                          ? 'border-primary bg-primary/15 text-foreground'
                          : 'border-border bg-muted/30 text-muted-foreground hover:border-primary/40'
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      {mins} min
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 md:col-span-2">
                <label className="text-xs font-medium text-foreground">Hiring Manager Persona</label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    {
                      gender: 'female' as const,
                      name: 'Meera Nair',
                      title: 'Engineering Manager · Platform & Payments',
                    },
                    {
                      gender: 'male' as const,
                      name: 'Vikram Deshmukh',
                      title: 'Senior Engineering Manager · Distributed Systems',
                    },
                  ].map((p) => (
                    <button
                      key={p.gender}
                      type="button"
                      onClick={() => setAvatarGender(p.gender)}
                      className={`rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                        avatarGender === p.gender
                          ? 'border-primary bg-primary/15'
                          : 'border-border bg-muted/30 hover:border-primary/40'
                      }`}
                    >
                      <p className="text-xs font-semibold text-foreground">{p.name}</p>
                      <p className="text-[11px] text-muted-foreground">{p.title}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Honest AI Provider Status Notice */}
            <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/35 p-3 text-xs text-muted-foreground">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#22D3EE]" />
              <span>
                {eligibility.liveAiConfigured
                  ? `Live AI Backend Active (${eligibility.activeProvider}). Your interview questions and final report will be generated by the live AI Hiring Manager engine.`
                  : eligibility.requireLiveProvider
                    ? 'Live AI provider credentials are required in this environment and currently not configured. Starting a session will report service unavailable until configured.'
                    : 'Resume-Grounded Local Practice Mode active (no external LLM API key configured). Questions, metric probing, and reports are dynamically grounded in your uploaded resume and interview answers.'}
              </span>
            </div>

            {startError && (
              <div className="flex items-start gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{startError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <Button type="button" variant="outline" onClick={() => navigate('/mock-interview')}>
                Back to AI Mock Interview
              </Button>
              <Button
                type="button"
                variant="gradient"
                size="lg"
                disabled={starting || uploading}
                onClick={handleConfirmAndStart}
                data-testid="confirm-start-managerial-btn"
              >
                {starting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Preparing Interviewer...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Confirm &amp; Start Interview
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
