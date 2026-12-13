import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BookOpen,
  Briefcase,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Code2,
  Compass,
  ExternalLink,
  Flag,
  GraduationCap,
  Layers,
  ListChecks,
  Play,
  RefreshCw,
  Rocket,
  Sparkles,
  Target,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { PageSkeleton } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { ApiClientError, isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { platformService } from '@/services/platformService';
import { useAiAssistantStore } from '@/store/aiAssistantStore';
import { useToast } from '@/store/toastStore';
import { cn } from '@/utils/cn';
import { getTopicCompletedMotivation } from '@/utils/motivation';

type RoadmapSummary = Awaited<ReturnType<typeof platformService.listRoadmaps>>[number];
type RoadmapDetail = Awaited<ReturnType<typeof platformService.getRoadmapDetail>>;
type RoadmapStage = RoadmapDetail['stages'][number];
type AssessmentResult = Awaited<ReturnType<typeof platformService.submitRoadmapStageAssessment>>;

const EXP_LEVELS = ['1-2 Years', '2-4 Years', '6+ Years'] as const;

export default function CareerRoadmapPage() {
  const { toast } = useToast();
  const hasLiveBackend = isBackendApiEnabled() && Boolean(tokenStorage.get());

  const [loading, setLoading] = useState(true);
  const [savingSelection, setSavingSelection] = useState(false);
  const [updatingStage, setUpdatingStage] = useState(false);

  const [roadmaps, setRoadmaps] = useState<RoadmapSummary[]>([]);
  const [selectedProfile, setSelectedProfile] = useState<'College Student' | 'Working Professional'>('College Student');
  const [selectedExperience, setSelectedExperience] = useState<string>('2-4 Years');
  const [showSelector, setShowSelector] = useState(false);

  const [activeRoadmap, setActiveRoadmap] = useState<RoadmapDetail | null>(null);
  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);
  const [expandedTopics, setExpandedTopics] = useState<Record<string, boolean>>({});
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizSubmitting, setQuizSubmitting] = useState(false);
  const [quizFeedback, setQuizFeedback] = useState<AssessmentResult | null>(null);

  const loadRoadmapData = async () => {
    if (!hasLiveBackend) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [all, selection] = await Promise.all([
        platformService.listRoadmaps(),
        platformService.getRoadmapSelection().catch(() => null),
      ]);
      setRoadmaps(all);
      if (selection?.roadmapId) {
        setSelectedProfile(
          selection.profileType === 'College Student' ? 'College Student' : 'Working Professional'
        );
        if (selection.experienceLevel) setSelectedExperience(selection.experienceLevel);
        const detail = await platformService.getRoadmapDetail(selection.roadmapId);
        setActiveRoadmap(detail);
        setSelectedStageId(detail.resumeStageId ?? detail.stages[0]?.id ?? null);
        setShowSelector(false);
      } else {
        setShowSelector(true);
        if (all.length > 0) {
          const detail = await platformService.getRoadmapDetail(all[0].id);
          setActiveRoadmap(detail);
          setSelectedStageId(detail.stages[0]?.id ?? null);
        }
      }
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Could not load career roadmaps',
        description: err instanceof ApiClientError ? err.message : 'Ensure backend API is running.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRoadmapData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasLiveBackend]);

  useEffect(() => {
    setQuizAnswers({});
    setQuizFeedback(null);
  }, [selectedStageId]);

  const handleSaveSelection = async (
    profile: 'College Student' | 'Working Professional',
    exp?: string
  ) => {
    if (!hasLiveBackend) return;
    setSavingSelection(true);
    try {
      const saved = await platformService.saveRoadmapSelection(
        profile,
        profile === 'Working Professional' ? (exp ?? selectedExperience) : null
      );
      const detail = await platformService.getRoadmapDetail(saved.roadmapId);
      setActiveRoadmap(detail);
      setSelectedStageId(detail.resumeStageId ?? detail.stages[0]?.id ?? null);
      setShowSelector(false);
      const all = await platformService.listRoadmaps();
      setRoadmaps(all);
      toast({
        tone: 'success',
        title: 'Career roadmap activated',
        description: `Now tracking: ${detail.title}`,
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Failed to save selection',
        description: err instanceof ApiClientError ? err.message : 'Please try again.',
      });
    } finally {
      setSavingSelection(false);
    }
  };

  const handleToggleStageComplete = async (stage: RoadmapStage) => {
    if (!activeRoadmap) return;
    setUpdatingStage(true);
    try {
      const nextDone = !stage.completed;
      const nextChecklist = nextDone ? stage.checklist : stage.completedChecklist;
      await platformService.updateRoadmapStageProgress(activeRoadmap.id, stage.id, {
        completed: nextDone,
        completedChecklist: nextChecklist,
      });
      const refreshed = await platformService.getRoadmapDetail(activeRoadmap.id);
      setActiveRoadmap(refreshed);
      toast({
        tone: nextDone ? 'success' : 'default',
        title: nextDone ? `Stage ${stage.stageNumber} completed!` : `Stage ${stage.stageNumber} reopened`,
        description: `${refreshed.completedStages}/${refreshed.totalStages} stages completed (${refreshed.progressPercent}%).`,
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Progress update failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to save progress.',
      });
    } finally {
      setUpdatingStage(false);
    }
  };

  const handleToggleTopic = async (stage: RoadmapStage, topicId: string, nextCompleted: boolean) => {
    if (!activeRoadmap) return;
    setUpdatingStage(true);
    try {
      await platformService.updateRoadmapTopicProgress(
        activeRoadmap.id,
        stage.id,
        topicId,
        nextCompleted
      );
      const refreshed = await platformService.getRoadmapDetail(activeRoadmap.id);
      setActiveRoadmap(refreshed);
      toast({
        tone: nextCompleted ? 'success' : 'default',
        title: nextCompleted
          ? getTopicCompletedMotivation(refreshed.completedTopics)
          : 'Topic reopened for revision',
        description: `${refreshed.completedTopics}/${refreshed.totalTopics} topics completed overall.`,
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Topic update failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to save topic progress.',
      });
    } finally {
      setUpdatingStage(false);
    }
  };

  const handleToggleChecklistItem = async (stage: RoadmapStage, item: string) => {
    if (!activeRoadmap) return;
    const exists = stage.completedChecklist.includes(item);
    const nextChecklist = exists
      ? stage.completedChecklist.filter((c) => c !== item)
      : [...stage.completedChecklist, item];
    const allChecked = stage.checklist.length > 0 && nextChecklist.length >= stage.checklist.length;
    setUpdatingStage(true);
    try {
      await platformService.updateRoadmapStageProgress(activeRoadmap.id, stage.id, {
        completed: allChecked ? true : stage.completed,
        completedChecklist: nextChecklist,
      });
      const refreshed = await platformService.getRoadmapDetail(activeRoadmap.id);
      setActiveRoadmap(refreshed);
    } finally {
      setUpdatingStage(false);
    }
  };

  const handleSubmitAssessment = async (stage: RoadmapStage) => {
    if (!activeRoadmap || !stage.assessment) return;
    if (Object.keys(quizAnswers).length < stage.assessment.questions.length) {
      toast({
        tone: 'warning',
        title: 'Answer all questions',
        description: 'Select an option for each checkpoint question before submitting.',
      });
      return;
    }
    setQuizSubmitting(true);
    try {
      const result = await platformService.submitRoadmapStageAssessment(
        activeRoadmap.id,
        stage.id,
        quizAnswers
      );
      setQuizFeedback(result);
      const refreshed = await platformService.getRoadmapDetail(activeRoadmap.id);
      setActiveRoadmap(refreshed);
      toast({
        tone: result.passed ? 'success' : 'warning',
        title: result.passed
          ? `Stage Checkpoint Passed (${result.scorePercent}%)!`
          : `Checkpoint Score: ${result.scorePercent}% (Need ${result.passingScorePercent}%)`,
        description: `${result.correctCount}/${result.totalQuestions} correct. Review the detailed explanations below.`,
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Assessment submission failed',
        description: err instanceof ApiClientError ? err.message : 'Please try again.',
      });
    } finally {
      setQuizSubmitting(false);
    }
  };

  if (loading) return <PageSkeleton />;

  const activeStage =
    activeRoadmap?.stages.find((s) => s.id === selectedStageId) ?? activeRoadmap?.stages[0] ?? null;
  const nextIncompleteTopic = activeStage?.topics.find((t) => !t.completed) ?? null;

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        tone="purple"
        title="Personalized Career Roadmap"
        description="Structured, step-by-step engineering learning plans with deep topic instructions, linked DSA practice, mini-projects, revision plans, and server-verified checkpoint assessments."
        motivation="Clarity beats overwhelm. Know exactly what to study next, how deeply to learn it, and when you are ready to advance."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Career Roadmap' }]}
        badge={
          activeRoadmap && (
            <Badge variant="accent">
              <Compass className="h-3.5 w-3.5" />
              {activeRoadmap.completedStages}/{activeRoadmap.totalStages} Stages ·{' '}
              {activeRoadmap.completedTopics}/{activeRoadmap.totalTopics} Topics
            </Badge>
          )
        }
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              size="default"
              variant="gradient"
              data-testid="roadmap-open-ai-btn"
              onClick={() => useAiAssistantStore.getState().openRoadmapBuilder()}
            >
              <Sparkles className="h-4 w-4" />
              Build AI Career Roadmap
            </Button>
            {activeRoadmap?.resumeStageId && (
              <Button
                size="default"
                variant="emerald"
                onClick={() => setSelectedStageId(activeRoadmap.resumeStageId!)}
              >
                <Play className="h-4 w-4" />
                Resume Active Stage
              </Button>
            )}
            <Button size="default" variant="outline" onClick={() => setShowSelector((v) => !v)}>
              {showSelector ? 'Hide Track Selector' : 'Change Career Track'}
            </Button>
          </div>
        }
      />

      {/* Profile & Experience Track Selector (Separate College Student vs Working Professional Paths) */}
      {showSelector && (
        <Card className="border-primary/35 bg-gradient-to-br from-violet-500/[0.06] via-card to-indigo-500/[0.04] shadow-soft">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-primary" />
              Select Your Career Profile &amp; Experience Level
            </CardTitle>
            <CardDescription>
              College Student and Working Professional tracks follow distinct, role-calibrated learning progressions persisted to your account.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <button
                type="button"
                onClick={() => setSelectedProfile('College Student')}
                className={cn(
                  'studio-card rounded-2xl border p-4 text-left transition-all',
                  selectedProfile === 'College Student'
                    ? 'border-primary bg-primary/10 ring-1 ring-primary/25'
                    : 'border-border bg-card hover:border-primary/40'
                )}
              >
                <div className="flex items-center gap-2.5">
                  <GraduationCap className="h-5 w-5 text-sky-500" />
                  <span className="font-bold text-foreground">College Student / Fresher</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  12-stage placement &amp; internship track: Programming Fundamentals, Primary Language &amp; Collections, DSA, OS/CN/DBMS, Aptitude, OOP, Projects, Resume, and Mock Interviews.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setSelectedProfile('Working Professional')}
                className={cn(
                  'studio-card rounded-2xl border p-4 text-left transition-all',
                  selectedProfile === 'Working Professional'
                    ? 'border-primary bg-primary/10 ring-1 ring-primary/25'
                    : 'border-border bg-card hover:border-primary/40'
                )}
              >
                <div className="flex items-center gap-2.5">
                  <Briefcase className="h-5 w-5 text-violet-500" />
                  <span className="font-bold text-foreground">Working Professional</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  Experience-calibrated tracks (1–2 yrs, 2–4 yrs, 6+ yrs) focused on Advanced DSA, LLD, HLD, Distributed Systems, Databases, Scalability, Observability, and Technical Leadership.
                </p>
              </button>
            </div>

            {selectedProfile === 'Working Professional' && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-foreground">Select Experience Band</p>
                <div className="flex flex-wrap gap-2">
                  {EXP_LEVELS.map((lvl) => (
                    <Button
                      key={lvl}
                      type="button"
                      size="sm"
                      variant={selectedExperience === lvl ? 'gradient' : 'outline'}
                      onClick={() => setSelectedExperience(lvl)}
                    >
                      {lvl}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <p className="text-xs text-muted-foreground">
                Available tracks: {roadmaps.length} · Progress is saved independently per track.
              </p>
              <Button
                variant="gradient"
                disabled={savingSelection}
                onClick={() => void handleSaveSelection(selectedProfile, selectedExperience)}
              >
                {savingSelection ? 'Activating...' : 'Activate Selected Roadmap'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Executive Clarity Strip: Where am I now? What next? What to complete? What will I achieve? */}
      {activeRoadmap && activeStage && (
        <Card className="overflow-hidden border-indigo-500/30 bg-gradient-to-br from-indigo-500/[0.08] via-card to-cyan-500/[0.06] p-5 shadow-soft">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="accent">{activeRoadmap.profileType}</Badge>
                {activeRoadmap.experienceLevel && (
                  <Badge variant="outline">{activeRoadmap.experienceLevel}</Badge>
                )}
                <Badge variant="outline" className="gap-1">
                  <Clock className="h-3 w-3 text-cyan-500" /> ~{activeRoadmap.estimatedWeeks} weeks
                </Badge>
                {activeRoadmap.personalizedContext?.designation && (
                  <Badge variant="secondary" className="text-[11px]">
                    Target: {activeRoadmap.personalizedContext.designation}
                  </Badge>
                )}
              </div>
              <h2 className="text-xl font-bold tracking-tight text-foreground">
                {activeRoadmap.title}
              </h2>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {activeRoadmap.description}
              </p>
            </div>
            <div className="w-full max-w-xs space-y-2 rounded-xl border border-border bg-card/85 p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground">Overall Journey Progress</span>
                <span className="font-mono font-bold text-primary">
                  {activeRoadmap.progressPercent}% stages · {activeRoadmap.topicProgressPercent}% topics
                </span>
              </div>
              <Progress value={activeRoadmap.topicProgressPercent || activeRoadmap.progressPercent} />
              <p className="text-[11px] text-muted-foreground">
                {activeRoadmap.personalizedContext?.weeklyGoalSummary}
              </p>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <div className="rounded-xl border border-indigo-500/25 bg-card/80 p-3">
              <p className="font-bold uppercase tracking-wider text-[10px] text-indigo-500">
                1. Where Am I Now?
              </p>
              <p className="mt-1 font-semibold text-foreground">
                Stage {activeStage.stageNumber}: {activeStage.title}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {activeStage.completedTopicsCount}/{activeStage.totalTopicsCount} topics done ·{' '}
                {activeRoadmap.personalizedContext?.pendingTopicsCount ?? 0} pending across track
              </p>
            </div>
            <div className="rounded-xl border border-cyan-500/25 bg-card/80 p-3">
              <p className="font-bold uppercase tracking-wider text-[10px] text-cyan-500">
                2. What Should I Study Next?
              </p>
              <p className="mt-1 font-semibold text-foreground">
                {nextIncompleteTopic ? nextIncompleteTopic.title : 'Complete Stage Checkpoint Quiz'}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {activeStage.estimatedDuration} · Follow ordered steps below
              </p>
            </div>
            <div className="rounded-xl border border-amber-500/25 bg-card/80 p-3">
              <p className="font-bold uppercase tracking-wider text-[10px] text-amber-500">
                3. Weekly Study Target
              </p>
              <p className="mt-1 font-medium text-foreground line-clamp-2">
                {activeStage.weeklyTarget || activeStage.whatToLearn}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-500/25 bg-card/80 p-3">
              <p className="font-bold uppercase tracking-wider text-[10px] text-emerald-500">
                4. Expected Stage Outcome
              </p>
              <p className="mt-1 font-medium text-foreground line-clamp-2">
                {activeStage.expectedOutcome || activeStage.whyItMatters}
              </p>
            </div>
          </div>

          {(activeRoadmap.personalizedContext?.missedTargetsNotice ||
            (activeRoadmap.personalizedContext?.revisionReminders?.length ?? 0) > 0) && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              {activeRoadmap.personalizedContext?.missedTargetsNotice && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {activeRoadmap.personalizedContext.missedTargetsNotice}
                </span>
              )}
              {activeRoadmap.personalizedContext?.revisionReminders?.[0] && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-3 py-1.5 text-cyan-800 dark:text-cyan-200">
                  <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                  {activeRoadmap.personalizedContext.revisionReminders[0]}
                </span>
              )}
            </div>
          )}
        </Card>
      )}

      {/* Main Connected Learning Journey + Deep Actionable Stage Workspace */}
      {activeRoadmap && activeStage && (
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          {/* LEFT RAIL: Connected Visual Roadmap Timeline */}
          <Card className="lg:col-span-4 border-border/90 p-4 shadow-soft">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-foreground">
                Connected Learning Path ({activeRoadmap.stages.length} Stages)
              </h3>
              <span className="text-[11px] font-mono text-muted-foreground">
                {activeRoadmap.completedStages}/{activeRoadmap.totalStages}
              </span>
            </div>

            <div className="relative space-y-2 pl-3 before:absolute before:left-[19px] before:top-4 before:bottom-4 before:w-0.5 before:bg-border">
              {activeRoadmap.stages.map((st) => {
                const isSelected = st.id === activeStage.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setSelectedStageId(st.id)}
                    className={cn(
                      'relative flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-all',
                      isSelected
                        ? 'border-primary bg-primary/10 shadow-xs'
                        : 'border-border/75 bg-card/80 hover:border-primary/40'
                    )}
                  >
                    <span
                      className={cn(
                        'z-10 mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold',
                        st.completed
                          ? 'border-emerald-500 bg-emerald-500 text-white'
                          : st.state === 'ACTIVE'
                            ? 'border-primary bg-primary text-white'
                            : 'border-border bg-background text-muted-foreground'
                      )}
                    >
                      {st.completed ? <CheckCircle2 className="h-3.5 w-3.5" /> : st.stageNumber}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-bold text-foreground">{st.title}</p>
                        {st.assessment?.passed && (
                          <Badge variant="success" className="text-[9px] px-1.5 py-0">
                            Quiz {st.assessment.lastScorePercent}%
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {st.estimatedDuration} · {st.completedTopicsCount}/{st.totalTopicsCount} topics
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* RIGHT MAIN PANEL: Deep Actionable Stage Guide (All 17 Stage Requirements) */}
          <div className="lg:col-span-8 space-y-5">
            {/* Stage Overview Card */}
            <Card className="border-border/90 p-5 sm:p-6 shadow-soft space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={activeStage.completed ? 'success' : 'accent'}>
                      Stage {activeStage.stageNumber} of {activeRoadmap.totalStages}
                    </Badge>
                    <Badge variant="outline">
                      <Clock className="mr-1 h-3 w-3" /> {activeStage.estimatedDuration}
                    </Badge>
                    <Badge variant="outline">
                      {activeStage.completedTopicsCount}/{activeStage.totalTopicsCount} Topics Done
                    </Badge>
                  </div>
                  <h3 className="text-xl font-bold tracking-tight text-foreground">
                    {activeStage.title}
                  </h3>
                  <p className="text-sm text-muted-foreground">{activeStage.learningObjective}</p>
                </div>

                <Button
                  variant={activeStage.completed ? 'outline' : 'emerald'}
                  disabled={updatingStage}
                  onClick={() => void handleToggleStageComplete(activeStage)}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {activeStage.completed ? 'Completed (Reopen)' : 'Mark Stage Complete'}
                </Button>
              </div>

              {/* Why This Stage Matters & Prerequisites */}
              <div className="grid gap-3 md:grid-cols-2 text-xs">
                <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/[0.05] p-3.5">
                  <p className="font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
                    Why This Stage Matters
                  </p>
                  <p className="mt-1.5 leading-relaxed text-foreground/90">
                    {activeStage.whyItMatters}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-muted/35 p-3.5">
                  <p className="font-bold uppercase tracking-wider text-muted-foreground">
                    Prerequisites &amp; Recommended Order
                  </p>
                  <ul className="mt-1.5 space-y-1 text-foreground/90">
                    {activeStage.prerequisites.map((pr, i) => (
                      <li key={i}>• {pr}</li>
                    ))}
                  </ul>
                  {activeStage.recommendedOrder.length > 0 && (
                    <div className="mt-2 border-t border-border/70 pt-2">
                      <p className="font-semibold text-primary">Recommended Study Sequence:</p>
                      <ol className="mt-1 space-y-0.5 text-muted-foreground">
                        {activeStage.recommendedOrder.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              </div>

              {/* Daily & Weekly Targets */}
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/[0.05] p-3.5">
                  <p className="flex items-center gap-1.5 font-bold text-cyan-700 dark:text-cyan-300">
                    <Calendar className="h-3.5 w-3.5" /> Daily Study Target
                  </p>
                  <p className="mt-1 leading-relaxed text-foreground/90">{activeStage.dailyTarget}</p>
                </div>
                <div className="rounded-xl border border-violet-500/25 bg-violet-500/[0.05] p-3.5">
                  <p className="flex items-center gap-1.5 font-bold text-violet-700 dark:text-violet-300">
                    <Target className="h-3.5 w-3.5" /> Weekly Milestone Target
                  </p>
                  <p className="mt-1 leading-relaxed text-foreground/90">{activeStage.weeklyTarget}</p>
                </div>
              </div>
            </Card>

            {/* DEEP TOPIC-LEVEL LEARNING INSTRUCTIONS (All 8 Topic Fields + Verified Completion) */}
            <Card className="border-border/90 p-5 shadow-soft space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="flex items-center gap-2 text-base font-bold text-foreground">
                    <BookOpen className="h-4 w-4 text-primary" />
                    Topic-by-Topic Deep Study Guide
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    Expand each topic for exact subtopics, depth bar, practice drills, mistakes to avoid, and interview questions.
                  </p>
                </div>
                <Badge variant="outline">
                  {activeStage.completedTopicsCount}/{activeStage.totalTopicsCount} Done
                </Badge>
              </div>

              <div className="space-y-3">
                {activeStage.topics.map((topic, idx) => {
                  const isOpen = expandedTopics[topic.id] ?? idx === 0;
                  return (
                    <div
                      key={topic.id}
                      className={cn(
                        'rounded-2xl border transition-colors',
                        topic.completed
                          ? 'border-emerald-500/35 bg-emerald-500/[0.04]'
                          : 'border-border bg-card'
                      )}
                    >
                      <div className="flex items-center justify-between gap-3 p-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            disabled={updatingStage}
                            onClick={() =>
                              void handleToggleTopic(activeStage, topic.id, !topic.completed)
                            }
                            aria-label={`Mark ${topic.title} complete`}
                            className="shrink-0 text-primary hover:scale-105 transition-transform"
                          >
                            {topic.completed ? (
                              <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                            ) : (
                              <Circle className="h-5 w-5 text-muted-foreground" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTopics((prev) => ({ ...prev, [topic.id]: !isOpen }))
                            }
                            className="min-w-0 text-left"
                          >
                            <p className="text-sm font-bold text-foreground">
                              {idx + 1}. {topic.title}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {topic.whatItIs}
                            </p>
                          </button>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setExpandedTopics((prev) => ({ ...prev, [topic.id]: !isOpen }))
                          }
                        >
                          {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        </Button>
                      </div>

                      {isOpen && (
                        <div className="border-t border-border/70 px-4 py-4 space-y-3.5 text-xs">
                          <div className="grid gap-3 md:grid-cols-2">
                            <div className="rounded-xl bg-muted/40 p-3">
                              <p className="font-bold text-foreground">What Is This Topic?</p>
                              <p className="mt-1 leading-relaxed text-muted-foreground">{topic.whatItIs}</p>
                            </div>
                            <div className="rounded-xl bg-muted/40 p-3">
                              <p className="font-bold text-foreground">Why Is It Important?</p>
                              <p className="mt-1 leading-relaxed text-muted-foreground">{topic.whyImportant}</p>
                            </div>
                          </div>

                          <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/[0.04] p-3">
                            <p className="font-bold text-indigo-700 dark:text-indigo-300">
                              What You Must Understand (Target Depth: {topic.targetDepth})
                            </p>
                            <p className="mt-1 leading-relaxed text-foreground/90">
                              {topic.whatToUnderstand}
                            </p>
                            <div className="mt-2.5 flex flex-wrap gap-1.5">
                              {topic.subtopics.map((sub, si) => (
                                <Badge key={si} variant="secondary" className="text-[11px] font-medium">
                                  {sub}
                                </Badge>
                              ))}
                            </div>
                          </div>

                          <div className="grid gap-3 md:grid-cols-2">
                            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] p-3">
                              <p className="font-bold text-emerald-700 dark:text-emerald-300">
                                What to Practice
                              </p>
                              <p className="mt-1 leading-relaxed text-foreground/90">
                                {topic.whatToPractice}
                              </p>
                            </div>
                            <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.05] p-3">
                              <p className="font-bold text-amber-700 dark:text-amber-300">
                                Common Mistakes to Avoid
                              </p>
                              <ul className="mt-1 space-y-1 text-foreground/90">
                                {topic.commonMistakes.map((m, mi) => (
                                  <li key={mi}>• {m}</li>
                                ))}
                              </ul>
                            </div>
                          </div>

                          <div className="rounded-xl border border-border bg-muted/30 p-3">
                            <p className="font-bold text-foreground">
                              Interview Questions to Prepare
                            </p>
                            <ul className="mt-1.5 space-y-1 text-muted-foreground">
                              {topic.interviewQuestions.map((iq, ii) => (
                                <li key={ii}>• {iq}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>

            {/* Linked DSA Questions + Practical Exercises + Mini-Project + Revision Plan */}
            <div className="grid gap-5 md:grid-cols-2">
              <Card className="border-border/90 p-5 space-y-3">
                <h4 className="flex items-center gap-2 text-sm font-bold text-foreground">
                  <Code2 className="h-4 w-4 text-cyan-500" />
                  Linked DSA Practice Problems
                </h4>
                <div className="space-y-2">
                  {activeStage.dsaQuestions.map((dq) => (
                    <Link
                      key={dq.id}
                      to={`/dsa/${dq.id}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 text-xs hover:border-primary/45 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {dq.solved ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                        ) : (
                          <Circle className="h-4 w-4 shrink-0 text-muted-foreground" />
                        )}
                        <span className="truncate font-semibold text-foreground">{dq.title}</span>
                      </div>
                      <DifficultyBadge difficulty={dq.difficulty as 'Easy' | 'Medium' | 'Hard'} />
                    </Link>
                  ))}
                </div>
                {activeStage.practiceTasks.length > 0 && (
                  <div className="border-t border-border pt-3 space-y-1.5 text-xs">
                    <p className="font-bold text-muted-foreground">Practical Exercises</p>
                    <ul className="space-y-1 text-foreground/90">
                      {activeStage.practiceTasks.map((pt, i) => (
                        <li key={i}>• {pt}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>

              <Card className="border-border/90 p-5 space-y-3">
                <h4 className="flex items-center gap-2 text-sm font-bold text-foreground">
                  <Rocket className="h-4 w-4 text-violet-500" />
                  Mini-Project &amp; Revision Plan
                </h4>
                {activeStage.miniProject && (
                  <div className="rounded-xl border border-violet-500/25 bg-violet-500/[0.05] p-3.5 text-xs space-y-2">
                    <p className="font-bold text-foreground">{activeStage.miniProject.title}</p>
                    <p className="leading-relaxed text-muted-foreground">
                      {activeStage.miniProject.scope}
                    </p>
                    <ul className="space-y-1 text-foreground/90">
                      {activeStage.miniProject.deliverables.map((d, i) => (
                        <li key={i}>✓ {d}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {activeStage.revisionPlan && (
                  <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/[0.05] p-3.5 text-xs">
                    <p className="flex items-center gap-1.5 font-bold text-cyan-700 dark:text-cyan-300">
                      <RefreshCw className="h-3.5 w-3.5" /> Spaced-Repetition Revision Plan
                    </p>
                    <p className="mt-1 leading-relaxed text-foreground/90">
                      {activeStage.revisionPlan}
                    </p>
                  </div>
                )}
              </Card>
            </div>

            {/* Interactive Stage Checkpoint Assessment */}
            {activeStage.assessment && activeStage.assessment.questions.length > 0 && (
              <Card className="border-indigo-500/30 bg-indigo-500/[0.04] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="flex items-center gap-2 text-base font-bold text-foreground">
                      <Award className="h-4 w-4 text-indigo-500" />
                      Stage {activeStage.stageNumber} Checkpoint Assessment
                    </h4>
                    <p className="text-xs text-muted-foreground">
                      Score at least {activeStage.assessment.passingScorePercent}% to verify mastery of this stage.
                    </p>
                  </div>
                  {activeStage.assessment.lastScorePercent !== null &&
                    activeStage.assessment.lastScorePercent !== undefined && (
                      <Badge variant={activeStage.assessment.passed ? 'success' : 'secondary'}>
                        Last Score: {activeStage.assessment.lastScorePercent}% (
                        {activeStage.assessment.attemptsCount} attempt
                        {activeStage.assessment.attemptsCount === 1 ? '' : 's'})
                      </Badge>
                    )}
                </div>

                <div className="space-y-4">
                  {activeStage.assessment.questions.map((q, qIdx) => {
                    const fb = quizFeedback?.feedback.find((f) => f.questionId === q.id);
                    return (
                      <div key={q.id} className="rounded-xl border border-border bg-card p-4 space-y-2.5 text-xs">
                        <p className="font-semibold text-foreground">
                          Q{qIdx + 1}. {q.prompt}
                        </p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {q.options.map((opt, optIdx) => {
                            const selected = quizAnswers[q.id] === optIdx;
                            const isCorrectOpt = fb && fb.correctIndex === optIdx;
                            const isWrongSelected = fb && selected && !fb.correct;
                            return (
                              <button
                                key={optIdx}
                                type="button"
                                onClick={() =>
                                  setQuizAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                                }
                                className={cn(
                                  'rounded-lg border px-3 py-2 text-left transition-all',
                                  isCorrectOpt
                                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 font-semibold'
                                    : isWrongSelected
                                      ? 'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-200'
                                      : selected
                                        ? 'border-primary bg-primary/12 text-foreground font-semibold'
                                        : 'border-border bg-muted/25 text-muted-foreground hover:border-primary/40 hover:text-foreground'
                                )}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                        {fb && (
                          <p className="rounded-lg bg-muted/40 p-2.5 text-[11px] leading-relaxed text-foreground/90">
                            <strong>{fb.correct ? 'Correct:' : 'Explanation:'}</strong> {fb.explanation}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-end">
                  <Button
                    variant="gradient"
                    disabled={quizSubmitting}
                    onClick={() => void handleSubmitAssessment(activeStage)}
                    data-testid="roadmap-submit-assessment-btn"
                  >
                    {quizSubmitting ? 'Grading...' : 'Submit Stage Checkpoint'}
                  </Button>
                </div>
              </Card>
            )}

            {/* Completion Criteria, Checklist, Platform Modules, External Resources & Next Stage */}
            <Card className="border-border/90 p-5 space-y-4 text-xs">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <p className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    <Flag className="h-3.5 w-3.5" /> Completion Criteria
                  </p>
                  <ul className="space-y-1.5 text-foreground/90">
                    {activeStage.completionCriteria.map((cc, i) => (
                      <li key={i}>• {cc}</li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2">
                  <p className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-muted-foreground">
                    <ListChecks className="h-3.5 w-3.5" /> Verification Checklist
                  </p>
                  <div className="space-y-1.5">
                    {activeStage.checklist.map((item) => {
                      const checked = activeStage.completedChecklist.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          disabled={updatingStage}
                          onClick={() => void handleToggleChecklistItem(activeStage, item)}
                          className="flex w-full items-center gap-2 rounded-lg border border-border/70 bg-muted/25 px-3 py-2 text-left hover:border-primary/40"
                        >
                          {checked ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                          ) : (
                            <Circle className="h-4 w-4 shrink-0 text-muted-foreground" />
                          )}
                          <span className={cn(checked && 'line-through text-muted-foreground')}>
                            {item}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {(activeStage.platformModules.length > 0 || activeStage.externalResources.length > 0) && (
                <div className="border-t border-border pt-4 flex flex-wrap items-center gap-2">
                  {activeStage.platformModules.map((mod) => (
                    <Button key={mod.href} asChild size="sm" variant="secondary">
                      <Link to={mod.href}>
                        <Layers className="h-3.5 w-3.5" />
                        {mod.label}
                      </Link>
                    </Button>
                  ))}
                  {activeStage.externalResources.map((res) => (
                    <a
                      key={res.id}
                      href={res.originalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 font-medium text-muted-foreground hover:border-primary/45 hover:text-foreground"
                    >
                      <ExternalLink className="h-3 w-3" />
                      {res.title} ({res.sourceName})
                    </a>
                  ))}
                </div>
              )}

              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-emerald-700 dark:text-emerald-300">
                    Next-Stage Recommendation
                  </p>
                  <p className="mt-0.5 text-foreground/90">{activeStage.nextStageRecommendation}</p>
                </div>
                {activeStage.stageNumber < activeRoadmap.stages.length && (
                  <Button
                    size="sm"
                    variant="emerald"
                    onClick={() => {
                      const next = activeRoadmap.stages[activeStage.stageNumber];
                      if (next) setSelectedStageId(next.id);
                    }}
                  >
                    Preview Next Stage <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
