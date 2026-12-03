import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Lightbulb,
  Sparkles,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { BookmarkButton } from '@/components/common/BookmarkButton';
import { PageHeader } from '@/components/common/PageHeader';
import { PageSkeleton } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { platformService } from '@/services/platformService';
import { useAppStore } from '@/store/appStore';
import { useToast } from '@/store/toastStore';
import { cn } from '@/utils/cn';

export default function LearningHubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: tracks, isLoading } = useQuery({
    queryKey: ['learning-tracks'],
    queryFn: platformService.getLearningTracks,
  });

  const completedLessonIds = useAppStore((s) => s.completedLessonIds);
  const toggleLessonComplete = useAppStore((s) => s.toggleLessonComplete);
  const { toast } = useToast();

  const [activeTrackId, setActiveTrackId] = useState<string>('');
  const [activeLessonId, setActiveLessonId] = useState<string>('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [practiceChoice, setPracticeChoice] = useState<Record<string, number>>({});
  const [practiceChecked, setPracticeChecked] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!tracks || tracks.length === 0) return;
    const paramTrack = searchParams.get('track');
    const paramLesson = searchParams.get('lesson');
    const foundTrack = tracks.find((t) => t.id === paramTrack) ?? tracks[0];
    setActiveTrackId(foundTrack.id);
    const foundLesson =
      foundTrack.lessons.find((l) => l.id === paramLesson) ?? foundTrack.lessons[0];
    setActiveLessonId(foundLesson.id);
  }, [tracks, searchParams]);

  const flatLessons = useMemo(
    () => (tracks ?? []).flatMap((t) => t.lessons.map((l) => ({ track: t, lesson: l }))),
    [tracks]
  );

  if (isLoading || !tracks || tracks.length === 0) return <PageSkeleton />;

  const activeTrack = tracks.find((t) => t.id === activeTrackId) ?? tracks[0];
  const activeLesson =
    activeTrack.lessons.find((l) => l.id === activeLessonId) ?? activeTrack.lessons[0];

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

  const selectLesson = (trackId: string, lessonId: string) => {
    setActiveTrackId(trackId);
    setActiveLessonId(lessonId);
    setSearchParams({ track: trackId, lesson: lessonId });
  };

  const handleCopy = (code: string, id: string) => {
    navigator.clipboard?.writeText(code);
    setCopiedCode(id);
    window.setTimeout(() => setCopiedCode(null), 1500);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning Hub"
        description="Documentation-grade engineering guides with production code patterns, key takeaways, and practice checks across 8 core tracks."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Learning Hub' }]}
        badge={<Badge variant="accent">{overallProgress}% Hub Completed</Badge>}
      />

      {/* Horizontal Track Selector Strip */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tracks.map((track) => {
          const active = track.id === activeTrack.id;
          return (
            <button
              key={track.id}
              type="button"
              onClick={() => selectLesson(track.id, track.lessons[0].id)}
              className={cn(
                'shrink-0 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all',
                active
                  ? 'border-primary bg-primary/15 text-foreground shadow-sm'
                  : 'border-border bg-card text-muted-foreground hover:border-primary/35 hover:text-foreground'
              )}
            >
              {track.title}
            </button>
          );
        })}
      </div>

      {/* 3-Pane Documentation Layout */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left Navigation Pane */}
        <Card className="h-fit xl:col-span-3">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <Badge variant="outline">{activeTrack.level}</Badge>
              <span className="text-[11px] text-muted-foreground">
                ~{activeTrack.estimatedHours}h track
              </span>
            </div>
            <CardTitle className="pt-1 text-sm">{activeTrack.title}</CardTitle>
            <p className="text-xs text-muted-foreground">{activeTrack.subtitle}</p>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {activeTrack.lessons.map((lesson) => {
              const selected = lesson.id === activeLesson.id;
              const done = completedLessonIds.includes(lesson.id);
              return (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => selectLesson(activeTrack.id, lesson.id)}
                  className={cn(
                    'flex w-full items-start justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-all',
                    selected
                      ? 'border-primary bg-primary/12 text-foreground'
                      : 'border-transparent text-muted-foreground hover:border-border hover:bg-[#0F172A]/60 hover:text-foreground'
                  )}
                >
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {lesson.moduleGroup}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold leading-snug">{lesson.title}</p>
                  </div>
                  {done && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />}
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* Center Documentation Content */}
        <Card className="xl:col-span-6">
          <CardHeader className="space-y-3 border-b border-border">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge variant="secondary">{activeLesson.moduleGroup}</Badge>
                <DifficultyBadge difficulty={activeLesson.difficulty} />
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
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

            <CardTitle className="text-xl leading-snug">{activeLesson.title}</CardTitle>
            <p className="text-sm text-muted-foreground leading-relaxed">{activeLesson.summary}</p>
          </CardHeader>

          <CardContent className="space-y-6 pt-5">
            {activeLesson.sections.map((sec, idx) => (
              <section key={idx} className="space-y-3">
                <h3 className="flex items-center gap-2 text-base font-semibold text-foreground">
                  <BookOpen className="h-4 w-4 text-[#A78BFA]" />
                  {sec.heading}
                </h3>
                <p className="text-sm leading-7 text-muted-foreground">{sec.content}</p>

                {sec.code && (
                  <div className="overflow-hidden rounded-xl border border-border bg-[#0A0F1E]">
                    <div className="flex items-center justify-between border-b border-border/80 bg-[#10172A] px-3.5 py-2">
                      <span className="font-mono text-xs text-muted-foreground">
                        {sec.code.filename}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(sec.code!.snippet, `${idx}`)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        {copiedCode === `${idx}` ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" /> Copy
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-[#E2E8F0]">
                      <code>{sec.code.snippet}</code>
                    </pre>
                  </div>
                )}

                {sec.callout && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-[#22D3EE]/30 bg-[#22D3EE]/8 p-3.5 text-xs leading-relaxed text-[#A5F3FC]">
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#22D3EE]" />
                    <span>{sec.callout}</span>
                  </div>
                )}
              </section>
            ))}

            {/* Related Practice Questions */}
            <div className="space-y-3 border-t border-border pt-5">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-[#22D3EE]">
                Quick Knowledge Check
              </h3>
              {activeLesson.relatedPractice.map((q) => {
                const selected = practiceChoice[q.id];
                const checked = Boolean(practiceChecked[q.id]);
                const correct = selected === q.correctIndex;
                return (
                  <div
                    key={q.id}
                    className="rounded-xl border border-border bg-[#0F172A]/70 p-4 space-y-3"
                  >
                    <p className="text-sm font-medium text-foreground">{q.prompt}</p>
                    <div className="space-y-2">
                      {q.options.map((opt, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() =>
                            setPracticeChoice((prev) => ({ ...prev, [q.id]: idx }))
                          }
                          className={cn(
                            'block w-full rounded-lg border px-3 py-2 text-left text-xs transition-colors',
                            checked && idx === q.correctIndex
                              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 font-medium'
                              : checked && selected === idx
                                ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                                : selected === idx
                                  ? 'border-primary bg-primary/15 text-foreground'
                                  : 'border-border bg-card/50 text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <Button
                        size="sm"
                        variant="outline"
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
                            'text-xs font-semibold',
                            correct ? 'text-emerald-400' : 'text-rose-400'
                          )}
                        >
                          {correct ? 'Spot on!' : 'Check explanation'}
                        </span>
                      )}
                    </div>
                    {checked && (
                      <p className="rounded-lg bg-card p-3 text-xs text-muted-foreground">
                        {q.explanation}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Completion & Prev/Next Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
              <Button
                variant={isCompleted ? 'outline' : 'gradient'}
                onClick={() => {
                  toggleLessonComplete(activeLesson.id, activeLesson.title, activeTrack.title);
                  toast({
                    tone: isCompleted ? 'default' : 'success',
                    title: isCompleted ? 'Unmarked lesson' : 'Lesson marked complete',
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
                  size="sm"
                  disabled={!prevEntry}
                  onClick={() =>
                    prevEntry && selectLesson(prevEntry.track.id, prevEntry.lesson.id)
                  }
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous Lesson
                </Button>
                <Button
                  variant="default"
                  size="sm"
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

        {/* Right Sticky Key Takeaways Panel */}
        <div className="space-y-4 xl:col-span-3">
          <Card className="sticky top-20">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Lightbulb className="h-4 w-4 text-amber-400" />
                Key Takeaways
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <ul className="space-y-2.5 text-xs leading-relaxed text-muted-foreground">
                {activeLesson.keyTakeaways.map((point, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#22D3EE]" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>

              <div className="space-y-2 border-t border-border pt-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Hub Progress</span>
                  <span className="font-mono font-semibold text-foreground">
                    {overallProgress}%
                  </span>
                </div>
                <Progress value={overallProgress} className="h-1.5" />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
