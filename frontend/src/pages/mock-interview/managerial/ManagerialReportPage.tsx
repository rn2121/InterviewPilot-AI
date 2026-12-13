import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSearch,
  Info,
  Lightbulb,
  Loader2,
  MessageSquare,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiClientError } from '@/services/apiClient';
import {
  isClientWorkingProfessional,
  managerialInterviewService,
  type ManagerialReportResponse,
} from '@/services/managerialInterviewService';
import { useAuthStore } from '@/store/authStore';
import { formatDateShort } from '@/utils/format';

function scoreBadgeVariant(score: number): 'success' | 'warning' | 'destructive' {
  if (score >= 75) return 'success';
  if (score >= 58) return 'warning';
  return 'destructive';
}

function findingStatusMeta(status: string): { label: string; variant: 'success' | 'warning' | 'outline' } {
  switch (status) {
    case 'ADEQUATELY_EXPLAINED':
      return { label: 'Adequately Explained', variant: 'success' };
    case 'NEEDS_MORE_DETAIL':
      return { label: 'Needs More Detail', variant: 'warning' };
    case 'CLARIFICATION_RECOMMENDED':
      return { label: 'Clarification Recommended', variant: 'warning' };
    default:
      return { label: 'Not Discussed', variant: 'outline' };
  }
}

