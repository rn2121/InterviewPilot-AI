import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  Bot,
  BrainCircuit,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Code2,
  Compass,
  Cpu,
  FileText,
  Flame,
  Library,
  MapPin,
  Network,
  PlayCircle,
  Sparkles,
  TrendingUp,
  Trophy,
  Video,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { FeatureModuleCard } from '@/components/common/FeatureModuleCard';
import { WelcomeHeroIllustration } from '@/components/common/WelcomeHeroIllustration';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { platformService } from '@/services/platformService';
import type { PersonalizedWorkspaceResponse } from '@/services/workspaceService';
import { cn } from '@/utils/cn';
import {
  getDailyGoalMotivation,
  getDashboardMotivation,
  getTimeOfDayGreeting,
} from '@/utils/motivation';

interface LearningStudioDashboardProps {
  workspace: PersonalizedWorkspaceResponse;
  mode: 'STUDENT' | 'PROFESSIONAL';
}

interface DailyPlanTask {
  id: string;
  label: string;
  sublabel: string;
  href: string;
  autoCompleted?: boolean;
}

function formatShortCountdown(totalSeconds: number): string {
  if (totalSeconds <= 0) return 'Live now';
  const d = Math.floor(totalSeconds / 86400);
  const h = Math.floor((totalSeconds % 86400) / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${Math.max(1, m)}m`;
}

function formatIstSlotDate(iso: string, tz = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: tz,
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function LearningStudioDashboard({
  workspace,
  mode,
}: LearningStudioDashboardProps) {
  const isPro = mode === 'PROFESSIONAL';
  const {
    profile,
    roadmap,
    modules,
    continueLearning,
    recommendedNextSteps,
    professionalHighlights,
  } = workspace;

  const hasLiveBackend = isBackendApiEnabled() && Boolean(tokenStorage.get());

  // Fetch live recurring Weekly Contest schedule & real contest participation count
  const { data: contestSchedule } = useQuery({
    queryKey: ['dashboard-contest-schedule'],
    queryFn: platformService.getContestRecurringSchedule,
    enabled: hasLiveBackend,
    staleTime: 60_000,
  });

  const { data: contestHistory = [] } = useQuery({
    queryKey: ['dashboard-contest-history'],
    queryFn: platformService.getMyContestHistory,
    enabled: hasLiveBackend,
    staleTime: 60_000,
  });

  const [tickOffset, setTickOffset] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTickOffset((t) => t + 1), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const firstName = profile.fullName?.trim().split(/\s+/)[0] || 'Learner';
  const greeting = getTimeOfDayGreeting();
  const latestActivity = continueLearning?.[0] ?? null;

  const activeStage =
    roadmap.stages.find((s) => s.status === 'IN_PROGRESS') ??
    roadmap.stages.find((s) => s.status !== 'COMPLETED') ??
    roadmap.stages[roadmap.stages.length - 1];

  const nextRecommendedStep =
    roadmap.resumeStageTitle ||
    recommendedNextSteps?.[0]?.title ||
    (isPro ? 'High-Level Design Foundations' : 'Core DSA & Foundations');

  const nextRecommendedHref =
    roadmap.resumeStageHref ||
    recommendedNextSteps?.[0]?.href ||
    '/career-roadmap';

  // Build 6 visual milestone stages cleanly from the user's real roadmap stages
  const journeyMilestones = useMemo(() => {
    const stages = roadmap.stages ?? [];
    if (stages.length <= 6) {
      return stages.map((st) => ({
        id: st.id,
        number: st.stageNumber,
        label: st.title,
        status: st.status,
        percent: st.completionPercent,
        href: '/career-roadmap',
      }));
    }
    // Group stages proportionally into 6 crisp visual journey buckets while preserving exact real progress
    const bucketSize = Math.ceil(stages.length / 6);
    const labels = isPro
      ? [
          'DSA Mastery',
          'LLD & Patterns',
          'HLD & Scale',
          'Databases & Cache',
          'Production & Ops',
          'Interview Ready',
        ]
      : [
          'Foundation',
          'DSA Mastery',
          'Core Subjects',
          'Development',
          'Projects & Resume',
          'Interview Prep',
        ];
    return labels.map((label, idx) => {
      const slice = stages.slice(idx * bucketSize, (idx + 1) * bucketSize);
      const done = slice.filter((s) => s.status === 'COMPLETED').length;
      const inProg = slice.some((s) => s.status === 'IN_PROGRESS');
      const pct =
        slice.length > 0
          ? Math.round(slice.reduce((acc, s) => acc + (s.completionPercent || 0), 0) / slice.length)
          : 0;
      const status =
        slice.length > 0 && done === slice.length
          ? 'COMPLETED'
          : inProg || done > 0
            ? 'IN_PROGRESS'
            : 'NOT_STARTED';
      return {
        id: `journey-${idx + 1}`,
        number: idx + 1,
        label,
        status,
        percent: pct,
        href: '/career-roadmap',
      };
    });
  }, [roadmap.stages, isPro]);

  // Build Today's Learning Plan strictly from user's real state
  const dailyStorageKey = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return `ip_daily_plan_v1:${profile.email || 'user'}:${today}`;
  }, [profile.email]);

  const [checkedDailyIds, setCheckedDailyIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(dailyStorageKey);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const toggleDailyTask = (taskId: string) => {
    setCheckedDailyIds((prev) => {
      const next = prev.includes(taskId)
        ? prev.filter((id) => id !== taskId)
        : [...prev, taskId];
      try {
        window.localStorage.setItem(dailyStorageKey, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const todayTasks: DailyPlanTask[] = useMemo(() => {
    const weakDsaTopic = modules.dsa.weakTopics?.[0] || 'Arrays & Strings';
    const weakAptTopic = modules.aptitude.weakTopics?.[0] || null;
    const tasks: DailyPlanTask[] = [
      {
        id: 'daily-dsa',
        label:
          modules.dsa.problemsSolved === 0
            ? 'Solve your first 2 Easy DSA problems'
            : `Solve 2 DSA problems in ${weakDsaTopic}`,
        sublabel: `${modules.dsa.problemsSolved} of ${modules.dsa.totalProblems} solved so far`,
        href: '/dsa',
      },
      {
        id: 'daily-roadmap',
        label: activeStage
          ? `Study 1 topic in ${activeStage.title}`
          : 'Review your next Career Roadmap milestone',
        sublabel: `${roadmap.completedStages}/${roadmap.totalStages} roadmap stages completed`,
        href: '/career-roadmap',
      },
      {
        id: 'daily-core',
        label: isPro
          ? 'Review 1 System Design (LLD/HLD) concept'
          : 'Complete 1 Core Subject topic (DBMS / OS / CN)',
        sublabel: isPro
          ? `LLD ${modules.lld.progressPercent}% · HLD ${modules.hld.progressPercent}%`
          : `${modules.coreSubjects.completedTopics}/${modules.coreSubjects.totalTopics} topics completed`,
        href: isPro ? '/system-design/hld' : '/core-subjects',
      },
      {
        id: 'daily-practice',
        label: weakAptTopic
          ? `Practice 1 timed set on ${weakAptTopic}`
          : isPro
            ? 'Run a focused AI Mock or Resume review'
            : 'Attempt 1 quick Aptitude or Contest warm-up',
        sublabel: isPro
          ? `${modules.mockInterviewsCompleted} mock interviews completed`
          : `${modules.aptitude.testsAttempted} aptitude tests attempted`,
        href: weakAptTopic ? '/aptitude' : isPro ? '/mock-interview' : '/aptitude',
      },
    ];
    return tasks;
  }, [modules, activeStage, roadmap, isPro]);

  const dailyDoneCount = todayTasks.filter((t) => checkedDailyIds.includes(t.id)).length;
  const dailyPercent = Math.round((dailyDoneCount / todayTasks.length) * 100);
  const allDailyComplete = dailyDoneCount === todayTasks.length;

  const dashboardMotivation = useMemo(
    () =>
      getDashboardMotivation({
        problemsSolved: modules.dsa.problemsSolved,
        streakDays: workspace.streakDays,
        overallPercent: workspace.overallPreparationPercent,
      }),
    [modules.dsa.problemsSolved, workspace.streakDays, workspace.overallPreparationPercent]
  );

  // Personalized Recommendations strictly from real workspace evidence
  const personalizedRecommendations = useMemo(() => {
    if (recommendedNextSteps && recommendedNextSteps.length > 0) {
      return recommendedNextSteps.slice(0, 4);
    }
    return [
      {
        title: activeStage ? `Continue ${activeStage.title}` : 'Start your Career Roadmap',
        reason: 'Follow your personalized stage-by-stage study plan with topic checklists.',
        moduleKey: 'ROADMAP',
        actionKind: 'LEARN',
        ctaLabel: 'Open Roadmap',
        href: '/career-roadmap',
      },
      {
        title: 'Practice Core DSA Patterns',
        reason: 'Build speed with real compiler evaluation across 27 curated topics.',
        moduleKey: 'DSA',
        actionKind: 'PRACTICE',
        ctaLabel: 'Solve Now',
        href: '/dsa',
      },
    ];
  }, [recommendedNextSteps, activeStage]);

  return (
    <div className="space-y-7 pb-6">
      {/* =====================================================================
       * A. WELCOME HERO SECTION — Friendly, Welcoming, Lavender-Accented
       * ===================================================================== */}
      <section
        className="welcome-hero-surface relative overflow-hidden rounded-2xl border px-6 py-6 shadow-soft sm:px-8 sm:py-7"
        data-testid="dashboard-welcome-hero"
      >
        <div className="relative z-10 grid items-center gap-6 lg:grid-cols-12">
          <div className="space-y-3.5 lg:col-span-8">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                className="rounded-full border-[#6D28D9]/25 bg-[#F3E8FF] px-3 py-1 text-xs font-semibold text-[#6D28D9] dark:border-violet-400/30 dark:bg-violet-500/15 dark:text-[#C4B5FD]"
              >
                <Sparkles className="mr-1 h-3.5 w-3.5" />
                Practice • Learn • Build • Get Hired
              </Badge>
              <span className="rounded-full border border-border bg-card/85 px-3 py-1 text-xs font-medium text-muted-foreground">
                Target: <strong className="text-foreground">{profile.targetRole || 'Software Engineer'}</strong>
                {profile.experienceBand ? ` · ${profile.experienceBand}` : ''}
              </span>
            </div>

            <div className="space-y-1.5">
              <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
                {greeting}, {firstName} <span aria-hidden="true">👋</span>
              </h1>
              <p className="max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                Every small step takes you closer to your dream job. {dashboardMotivation}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button asChild variant="gradient" size="lg">
                <Link to={latestActivity?.href || nextRecommendedHref}>
                  <PlayCircle className="h-4 w-4" />
                  Continue Learning
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link to="/career-roadmap">
                  <Compass className="h-4 w-4 text-primary" />
                  View Roadmap
                </Link>
              </Button>
            </div>
          </div>

          <div className="hidden lg:col-span-4 lg:flex lg:justify-end">
            <WelcomeHeroIllustration className="h-44 w-auto max-w-[270px]" />
          </div>
        </div>
      </section>

      {/* =====================================================================
       * B. PROGRESS OVERVIEW — 100% Real Persisted Metrics (Zero Fabrication)
       * ===================================================================== */}
      <section aria-label="Progress Overview">
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
          {/* 1. Problems Solved */}
          <Card className="studio-card bg-card p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Problems Solved</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F3E8FF] text-[#6D28D9] dark:bg-violet-500/15 dark:text-[#A78BFA]">
                <Code2 className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-extrabold tracking-tight text-foreground">
              {modules.dsa.problemsSolved}
              <span className="ml-1 text-xs font-medium text-muted-foreground">
                / {modules.dsa.totalProblems}
              </span>
            </p>
            <Progress
              value={
                modules.dsa.totalProblems > 0
                  ? Math.round((modules.dsa.problemsSolved * 100) / modules.dsa.totalProblems)
                  : 0
              }
              className="mt-2.5 h-1.5"
            />
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              {modules.dsa.problemsSolved > 0
                ? `${modules.dsa.completedTopics} topics practiced`
                : 'Ready to solve your first problem'}
            </p>
          </Card>

          {/* 2. Contests Attended */}
          <Card className="studio-card bg-card p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Contests Attended</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-300">
                <Trophy className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-extrabold tracking-tight text-foreground">
              {contestHistory.length}
            </p>
            <p className="mt-2 text-[11px] text-muted-foreground">
              {contestHistory.length > 0 && contestHistory[0]?.rank
                ? `Latest Rank #${contestHistory[0].rank} · ${contestHistory[0].totalPoints} pts`
                : 'Sat 7 PM & Sun 10 AM IST rounds'}
            </p>
          </Card>

          {/* 3. Daily Streak */}
          <Card className="studio-card bg-card p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Daily Streak</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-[#FBBF24]">
                <Flame className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-extrabold tracking-tight text-foreground">
              {workspace.streakDays}
              <span className="ml-1 text-xs font-medium text-muted-foreground">
                {workspace.streakDays === 1 ? 'day' : 'days'}
              </span>
            </p>
            <p className="mt-2 text-[11px] text-muted-foreground">
              {workspace.streakDays > 0
                ? 'Showing up consistently!'
                : 'Complete 1 activity today to start'}
            </p>
          </Card>

          {/* 4. Overall Learning Progress */}
          <Card className="studio-card bg-card p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Overall Progress</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600 dark:bg-cyan-500/15 dark:text-[#22D3EE]">
                <TrendingUp className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-extrabold tracking-tight text-foreground">
              {workspace.overallPreparationPercent}%
            </p>
            <Progress value={workspace.overallPreparationPercent} className="mt-2.5 h-1.5" />
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              {roadmap.completedStages}/{roadmap.totalStages} roadmap stages done
            </p>
          </Card>

          {/* 5. Mock Interviews Completed */}
          <Card className="studio-card bg-card p-4 sm:col-span-2 lg:col-span-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Mock Interviews</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-[#34D399]">
                <Bot className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 text-2xl font-extrabold tracking-tight text-foreground">
              {modules.mockInterviewsCompleted}
            </p>
            <p className="mt-2 text-[11px] text-muted-foreground">
              {modules.mockInterviewAvgScore !== null
                ? `Avg readiness score: ${modules.mockInterviewAvgScore}/100`
                : 'Practice real technical & HR rounds'}
            </p>
          </Card>
        </div>
      </section>

      {/* =====================================================================
       * C. YOUR LEARNING JOURNEY — Friendly Interactive Visual Roadmap
       * ===================================================================== */}
      <section aria-label="Your Learning Journey">
        <Card className="bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold tracking-tight text-foreground">
                  Your Learning Journey
                </h2>
                <Badge variant="subtle" className="rounded-full text-[11px]">
                  {roadmap.progressPercent}% Complete
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {roadmap.title} · Next step:{' '}
                <strong className="text-foreground">{nextRecommendedStep}</strong>
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to="/career-roadmap">
                Open Full Roadmap
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>

          {/* Connected Friendly Milestone Stepper */}
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            {journeyMilestones.map((ms) => {
              const isDone = ms.status === 'COMPLETED';
              const isCurrent = ms.status === 'IN_PROGRESS';
              return (
                <Link
                  key={ms.id}
                  to={ms.href}
                  className={cn(
                    'group relative flex flex-col justify-between rounded-xl border p-3.5 transition-all duration-150',
                    isDone
                      ? 'border-emerald-200 bg-emerald-50/60 hover:border-emerald-400 dark:border-emerald-500/25 dark:bg-emerald-500/[0.08]'
                      : isCurrent
                        ? 'border-[#8B5CF6]/55 bg-[#F3E8FF]/65 ring-1 ring-[#8B5CF6]/20 hover:border-[#6D28D9] dark:border-violet-400/45 dark:bg-violet-500/12'
                        : 'border-border bg-card hover:border-primary/40 hover:bg-muted/40'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        'flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold transition-transform group-hover:scale-105',
                        isDone
                          ? 'bg-[#10B981] text-white'
                          : isCurrent
                            ? 'bg-[#6D28D9] text-white dark:bg-[#8B5CF6]'
                            : 'border border-border bg-muted text-muted-foreground'
                      )}
                    >
                      {isDone ? <Check className="h-3.5 w-3.5" /> : ms.number}
                    </span>
                    <span
                      className={cn(
                        'text-[10px] font-semibold uppercase tracking-wide',
                        isDone
                          ? 'text-emerald-700 dark:text-[#34D399]'
                          : isCurrent
                            ? 'text-[#6D28D9] dark:text-[#A78BFA]'
                            : 'text-muted-foreground'
                      )}
                    >
                      {isDone ? 'Done' : isCurrent ? 'Current' : 'Next'}
                    </span>
                  </div>
                  <div className="mt-3">
                    <p className="text-xs font-bold leading-snug text-foreground line-clamp-2">
                      {ms.label}
                    </p>
                    <Progress value={ms.percent} className="mt-2 h-1" />
                  </div>
                </Link>
              );
            })}
          </div>
        </Card>
      </section>

      {/* =====================================================================
       * D. TODAY'S LEARNING PLAN  +  E. CONTINUE WHERE YOU LEFT OFF & F. RECOMMENDED
       * ===================================================================== */}
      <section className="grid gap-5 lg:grid-cols-12">
        {/* D. Today's Learning Plan */}
        <Card className="bg-card p-5 sm:p-6 lg:col-span-6 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold tracking-tight text-foreground">
                  Today’s Learning Plan
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {getDailyGoalMotivation(dailyDoneCount, todayTasks.length)}
                </p>
              </div>
              <span className="rounded-full bg-[#F3E8FF] px-2.5 py-1 font-mono text-xs font-bold text-[#6D28D9] dark:bg-violet-500/15 dark:text-[#C4B5FD]">
                {dailyDoneCount}/{todayTasks.length}
              </span>
            </div>

            <Progress
              value={dailyPercent}
              indicatorClassName={
                allDailyComplete
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                  : undefined
              }
            />

            {allDailyComplete && (
              <div className="animate-celebrate-pop flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/12 dark:text-[#34D399]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Amazing work! You completed all of today’s learning goals.</span>
              </div>
            )}

            <div className="space-y-2">
              {todayTasks.map((task) => {
                const done = checkedDailyIds.includes(task.id);
                return (
                  <div
                    key={task.id}
                    className={cn(
                      'flex items-center justify-between gap-3 rounded-xl border p-3 transition-colors',
                      done
                        ? 'border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-500/20 dark:bg-emerald-500/[0.05]'
                        : 'border-border bg-card hover:border-primary/35'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggleDailyTask(task.id)}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left"
                    >
                      {done ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                      ) : (
                        <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                      )}
                      <div className="min-w-0">
                        <p
                          className={cn(
                            'text-xs font-semibold text-foreground',
                            done && 'line-through text-muted-foreground'
                          )}
                        >
                          {task.label}
                        </p>
                        <p className="text-[11px] text-muted-foreground">{task.sublabel}</p>
                      </div>
                    </button>
                    <Link
                      to={task.href}
                      className="shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold text-primary hover:bg-[#F3E8FF] dark:hover:bg-violet-500/15"
                    >
                      Go →
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>

        {/* E. Continue Where You Left Off  +  F. Recommended For You */}
        <div className="space-y-5 lg:col-span-6">
          {/* E. Continue Where You Left Off */}
          <Card className="studio-card border-[#6D28D9]/20 bg-card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F3E8FF] text-[#6D28D9] dark:bg-violet-500/15 dark:text-[#A78BFA]">
                  <MapPin className="h-5 w-5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
                      Continue Where You Left Off
                    </span>
                    {latestActivity && (
                      <Badge variant="outline" className="text-[10px]">
                        {latestActivity.moduleLabel}
                      </Badge>
                    )}
                  </div>
                  <h3 className="truncate text-sm font-bold text-foreground">
                    {latestActivity
                      ? latestActivity.title
                      : isPro
                        ? 'Explore High-Level Design Studio'
                        : 'Solve Two Sum — Your First DSA Problem'}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {latestActivity
                      ? `${latestActivity.progressPercent}% completed — resume right where you paused.`
                      : 'Start a guided 15-minute practice session to build momentum.'}
                  </p>
                </div>
              </div>
              <Button asChild variant="gradient" size="sm" className="shrink-0">
                <Link to={latestActivity?.href || (isPro ? '/system-design/hld' : '/dsa/dsa-1')}>
                  Continue
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </Card>

          {/* F. Recommended For You */}
          <Card className="bg-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold tracking-tight text-foreground">
                  Recommended for You
                </h2>
                <p className="text-xs text-muted-foreground">
                  Tailored to your progress, weak topics, and target role.
                </p>
              </div>
              <Sparkles className="h-4 w-4 text-primary" />
            </div>
            <div className="space-y-2.5">
              {personalizedRecommendations.slice(0, 3).map((rec, idx) => (
                <div
                  key={`${rec.href}-${idx}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border p-3 transition-colors hover:border-primary/40 hover:bg-muted/35"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-foreground">{rec.title}</p>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">
                      {rec.reason}
                    </p>
                  </div>
                  <Button asChild variant="subtle" size="sm" className="shrink-0 h-8 px-3 text-xs">
                    <Link to={rec.href}>{rec.ctaLabel || 'Start'}</Link>
                  </Button>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </section>

      {/* =====================================================================
       * G. WEEKLY CONTEST — Live Recurring Saturday 7 PM & Sunday 10 AM IST
       * ===================================================================== */}
      <section aria-label="Weekly Contest">
        <Card className="overflow-hidden border-orange-200/90 bg-card p-5 sm:p-6 dark:border-orange-500/25">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2 max-w-xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-3 py-1 text-xs font-bold text-orange-700 ring-1 ring-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:ring-orange-500/30">
                  <Trophy className="h-3.5 w-3.5" />
                  Weekly Coding Contests
                </span>
                <span className="text-xs text-muted-foreground">Fixed Schedule · Asia/Kolkata (IST)</span>
              </div>
              <h2 className="text-lg font-bold tracking-tight text-foreground">
                Compete Every Saturday 7:00 PM &amp; Sunday 10:00 AM IST
              </h2>
              <p className="text-xs leading-relaxed text-muted-foreground">
                90-minute rated rounds with 4 original story-based problems, server-synchronized timers, live leaderboard, and post-contest editorials.
              </p>
            </div>

            <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
              {contestSchedule ? (
                [
                  {
                    slot: contestSchedule.saturdaySlot,
                    tag: 'Saturday · 7:00 PM IST',
                    accent: 'text-orange-600 dark:text-orange-300',
                  },
                  {
                    slot: contestSchedule.sundaySlot,
                    tag: 'Sunday · 10:00 AM IST',
                    accent: 'text-sky-600 dark:text-[#22D3EE]',
                  },
                ].map(({ slot, tag, accent }) => {
                  const secs = Math.max(
                    0,
                    (slot.status === 'LIVE' ? slot.secondsRemaining : slot.secondsUntilStart) -
                      tickOffset * 30
                  );
                  return (
                    <div
                      key={slot.recurringSlot}
                      className="rounded-xl border border-border bg-muted/35 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={cn('text-[11px] font-bold', accent)}>{tag}</span>
                        <Badge
                          variant={slot.registered ? 'success' : 'outline'}
                          className="text-[10px]"
                        >
                          {slot.status === 'LIVE'
                            ? 'LIVE'
                            : slot.registered
                              ? 'Registered'
                              : 'Open'}
                        </Badge>
                      </div>
                      <p className="text-xs font-semibold text-foreground">
                        <Calendar className="mr-1 inline h-3 w-3 text-muted-foreground" />
                        {formatIstSlotDate(slot.startAt, slot.timezone)}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        <Clock className="mr-1 inline h-3 w-3" />
                        {slot.status === 'LIVE'
                          ? `Ends in ${formatShortCountdown(secs)}`
                          : `Starts in ${formatShortCountdown(secs)}`}
                      </p>
                    </div>
                  );
                })
              ) : (
                <div className="sm:col-span-2 rounded-xl border border-border bg-muted/35 p-4 text-xs text-muted-foreground">
                  Every Saturday at 7:00 PM IST &amp; Sunday at 10:00 AM IST · 4 Problems · 90 Minutes
                </div>
              )}
            </div>

            <Button asChild variant="coral" size="lg" className="shrink-0">
              <Link to="/contests">
                View Contest
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </Card>
      </section>

      {/* =====================================================================
       * H. ALL PLATFORM MODULES — Harmonious Feature Cards (10 Identities)
       * ===================================================================== */}
      <section aria-label="Explore InterviewPilot Modules" className="space-y-3.5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-bold tracking-tight text-foreground">
              Explore All Preparation Modules
            </h2>
            <p className="text-xs text-muted-foreground">
              Every tool you need to learn concepts, practice problems, and clear interviews step by step.
            </p>
          </div>
          {isPro && workspace.managerialEligible && (
            <Button asChild variant="subtle" size="sm">
              <Link to="/mock-interview/managerial">
                <Briefcase className="h-3.5 w-3.5" />
                Managerial Prep
                {professionalHighlights?.hasUploadedResume ? ' · Resume Ready' : ''}
              </Link>
            </Button>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <FeatureModuleCard
            title="Aptitude Practice"
            description="Quant, logical reasoning, verbal, and timed placement tests."
            href="/aptitude"
            ctaLabel="Start Aptitude"
            icon={BrainCircuit}
            tone="amber"
            badgeText={
              modules.aptitude.testsAttempted > 0
                ? `${modules.aptitude.testsAttempted} tests`
                : null
            }
          />
          <FeatureModuleCard
            title="Core Subjects"
            description="DBMS, OS, Computer Networks, and Java / Spring Boot."
            href="/core-subjects"
            ctaLabel="Study Core CS"
            icon={Library}
            tone="blue"
            badgeText={
              modules.coreSubjects.completedTopics > 0
                ? `${modules.coreSubjects.completedTopics} done`
                : null
            }
          />
          <FeatureModuleCard
            title="DSA Practice"
            description="77 curated coding problems across 27 topics with live execution."
            href="/dsa"
            ctaLabel="Solve DSA"
            icon={Code2}
            tone="violet"
            badgeText={
              modules.dsa.problemsSolved > 0
                ? `${modules.dsa.problemsSolved} solved`
                : null
            }
          />
          <FeatureModuleCard
            title="Low-Level Design"
            description="OOP, SOLID principles, design patterns, and machine coding."
            href="/system-design/lld"
            ctaLabel="Open LLD"
            icon={Cpu}
            tone="cyan"
            badgeText={
              modules.lld.completedConcepts > 0
                ? `${modules.lld.completedConcepts} lessons`
                : null
            }
          />
          <FeatureModuleCard
            title="High-Level Design"
            description="Distributed systems, caching, queues, and scaling trade-offs."
            href="/system-design/hld"
            ctaLabel="Open HLD"
            icon={Network}
            tone="indigo"
            badgeText={
              modules.hld.completedConcepts > 0
                ? `${modules.hld.completedConcepts} lessons`
                : null
            }
          />
          <FeatureModuleCard
            title="Mock Interview"
            description="Realistic AI technical and behavioral rounds with scorecards."
            href="/mock-interview"
            ctaLabel="Start Interview"
            icon={Video}
            tone="emerald"
            badgeText={
              modules.mockInterviewsCompleted > 0
                ? `${modules.mockInterviewsCompleted} done`
                : null
            }
          />
          <FeatureModuleCard
            title="Resume Studio"
            description="ATS analysis, JD matching, 8 templates, AI builder & PDF/DOCX export."
            href="/resume-studio"
            ctaLabel="Open Studio"
            icon={FileText}
            tone="coral"
            badgeText="Studio"
          />
          <FeatureModuleCard
            title="Learning Hub"
            description="Structured engineering guides, notes, and revision tracks."
            href="/learning-hub"
            ctaLabel="Open Hub"
            icon={BookOpen}
            tone="sky"
          />
          <FeatureModuleCard
            title="Career Roadmap"
            description="Stage-by-stage study plans, checkpoints, and mini-projects."
            href="/career-roadmap"
            ctaLabel="View Roadmap"
            icon={Compass}
            tone="purple"
            badgeText={`${roadmap.progressPercent}%`}
          />
          <FeatureModuleCard
            title="Weekly Contest"
            description="Fixed Saturday 7 PM & Sunday 10 AM IST coding arenas."
            href="/contests"
            ctaLabel="Join Contest"
            icon={Trophy}
            tone="orange"
            badgeText="Sat & Sun"
          />
        </div>
      </section>
    </div>
  );
}
