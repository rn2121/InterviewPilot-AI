import { useEffect, useMemo } from 'react';
import { ArrowRight, BarChart3, Bot, Code2, Target, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/States';
import { StatCard } from '@/components/common/StatCard';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { CORE_SUBJECTS } from '@/data/coreSubjectsData';
import { DSA_PROBLEMS } from '@/data/dsaData';
import { LEARNING_TRACKS } from '@/data/learningHubData';
import { SYSTEM_DESIGN_SUMMARY } from '@/data/systemDesignData';
import { useAppStore } from '@/store/appStore';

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
        boxShadow: '0 8px 24px -10px rgba(15,23,42,0.18)',
      };

  const testAttempts = useAppStore((s) => s.testAttempts);
  const dsaSubmissions = useAppStore((s) => s.dsaSubmissions);
  const interviewReports = useAppStore((s) => s.interviewReports);
  const completedLessonIds = useAppStore((s) => s.completedLessonIds);
  const completedCoreTopicIds = useAppStore((s) => s.completedCoreTopicIds);
  const completedSystemDesignIds = useAppStore((s) => s.completedSystemDesignIds);
  const syncFromBackend = useAppStore((s) => s.syncFromBackend);

  useEffect(() => {
    void syncFromBackend();
  }, [syncFromBackend]);

  const analytics = useMemo(() => {
    const topicMap = new Map<string, { correct: number; total: number }>();
    testAttempts.forEach((a) => {
      a.topicBreakdown.forEach((tb) => {
        const prev = topicMap.get(tb.topic) ?? { correct: 0, total: 0 };
        prev.correct += tb.correct;
        prev.total += tb.total;
        topicMap.set(tb.topic, prev);
      });
    });

    const topicAccuracy = Array.from(topicMap.entries())
      .map(([topic, stat]) => ({
        topic: topic.length > 14 ? `${topic.slice(0, 14)}…` : topic,
        accuracy: Math.round((stat.correct / Math.max(1, stat.total)) * 100),
      }))
      .slice(0, 10);

    const avgTestAccuracy =
      testAttempts.length > 0
        ? Math.round(testAttempts.reduce((s, a) => s + a.accuracy, 0) / testAttempts.length)
        : null;

    const solvedDsa = new Set(
      dsaSubmissions.filter((s) => s.status === 'Accepted').map((s) => s.problemId)
    ).size;

    const avgInterview =
      interviewReports.length > 0
        ? Math.round(
            interviewReports.reduce((s, r) => s + r.overallScore, 0) / interviewReports.length
          )
        : null;

    const interviewTrend = [...interviewReports]
      .reverse()
      .map((rep, idx) => ({
        session: `Mock #${idx + 1}`,
        overall: rep.overallScore,
        technical: rep.technicalKnowledge,
        coding: rep.codingQuality,
      }));

    const totalLessons = LEARNING_TRACKS.reduce((sum, t) => sum + t.lessons.length, 0);
    const totalCoreTopics = CORE_SUBJECTS.reduce((sum, s) => sum + s.topics.length, 0);

    const learningBars = [
      {
        label: 'Core CS Subjects',
        pct: Math.round((completedCoreTopicIds.length / Math.max(1, totalCoreTopics)) * 100),
        sub: `${completedCoreTopicIds.length}/${totalCoreTopics} topics`,
      },
      {
        label: 'Learning Hub Tracks',
        pct: Math.round((completedLessonIds.length / Math.max(1, totalLessons)) * 100),
        sub: `${completedLessonIds.length}/${totalLessons} lessons`,
      },
      {
        label: 'DSA Curated Set',
        pct: Math.round((solvedDsa / Math.max(1, DSA_PROBLEMS.length)) * 100),
        sub: `${solvedDsa}/${DSA_PROBLEMS.length} problems`,
      },
      {
        label: 'System Design (LLD & HLD)',
        pct: Math.round(
          (completedSystemDesignIds.length / Math.max(1, SYSTEM_DESIGN_SUMMARY.totalTrackItems)) * 100
        ),
        sub: `${completedSystemDesignIds.length}/${SYSTEM_DESIGN_SUMMARY.totalTrackItems} topics & problems`,
      },
    ];

    return {
      topicAccuracy,
      avgTestAccuracy,
      solvedDsa,
      avgInterview,
      interviewTrend,
      learningBars,
    };
  }, [
    testAttempts,
    dsaSubmissions,
    interviewReports,
    completedLessonIds,
    completedCoreTopicIds,
    completedSystemDesignIds,
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance Reports & Analytics"
        description="Real-time analytics calculated strictly from your completed tests, coding submissions, lessons, and mock interviews."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'My Reports' }]}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Avg Test Accuracy"
          value={analytics.avgTestAccuracy !== null ? `${analytics.avgTestAccuracy}%` : '—'}
          helper={`${testAttempts.length} completed assessments`}
          icon={<Target className="h-5 w-5" />}
          accentClass="bg-primary/15 text-[#A78BFA]"
        />
        <StatCard
          label="DSA Accepted"
          value={`${analytics.solvedDsa} / ${DSA_PROBLEMS.length}`}
          helper={`${dsaSubmissions.length} total submissions`}
          icon={<Code2 className="h-5 w-5" />}
          accentClass="bg-emerald-500/15 text-emerald-400"
        />
        <StatCard
          label="AI Interview Avg"
          value={analytics.avgInterview !== null ? `${analytics.avgInterview}/100` : '—'}
          helper={`${interviewReports.length} completed loops`}
          icon={<Bot className="h-5 w-5" />}
          accentClass="bg-[#22D3EE]/15 text-[#67E8F9]"
        />
        <StatCard
          label="Core Topics Mastered"
          value={completedCoreTopicIds.length}
          helper={`${completedLessonIds.length} hub lessons done`}
          icon={<TrendingUp className="h-5 w-5" />}
          accentClass="bg-[#4F8CFF]/15 text-[#93B8FF]"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Topic-wise Accuracy Chart */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#A78BFA]" />
              Topic-wise Test Accuracy
            </CardTitle>
            <CardDescription>Aggregated across your Aptitude and Core CS test attempts.</CardDescription>
          </CardHeader>
          <CardContent>
            {analytics.topicAccuracy.length === 0 ? (
              <EmptyState
                className="py-10"
                icon={<BarChart3 className="h-5 w-5" />}
                title="No topic accuracy data yet"
                description="Complete any free Aptitude or Core Subject test to generate your topic-wise accuracy breakdown."
                action={
                  <Button asChild size="sm" variant="gradient">
                    <Link to="/aptitude">
                      Take a Free Aptitude Test
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                }
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analytics.topicAccuracy}
                    margin={{ top: 10, right: 16, left: -12, bottom: 10 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} vertical={false} />
                    <XAxis
                      dataKey="topic"
                      tick={{ fill: chartTickColor, fontSize: 11 }}
                      axisLine={{ stroke: chartGridColor }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      unit="%"
                      tick={{ fill: chartTickColor, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <RechartsTooltip contentStyle={chartTooltipStyle} />
                    <Bar dataKey="accuracy" fill="#7657F6" radius={[6, 6, 0, 0]} maxBarSize={38} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Learning Progress */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Module Completion Progress</CardTitle>
            <CardDescription>Live completion ratio across InterviewPilot tracks.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {analytics.learningBars.map((bar) => (
              <div key={bar.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground">{bar.label}</span>
                  <span className="font-mono text-muted-foreground">
                    {bar.sub} · <strong className="text-foreground">{bar.pct}%</strong>
                  </span>
                </div>
                <Progress value={bar.pct} />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Interview Performance Trend */}
      <Card>
        <CardHeader>
          <CardTitle>AI Mock Interview Score Trajectory</CardTitle>
          <CardDescription>
            Compare Overall Score, Technical Knowledge, and Coding Quality across sessions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {analytics.interviewTrend.length === 0 ? (
            <EmptyState
              className="py-10"
              icon={<Bot className="h-5 w-5" />}
              title="No AI mock interviews completed yet"
              description="Finish your first simulated mock interview to visualize your competency trend across rounds."
              action={
                <Button asChild size="sm" variant="outline">
                  <Link to="/mock-interview/configure">Configure Mock Interview</Link>
                </Button>
              }
            />
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={analytics.interviewTrend}
                  margin={{ top: 10, right: 20, left: -12, bottom: 5 }}
                >
                  <defs>
                    <linearGradient id="overallGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#22D3EE" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#22D3EE" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} vertical={false} />
                  <XAxis
                    dataKey="session"
                    tick={{ fill: chartTickColor, fontSize: 12 }}
                    axisLine={{ stroke: chartGridColor }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fill: chartTickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <RechartsTooltip contentStyle={chartTooltipStyle} />
                  <Area
                    type="monotone"
                    dataKey="overall"
                    name="Overall"
                    stroke="#22D3EE"
                    fill="url(#overallGrad)"
                    strokeWidth={2.5}
                  />
                  <Area
                    type="monotone"
                    dataKey="technical"
                    name="Technical"
                    stroke="#7657F6"
                    fill="transparent"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="coding"
                    name="Coding"
                    stroke="#4F8CFF"
                    fill="transparent"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