export default function ManagerialReportPage() {
  const { reportId } = useParams<{ reportId: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  const [reportData, setReportData] = useState<ManagerialReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);

  useEffect(() => {
    if (user && !isClientWorkingProfessional(user)) {
      navigate('/mock-interview', { replace: true });
      return;
    }
    if (!reportId) {
      navigate('/mock-interview', { replace: true });
      return;
    }
    let cancelled = false;
    async function load() {
      try {
        const res = await managerialInterviewService.getReport(reportId!);
        if (!cancelled) setReportData(res);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 403) {
          navigate('/mock-interview', { replace: true });
          return;
        }
        setError(err instanceof Error ? err.message : 'Unable to load managerial interview report.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [navigate, reportId, user]);

  if (loading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          Loading Managerial Interview Report...
        </div>
      </div>
    );
  }

  if (!reportData) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
          <AlertCircle className="h-8 w-8 text-red-400" />
          <p className="text-sm text-foreground">{error ?? 'Report not found.'}</p>
          <Button asChild variant="outline" size="sm">
            <Link to="/mock-interview">Back to AI Mock Interview</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const { report } = reportData;
  const op = report.overallPerformance;

  const subMetrics = [
    { label: 'Communication', score: op.communicationScore },
    { label: 'Confidence Indicators (Observable)', score: op.observableConfidenceScore },
    { label: 'Clarity', score: op.clarityScore },
    { label: 'Structured Thinking', score: op.structuredThinkingScore },
    { label: 'Ownership', score: op.ownershipScore },
    { label: 'Problem-Solving', score: op.problemSolvingScore },
    { label: 'Leadership & Collaboration', score: op.leadershipCollaborationScore },
    { label: 'Decision-Making', score: op.decisionMakingScore },
  ];

  return (
    <div className="space-y-6" data-testid="managerial-report-page">
      <PageHeader
        title={`Managerial Interview Report — ${reportData.targetRole}`}
        description={`${reportData.verifiedExperienceBand} · ${reportData.difficulty} Difficulty · ${reportData.durationMinutes} min · Completed ${formatDateShort(reportData.completedAt)}`}
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'AI Mock Interview', href: '/mock-interview' },
          { label: 'Managerial Report' },
        ]}
        badge={
          <Badge variant={scoreBadgeVariant(op.overallScore)}>
            <Award className="h-3 w-3" />
            Overall Score: {op.overallScore}/100
          </Badge>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/mock-interview">
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Studio
              </Link>
            </Button>
            <Button asChild variant="gradient" size="sm">
              <Link to="/mock-interview/managerial">
                <RotateCcw className="h-3.5 w-3.5" />
                New Managerial Round
              </Link>
            </Button>
          </div>
        }
      />

      {/* 1. Overall Performance */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-[#22D3EE]" />
            1. Overall Performance
          </CardTitle>
          <CardDescription>{op.summary}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {subMetrics.map((m) => (
              <div
                key={m.label}
                className="rounded-xl border border-border bg-muted/35 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">{m.label}</span>
                  <span className="font-mono text-sm font-bold text-foreground">{m.score}/100</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full ${
                      m.score >= 75
                        ? 'bg-emerald-400'
                        : m.score >= 58
                          ? 'bg-amber-400'
                          : 'bg-red-400'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(4, m.score))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <span>{op.evaluationBasisNote}</span>
          </div>
        </CardContent>
      </Card>

      {/* 2. Category-wise Evaluation */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Target className="h-4 w-4 text-[#A78BFA]" />
            2. Category-Wise Evaluation
          </CardTitle>
          <CardDescription>
            Performance across all 7 Managerial Interview dimensions.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          {report.categoryEvaluations.map((cat) => (
            <div key={cat.category} className="rounded-xl border border-border bg-muted/25 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-foreground">{cat.category}</p>
                {cat.covered ? (
                  <Badge variant={scoreBadgeVariant(cat.score)}>{cat.score}/100</Badge>
                ) : (
                  <Badge variant="outline">Not Reached</Badge>
                )}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{cat.assessment}</p>
              <p className="mt-2 rounded-lg bg-card/70 p-2 text-[11px] italic text-muted-foreground">
                {cat.keyEvidence}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* 3. Strengths & 4. Areas of Improvement */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              3. Strengths
            </CardTitle>
            <CardDescription>Concrete positives observed from your interview answers.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {report.strengths.map((s, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5"
              >
                <p className="text-xs font-semibold text-emerald-300">{s.title}</p>
                <p className="mt-1 text-xs text-foreground/90">{s.evidenceFromInterview}</p>
                <p className="mt-1.5 text-[11px] text-muted-foreground">{s.whyItMatters}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              4. Areas of Improvement
            </CardTitle>
            <CardDescription>
              Gaps in specificity, structure, ownership clarity, or metric defense.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {report.areasOfImprovement.map((area, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-amber-300">{area.area}</p>
                  <Badge variant="outline" className="text-[10px]">
                    {area.issueType}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-foreground/90">{area.observation}</p>
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  <strong className="text-foreground">Action:</strong> {area.actionableAdvice}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* 5. Resume-Based Findings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileSearch className="h-4 w-4 text-[#22D3EE]" />
            5. Resume-Based Findings
          </CardTitle>
          <CardDescription>
            How claims, metrics, and projects from your resume aligned with the interview
            conversation. Items needing clarification are flagged for preparation — never judged as
            inaccurate.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {report.resumeBasedFindings.map((item, idx) => {
            const meta = findingStatusMeta(item.status);
            return (
              <div key={idx} className="rounded-xl border border-border bg-muted/25 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-foreground">{item.claimOrTopic}</p>
                  <Badge variant={meta.variant}>{meta.label}</Badge>
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">{item.discussionSummary}</p>
                <p className="mt-1 text-[11px] text-foreground/85">
                  <strong>Next step:</strong> {item.followUpRecommendation}
                </p>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* 6. Suggested Better Answers */}
      {report.suggestedBetterAnswers.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Lightbulb className="h-4 w-4 text-[#A78BFA]" />
              6. Suggested Better Answers
            </CardTitle>
            <CardDescription>
              STAR restructuring based strictly on facts you shared — placeholders mark where you
              should fill in your own real baselines or metrics.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {report.suggestedBetterAnswers.map((item, idx) => (
              <div key={idx} className="space-y-2.5 rounded-xl border border-border bg-muted/25 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="outline">{item.category}</Badge>
                </div>
                <p className="text-xs font-semibold text-foreground">Q: {item.questionAsked}</p>
                <p className="text-xs text-amber-300/90">
                  <strong>What was missing:</strong> {item.whatWasMissing}
                </p>
                <p className="text-xs text-muted-foreground">
                  <strong>STAR Structure:</strong> {item.starStructureGuide}
                </p>
                <div className="rounded-xl border border-primary/25 bg-primary/5 p-3 text-xs leading-relaxed text-foreground">
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-primary">
                    Improved Answer Template (Grounded in Your Facts)
                  </p>
                  {item.improvedSampleAnswer}
                </div>
                {item.additionalInfoToConsider.length > 0 && (
                  <ul className="space-y-1 text-[11px] text-muted-foreground">
                    <li className="font-semibold text-foreground">Additional details to consider adding:</li>
                    {item.additionalInfoToConsider.map((tip, i) => (
                      <li key={i}>• {tip}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* 7. Final Preparation Plan */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <BookOpen className="h-4 w-4 text-emerald-400" />
            7. Final Preparation Plan
          </CardTitle>
          <CardDescription>
            Actionable roadmap for your upcoming hiring manager and leadership rounds.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-border bg-muted/25 p-4">
            <p className="text-xs font-semibold text-foreground">Topics to Improve</p>
            <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
              {report.preparationPlan.topicsToImprove.map((t, i) => (
                <li key={i}>• {t}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-border bg-muted/25 p-4">
            <p className="text-xs font-semibold text-foreground">Recommended Practice Questions</p>
            <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
              {report.preparationPlan.recommendedPracticeQuestions.map((q, i) => (
                <li key={i}>• {q}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-border bg-muted/25 p-4">
            <p className="text-xs font-semibold text-foreground">Suggested Follow-Up Interviews</p>
            <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
              {report.preparationPlan.suggestedFollowUpInterviews.map((f, i) => (
                <li key={i}>• {f}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-border bg-muted/25 p-4">
            <p className="text-xs font-semibold text-foreground">Actionable Next Steps</p>
            <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
              {report.preparationPlan.actionableNextSteps.map((s, i) => (
                <li key={i}>• {s}</li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>

      {/* Collapsible Full Transcript */}
      <Card>
        <CardHeader>
          <button
            type="button"
            onClick={() => setShowTranscript((v) => !v)}
            className="flex w-full items-center justify-between text-left"
          >
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <MessageSquare className="h-4 w-4 text-[#22D3EE]" />
                Full Interview Transcript ({reportData.transcript.length} messages)
              </CardTitle>
              <CardDescription>
                Persisted Q&amp;A record from this Managerial Interview session.
              </CardDescription>
            </div>
            {showTranscript ? (
              <ChevronUp className="h-4 w-4 text-muted-foreground" />
            ) : (
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            )}
          </button>
        </CardHeader>
        {showTranscript && (
          <CardContent className="space-y-3 border-t border-border pt-4">
            {reportData.transcript.map((m, idx) => (
              <div
                key={idx}
                className={`rounded-xl border p-3 text-xs ${
                  m.sender === 'INTERVIEWER'
                    ? 'border-border bg-muted/35'
                    : 'border-primary/30 bg-primary/10'
                }`}
              >
                <div className="mb-1 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <span>{m.sender === 'INTERVIEWER' ? 'Hiring Manager' : 'Candidate (You)'}</span>
                  <span>·</span>
                  <span>{m.stage}</span>
                </div>
                <p className="whitespace-pre-line leading-relaxed text-foreground">{m.messageText}</p>
              </div>
            ))}
          </CardContent>
        )}
      </Card>

      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <Info className="h-3.5 w-3.5 text-[#22D3EE]" />
        <span>
          Report engine:{' '}
          {reportData.liveAiActive ? 'Live AI Backend' : 'Resume-Grounded Local Evaluation Engine'} ·
          Persisted to your account.
        </span>
      </div>
    </div>
  );
}
