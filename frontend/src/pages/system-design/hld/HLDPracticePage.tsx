import { useEffect, useState } from 'react';
import {
  Award,
  Bookmark,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  History,
  Search,
  Send,
  Wrench,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Breadcrumbs } from '@/components/common/Breadcrumbs';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { HldDesignSubmissionPanel } from '@/components/hld/HldDesignSubmissionPanel';
import { HldMermaidDiagram } from '@/components/hld/HldMermaidDiagram';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  hldService,
  type HldDesignExampleSummary,
  type HldPracticeExercise,
  type HldPracticeHistoryItem,
  type HldPracticeSubmitResult,
} from '@/services/hldService';
import { useToast } from '@/store/toastStore';
import type { Difficulty } from '@/types';
import { cn } from '@/utils/cn';
import { formatDateShort } from '@/utils/format';

const EXERCISE_TYPES = [
  { key: 'ALL', label: 'All 8 Types' },
  { key: 'MCQ', label: 'Topic MCQs' },
  { key: 'ARCHITECTURE_IDENTIFICATION', label: 'Architecture ID' },
  { key: 'CAPACITY_ESTIMATION', label: 'Capacity Math' },
  { key: 'DATABASE_DESIGN', label: 'Database Design' },
  { key: 'API_DESIGN', label: 'API Design' },
  { key: 'CONCEPTUAL', label: 'Conceptual' },
  { key: 'SCENARIO', label: 'Incident Scenarios' },
  { key: 'DESIGN_ASSIGNMENT', label: 'Design Assignments' },
] as const;

