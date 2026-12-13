import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Compass,
  Flame,
  Info,
  RotateCcw,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/States';
import { StatCard } from '@/components/common/StatCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { ACTION_SEMANTICS, healthStatusStyle } from '@/design/actionSemantics';
import { workspaceService } from '@/services/workspaceService';
import { useAppStore } from '@/store/appStore';
import { cn } from '@/utils/cn';
import { formatDateShort } from '@/utils/format';

export default function ReportsPage() {
  const theme = useAppStore((s) => s.theme);
  const isDark = theme === 'dark';
  const chartGridColor = isDark ? '#27334B' : '#E2E8F0';
  const chartTickColor = isDark ? '#94A3B8' : '#475569';
  const chartTooltipStyle = isDark
    ? {
        backgroundColor: '#131C31',
        borderColor: '#27334B',
        borderRadius: '10px',
        color: '#F8FAFC',
      }
    : {
        backgroundColor: '#FFFFFF',
        borderColor: '#CBD5E1',
        borderRadius: '10px',
        color: '#0F172A',
      };

  const {
    data: report,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['workspace-personalized-report'],
    queryFn: workspaceService.getPersonalizedReport,
    staleTime: 30_000,
  });

  if (isLoading) return <PageSkeleton />;

  if (isError || !report) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="My Reports"
          description="Career roadmap completion, module progress, assessment performance, strong & weak topics, and trends."
          breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'My Reports' }]}
        />
        <ErrorState
          title="Unable to load your preparation report"
          description="We could not retrieve your persisted progress and assessment analytics right now."
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  const { roadmap, modules, moduleHealth } = report;

  return (
    <div className="space-y-6" data-testid="personalized-reports-page">
      <PageHeader
        title="My Reports"
        description={`Backend-verified career preparation report for ${report.profile.fullName} (${report.workspaceMode === 'STUDENT' ? 'College Student' : 'Working Professional'}).`}
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'My Reports' }]}
        badge={
          <Badge variant="outline" className={ACTION_SEMANTICS.reports.badge}>
            <BarChart3 className="h-3 w-3" />
            Live PostgreSQL Analytics
          </Badge>
        }
        actions={
          <Button asChild variant="gradient" size="sm">
            <Link to={roadmap.resumeStageHref || '/career-roadmap'}>
              Continue Roadmap
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        }
      />

      {/* Transparency / Evidence Banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-indigo-500/30 bg-indigo-500/[0.06] px-4 py-3 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
        <span>{report.honestyNote}</span>
      </div>

      {/* Top KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Roadmap Completion"
          value={`${roadmap.progressPercent}%`}
          helper={`${roadmap.completedStages} of ${roadmap.totalStages} stages done · ${roadmap.remainingStages} remaining`}
          icon={<Compass className="h-5 w-5" />}
          accentClass="bg-indigo-500/15 text-indigo-300"
        />
        <StatCard
          label="Assessment Accuracy"
          value={
            report.overallAssessmentAccuracy !== null
              ? `${report.overallAssessmentAccuracy}%`
              : 'No Tests Yet'
          }
          helper={`${report.totalAssessmentsSubmitted} submitted assessment(s)`}
          icon={<Target className="h-5 w-5" />}
          accentClass="bg-emerald-500/15 text-emerald-300"
        />
        <StatCard
          label="Study Activity & Streak"
          value={`${report.streakDays}d Streak`}
          helper={`${report.totalPracticeMinutes} min recorded practice`}
          icon={<Flame className="h-5 w-5" />}
          accentClass="bg-amber-500/15 text-amber-300"
        />
        <StatCard
          label="Revision Sessions"
          value={`${report.totalRevisionsCount}`}
          helper={`${modules.mockInterviewsCompleted} AI mock interview(s) completed`}
          icon={<RotateCcw className="h-5 w-5" />}
          accentClass="bg-blue-500/15 text-blue-300"
        />
      </div>

      {/* Career Roadmap Completion & Stage Breakdown */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Compass className="h-4 w-4 text-primary" />
                Career Roadmap Progress — {roadmap.title}
              </CardTitle>
              <CardDescription>
                Completed {roadmap.completedStages} of {roadmap.totalStages} stages ·{' '}
                {roadmap.remainingStages} remaining
              </CardDescription>
            </div>
            <span className="font-mono text-sm font-bold text-primary">
              {roadmap.progressPercent}%
            </span>
          </div>
          <Progress value={roadmap.progressPercent} className="mt-2 h-2" />
        </CardHeader>
        <CardContent>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {roadmap.stages.map((st) => {
              const badge = healthStatusStyle(st.status);
              return (
                <div
                  key={st.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/20 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-foreground">
                      {st.stageNumber}. {st.title}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{st.completionPercent}% done</p>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold',
                      badge.className
                    )}
                  >
                    {badge.label}
                  </span>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Module-Wise Progress Grid */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Module-Wise Progress</CardTitle>
          <CardDescription>
            Real completion and accuracy across Aptitude, Core Subjects, DSA, LLD, and HLD.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {moduleHealth.map((mod) => {
            const st = healthStatusStyle(mod.status);
            return (
              <div
                key={mod.moduleKey}
                className="flex flex-col justify-between rounded-xl border border-border bg-muted/20 p-4 space-y-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-foreground">{mod.label}</p>
                    <span
                      className={cn(
                        'rounded-md border px-2 py-0.5 text-[10px] font-semibold',
                        st.className
                      )}
                    >
                      {st.label}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{mod.summary}</p>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground">Completion</span>
                    <span className="font-mono font-semibold text-foreground">
                      {mod.progressPercent}%
                    </span>
                  </div>
                  <Progress value={mod.progressPercent} className="h-1.5" />
                  <Link
                    to={mod.nextActionHref}
                    className="inline-flex items-center gap-1 pt-1 text-xs font-medium text-primary hover:underline"
                  >
                    {mod.nextActionLabel}
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Strong Topics, Weak Topics & Improvement Trends */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Improvement Trends Chart */}
        <Card className="lg:col-span-7">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4 text-indigo-400" />
              Study Activity &amp; Improvement Trends
            </CardTitle>
            <CardDescription>
              Daily recorded study activities and assessment accuracy over the last 21 days.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {report.improvementTrends.length === 0 ? (
              <EmptyState
                title="No historical trend data yet"
                description="Complete a roadmap stage, revision check, or timed test to start tracking your study momentum over time."
                action={
                  <Button asChild size="sm" variant="outline">
                    <Link to={roadmap.resumeStageHref || '/aptitude'}>Start First Session</Link>
                  </Button>
                }
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={report.improvementTrends}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                    <XAxis dataKey="dateLabel" stroke={chartTickColor} fontSize={11} />
                    <YAxis stroke={chartTickColor} fontSize={11} />
                    <RechartsTooltip contentStyle={chartTooltipStyle} />
                    <Area
                      type="monotone"
                      dataKey="activityCount"
                      name="Activities"
                      stroke="#6366F1"
                      fill="#6366F1"
                      fillOpacity={0.18}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Strong & Weak Topics */}
        <Card className="lg:col-span-5">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Strong &amp; Weak Topics</CardTitle>
            <CardDescription>
              Identified strictly from submitted assessments and topic tests.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] p-3.5">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Strong Areas (≥ 75% accuracy)
              </p>
              {report.strongTopics.length === 0 ? (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  No strong topics verified yet — submit aptitude or topic tests to identify
                  strengths.
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {report.strongTopics.map((t) => (
                    <Badge key={t} variant="success">
                      {t}
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.05] p-3.5">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" />
                Areas Needing Attention
              </p>
              {report.weakTopics.length === 0 ? (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  No weak topics flagged yet — keep practicing and submitting assessments for
                  diagnostics.
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {report.weakTopics.map((t) => (
                    <Badge key={t} variant="warning">
                      {t}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recommended Next Steps + Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-blue-400" />
              Recommended Next Steps
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {report.recommendedNextSteps.map((step, idx) => (
              <div
                key={idx}
                className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/20 p-3 text-xs text-foreground"
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-[10px] font-bold text-primary">
                  {idx + 1}
                </span>
                <span className="leading-relaxed">{step}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4 text-indigo-400" />
              Recent Persisted Study Activity
            </CardTitle>
          </CardHeader>
          <CardContent>
            {report.recentActivity.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No study activity recorded yet. Complete a stage, lesson, revision, or test to see
                your timeline.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {report.recentActivity.slice(0, 8).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">{ev.title}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{ev.subtitle}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {ev.metric && <Badge variant="outline">{ev.metric}</Badge>}
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        {formatDateShort(ev.createdAt)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
