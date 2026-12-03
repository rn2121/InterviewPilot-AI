import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  CheckCircle2,
  Clock,
  FileSearch,
  Lightbulb,
  Quote,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import {
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
} from 'recharts';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { mapBackendInterviewReport } from '@/services/interviewOrchestrator';
import { platformService } from '@/services/platformService';
import { useAppStore } from '@/store/appStore';
import type { EvaluationConfidenceLevel, InterviewDimensionScore } from '@/types';
import { cn } from '@/utils/cn';
import { formatDateShort } from '@/utils/format';

function confidenceLabel(conf?: EvaluationConfidenceLevel): string {
  switch (conf) {
    case 'high':
      return 'High Confidence';
    case 'medium':
      return 'Medium Confidence';
    case 'low':
      return 'Low Confidence';
    case 'insufficient_evidence':
      return 'Insufficient Evidence';
    default:
      return 'Standard';
  }
}

export default function MockInterviewReportPage() {
  const { reportId = '' } = useParams<{ reportId: string }>();
  const theme = useAppStore((s) => s.theme);
  const cachedReport = useAppStore((s) => s.interviewReports.find((r) => r.id === reportId));

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(reportId);
  const { data: fetchedRaw, isLoading } = useQuery({
    queryKey: ['interview-report', reportId],
    queryFn: () => platformService.getReportById(reportId),
    enabled: !cachedReport && isUuid && isBackendApiEnabled() && Boolean(tokenStorage.get()),
  });

  if (isLoading && !cachedReport) {
    return <PageSkeleton />;
  }

  const report = cachedReport ?? (fetchedRaw ? mapBackendInterviewReport(fetchedRaw) : undefined);

  if (!report) {
    return (
      <ErrorState
        title="Interview report not found"
        description="Check your AI Mock Interview history to access past scorecards."
      />
    );
  }

  // Backward-compatible 8-dimension list (uses stored evidence-based dimensionScores when available)
  const dimensionList: InterviewDimensionScore[] = report.dimensionScores ?? [
    {
      key: 'technicalKnowledge',
      label: 'Technical Knowledge',
      score: report.technicalKnowledge,
      confidence: 'medium',
      evidenceNote: 'Derived from technical explanation depth.',
    },
    {
      key: 'problemSolving',
      label: 'Problem Solving',
      score: report.problemSolving,
      confidence: 'medium',
      evidenceNote: 'Derived from structured problem breakdown.',
    },
    {
      key: 'codingQuality',
      label: 'Coding Quality',
      score: report.codingQuality,
      confidence: report.codeSubmitted ? 'medium' : 'insufficient_evidence',
      evidenceNote: report.codeSubmitted
        ? 'Derived from workspace code submissions.'
        : 'No code submitted.',
    },
    {
      key: 'communication',
      label: 'Communication',
      score: report.communication,
      confidence: 'medium',
      evidenceNote: 'Derived from conversation transcript clarity.',
    },
  ];

  const radarData = dimensionList
    .filter((d) => d.score !== null)
    .map((d) => ({
      metric:
        d.label.length > 16
          ? d.label
              .replace('System Design Understanding', 'System Design')
              .replace('Complexity Analysis', 'Complexity')
              .replace('Conceptual Clarity', 'Clarity')
              .replace('Practical Experience', 'Practical Exp')
              .replace('Technical Knowledge', 'Tech Knowledge')
          : d.label,
      score: d.score ?? 0,
    }));

  const verdictVariant =
    report.verdict === 'Strong Hire' || report.verdict === 'Hire'
      ? 'success'
      : report.verdict === 'Insufficient Evidence'
        ? 'outline'
        : 'warning';

  const isDemoMode = report.isSimulated !== false && report.engineMode !== 'real_ai_backend';

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Mock Interview Scorecard"
        description={`${report.config.role} (${report.config.experience}) · ${report.config.type} · Completed ${formatDateShort(report.completedAt)}`}
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'AI Mock Interview', href: '/mock-interview' },
          { label: 'Interview Report' },
        ]}
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={verdictVariant}>{report.verdict}</Badge>
            <Badge variant={isDemoMode ? 'warning' : 'success'}>
              <Brain className="h-3 w-3" />
              {isDemoMode ? 'DEMO MODE · Simulated Evaluation' : 'Real AI Evaluation'}
            </Badge>
            {report.overallConfidence && (
              <Badge variant="outline">{confidenceLabel(report.overallConfidence)}</Badge>
            )}
          </div>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link to="/mock-interview/configure">
                <RotateCcw className="h-4 w-4" />
                Practice Another Round
              </Link>
            </Button>
            <Button asChild variant="gradient">
              <Link to="/reports">
                Full Analytics
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        }
      />

      {/* AI Assessment Summary & Transparency Banner */}
      {report.aiAssessmentSummary && (
        <div
          className={cn(
            'flex items-start gap-3 rounded-2xl border p-4 text-xs leading-relaxed',
            report.overallConfidence === 'insufficient_evidence'
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
              : 'border-border bg-muted/45 text-muted-foreground'
          )}
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <div className="space-y-1">
            <p className="font-semibold text-foreground">
              {isDemoMode ? 'AI Assessment Summary (DEMO MODE)' : 'AI Assessment Summary'}
            </p>
            <p>{report.aiAssessmentSummary}</p>
          </div>
        </div>
      )}

      {/* Top Hero Score Summary + Competency Radar */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="flex flex-col justify-between p-6 lg:col-span-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <Badge variant="default">
                <Trophy className="h-3 w-3" />
                Overall Score
              </Badge>
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="h-3.5 w-3.5" /> {report.durationSpentMinutes} min ·{' '}
                {report.transcriptCount} turn(s)
              </span>
            </div>

            {report.verdict === 'Insufficient Evidence' && report.overallScore === 0 ? (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4">
                <p className="text-lg font-bold text-foreground">Insufficient Evidence</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Not enough candidate responses were observed to assign an overall score. No score
                  was fabricated.
                </p>
              </div>
            ) : (
              <div className="flex items-baseline gap-2">
                <span className="text-5xl font-extrabold tracking-tight text-accent">
                  {report.overallScore}
                </span>
                <span className="text-lg font-semibold text-muted-foreground">/ 100</span>
              </div>
            )}

            <p className="text-sm leading-relaxed text-muted-foreground">
              Hiring bar verdict: <strong className="text-foreground">{report.verdict}</strong>{' '}
              calibrated against <strong className="text-foreground">{report.config.difficulty}</strong>{' '}
              {report.config.role} expectations.
            </p>
          </div>

          <div className="mt-6 space-y-3 border-t border-border pt-4">
            {dimensionList.map((d) => (
              <div key={d.key} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-foreground">{d.label}</span>
                  {d.score !== null ? (
                    <span className="font-mono font-bold text-primary dark:text-[#C4B5FD]">
                      {d.score}/100
                    </span>
                  ) : (
                    <span className="text-[10px] font-medium text-muted-foreground">
                      Not Assessed
                    </span>
                  )}
                </div>
                {d.score !== null ? (
                  <Progress value={d.score} className="h-1.5" />
                ) : (
                  <div className="h-1.5 w-full rounded-full bg-muted/60" />
                )}
                <p className="text-[10px] text-muted-foreground">{d.evidenceNote}</p>
              </div>
            ))}
          </div>
        </Card>

        <div className="space-y-6 lg:col-span-7">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-accent" />
                Multi-Dimensional Competency Profile
              </CardTitle>
              <CardDescription>
                Plots only dimensions with observed interview evidence ({radarData.length} of{' '}
                {dimensionList.length} assessed).
              </CardDescription>
            </CardHeader>
            <CardContent>
              {radarData.length >= 3 ? (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={radarData}>
                      <PolarGrid stroke={theme === 'dark' ? '#27334B' : '#CBD5E1'} />
                      <PolarAngleAxis
                        dataKey="metric"
                        tick={{ fill: theme === 'dark' ? '#CBD5E1' : '#334155', fontSize: 11 }}
                      />
                      <Radar
                        name="Score"
                        dataKey="score"
                        stroke="#7657F6"
                        fill="#7657F6"
                        fillOpacity={0.38}
                      />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-56 flex-col items-center justify-center rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                  <FileSearch className="h-6 w-6 text-muted-foreground/70" />
                  <p className="mt-2 font-semibold text-foreground">
                    Need at least 3 assessed dimensions to plot competency radar
                  </p>
                  <p className="mt-1 max-w-sm">
                    Complete more conversational turns and coding/complexity discussion to populate
                    all 8 competency dimensions.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Coverage Matrix: Topics Assessed vs Topics Not Assessed + Concepts */}
          {(report.topicsAssessed || report.topicsNotAssessed) && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Assessment Coverage &amp; Memory</CardTitle>
                <CardDescription>
                  Transparent breakdown of what was actually assessed vs. areas not yet covered.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2 text-xs">
                <div className="space-y-2">
                  <p className="font-semibold text-emerald-600 dark:text-emerald-400">
                    Topics Assessed ({report.topicsAssessed?.length ?? 0})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(report.topicsAssessed ?? []).length > 0 ? (
                      report.topicsAssessed!.map((t) => (
                        <Badge key={t} variant="success" className="text-[10px]">
                          {t}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-muted-foreground">None assessed yet</span>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="font-semibold text-muted-foreground">
                    Topics Not Assessed ({report.topicsNotAssessed?.length ?? 0})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(report.topicsNotAssessed ?? []).length > 0 ? (
                      report.topicsNotAssessed!.map((t) => (
                        <Badge key={t} variant="outline" className="text-[10px]">
                          {t}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        All planned areas covered
                      </span>
                    )}
                  </div>
                </div>

                {(report.conceptsUnderstood?.length ?? 0) > 0 && (
                  <div className="space-y-1.5 sm:col-span-2 border-t border-border pt-3">
                    <p className="font-semibold text-foreground">Concepts Demonstrated</p>
                    <div className="flex flex-wrap gap-1.5">
                      {report.conceptsUnderstood!.map((c) => (
                        <Badge key={c} variant="secondary" className="text-[10px]">
                          {c}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {(report.conceptsMisunderstood?.length ?? 0) > 0 && (
                  <div className="space-y-1.5 sm:col-span-2">
                    <p className="font-semibold text-rose-600 dark:text-rose-400">
                      Detected Misconceptions / Gaps
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {report.conceptsMisunderstood!.map((c) => (
                        <Badge key={c} variant="destructive" className="text-[10px]">
                          {c}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Observed Evidence Log (Verbatim Transcript & Code Evidence) */}
      {report.observedEvidence && report.observedEvidence.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Quote className="h-4 w-4 text-primary" />
              Observed Evidence from Your Interview Transcript
            </CardTitle>
            <CardDescription>
              Direct excerpts from your actual answers and code runs supporting the scores above.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            {report.observedEvidence.map((ev, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{ev.topic}</span>
                  <Badge
                    variant={
                      ev.signal === 'positive'
                        ? 'success'
                        : ev.signal === 'gap'
                          ? 'destructive'
                          : 'warning'
                    }
                    className="text-[10px] capitalize"
                  >
                    {ev.signal}
                  </Badge>
                </div>
                <p className="italic text-foreground/90">&ldquo;{ev.quote}&rdquo;</p>
                <p className="text-[11px] text-muted-foreground">{ev.observation}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Strengths, Weaknesses, Recommended Improvements */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base text-emerald-500 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              Strengths
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5 text-xs leading-relaxed text-muted-foreground">
              {report.strengths.map((s, idx) => (
                <li
                  key={idx}
                  className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3"
                >
                  {s}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base text-amber-500 dark:text-amber-400">
              <AlertTriangle className="h-4 w-4" />
              Areas to Strengthen
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5 text-xs leading-relaxed text-muted-foreground">
              {report.weaknesses.map((w, idx) => (
                <li key={idx} className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
                  {w}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base text-accent">
              <Lightbulb className="h-4 w-4" />
              Recommended Next Steps
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5 text-xs leading-relaxed text-muted-foreground">
              {report.recommendedImprovements.map((rec, idx) => (
                <li key={idx} className="rounded-lg border border-border bg-muted/50 p-3">
                  {rec}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
