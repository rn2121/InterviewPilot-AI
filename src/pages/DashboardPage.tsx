import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Bot,
  BrainCircuit,
  CheckCircle2,
  Code2,
  Compass,
  GraduationCap,
  Layers,
  Library,
  Rocket,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { PurchaseModal, type CheckoutItem } from '@/components/common/PurchaseModal';
import { EmptyState } from '@/components/common/States';
import { StatCard } from '@/components/common/StatCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { APTITUDE_CATALOG_SUMMARY } from '@/data/aptitudeData';
import { COLLEGE_DEGREES } from '@/data/collegePrepData';
import { CORE_SUBJECTS } from '@/data/coreSubjectsData';
import { DSA_PROBLEMS } from '@/data/dsaData';
import { LEARNING_TRACKS } from '@/data/learningHubData';
import { SYSTEM_DESIGN_SUMMARY } from '@/data/systemDesignData';
import { EXPERIENCE_RECOMMENDATIONS, EXPERIENCE_ROADMAP_TEMPLATES } from '@/data/userData';
import { ReadinessGauge } from '@/features/dashboard/ReadinessChart';
import { StudyCalendar } from '@/features/dashboard/StudyCalendar';
import { useAppStore } from '@/store/appStore';
import { useAuthStore } from '@/store/authStore';
import { formatDateShort, formatRelativeTime } from '@/utils/format';

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const testAttempts = useAppStore((s) => s.testAttempts);
  const dsaSubmissions = useAppStore((s) => s.dsaSubmissions);
  const interviewReports = useAppStore((s) => s.interviewReports);
  const completedLessonIds = useAppStore((s) => s.completedLessonIds);
  const completedCoreTopicIds = useAppStore((s) => s.completedCoreTopicIds);
  const completedSystemDesignIds = useAppStore((s) => s.completedSystemDesignIds);
  const activities = useAppStore((s) => s.activities);
  const isProSubscriber = useAppStore((s) => s.isProSubscriber);
  const interviewCredits = useAppStore((s) => s.interviewCredits);
  const syncFromBackend = useAppStore((s) => s.syncFromBackend);

  useEffect(() => {
    void syncFromBackend();
  }, [syncFromBackend]);

  const [checkoutItem, setCheckoutItem] = useState<CheckoutItem | null>(null);

  const profileType = user?.profileType ?? 'Working Professional';
  const roadmapTemplates = EXPERIENCE_ROADMAP_TEMPLATES[profileType];
  const recommendations = EXPERIENCE_RECOMMENDATIONS[profileType];

  // Derive every metric strictly from real user actions in the store (zero fabricated baselines)
  const metrics = useMemo(() => {
    const aptitudeAttempts = testAttempts.filter((a) => a.module === 'Aptitude');
    const uniqueAptitudeTests = new Set(aptitudeAttempts.map((a) => a.testId)).size;
    const aptitudeAvgAcc =
      aptitudeAttempts.length > 0
        ? Math.round(
            aptitudeAttempts.reduce((sum, a) => sum + a.accuracy, 0) / aptitudeAttempts.length
          )
        : null;
    const aptitudeProgress =
      uniqueAptitudeTests === 0
        ? 0
        : Math.min(
            100,
            Math.round(
              (uniqueAptitudeTests / Math.max(1, APTITUDE_CATALOG_SUMMARY.freeTests)) * 50 +
                (aptitudeAvgAcc ?? 0) * 0.5
            )
          );

    const totalCoreTopics = CORE_SUBJECTS.reduce((sum, s) => sum + s.topics.length, 0);
    const coreProgress = Math.round(
      (completedCoreTopicIds.length / Math.max(1, totalCoreTopics)) * 100
    );

    const totalLessons = LEARNING_TRACKS.reduce((sum, t) => sum + t.lessons.length, 0);
    const learningHubProgress = Math.round(
      (completedLessonIds.length / Math.max(1, totalLessons)) * 100
    );

    const solvedDsaIds = new Set(
      dsaSubmissions.filter((s) => s.status === 'Accepted').map((s) => s.problemId)
    );
    const dsaProgress = Math.round((solvedDsaIds.size / Math.max(1, DSA_PROBLEMS.length)) * 100);

    const sdProgress = Math.round(
      (completedSystemDesignIds.length / Math.max(1, SYSTEM_DESIGN_SUMMARY.totalTrackItems)) * 100
    );

    const avgInterview =
      interviewReports.length > 0
        ? Math.round(
            interviewReports.reduce((sum, r) => sum + r.overallScore, 0) / interviewReports.length
          )
        : null;

    const hasAnyProgress =
      testAttempts.length > 0 ||
      dsaSubmissions.length > 0 ||
      interviewReports.length > 0 ||
      completedLessonIds.length > 0 ||
      completedCoreTopicIds.length > 0 ||
      completedSystemDesignIds.length > 0;

    const overallReadiness = hasAnyProgress
      ? Math.round(
          aptitudeProgress * 0.25 +
            coreProgress * 0.25 +
            dsaProgress * 0.2 +
            sdProgress * 0.15 +
            (avgInterview ?? 0) * 0.15
        )
      : 0;

    return {
      hasAnyProgress,
      aptitudeProgress,
      aptitudeAvgAcc,
      uniqueAptitudeTests,
      coreProgress,
      totalCoreTopics,
      learningHubProgress,
      totalLessons,
      dsaProgress,
      solvedDsaCount: solvedDsaIds.size,
      sdProgress,
      avgInterview,
      overallReadiness,
    };
  }, [
    testAttempts,
    completedCoreTopicIds,
    completedLessonIds,
    dsaSubmissions,
    completedSystemDesignIds,
    interviewReports,
  ]);

  const moduleProgressByName: Record<string, number> = {
    Aptitude: metrics.aptitudeProgress,
    'Core Subjects': metrics.coreProgress,
    'Learning Hub': metrics.learningHubProgress,
    'College Prep': 0,
    'DSA Practice': metrics.dsaProgress,
    'System Design': metrics.sdProgress,
    'AI Mock Interview': metrics.avgInterview ?? 0,
  };

  const liveRoadmap = roadmapTemplates.map((step) => {
    const pct = moduleProgressByName[step.module] ?? 0;
    const status: 'Completed' | 'In Progress' | 'Not Started' =
      pct >= 100 ? 'Completed' : pct > 0 ? 'In Progress' : 'Not Started';
    return { ...step, progress: pct, status };
  });

  const preparationModules = [
    {
      title: 'Aptitude Preparation',
      meta: `${APTITUDE_CATALOG_SUMMARY.totalTopics} topics · ${APTITUDE_CATALOG_SUMMARY.totalTests} tests (${APTITUDE_CATALOG_SUMMARY.freeTests} Free)`,
      description: 'Quantitative, Logical Reasoning, Verbal Ability & Puzzles with 20 tests per topic.',
      href: '/aptitude',
      icon: BrainCircuit,
      accent: 'bg-primary/15 text-[#A78BFA]',
    },
    {
      title: 'Core CS Subjects',
      meta: `${CORE_SUBJECTS.length} subjects · ${metrics.totalCoreTopics} topics`,
      description: 'DBMS, OS, Computer Networks, OOPs, Java, SQL, and Spring Boot with theory & MCQs.',
      href: '/core-subjects',
      icon: Library,
      accent: 'bg-[#4F8CFF]/15 text-[#93B8FF]',
    },
    {
      title: 'DSA Coding Practice',
      meta: `${DSA_PROBLEMS.length} curated problems · 5 languages`,
      description: 'Monaco coding workspace with curated interview problems and simulated evaluation.',
      href: '/dsa',
      icon: Code2,
      accent: 'bg-emerald-500/15 text-emerald-400',
    },
    {
      title: 'Learning Hub',
      meta: `${LEARNING_TRACKS.length} engineering tracks · ${metrics.totalLessons} guides`,
      description: 'Documentation-style technical lessons with production code snippets & takeaways.',
      href: '/learning-hub',
      icon: BookOpen,
      accent: 'bg-[#22D3EE]/15 text-[#67E8F9]',
    },
    {
      title: 'System Design (LLD & HLD)',
      meta: `${SYSTEM_DESIGN_SUMMARY.lldTopicsCount + SYSTEM_DESIGN_SUMMARY.hldTopicsCount} topics · ${SYSTEM_DESIGN_SUMMARY.lldProblemsCount + SYSTEM_DESIGN_SUMMARY.hldProblemsCount} problems`,
      description: 'Dedicated Low Level Design & High Level Design tracks with 4-tab interview prep.',
      href: '/system-design',
      icon: Layers,
      accent: 'bg-amber-500/15 text-amber-400',
    },
    {
      title: 'College Preparation',
      meta: `${COLLEGE_DEGREES.length} degree programs · Unit-wise kits`,
      description: 'B.Tech, BCA, MCA & B.Sc syllabus, unit notes, practicals, viva & previous papers.',
      href: '/college-prep',
      icon: GraduationCap,
      accent: 'bg-purple-500/15 text-purple-300',
    },
  ];

  const moduleTracks = [
    {
      title: 'Aptitude & Reasoning',
      progress: metrics.aptitudeProgress,
      detail:
        metrics.uniqueAptitudeTests > 0
          ? `${metrics.uniqueAptitudeTests} tests completed · ${metrics.aptitudeAvgAcc}% avg accuracy`
          : 'No aptitude tests completed yet',
      href: '/aptitude',
      barClass: 'from-[#7657F6] to-[#A855F7]',
    },
    {
      title: 'Core CS Subjects',
      progress: metrics.coreProgress,
      detail: `${completedCoreTopicIds.length}/${metrics.totalCoreTopics} topics completed across ${CORE_SUBJECTS.length} subjects`,
      href: '/core-subjects',
      barClass: 'from-[#4F8CFF] to-[#22D3EE]',
    },
    {
      title: 'DSA Coding Practice',
      progress: metrics.dsaProgress,
      detail: `${metrics.solvedDsaCount}/${DSA_PROBLEMS.length} problems solved`,
      href: '/dsa',
      barClass: 'from-emerald-500 to-teal-400',
    },
    {
      title: 'System Design (LLD + HLD)',
      progress: metrics.sdProgress,
      detail: `${completedSystemDesignIds.length}/${SYSTEM_DESIGN_SUMMARY.totalTrackItems} LLD & HLD items completed`,
      href: '/system-design',
      barClass: 'from-amber-500 to-orange-400',
    },
  ];

  const readinessTier =
    metrics.overallReadiness >= 80
      ? 'Interview Ready'
      : metrics.overallReadiness >= 45
        ? 'Building Momentum'
        : 'Getting Started';

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-6"
    >
      {/* Hero Greeting & Primary Navigation Actions */}
      <div className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-[#151E33] via-[#131C31] to-[#11182B] p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#7657F6]/15 blur-3xl"
        />
        <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="accent">{profileType}</Badge>
              <Badge variant="outline">{user?.experienceBand ?? '2–4 years'}</Badge>
              <Badge variant="outline">{user?.preferredLanguage ?? 'Java'}</Badge>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Welcome, {user?.fullName.split(' ')[0] ?? 'Engineer'}
            </h1>
            <p className="max-w-2xl text-sm text-muted-foreground">
              Prepare systematically for{' '}
              <span className="font-medium text-foreground">
                {user?.targetRole ?? 'Software Engineer'}
              </span>{' '}
              interviews. Everything you complete across Aptitude, Core Subjects, DSA, System
              Design, and AI Mocks updates your progress in real time.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button asChild variant="gradient">
              <Link to="/aptitude">
                <BrainCircuit className="h-4 w-4" />
                Start Aptitude
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/core-subjects">
                <Library className="h-4 w-4 text-[#4F8CFF]" />
                Core Subjects
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/dsa">
                <Code2 className="h-4 w-4 text-emerald-400" />
                Practice DSA
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/mock-interview/configure">
                <Bot className="h-4 w-4 text-[#22D3EE]" />
                AI Mock Interview
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {/* Clean New-User Onboarding Banner OR Live KPI Cards (Zero Fabricated Metrics) */}
      {!metrics.hasAnyProgress ? (
        <Card className="border-primary/30 bg-[#121B31] p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-[#A78BFA] border border-primary/30">
                <Rocket className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-foreground">
                    Your workspace is ready — complete your first activity to unlock live analytics
                  </h2>
                </div>
                <p className="max-w-2xl text-sm text-muted-foreground leading-relaxed">
                  We don’t display placeholder scores or fabricated streaks. Once you submit your
                  first free Aptitude test, mark a Core CS topic complete, solve a DSA problem, or
                  finish an AI Mock Interview, your readiness gauge, accuracy charts, and activity
                  log will populate automatically.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <Button asChild variant="gradient" size="sm">
                <Link to="/aptitude/quantitative/topics">
                  Try a Free Aptitude Test
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link to="/learning-hub">Explore Learning Hub</Link>
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Overall Readiness"
            value={`${metrics.overallReadiness}%`}
            helper={readinessTier}
            icon={<Target className="h-5 w-5" />}
            accentClass="bg-primary/15 text-[#A78BFA]"
          />
          <StatCard
            label="DSA Problems Solved"
            value={`${metrics.solvedDsaCount} / ${DSA_PROBLEMS.length}`}
            helper={`${dsaSubmissions.length} total submissions`}
            icon={<Code2 className="h-5 w-5" />}
            accentClass="bg-emerald-500/15 text-emerald-400"
          />
          <StatCard
            label="Core CS Mastery"
            value={`${metrics.coreProgress}%`}
            helper={`${completedCoreTopicIds.length} of ${metrics.totalCoreTopics} topics`}
            icon={<Library className="h-5 w-5" />}
            accentClass="bg-[#4F8CFF]/15 text-[#93B8FF]"
          />
          <StatCard
            label="AI Mock Average"
            value={metrics.avgInterview !== null ? `${metrics.avgInterview}/100` : '—'}
            helper={
              interviewReports.length > 0
                ? `${interviewReports.length} completed · ${isProSubscriber ? 'Unlimited' : `${interviewCredits} credits left`}`
                : isProSubscriber
                  ? 'Pro active · Unlimited sessions'
                  : `${interviewCredits} preview credit available`
            }
            icon={<Bot className="h-5 w-5" />}
            accentClass="bg-[#22D3EE]/15 text-[#67E8F9]"
          />
        </div>
      )}

      {/* Main 12-Col Layout */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left 8 Cols: Available Modules + Live Progress (when active) + Roadmap + Recommendations */}
        <div className="space-y-6 lg:col-span-8">
          {/* Available Preparation Modules */}
          <Card>
            <CardHeader>
              <CardTitle>Available Preparation Modules</CardTitle>
              <CardDescription>
                Jump directly into any section of the InterviewPilot AI preparation suite.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3.5 sm:grid-cols-2">
              {preparationModules.map((mod) => {
                const Icon = mod.icon;
                return (
                  <Link
                    key={mod.title}
                    to={mod.href}
                    className="group flex flex-col justify-between rounded-xl border border-border bg-[#0F172A]/65 p-4 transition-all hover:border-primary/45 hover:bg-[#131D35]"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className={`flex h-9 w-9 items-center justify-center rounded-lg ${mod.accent}`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-foreground group-hover:text-[#C4B5FD]">
                          {mod.title}
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium text-[#22D3EE]">{mod.meta}</p>
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                          {mod.description}
                        </p>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </CardContent>
          </Card>

          {/* Live Progress Overview (shown cleanly once user starts, or concise zero-state explanation) */}
          {metrics.hasAnyProgress && (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-4">
                <div>
                  <CardTitle>Live Preparation Progress</CardTitle>
                  <CardDescription>
                    Computed directly from your completed tests, topics, submissions, and interviews.
                  </CardDescription>
                </div>
                <Button asChild variant="ghost" size="sm">
                  <Link to="/reports">
                    Full Analytics
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="grid gap-6 md:grid-cols-12">
                <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-[#0F172A]/70 p-4 md:col-span-4">
                  <ReadinessGauge score={metrics.overallReadiness} label={readinessTier} />
                  <p className="mt-2 text-center text-xs text-muted-foreground">
                    Derived from recorded progress
                  </p>
                </div>

                <div className="flex flex-col justify-center space-y-4 md:col-span-8">
                  {moduleTracks.map((track) => (
                    <Link
                      key={track.title}
                      to={track.href}
                      className="group block rounded-xl border border-transparent p-2 transition-colors hover:border-border hover:bg-[#0F172A]/60"
                    >
                      <div className="mb-1.5 flex items-center justify-between text-sm">
                        <span className="font-semibold text-foreground group-hover:text-[#C4B5FD]">
                          {track.title}
                        </span>
                        <span className="font-mono text-xs font-semibold text-foreground">
                          {track.progress}%
                        </span>
                      </div>
                      <Progress
                        value={track.progress}
                        indicatorClassName={`bg-gradient-to-r ${track.barClass}`}
                      />
                      <p className="mt-1.5 text-xs text-muted-foreground">{track.detail}</p>
                    </Link>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Personalized Learning Roadmap */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Compass className="h-4 w-4 text-[#22D3EE]" />
                  Suggested Preparation Roadmap
                </CardTitle>
                <CardDescription>
                  Recommended sequence for <span className="text-foreground">{profileType}</span>{' '}
                  candidates — progress updates as you complete items.
                </CardDescription>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to="/onboarding">Adjust Track</Link>
              </Button>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              {liveRoadmap.map((step, index) => (
                <Link
                  key={step.id}
                  to={step.href}
                  className="group flex flex-col justify-between rounded-xl border border-border bg-[#0F172A]/65 p-4 transition-all hover:border-primary/45"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        PHASE 0{index + 1} · {step.module}
                      </span>
                      <Badge
                        variant={
                          step.status === 'Completed'
                            ? 'success'
                            : step.status === 'In Progress'
                              ? 'default'
                              : 'outline'
                        }
                      >
                        {step.status}
                      </Badge>
                    </div>
                    <p className="text-sm font-semibold text-foreground group-hover:text-[#C4B5FD]">
                      {step.title}
                    </p>
                  </div>
                  <div className="mt-4 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>{step.estimatedLabel}</span>
                      <span className="font-mono text-foreground">{step.progress}%</span>
                    </div>
                    <Progress value={step.progress} className="h-1.5" />
                  </div>
                </Link>
              ))}
            </CardContent>
          </Card>

          {/* Recommended Starting Topics */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[#A78BFA]" />
                Suggested Starting Points
              </CardTitle>
              <CardDescription>
                Hand-picked entry sessions tailored for your {profileType} profile.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              {recommendations.map((rec) => (
                <Link
                  key={rec.id}
                  to={rec.href}
                  className="group flex items-start justify-between gap-3 rounded-xl border border-border bg-[#0F172A]/55 p-4 transition-all hover:border-primary/45"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary">{rec.category}</Badge>
                      <span className="text-[11px] text-muted-foreground">{rec.duration}</span>
                    </div>
                    <p className="text-sm font-semibold text-foreground group-hover:text-[#C4B5FD]">
                      {rec.title}
                    </p>
                    <p className="text-xs text-muted-foreground">{rec.reason}</p>
                  </div>
                  <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                </Link>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Right 4 Cols: Study Calendar, Recent Activity, AI Interview History, Upgrade */}
        <div className="space-y-6 lg:col-span-4">
          <StudyCalendar />

          {/* Recent Activity */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Activity className="h-4 w-4 text-[#4F8CFF]" />
                Recent Activity
              </CardTitle>
              {activities.length > 0 && (
                <Button asChild variant="ghost" size="sm">
                  <Link to="/activity">All</Link>
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {activities.length === 0 ? (
                <EmptyState
                  className="py-7 px-4"
                  icon={<Activity className="h-4 w-4" />}
                  title="No activity yet"
                  description="Completed tests, solved DSA problems, lessons, and mock interviews will appear here."
                />
              ) : (
                <div className="space-y-2.5">
                  {activities.slice(0, 5).map((item) => (
                    <Link
                      key={item.id}
                      to={item.href}
                      className="flex items-start justify-between gap-2.5 rounded-lg p-2 transition-colors hover:bg-muted/50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-foreground">{item.title}</p>
                        <p className="truncate text-[11px] text-muted-foreground">{item.subtitle}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        {item.metric && (
                          <span className="block font-mono text-[11px] font-semibold text-[#C4B5FD]">
                            {item.metric}
                          </span>
                        )}
                        <span className="text-[10px] text-muted-foreground">
                          {formatRelativeTime(item.timestamp)}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* AI Interview History */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Bot className="h-4 w-4 text-[#A78BFA]" />
                AI Interview History
              </CardTitle>
              <Button asChild variant="ghost" size="sm">
                <Link to="/mock-interview">Studio</Link>
              </Button>
            </CardHeader>
            <CardContent>
              {interviewReports.length === 0 ? (
                <EmptyState
                  className="py-7 px-4"
                  icon={<Bot className="h-4 w-4" />}
                  title="No mock interviews yet"
                  description="Run your first role-calibrated AI mock simulation to unlock scorecards."
                  action={
                    <Button asChild size="sm" variant="outline">
                      <Link to="/mock-interview/configure">Configure Interview</Link>
                    </Button>
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {interviewReports.slice(0, 3).map((rep) => (
                    <Link
                      key={rep.id}
                      to={`/mock-interview/report/${rep.id}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border bg-[#0F172A]/70 p-3 transition-colors hover:border-primary/40"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-foreground">
                          {rep.config.role} · {rep.config.type}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {formatDateShort(rep.completedAt)} · {rep.durationSpentMinutes}m
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-mono text-sm font-bold text-[#22D3EE]">
                          {rep.overallScore}/100
                        </p>
                        <span className="text-[10px] font-medium text-emerald-400">
                          {rep.verdict}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Upgrade to Premium Banner */}
          {isProSubscriber ? (
            <Card className="border-emerald-500/30 bg-emerald-500/5 p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                InterviewPilot Pro Active
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                You have unrestricted access to all 940 Aptitude tests, Core CS mocks, and unlimited
                AI Mock Interview simulations.
              </p>
              <Button asChild variant="outline" size="sm" className="mt-4 w-full">
                <Link to="/pricing">Manage Entitlements & Invoices</Link>
              </Button>
            </Card>
          ) : (
            <Card className="border-primary/35 bg-gradient-to-br from-[#1A1D3D] via-[#151E33] to-[#10203A] p-5">
              <div className="flex items-center justify-between">
                <Badge variant="default">
                  <Sparkles className="h-3 w-3" />
                  PRO PLAN
                </Badge>
                <span className="font-mono text-sm font-bold text-foreground">₹799/mo</span>
              </div>
              <h3 className="mt-3 text-base font-bold text-foreground">
                Unlock All 846 Paid Tests & Unlimited AI Mocks
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Or unlock individual Aptitude tests starting from ₹29 with coupon discounts at
                checkout.
              </p>
              <div className="mt-4 flex gap-2">
                <Button
                  variant="gradient"
                  size="sm"
                  className="flex-1"
                  onClick={() =>
                    setCheckoutItem({
                      itemId: 'pro-monthly',
                      itemTitle: 'InterviewPilot Pro (Monthly)',
                      itemType: 'Subscription',
                      amountInr: 799,
                      description:
                        'Unlocks all paid tests, unlimited AI Mock Interviews, and full system design rubrics.',
                    })
                  }
                >
                  Upgrade Now
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link to="/pricing">Compare</Link>
                </Button>
              </div>
            </Card>
          )}
        </div>
      </div>

      <PurchaseModal
        item={checkoutItem}
        open={Boolean(checkoutItem)}
        onOpenChange={(open) => !open && setCheckoutItem(null)}
      />
    </motion.div>
  );
}
