import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Info,
  Loader2,
  ShieldAlert,
  Sparkles,
  Target,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  resumeStudioService,
  type JdMatchView,
  type ResumeSummaryCard,
} from '@/services/resumeStudioService';
import { useToast } from '@/store/toastStore';

const ROLE_PRESETS = [
  'Java Backend Developer',
  'Software Engineer',
  'Full Stack Developer',
  'Frontend Developer',
  'Data Engineer',
  'DevOps Engineer',
];

export default function ResumeJdMatchPage() {
  const [searchParams] = useSearchParams();
  const initialResumeId = searchParams.get('resumeId') ?? '';
  const { toast } = useToast();

  const [resumes, setResumes] = useState<ResumeSummaryCard[]>([]);
  const [selectedResumeId, setSelectedResumeId] = useState(initialResumeId);
  const [targetRole, setTargetRole] = useState('Java Backend Developer');
  const [jobDescription, setJobDescription] = useState('');
  const [matching, setMatching] = useState(false);
  const [result, setResult] = useState<JdMatchView | null>(null);
  const [history, setHistory] = useState<JdMatchView[]>([]);

  useEffect(() => {
    void resumeStudioService
      .listResumes()
      .then((list) => {
        setResumes(list);
        const chosen = initialResumeId || list[0]?.id || '';
        setSelectedResumeId(chosen);
        const found = list.find((r) => r.id === chosen);
        if (found?.targetRole) setTargetRole(found.targetRole);
      })
      .catch(() => {});
  }, [initialResumeId]);

  useEffect(() => {
    if (!selectedResumeId) return;
    void resumeStudioService
      .listJdMatches(selectedResumeId)
      .then((items) => {
        setHistory(items);
        if (items.length > 0 && !result) setResult(items[0]);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedResumeId]);

  const handleMatch = async () => {
    if (!selectedResumeId) {
      toast({
        tone: 'warning',
        title: 'Create or upload a resume first',
        description: 'You need at least one saved resume to run Job Description Matching.',
      });
      return;
    }
    if (jobDescription.trim().length < 30) {
      toast({
        tone: 'warning',
        title: 'Job description too short',
        description: 'Paste at least 30 characters from a job posting for meaningful matching.',
      });
      return;
    }

    setMatching(true);
    try {
      const res = await resumeStudioService.matchJobDescription(selectedResumeId, {
        targetRole: targetRole.trim() || 'Software Engineer',
        jobDescription: jobDescription.trim(),
      });
      setResult(res);
      setHistory((prev) => [res, ...prev]);
      toast({
        tone: 'success',
        title: 'Job Description Matched',
        description: `Relevance Score: ${res.relevanceScore}/100 · Keyword Coverage: ${res.keywordCoveragePercent}%.`,
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'JD Matching failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setMatching(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-1 text-xs text-muted-foreground">
          <Link to="/resume-studio">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Resume Studio
          </Link>
        </Button>
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
          Job Description Matcher
        </h1>
        <p className="text-xs text-muted-foreground">
          Compare your resume against any specific job posting to inspect verified skill overlap and experience gaps honestly.
        </p>
      </div>

      {resumes.length === 0 ? (
        <Card className="studio-card p-8 text-center">
          <Target className="mx-auto h-10 w-10 text-primary/70" />
          <h2 className="mt-3 text-base font-bold text-foreground">No saved resumes found</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Upload an existing resume or create one from a template first.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Button asChild variant="gradient" size="sm">
              <Link to="/resume-studio/analyze">Upload Resume</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/resume-studio/templates">Browse Templates</Link>
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Input Panel */}
          <Card className="studio-card p-5 space-y-4 lg:col-span-5">
            <div>
              <label className="text-xs font-semibold text-foreground">Select Resume Version</label>
              <select
                value={selectedResumeId}
                onChange={(e) => {
                  setSelectedResumeId(e.target.value);
                  setResult(null);
                }}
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
              <label className="text-xs font-semibold text-foreground">Target Role</label>
              <Input
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                className="mt-1 text-xs"
                placeholder="Enter target role..."
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {ROLE_PRESETS.map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => setTargetRole(role)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      targetRole === role
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border bg-background text-muted-foreground hover:border-primary/40'
                    }`}
                  >
                    {role}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-foreground">Paste Job Description</label>
              <Textarea
                rows={10}
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                className="mt-1 text-xs"
                placeholder="Paste the full responsibilities, required skills, and qualifications from the job posting..."
              />
            </div>

            <Button
              variant="gradient"
              className="w-full"
              onClick={() => void handleMatch()}
              disabled={matching}
            >
              {matching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Target className="h-4 w-4" />}
              Analyze Job Relevance
            </Button>

            <div className="rounded-xl border border-border/80 bg-muted/40 p-3 text-[11px] text-muted-foreground">
              <strong className="text-foreground">Zero Fabrication Policy:</strong> Missing JD skills are strictly shown as unverified suggestions for you to review — never claim skills you cannot defend.
            </div>
          </Card>

          {/* Match Report Panel */}
          <div className="space-y-4 lg:col-span-7">
            {result ? (
              <>
                {result.providerNotice && (
                  <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50/75 p-3.5 text-xs text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
                    <Info className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{result.providerNotice}</span>
                  </div>
                )}

                <Card className="studio-card p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-foreground">
                        Match Report — {result.targetRole}
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        {result.liveAiUsed ? 'AI-Enhanced Analysis' : 'Deterministic Skill & Experience Match'}
                      </p>
                    </div>
                    <Badge variant={result.relevanceScore >= 70 ? 'success' : 'warning'} className="text-xs">
                      Relevance: {result.relevanceScore}/100
                    </Badge>
                  </div>

                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-border p-3.5">
                      <div className="flex justify-between text-xs font-semibold">
                        <span>Overall Job Relevance</span>
                        <span className="text-primary">{result.relevanceScore}%</span>
                      </div>
                      <Progress value={result.relevanceScore} className="mt-2 h-2" />
                    </div>
                    <div className="rounded-xl border border-border p-3.5">
                      <div className="flex justify-between text-xs font-semibold">
                        <span>JD Keyword Coverage</span>
                        <span className="text-primary">{result.keywordCoveragePercent}%</span>
                      </div>
                      <Progress value={result.keywordCoveragePercent} className="mt-2 h-2" />
                    </div>
                  </div>

                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4 dark:border-emerald-500/20 dark:bg-emerald-500/5">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Matching Skills on Your Resume ({result.matchingSkills.length})
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {result.matchingSkills.length > 0 ? (
                          result.matchingSkills.map((s) => (
                            <Badge key={s} variant="success" className="text-[11px]">
                              {s}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-xs text-muted-foreground">No direct JD tech skills matched yet.</span>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-4 dark:border-amber-500/20 dark:bg-amber-500/5">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Missing / Unverified Skills ({result.missingUnverifiedSkills.length})
                      </p>
                      <p className="mt-0.5 text-[10px] text-muted-foreground">
                        Verify whether you actually have each skill before adding it.
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {result.missingUnverifiedSkills.length > 0 ? (
                          result.missingUnverifiedSkills.map((s) => (
                            <Badge key={s} variant="outline" className="text-[11px]">
                              {s}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-xs text-emerald-700 dark:text-emerald-300">
                            All extracted JD technical keywords are present!
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </Card>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Card className="studio-card p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                      Relevant Experience &amp; Projects
                    </h3>
                    <ul className="mt-2.5 list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
                      {result.relevantExperience.length > 0 ? (
                        result.relevantExperience.map((item, i) => <li key={i}>{item}</li>)
                      ) : (
                        <li>No direct experience overlap highlighted yet.</li>
                      )}
                    </ul>
                  </Card>

                  <Card className="studio-card p-4">
                    <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                      <AlertCircle className="h-3.5 w-3.5" />
                      Experience Gaps
                    </h3>
                    <ul className="mt-2.5 list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
                      {result.experienceGaps.length > 0 ? (
                        result.experienceGaps.map((g, i) => <li key={i}>{g}</li>)
                      ) : (
                        <li>No major structural experience gaps detected.</li>
                      )}
                    </ul>
                  </Card>
                </div>

                <Card className="studio-card p-5">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                    <Sparkles className="h-4 w-4 text-primary" />
                    Recommended Tailoring Improvements
                  </h3>
                  <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-xs text-muted-foreground">
                    {result.recommendedImprovements.map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                  <div className="mt-4">
                    <Button asChild size="sm" variant="outline">
                      <Link to={`/resume-studio/builder/${selectedResumeId}`}>
                        Edit Resume in Builder
                      </Link>
                    </Button>
                  </div>
                </Card>
              </>
            ) : (
              <Card className="studio-card flex min-h-[360px] flex-col items-center justify-center p-8 text-center">
                <Target className="h-10 w-10 text-primary/60" />
                <h3 className="mt-3 text-base font-bold text-foreground">
                  Paste a Job Description to Run Matching
                </h3>
                <p className="mt-1 max-w-md text-xs text-muted-foreground">
                  We compare your verified resume skills, projects, and experience against the job posting and highlight concrete tailoring steps.
                </p>
              </Card>
            )}

            {history.length > 1 && (
              <Card className="studio-card p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Recent JD Matches for This Resume
                </h3>
                <div className="mt-2.5 space-y-2">
                  {history.slice(0, 5).map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setResult(h)}
                      className="flex w-full items-center justify-between rounded-xl border border-border/80 px-3 py-2 text-left text-xs hover:bg-muted/50"
                    >
                      <span className="truncate font-semibold text-foreground">{h.targetRole}</span>
                      <Badge variant="outline">{h.relevanceScore}/100</Badge>
                    </button>
                  ))}
                </div>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