export default function HLDPracticePage({ embedded = false }: { embedded?: boolean }) {
  const { toast } = useToast();

  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [difficulty, setDifficulty] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [exercises, setExercises] = useState<HldPracticeExercise[]>([]);
  const [history, setHistory] = useState<HldPracticeHistoryItem[]>([]);
  const [designExamples, setDesignExamples] = useState<HldDesignExampleSummary[]>([]);
  const [selectedExampleId, setSelectedExampleId] = useState<string>('hld-ex-url-shortener');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Per-exercise interactive answer state
  const [selectedOptions, setSelectedOptions] = useState<Record<string, number>>({});
  const [textAnswers, setTextAnswers] = useState<Record<string, string>>({});
  const [mermaidAnswers, setMermaidAnswers] = useState<Record<string, string>>({});
  const [submitResults, setSubmitResults] = useState<Record<string, HldPracticeSubmitResult>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const loadExercises = () => {
    setLoading(true);
    setLoadError(null);
    Promise.all([
      hldService.listPracticeExercises({ type: typeFilter, difficulty, search, page: 0, size: 60 }),
      hldService.listPracticeHistory().catch(() => []),
      hldService.listDesignExamples().catch(() => []),
    ])
      .then(([exPage, hist, exList]) => {
        setExercises(Array.isArray(exPage?.items) ? exPage.items : []);
        setHistory(Array.isArray(hist) ? hist : []);
        const safeExamples = Array.isArray(exList) ? exList : [];
        setDesignExamples(safeExamples);
        if (safeExamples.length && !safeExamples.some((e) => e.id === selectedExampleId)) {
          setSelectedExampleId(safeExamples[0].id);
        }
      })
      .catch((err) => {
        setExercises([]);
        setLoadError(err instanceof Error ? err.message : 'Unable to load HLD practice exercises.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadExercises();
  }, [typeFilter, difficulty, search]);

  const handleSubmit = async (ex: HldPracticeExercise) => {
    const isOptionBased = ex.options && ex.options.length > 0;
    if (isOptionBased && selectedOptions[ex.id] === undefined) {
      toast({ tone: 'warning', title: 'Select an option', description: 'Pick an answer before submitting.' });
      return;
    }
    if (!isOptionBased && (textAnswers[ex.id] || '').trim().length < 30) {
      toast({
        tone: 'warning',
        title: 'Incomplete submission',
        description: 'Write at least 30 characters explaining your architecture, calculations, or trade-offs.',
      });
      return;
    }

    setSubmittingId(ex.id);
    try {
      const res = await hldService.submitPractice(
        ex.id,
        isOptionBased
          ? { selectedOptionIndex: selectedOptions[ex.id] }
          : {
              submittedText: textAnswers[ex.id].trim(),
              diagramMermaid: mermaidAnswers[ex.id]?.trim() || undefined,
            }
      );
      setSubmitResults((prev) => ({ ...prev, [ex.id]: res }));
      setExercises((prev) =>
        prev.map((item) =>
          item.id === ex.id
            ? {
                ...item,
                attemptsCount: item.attemptsCount + 1,
                bestScore: Math.max(item.bestScore ?? 0, res.score),
                solved: item.solved || res.correct,
              }
            : item
        )
      );
      const updatedHist = await hldService.listPracticeHistory();
      setHistory(updatedHist || []);
      toast({
        tone: res.correct ? 'success' : 'warning',
        title: res.correct ? `Passed! Score: ${res.score}/100` : `Submitted — Score: ${res.score}/100`,
        description: res.correct
          ? 'Attempt persisted to PostgreSQL.'
          : 'Incomplete / needs improvement — review rubric feedback and model answer.',
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Submission failed',
        description: err instanceof Error ? err.message : 'Unable to grade exercise.',
      });
    } finally {
      setSubmittingId(null);
    }
  };

  const handleToggleBookmark = async (ex: HldPracticeExercise) => {
    try {
      const res = await hldService.toggleBookmark({
        itemKey: `hld-practice:${ex.id}`,
        title: ex.title,
        subtitle: `HLD Practice · ${ex.exerciseType}`,
        href: '/system-design/hld/practice',
      });
      setExercises((prev) => prev.map((i) => (i.id === ex.id ? { ...i, bookmarked: res.bookmarked } : i)));
      toast({
        tone: res.bookmarked ? 'success' : 'default',
        title: res.bookmarked ? 'Exercise bookmarked' : 'Bookmark removed',
      });
    } catch {
      toast({ tone: 'error', title: 'Unable to toggle bookmark' });
    }
  };

  const solvedCount = exercises.filter((e) => e.solved).length;
  const avgScore =
    history.length > 0 ? Math.round(history.reduce((s, h) => s + h.score, 0) / history.length) : 0;
  const activeDesignExample =
    designExamples.find((d) => d.id === selectedExampleId) ?? designExamples[0];

  return (
    <div className="space-y-6">
      {!embedded && (
        <>
          <Breadcrumbs
            items={[
              { label: 'High-Level Design', href: '/system-design/hld' },
              { label: 'Practice & Assessment' },
            ]}
          />

          <div className="rounded-2xl border border-border bg-card p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <Badge variant="default">HLD Practice Studio</Badge>
                <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground">
                  HLD Practice &amp; Assessment
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Validate your system design judgment with Topic MCQs, Architecture Diagram Identification, Capacity Math,
                  Database &amp; API Design drills, Production Incident Scenarios, and Full System Architecture
                  Assignments.
                </p>
              </div>
              <div className="flex gap-3">
                <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-center">
                  <p className="text-xs text-muted-foreground">Solved</p>
                  <p className="text-xl font-bold text-foreground">
                    {solvedCount}/{exercises.length}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-center">
                  <p className="text-xs text-muted-foreground">Avg Score</p>
                  <p className="text-xl font-bold text-primary">{avgScore}%</p>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      <Tabs defaultValue="exercises" className="space-y-5">
        <TabsList>
          <TabsTrigger value="exercises">
            <ClipboardCheck className="mr-1.5 h-4 w-4" /> Interactive Exercises ({exercises.length})
          </TabsTrigger>
          <TabsTrigger value="assignments">
            <Wrench className="mr-1.5 h-4 w-4" /> Full System Design Submissions ({designExamples.length || 16})
          </TabsTrigger>
          <TabsTrigger value="history">
            <History className="mr-1.5 h-4 w-4" /> Attempt History ({history.length})
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Interactive Practice Exercises (All 8 Types) */}
        <TabsContent value="exercises" className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {EXERCISE_TYPES.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTypeFilter(t.key)}
                className={cn(
                  'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                  typeFilter === t.key
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground'
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Kafka, Redis, Sharding, Capacity, Flash Sale, SFU..."
                className="pl-9"
              />
            </div>
            <div className="flex gap-1.5">
              {(['ALL', 'Easy', 'Medium', 'Hard'] as const).map((d) => (
                <Button key={d} size="sm" variant={difficulty === d ? 'default' : 'outline'} onClick={() => setDifficulty(d)}>
                  {d === 'ALL' ? 'All' : d}
                </Button>
              ))}
            </div>
          </div>

          {loading ? (
            <PageSkeleton />
          ) : loadError ? (
            <ErrorState
              title="Unable to load HLD Practice Exercises"
              description={loadError}
              onRetry={loadExercises}
            />
          ) : exercises.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck className="h-6 w-6" />}
              title="No exercises match these filters"
              description="Reset filters to view all 48 HLD practice exercises."
            />
          ) : (
            <div className="space-y-4">
              {exercises.map((ex, idx) => {
                const isOptionBased = ex.options && ex.options.length > 0;
                const res = submitResults[ex.id];
                const linkedEx = ex.linkedExampleId
                  ? designExamples.find((d) => d.id === ex.linkedExampleId)
                  : undefined;

                return (
                  <Card key={ex.id}>
                    <CardHeader className="pb-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-muted-foreground">#{idx + 1}</span>
                            <Badge variant="outline">{ex.exerciseType.replace(/_/g, ' ')}</Badge>
                            <DifficultyBadge difficulty={ex.difficulty as Difficulty} />
                            {ex.solved && (
                              <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
                                <CheckCircle2 className="mr-1 h-3 w-3" /> Solved ({ex.bestScore}/100)
                              </Badge>
                            )}
                          </div>
                          <CardTitle className="text-base">{ex.title}</CardTitle>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {linkedEx && (
                            <Link to={`/system-design/hld/examples/${linkedEx.slug}`}>
                              <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs">
                                Reference Walkthrough <ExternalLink className="ml-1 h-3 w-3" />
                              </Button>
                            </Link>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            size="icon-sm"
                            aria-label="Bookmark exercise"
                            onClick={() => void handleToggleBookmark(ex)}
                            className={cn(ex.bookmarked && 'border-primary/40 bg-primary/15 text-primary')}
                          >
                            <Bookmark className={cn('h-3.5 w-3.5', ex.bookmarked && 'fill-current')} />
                          </Button>
                        </div>
                      </div>
                      <CardDescription className="pt-1 text-sm leading-relaxed text-foreground/90">
                        {ex.prompt}
                      </CardDescription>
                    </CardHeader>

                    <CardContent className="space-y-4 pt-0">
                      {ex.diagramMermaid && (
                        <HldMermaidDiagram title="Analyze This Architecture Diagram" chart={ex.diagramMermaid} />
                      )}

                      {isOptionBased ? (
                        <div className="space-y-2">
                          {ex.options.map((opt, oi) => {
                            const picked = selectedOptions[ex.id] === oi;
                            const isCorrectOpt = res && res.correctOptionIndex === oi;
                            const isWrongPicked = res && picked && !res.correct;
                            return (
                              <button
                                key={oi}
                                type="button"
                                onClick={() => setSelectedOptions((prev) => ({ ...prev, [ex.id]: oi }))}
                                className={cn(
                                  'flex w-full items-start gap-3 rounded-xl border p-3 text-left text-sm transition-colors',
                                  isCorrectOpt
                                    ? 'border-emerald-500/60 bg-emerald-500/10 text-foreground'
                                    : isWrongPicked
                                      ? 'border-rose-500/60 bg-rose-500/10 text-foreground'
                                      : picked
                                        ? 'border-primary bg-primary/10 text-foreground'
                                        : 'border-border bg-muted/20 text-foreground/90 hover:border-primary/40'
                                )}
                              >
                                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-xs font-semibold">
                                  {String.fromCharCode(65 + oi)}
                                </span>
                                <span>{opt}</span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <textarea
                            value={textAnswers[ex.id] || ''}
                            onChange={(e) => setTextAnswers((prev) => ({ ...prev, [ex.id]: e.target.value }))}
                            rows={4}
                            placeholder="Write your calculations, schema/API design, scaling strategy, failure handling, and trade-offs (min 30 chars)..."
                            className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                          />
                          <textarea
                            value={mermaidAnswers[ex.id] || ''}
                            onChange={(e) => setMermaidAnswers((prev) => ({ ...prev, [ex.id]: e.target.value }))}
                            rows={2}
                            placeholder="Optional Mermaid architecture diagram (+5 bonus rubric points), e.g. flowchart LR  A[Client] --> B[Gateway] --> C[(DB)]"
                            className="w-full rounded-xl border border-input bg-background px-3 py-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
                          />
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground">
                          {ex.attemptsCount > 0 ? `${ex.attemptsCount} prior attempt(s)` : 'Not attempted yet'}
                        </span>
                        <Button
                          size="sm"
                          disabled={submittingId === ex.id}
                          onClick={() => void handleSubmit(ex)}
                        >
                          <Send className="h-3.5 w-3.5" />
                          {submittingId === ex.id ? 'Grading...' : 'Submit Answer'}
                        </Button>
                      </div>

                      {/* Graded Result Panel */}
                      {res && (
                        <div
                          className={cn(
                            'space-y-3 rounded-xl border p-4 text-sm',
                            res.correct
                              ? 'border-emerald-500/35 bg-emerald-500/5'
                              : 'border-amber-500/35 bg-amber-500/5'
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 font-semibold">
                              {res.correct ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                              ) : (
                                <XCircle className="h-4 w-4 text-amber-400" />
                              )}
                              <span>{res.correct ? 'Passed / Correct' : 'Needs Improvement (Not Marked Solved)'}</span>
                            </div>
                            <Badge variant="outline">
                              Score: {res.score} / {res.maxScore}
                            </Badge>
                          </div>

                          <div>
                            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                              Reference Model Answer
                            </p>
                            <p className="mt-1 text-foreground">{res.modelAnswer}</p>
                          </div>

                          <div>
                            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Detailed Engineering Explanation
                            </p>
                            <p className="mt-1 text-foreground/90">{res.detailedExplanation}</p>
                          </div>

                          {res.feedback.matchedConcepts && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {res.feedback.matchedConcepts.map((c) => (
                                <Badge
                                  key={c}
                                  variant="outline"
                                  className="border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                                >
                                  ✓ {c}
                                </Badge>
                              ))}
                              {(res.feedback.suggestedConceptsToAdd || []).map((c) => (
                                <Badge key={c} variant="outline" className="border-amber-500/40 text-amber-400">
                                  + Consider: {c}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* Tab 2: Full System Design Architecture Assignments (All 16 Systems + Diagram Upload) */}
        <TabsContent value="assignments" className="space-y-4">
          <div className="grid gap-6 lg:grid-cols-[290px_minmax(0,1fr)]">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Select HLD System ({designExamples.length})</CardTitle>
              </CardHeader>
              <CardContent className="max-h-[680px] space-y-1.5 overflow-y-auto pr-1">
                {designExamples.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => setSelectedExampleId(ex.id)}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors',
                      selectedExampleId === ex.id
                        ? 'border-primary bg-primary/15 font-semibold text-primary'
                        : 'border-border bg-card text-foreground hover:bg-muted/40'
                    )}
                  >
                    <span className="truncate">{ex.title}</span>
                    {ex.submissionCount > 0 && <Badge variant="outline">{ex.submissionCount}</Badge>}
                  </button>
                ))}
              </CardContent>
            </Card>

            <div className="min-w-0">
              {activeDesignExample && (
                <HldDesignSubmissionPanel
                  exampleId={activeDesignExample.id}
                  systemTitle={activeDesignExample.title}
                />
              )}
            </div>
          </div>
        </TabsContent>

        {/* Tab 3: Persisted Attempt History */}
        <TabsContent value="history">
          {history.length === 0 ? (
            <EmptyState
              icon={<Award className="h-6 w-6" />}
              title="No HLD practice attempts yet"
              description="Submit an answer in Interactive Exercises to track your persisted assessment history."
            />
          ) : (
            <Card>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      <th className="px-4 py-3 font-semibold">Exercise</th>
                      <th className="px-4 py-3 font-semibold">Type</th>
                      <th className="px-4 py-3 font-semibold">Result</th>
                      <th className="px-4 py-3 font-semibold">Score</th>
                      <th className="px-4 py-3 font-semibold">Attempted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.attemptId} className="border-b border-border/60">
                        <td className="px-4 py-3 font-medium text-foreground">{h.exerciseTitle}</td>
                        <td className="px-4 py-3 text-muted-foreground">{h.exerciseType.replace(/_/g, ' ')}</td>
                        <td className="px-4 py-3">
                          {h.correct ? (
                            <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
                              Passed
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="border-amber-500/40 text-amber-400">
                              Needs Review
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 font-semibold">
                          {h.score}/{h.maxScore}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{formatDateShort(h.attemptedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
