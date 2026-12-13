import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  HelpCircle,
  Layers,
  Lightbulb,
  Lock,
  Search,
  Sparkles,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookmarkButton } from '@/components/common/BookmarkButton';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { platformService } from '@/services/platformService';
import { useAppStore } from '@/store/appStore';
import { useToast } from '@/store/toastStore';
import { cn } from '@/utils/cn';

export default function LearningHubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: tracks, isLoading, isError, refetch } = useQuery({
    queryKey: ['learning-tracks'],
    queryFn: platformService.getLearningTracks,
  });

  const completedLessonIds = useAppStore((s) => s.completedLessonIds);
  const toggleLessonComplete = useAppStore((s) => s.toggleLessonComplete);
  const { toast } = useToast();

  const [activeTrackId, setActiveTrackId] = useState<string>('');
  const [activeLessonId, setActiveLessonId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [practiceChoice, setPracticeChoice] = useState<Record<string, number>>({});
  const [practiceChecked, setPracticeChecked] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!tracks || tracks.length === 0) return;
    const paramTrack = searchParams.get('track');
    const paramLesson = searchParams.get('lesson');
    const foundTrack = tracks.find((t) => t.id === paramTrack) ?? tracks[0];
    if (!foundTrack) return;
    setActiveTrackId(foundTrack.id);
    const lessons = foundTrack.lessons ?? [];
    const foundLesson = lessons.find((l) => l.id === paramLesson) ?? lessons[0];
    if (foundLesson) {
      setActiveLessonId(foundLesson.id);
    }
  }, [tracks, searchParams]);

  const flatLessons = useMemo(
    () => (tracks ?? []).flatMap((t) => (t.lessons ?? []).map((l) => ({ track: t, lesson: l }))),
    [tracks]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return flatLessons.filter(
      ({ track, lesson }) =>
        lesson.title.toLowerCase().includes(q) ||
        lesson.summary.toLowerCase().includes(q) ||
        track.title.toLowerCase().includes(q) ||
        track.category.toLowerCase().includes(q)
    );
  }, [flatLessons, searchQuery]);

  if (isLoading) return <PageSkeleton />;
  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          tone="emerald"
          title="Learning Hub"
          description="Structured, beginner-friendly engineering lessons with real-world analogies, diagrams, code examples, interview Q&A, and knowledge checks."
          breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Learning Hub' }]}
        />
        <ErrorState
          title="Unable to load Learning Hub"
          description="We could not fetch your learning tracks right now. Please try again."
          onRetry={() => void refetch()}
        />
      </div>
    );
  }
  if (!tracks || tracks.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          tone="emerald"
          title="Learning Hub"
          description="Structured, beginner-friendly engineering lessons with real-world analogies, diagrams, code examples, interview Q&A, and knowledge checks."
          breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Learning Hub' }]}
        />
        <EmptyState
          title="No learning tracks available"
          description="Structured engineering guides will appear here once published."
          action={
            <Button size="default" variant="outline" onClick={() => void refetch()}>
              Refresh
            </Button>
          }
        />
      </div>
    );
  }

  const activeTrack = tracks.find((t) => t.id === activeTrackId) ?? tracks[0];
  const activeLessons = activeTrack?.lessons ?? [];
  const activeLesson =
    activeLessons.find((l) => l.id === activeLessonId) ?? activeLessons[0] ?? flatLessons[0]?.lesson;

  if (!activeTrack || !activeLesson) {
    return (
      <EmptyState
        title="No lessons published in this track yet"
        description="Select another learning track or refresh to view available lessons."
        action={
          <Button size="default" variant="outline" onClick={() => void refetch()}>
            Refresh
          </Button>
        }
      />
    );
  }

  const currentFlatIdx = flatLessons.findIndex((item) => item.lesson.id === activeLesson.id);
  const prevEntry = currentFlatIdx > 0 ? flatLessons[currentFlatIdx - 1] : null;
  const nextEntry =
    currentFlatIdx >= 0 && currentFlatIdx < flatLessons.length - 1
      ? flatLessons[currentFlatIdx + 1]
      : null;

  const isCompleted = completedLessonIds.includes(activeLesson.id);
  const totalLessonsCount = flatLessons.length;
  const overallProgress = Math.round(
    (completedLessonIds.filter((id) => flatLessons.some((f) => f.lesson.id === id)).length /
      Math.max(1, totalLessonsCount)) *
      100
  );

  const isLockedLesson =
    activeLesson.accessStatus === 'PAID_LOCKED' ||
    (activeLesson.isFree === false && activeLesson.sections.length <= 1 && activeLesson.accessStatus !== 'PURCHASED_UNLOCKED');

  const selectLesson = (trackId: string, lessonId: string) => {
    setActiveTrackId(trackId);
    setActiveLessonId(lessonId);
    setSearchQuery('');
    setSearchParams({ track: trackId, lesson: lessonId });
  };

  const handleCopy = (code: string, id: string) => {
    navigator.clipboard?.writeText(code);
    setCopiedCode(id);
    window.setTimeout(() => setCopiedCode(null), 1500);
  };

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        tone="emerald"
        title="Learning Hub"
        description={`Complete, beginner-friendly engineering guides across ${tracks.length} tracks — with real-world examples, architecture diagrams, code snippets, interview Q&A, and interactive knowledge checks.`}
        motivation="Understand the 'why' before the syntax. Every concept mastered cleanly stays with you for life."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Learning Hub' }]}
        badge={
          <Badge variant="outline" className="border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 font-semibold">
            {tracks.length} Tracks · {overallProgress}% Completed
          </Badge>
        }
      />

      {/* Search Bar & Horizontal Track Selector */}
      <div className="space-y-3">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search any concept (e.g., API Gateway, HashMap, B-Tree, Deadlock)..."
            className="h-11 rounded-xl pl-10 bg-card/95"
          />
          {searchResults.length > 0 && (
            <div className="absolute left-0 right-0 top-12 z-20 max-h-64 overflow-y-auto rounded-xl border border-border bg-card p-1.5 shadow-lg">
              {searchResults.map(({ track, lesson }) => (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => selectLesson(track.id, lesson.id)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs hover:bg-primary/10"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">{lesson.title}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{track.title}</p>
                  </div>
                  <DifficultyBadge difficulty={lesson.difficulty} />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {tracks.map((track) => {
            const active = track.id === activeTrack.id;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => {
                  const firstLesson = track.lessons?.[0];
                  if (firstLesson) selectLesson(track.id, firstLesson.id);
                }}
                className={cn(
                  'shrink-0 rounded-xl border-2 px-4 py-2.5 text-xs font-semibold transition-all duration-150 hover:-translate-y-0.5',
                  active
                    ? 'border-emerald-600 bg-gradient-to-r from-emerald-600 to-teal-500 text-white shadow-sm'
                    : 'border-border bg-card text-muted-foreground hover:border-emerald-500/45 hover:text-foreground'
                )}
              >
                {track.title}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3-Pane Structured Documentation Layout */}
      <div className="animate-page-enter grid gap-6 xl:grid-cols-12">
        {/* Left Navigation Pane */}
        <Card className="h-fit border-border/90 xl:col-span-3">
          <CardHeader className="border-b border-border/70 bg-muted/30 pb-3">
            <div className="flex items-center justify-between">
              <Badge variant="outline">{activeTrack.level}</Badge>
              <span className="text-[11px] font-medium text-muted-foreground">
                ~{activeTrack.estimatedHours}h track
              </span>
            </div>
            <CardTitle className="pt-1.5 text-sm">{activeTrack.title}</CardTitle>
            <p className="text-xs leading-relaxed text-muted-foreground">{activeTrack.subtitle}</p>
          </CardHeader>
          <CardContent className="space-y-1.5 pt-3">
            {activeTrack.lessons.map((lesson) => {
              const selected = lesson.id === activeLesson.id;
              const done = completedLessonIds.includes(lesson.id);
              return (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => selectLesson(activeTrack.id, lesson.id)}
                  className={cn(
                    'flex w-full items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-all',
                    selected
                      ? 'border-emerald-500/50 bg-emerald-500/12 text-foreground shadow-xs'
                      : 'border-transparent text-muted-foreground hover:border-border hover:bg-muted/50 hover:text-foreground'
                  )}
                >
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      {lesson.moduleGroup}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold leading-snug">{lesson.title}</p>
                  </div>
                  {done && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />}
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* Center 15-Section Learning Content */}
        <Card className="border-border/90 xl:col-span-6">
          <CardHeader className="space-y-3 border-b border-border bg-gradient-to-br from-emerald-500/[0.06] via-card to-indigo-500/[0.05]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{activeLesson.moduleGroup}</Badge>
                <DifficultyBadge difficulty={activeLesson.difficulty} />
                <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" />
                  {activeLesson.readMinutes} min read
                </span>
              </div>
              <BookmarkButton
                item={{
                  id: `lesson-${activeLesson.id}`,
                  title: activeLesson.title,
                  module: 'Learning Hub',
                  subtitle: `${activeTrack.title} · ${activeLesson.moduleGroup}`,
                  href: `/learning-hub?track=${activeTrack.id}&lesson=${activeLesson.id}`,
                }}
              />
            </div>

            <CardTitle className="text-2xl leading-snug">{activeLesson.title}</CardTitle>
            <p className="text-sm text-muted-foreground leading-relaxed">{activeLesson.summary}</p>
          </CardHeader>

          <CardContent className="space-y-6 pt-6">
            {isLockedLesson ? (
              <div className="rounded-2xl border border-amber-500/35 bg-amber-500/[0.08] p-6 text-center space-y-3">
                <Lock className="mx-auto h-8 w-8 text-amber-600 dark:text-amber-300" />
                <h3 className="text-base font-bold text-foreground">
                  Premium Engineering Deep-Dive
                </h3>
                <p className="mx-auto max-w-md text-xs leading-relaxed text-muted-foreground">
                  This advanced track lesson is part of InterviewPilot Pro. Unlock Pro or individual tracks from Pricing &amp; Plans to read the complete 15-section walkthrough.
                </p>
                <Button asChild size="default" variant="amber">
                  <Link to="/pricing">View Plans &amp; Unlock</Link>
                </Button>
              </div>
            ) : (
              <>
                {activeLesson.sections.map((sec, idx) => {
                  const isMistakeSection = sec.heading.toLowerCase().includes('mistake');
                  const isDisadvantage = sec.heading.toLowerCase().includes('disadvantage');
                  const isAdvantage = sec.heading.toLowerCase().includes('advantage') && !isDisadvantage;
                  return (
                    <section key={idx} className="space-y-3">
                      <h3 className="flex items-center gap-2 text-base font-bold text-foreground">
                        {isMistakeSection ? (
                          <AlertTriangle className="h-4 w-4 text-amber-500" />
                        ) : sec.qa ? (
                          <HelpCircle className="h-4 w-4 text-indigo-500" />
                        ) : sec.diagram ? (
                          <Layers className="h-4 w-4 text-sky-500" />
                        ) : (
                          <BookOpen className="h-4 w-4 text-primary" />
                        )}
                        {sec.heading}
                      </h3>

                      {sec.content && (
                        <p className="whitespace-pre-line text-sm leading-7 text-foreground/85">
                          {sec.content}
                        </p>
                      )}

                      {/* Structured Architecture / Concept Diagram */}
                      {sec.diagram && (
                        <div className="overflow-hidden rounded-xl border border-sky-500/30 bg-sky-500/[0.06]">
                          <div className="border-b border-sky-500/20 bg-sky-500/10 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                            Architecture / Flow Diagram
                          </div>
                          <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-foreground">
                            {sec.diagram}
                          </pre>
                        </div>
                      )}

                      {/* Styled Bullet List (Advantages / Trade-offs / Common Mistakes) */}
                      {sec.bullets && sec.bullets.length > 0 && (
                        <ul
                          className={cn(
                            'space-y-2 rounded-xl border p-4 text-xs leading-relaxed',
                            isAdvantage
                              ? 'border-emerald-500/30 bg-emerald-500/[0.07] text-foreground'
                              : isMistakeSection || isDisadvantage
                                ? 'border-amber-500/30 bg-amber-500/[0.07] text-foreground'
                                : 'border-border bg-muted/35 text-foreground'
                          )}
                        >
                          {sec.bullets.map((b, bi) => (
                            <li key={bi} className="flex items-start gap-2">
                              <span
                                className={cn(
                                  'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full',
                                  isAdvantage
                                    ? 'bg-emerald-500'
                                    : isMistakeSection || isDisadvantage
                                      ? 'bg-amber-500'
                                      : 'bg-primary'
                                )}
                              />
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {/* Practical Code Example */}
                      {sec.code && (
                        <div className="keep-dark-surface overflow-hidden rounded-xl border border-slate-700 bg-[#0B1224]">
                          <div className="flex items-center justify-between border-b border-slate-800 bg-[#121C36] px-3.5 py-2">
                            <span className="font-mono text-xs text-slate-300">
                              {sec.code.filename}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy(sec.code!.snippet, `${idx}`)}
                              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                            >
                              {copiedCode === `${idx}` ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" /> Copy Code
                                </>
                              )}
                            </button>
                          </div>
                          <pre className="keep-dark-surface overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-100">
                            <code>{sec.code.snippet}</code>
                          </pre>
                        </div>
                      )}

                      {/* Interview Q&A Cards */}
                      {sec.qa && sec.qa.length > 0 && (
                        <div className="space-y-3">
                          {sec.qa.map((item, qi) => (
                            <div
                              key={qi}
                              className="rounded-xl border border-indigo-500/25 bg-indigo-500/[0.06] p-4 space-y-1.5 text-xs"
                            >
                              <p className="font-bold text-indigo-800 dark:text-indigo-200">
                                Q{qi + 1}: {item.question}
                              </p>
                              <p className="leading-relaxed text-foreground/90">
                                <strong className="text-emerald-700 dark:text-emerald-300">Answer: </strong>
                                {item.answer}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {sec.callout && (
                        <div className="flex items-start gap-2.5 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5 text-xs leading-relaxed text-foreground">
                          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                          <span>{sec.callout}</span>
                        </div>
                      )}
                    </section>
                  );
                })}

                {/* Interactive Knowledge Check Quiz */}
                {activeLesson.relatedPractice.length > 0 && (
                  <div className="space-y-3 border-t border-border pt-6">
                    <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                      <Sparkles className="h-4 w-4" />
                      Knowledge Check
                    </h3>
                    {activeLesson.relatedPractice.map((q) => {
                      const selected = practiceChoice[q.id];
                      const checked = Boolean(practiceChecked[q.id]);
                      const correct = selected === q.correctIndex;
                      return (
                        <div
                          key={q.id}
                          className="rounded-xl border border-border bg-muted/35 p-4 space-y-3"
                        >
                          <p className="text-sm font-semibold text-foreground">{q.prompt}</p>
                          <div className="space-y-2">
                            {q.options.map((opt, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() =>
                                  setPracticeChoice((prev) => ({ ...prev, [q.id]: idx }))
                                }
                                className={cn(
                                  'block w-full rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium transition-colors',
                                  checked && idx === q.correctIndex
                                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 font-semibold'
                                    : checked && selected === idx
                                      ? 'border-rose-500 bg-rose-500/15 text-rose-800 dark:text-rose-200'
                                      : selected === idx
                                        ? 'border-primary bg-primary/15 text-foreground'
                                        : 'border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground'
                                )}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <Button
                              size="sm"
                              variant="indigo"
                              disabled={selected === undefined}
                              onClick={() =>
                                setPracticeChecked((prev) => ({ ...prev, [q.id]: true }))
                              }
                            >
                              Verify Answer
                            </Button>
                            {checked && (
                              <span
                                className={cn(
                                  'text-xs font-bold',
                                  correct
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-amber-700 dark:text-amber-300'
                                )}
                              >
                                {correct ? 'Spot on!' : 'Good try — check the explanation below'}
                              </span>
                            )}
                          </div>
                          {checked && (
                            <p className="rounded-lg border border-border bg-card p-3 text-xs leading-relaxed text-foreground/90">
                              {q.explanation}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* Completion & Prev/Next Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
              <Button
                size="default"
                variant={isCompleted ? 'outline' : 'emerald'}
                onClick={() => {
                  toggleLessonComplete(activeLesson.id, activeLesson.title, activeTrack.title);
                  toast({
                    tone: isCompleted ? 'default' : 'success',
                    title: isCompleted ? 'Unmarked lesson' : 'Lesson marked complete!',
                    description: activeLesson.title,
                  });
                }}
              >
                <CheckCircle2 className="h-4 w-4" />
                {isCompleted ? 'Completed' : 'Mark as Completed'}
              </Button>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="default"
                  disabled={!prevEntry}
                  onClick={() =>
                    prevEntry && selectLesson(prevEntry.track.id, prevEntry.lesson.id)
                  }
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </Button>
                <Button
                  variant="indigo"
                  size="default"
                  disabled={!nextEntry}
                  onClick={() =>
                    nextEntry && selectLesson(nextEntry.track.id, nextEntry.lesson.id)
                  }
                >
                  Next Lesson
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Right Sticky Quick Revision Summary Card */}
        <div className="space-y-4 xl:col-span-3">
          <Card className="sticky top-20 border-border/90">
            <CardHeader className="border-b border-border/70 bg-amber-500/[0.06] pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Lightbulb className="h-4 w-4 text-amber-500" />
                Quick Revision Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <ul className="space-y-2.5 text-xs leading-relaxed text-foreground/85">
                {activeLesson.keyTakeaways.map((point, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>

              <div className="space-y-2 border-t border-border pt-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Hub Progress</span>
                  <span className="font-mono font-bold text-foreground">
                    {overallProgress}%
                  </span>
                </div>
                <Progress value={overallProgress} className="h-2" />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
