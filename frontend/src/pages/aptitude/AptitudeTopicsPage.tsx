import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Code2,
  Lightbulb,
  Loader2,
  Lock,
  RotateCcw,
  Search,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { BookmarkButton } from '@/components/common/BookmarkButton';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { TopicNotesCard } from '@/components/common/TopicNotesCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { getAptitudeTopicGuide } from '@/data/aptitudeTopicGuides';
import { ACTION_SEMANTICS } from '@/design/actionSemantics';
import { useContentAccess } from '@/hooks/useContentAccess';
import { platformService } from '@/services/platformService';
import { workspaceService, type TopicLearningProgressView } from '@/services/workspaceService';
import { useAppStore } from '@/store/appStore';
import { useToast } from '@/store/toastStore';
import type { AptitudeCategoryId, AptitudeTopic, Difficulty } from '@/types';
import { cn } from '@/utils/cn';

type GuideModalTab = 'learn' | 'revision' | 'check';

export default function AptitudeTopicsPage() {
  const { categoryId = 'quantitative' } = useParams<{ categoryId: AptitudeCategoryId }>();
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState<'All' | Difficulty>('All');
  const [activeGuideTopic, setActiveGuideTopic] = useState<AptitudeTopic | null>(null);
  const [guideTab, setGuideTab] = useState<GuideModalTab>('learn');
  const [checkSelections, setCheckSelections] = useState<Record<number, number>>({});
  const [savingAction, setSavingAction] = useState<'LEARN' | 'REVISION' | null>(null);
  const [progressByTopic, setProgressByTopic] = useState<Record<string, TopicLearningProgressView>>(
    {}
  );

  const testAttempts = useAppStore((s) => s.testAttempts);
  const { canAccessTest } = useContentAccess();

  const { data, isLoading } = useQuery({
    queryKey: ['aptitude-category', categoryId],
    queryFn: () => platformService.getAptitudeCategoryBundle(categoryId as AptitudeCategoryId),
  });

  useQuery({
    queryKey: ['workspace-topic-progress', 'APTITUDE'],
    queryFn: async () => {
      try {
        const list = await workspaceService.listTopicProgress('APTITUDE');
        const map: Record<string, TopicLearningProgressView> = {};
        for (const item of list) {
          map[item.topicKey] = item;
        }
        setProgressByTopic(map);
        return list;
      } catch {
        return [];
      }
    },
  });

  const completedTestIds = useMemo(
    () => new Set(testAttempts.map((a) => a.testId)),
    [testAttempts]
  );

  const filteredTopics = useMemo(() => {
    if (!data) return [];
    return data.topics.filter((t) => {
      const matchesQuery =
        !search.trim() ||
        t.name.toLowerCase().includes(search.toLowerCase()) ||
        t.description.toLowerCase().includes(search.toLowerCase()) ||
        t.focusSkills.some((sk) => sk.toLowerCase().includes(search.toLowerCase()));
      const matchesDiff = difficulty === 'All' || t.difficulty === difficulty;
      return matchesQuery && matchesDiff;
    });
  }, [data, search, difficulty]);

  const openGuideModal = (topic: AptitudeTopic, initialTab: GuideModalTab) => {
    setActiveGuideTopic(topic);
    setGuideTab(initialTab);
    setCheckSelections({});
  };

  const handleRecordTopicAction = async (
    topic: AptitudeTopic,
    kind: 'LEARN_COMPLETE' | 'REVISION_COMPLETE'
  ) => {
    setSavingAction(kind === 'LEARN_COMPLETE' ? 'LEARN' : 'REVISION');
    try {
      const updated = await workspaceService.recordTopicAction({
        moduleKey: 'APTITUDE',
        topicKey: topic.id,
        topicTitle: topic.name,
        actionType: kind,
        notesReviewed:
          kind === 'REVISION_COMPLETE'
            ? `Revised formulas, shortcuts, and common mistakes for ${topic.name}`
            : `Completed concept guide & worked examples for ${topic.name}`,
        durationSeconds: kind === 'LEARN_COMPLETE' ? 300 : 180,
      });
      setProgressByTopic((prev) => ({ ...prev, [topic.id]: updated }));
      toast({
        tone: 'success',
        title: kind === 'LEARN_COMPLETE' ? 'Topic guide completed' : 'Revision logged',
        description: `${topic.name} progress synced to your workspace.`,
      });
    } catch {
      toast({
        tone: 'error',
        title: 'Could not save progress',
        description: 'Please verify your session and try again.',
      });
    } finally {
      setSavingAction(null);
    }
  };

  if (isLoading) return <PageSkeleton />;
  if (!data?.category) {
    return (
      <ErrorState
        title="Category not found"
        description="The requested aptitude category does not exist."
      />
    );
  }

  const activeGuide = activeGuideTopic ? getAptitudeTopicGuide(activeGuideTopic) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${data.category.name} — Topics (${data.topics.length})`}
        description="Learn core formulas, step-by-step solved examples, and exam shortcuts before taking the 20 progressive tests per topic (Tests 1–2 FREE; Tests 3–20 unlockable)."
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Aptitude', href: '/aptitude' },
          { label: data.category.name },
        ]}
        actions={
          <Button asChild variant="outline">
            <Link to={`/aptitude/${data.category.id}/tests`}>
              All {data.tests.length} Category Tests
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        }
      />

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${data.topics.length} topics in ${data.category.shortName}...`}
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['All', 'Easy', 'Medium', 'Hard'] as const).map((lvl) => (
            <Button
              key={lvl}
              size="sm"
              variant={difficulty === lvl ? 'default' : 'outline'}
              onClick={() => setDifficulty(lvl)}
            >
              {lvl}
            </Button>
          ))}
        </div>
      </div>

      {/* Topics Grid */}
      {filteredTopics.length === 0 ? (
        <EmptyState
          title="No matching topics"
          description="Try clearing your search or difficulty filter."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch('');
                setDifficulty('All');
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredTopics.map((topic) => {
            const topicTests = data.tests.filter((t) => t.topicId === topic.id);
            const firstFreeTest = topicTests.find((t) => t.isFree) ?? topicTests[0];
            const freeCount = topicTests.filter((t) => t.isFree).length;
            const paidCount = topicTests.length - freeCount;
            const unlockedPaid = topicTests.filter((t) => !t.isFree && canAccessTest(t)).length;
            const completedCount = topicTests.filter((t) => completedTestIds.has(t.id)).length;
            const progressPct = Math.round((completedCount / Math.max(1, topicTests.length)) * 100);
            const topicProg = progressByTopic[topic.id];

            return (
              <Card
                key={topic.id}
                className="premium-card flex flex-col justify-between border-border hover:border-emerald-500/40"
              >
                <CardHeader className="pb-3 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <DifficultyBadge difficulty={topic.difficulty} />
                      <Badge variant="accent">{freeCount} Free</Badge>
                      <Badge variant="outline">
                        <Lock className="h-2.5 w-2.5" />
                        {paidCount} Paid
                        {unlockedPaid > 0 ? ` · ${unlockedPaid} owned` : ''}
                      </Badge>
                    </div>
                    <BookmarkButton
                      item={{
                        id: `topic-${topic.id}`,
                        title: `${data.category!.shortName}: ${topic.name}`,
                        module: 'Aptitude',
                        subtitle: topic.description,
                        href: `/aptitude/${data.category!.id}/topics/${topic.id}/tests`,
                      }}
                    />
                  </div>
                  <CardTitle className="text-base">{topic.name}</CardTitle>
                  <p className="text-xs leading-relaxed text-muted-foreground">{topic.description}</p>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-1">
                    {topic.focusSkills.map((sk) => (
                      <Badge key={sk} variant="muted" className="text-[10px]">
                        {sk}
                      </Badge>
                    ))}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1 text-muted-foreground">
                        <Clock className="h-3.5 w-3.5" />
                        {topicTests.length} Tests
                      </span>
                      <span className="font-mono font-semibold text-foreground">
                        {completedCount}/{topicTests.length} done
                        {topicProg?.learnStatus === 'COMPLETED' ? ' · Guide ✓' : ''}
                      </span>
                    </div>
                    <Progress value={progressPct} className="h-1.5" />
                  </div>

                  {/* Standardized 4-Action Color Bar: LEARN (Emerald) | REVISION (Amber) | PRACTICE (Violet) | TEST (Coral) */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      data-testid={`apt-learn-${topic.id}`}
                      onClick={() => openGuideModal(topic, 'learn')}
                      className={cn(
                        'inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-all',
                        ACTION_SEMANTICS.learn.button
                      )}
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      LEARN
                    </button>

                    <button
                      type="button"
                      data-testid={`apt-revision-${topic.id}`}
                      onClick={() => openGuideModal(topic, 'revision')}
                      className={cn(
                        'inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-all',
                        ACTION_SEMANTICS.revision.button
                      )}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      REVISION
                    </button>

                    <Link
                      to={
                        firstFreeTest
                          ? `/aptitude/test/${firstFreeTest.id}`
                          : `/aptitude/${data.category!.id}/topics/${topic.id}/tests`
                      }
                      className={cn(
                        'inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-all',
                        ACTION_SEMANTICS.practice.button
                      )}
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      PRACTICE
                    </Link>

                    <Link
                      to={`/aptitude/${data.category!.id}/topics/${topic.id}/tests`}
                      className={cn(
                        'inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-all',
                        ACTION_SEMANTICS.test.button
                      )}
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" />
                      TESTS ({topicTests.length})
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Rich Aptitude Topic Study Guide & Revision Modal */}
      {activeGuideTopic && activeGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Study Guide: ${activeGuideTopic.name}`}
          data-testid="aptitude-study-guide-modal"
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-emerald-500/35 bg-card shadow-2xl">
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-border p-5">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase', ACTION_SEMANTICS.learn.badge)}>
                    <Sparkles className="h-3 w-3" />
                    {data.category.shortName} · Complete Topic Guide
                  </span>
                  <DifficultyBadge difficulty={activeGuideTopic.difficulty} />
                </div>
                <h2 className="text-xl font-bold text-foreground">{activeGuideTopic.name}</h2>
                <p className="text-xs text-muted-foreground">{activeGuideTopic.description}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveGuideTopic(null)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="Close topic guide"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Sub-Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-border bg-muted/20 px-5 py-3">
              <button
                type="button"
                onClick={() => setGuideTab('learn')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all',
                  guideTab === 'learn' ? ACTION_SEMANTICS.learn.solidButton : ACTION_SEMANTICS.learn.button
                )}
              >
                <BookOpen className="h-3.5 w-3.5" />
                Concepts, Formulas &amp; Solved Examples
              </button>
              <button
                type="button"
                onClick={() => setGuideTab('revision')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all',
                  guideTab === 'revision'
                    ? ACTION_SEMANTICS.revision.solidButton
                    : ACTION_SEMANTICS.revision.button
                )}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Shortcuts, Revision &amp; Notes
              </button>
              <button
                type="button"
                onClick={() => setGuideTab('check')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all',
                  guideTab === 'check'
                    ? ACTION_SEMANTICS.practice.solidButton
                    : ACTION_SEMANTICS.practice.button
                )}
              >
                <Lightbulb className="h-3.5 w-3.5" />
                Quick Knowledge Check ({activeGuide.knowledgeCheck.length})
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {guideTab === 'learn' && (
                <>
                  {/* Introduction */}
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] p-4 space-y-1.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                      1. Introduction &amp; Intuition
                    </h3>
                    <p className="text-sm leading-relaxed text-foreground/95">
                      {activeGuide.introduction}
                    </p>
                  </div>

                  {/* Formulas & Rules */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      2. Essential Formulas &amp; Core Rules
                    </h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {activeGuide.formulasAndRules.map((f, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-1.5"
                        >
                          <p className="text-xs font-semibold text-foreground">{f.title}</p>
                          <p className="rounded-lg border border-border/80 bg-background/80 px-2.5 py-1.5 font-mono text-xs text-emerald-700 dark:text-emerald-300">
                            {f.expression}
                          </p>
                          <p className="text-[11px] leading-relaxed text-muted-foreground">{f.note}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Step-by-Step Solved Examples */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      3. Step-by-Step Solved Examples
                    </h3>
                    {activeGuide.solvedExamples.map((ex, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-border bg-muted/20 p-4 space-y-2.5"
                      >
                        <p className="text-sm font-medium text-foreground">
                          <span className="mr-1.5 font-bold text-emerald-600 dark:text-emerald-400">
                            Example {idx + 1}:
                          </span>
                          {ex.problem}
                        </p>
                        <ol className="space-y-1.5 pl-4 text-xs leading-relaxed text-muted-foreground list-decimal">
                          {ex.steps.map((st, sIdx) => (
                            <li key={sIdx}>{st}</li>
                          ))}
                        </ol>
                        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                          Final Answer: {ex.answer}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {guideTab === 'revision' && (
                <>
                  {/* Shortcuts */}
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.05] p-4 space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                      Exam Speed Shortcuts &amp; Techniques
                    </h3>
                    <ul className="space-y-1.5 text-xs leading-relaxed text-foreground/95">
                      {activeGuide.shortcutsAndTricks.map((tip, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                          <span>{tip}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Quick Revision & Common Mistakes */}
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                        Quick Revision Bullets
                      </h4>
                      <ul className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
                        {activeGuide.quickRevisionNotes.map((n, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                            <span>{n}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-xl border border-rose-500/25 bg-rose-500/[0.04] p-4 space-y-2">
                      <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Common Exam Mistakes
                      </h4>
                      <ul className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
                        {activeGuide.commonMistakes.map((m, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                            <span>{m}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Persisted Personal Notes */}
                  <TopicNotesCard
                    moduleKey="APTITUDE"
                    topicKey={activeGuideTopic.id}
                    topicTitle={activeGuideTopic.name}
                    placeholder={`Save your personal shortcuts or mistake reminders for ${activeGuideTopic.name}...`}
                  />
                </>
              )}

              {guideTab === 'check' && (
                <div className="space-y-4">
                  <p className="text-xs text-muted-foreground">
                    Test your understanding before launching the timed 20-test progression.
                  </p>
                  {activeGuide.knowledgeCheck.map((q, qIdx) => {
                    const picked = checkSelections[qIdx];
                    const answered = picked !== undefined;
                    return (
                      <div
                        key={qIdx}
                        className="rounded-xl border border-border bg-muted/20 p-4 space-y-3"
                      >
                        <p className="text-sm font-semibold text-foreground">
                          Q{qIdx + 1}. {q.question}
                        </p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {q.options.map((opt, oIdx) => {
                            const isPicked = picked === oIdx;
                            const isCorrect = oIdx === q.correctIndex;
                            return (
                              <button
                                key={oIdx}
                                type="button"
                                onClick={() =>
                                  setCheckSelections((prev) => ({ ...prev, [qIdx]: oIdx }))
                                }
                                className={cn(
                                  'rounded-lg border px-3 py-2 text-left text-xs font-medium transition-all',
                                  answered && isCorrect
                                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                                    : answered && isPicked && !isCorrect
                                      ? 'border-rose-500 bg-rose-500/15 text-rose-800 dark:text-rose-200'
                                      : isPicked
                                        ? 'border-violet-500 bg-violet-500/15 text-foreground'
                                        : 'border-border bg-card text-foreground hover:border-violet-400/60'
                                )}
                              >
                                {String.fromCharCode(65 + oIdx)}. {opt}
                              </button>
                            );
                          })}
                        </div>
                        {answered && (
                          <div
                            className={cn(
                              'rounded-lg border px-3 py-2 text-xs',
                              picked === q.correctIndex
                                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                                : 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                            )}
                          >
                            <strong>Explanation:</strong> {q.explanation}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/20 px-5 py-3.5">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={savingAction !== null}
                  onClick={() => handleRecordTopicAction(activeGuideTopic, 'LEARN_COMPLETE')}
                  data-testid="apt-guide-mark-learned"
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all disabled:opacity-60',
                    ACTION_SEMANTICS.learn.button
                  )}
                >
                  {savingAction === 'LEARN' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  Mark Guide Completed
                </button>
                <button
                  type="button"
                  disabled={savingAction !== null}
                  onClick={() => handleRecordTopicAction(activeGuideTopic, 'REVISION_COMPLETE')}
                  data-testid="apt-guide-log-revision"
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all disabled:opacity-60',
                    ACTION_SEMANTICS.revision.button
                  )}
                >
                  {savingAction === 'REVISION' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="h-3.5 w-3.5" />
                  )}
                  Log Revision Check
                </button>
              </div>

              <Link
                to={`/aptitude/${data.category.id}/topics/${activeGuideTopic.id}/tests`}
                onClick={() => setActiveGuideTopic(null)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all',
                  ACTION_SEMANTICS.test.solidButton
                )}
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                Start Topic Tests (20)
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
