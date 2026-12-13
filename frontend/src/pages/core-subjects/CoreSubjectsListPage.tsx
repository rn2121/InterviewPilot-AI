import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  Boxes,
  CheckCircle2,
  Coffee,
  Cpu,
  Database,
  Leaf,
  Network,
  Search,
  Sparkles,
  TableProperties,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { LearnRevisionTestBar } from '@/components/common/LearnRevisionTestBar';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { platformService } from '@/services/platformService';
import { workspaceService, type TopicLearningProgressView } from '@/services/workspaceService';
import { useAppStore } from '@/store/appStore';
import { cn } from '@/utils/cn';

const SUBJECT_ICONS = {
  Database,
  Cpu,
  Network,
  Boxes,
  Coffee,
  TableProperties,
  Leaf,
};

const SUBJECT_THEMES: Record<
  string,
  { iconWrap: string; accentBar: string; difficulty: string }
> = {
  dbms: {
    iconWrap: 'bg-[#F3E8FF] text-[#6D28D9] dark:bg-violet-500/15 dark:text-[#A78BFA]',
    accentBar: 'from-[#6D28D9] to-[#8B5CF6]',
    difficulty: 'Core Essential',
  },
  os: {
    iconWrap: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300',
    accentBar: 'from-sky-500 to-blue-600',
    difficulty: 'Systems Core',
  },
  cn: {
    iconWrap: 'bg-cyan-50 text-cyan-600 dark:bg-cyan-500/15 dark:text-[#22D3EE]',
    accentBar: 'from-cyan-500 to-teal-500',
    difficulty: 'Systems Core',
  },
  oops: {
    iconWrap: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300',
    accentBar: 'from-indigo-500 to-violet-500',
    difficulty: 'Beginner Friendly',
  },
  java: {
    iconWrap: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-[#FBBF24]',
    accentBar: 'from-amber-500 to-orange-500',
    difficulty: 'Interview Favorite',
  },
  sql: {
    iconWrap: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-[#34D399]',
    accentBar: 'from-emerald-500 to-teal-500',
    difficulty: 'High Frequency',
  },
  springboot: {
    iconWrap: 'bg-teal-50 text-teal-600 dark:bg-teal-500/15 dark:text-teal-300',
    accentBar: 'from-teal-500 to-emerald-500',
    difficulty: 'Backend Track',
  },
};

export default function CoreSubjectsListPage() {
  const [search, setSearch] = useState('');
  const queryClient = useQueryClient();
  const hasLiveBackend = isBackendApiEnabled() && Boolean(tokenStorage.get());
  const completedCoreTopicIds = useAppStore((s) => s.completedCoreTopicIds);
  const { data: subjects, isLoading, isError, refetch } = useQuery({
    queryKey: ['core-subjects'],
    queryFn: platformService.getCoreSubjects,
  });
  const { data: moduleDetail } = useQuery({
    queryKey: ['workspace-module-progress', 'CORE_SUBJECTS'],
    queryFn: () => workspaceService.getModuleProgress('CORE_SUBJECTS'),
    enabled: hasLiveBackend,
    staleTime: 30_000,
  });

  if (isLoading) return <PageSkeleton />;
  if (isError || !subjects) {
    return (
      <ErrorState
        title="Unable to load Core CS Subjects"
        description="We could not retrieve the subject directory right now. Please try again."
        onRetry={() => void refetch()}
      />
    );
  }

  const topicProgressMap: Record<string, TopicLearningProgressView> = {};
  for (const tp of moduleDetail?.topicProgress ?? []) {
    topicProgressMap[tp.topicKey] = tp;
  }
  const coreMetrics = moduleDetail?.coreSubjects;

  const filtered = subjects.filter(
    (s) =>
      !search.trim() ||
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.shortName.toLowerCase().includes(search.toLowerCase()) ||
      s.tagline.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="animate-page-enter space-y-6 pb-8">
      <PageHeader
        tone="blue"
        title="Core Computer Science Subjects"
        description="Build rock-solid fundamentals across DBMS, Operating Systems, Computer Networks, OOPs, Java, SQL, and Spring Boot with theory notes, revision cards, MCQs, and timed exams."
        motivation="You're building a strong engineering foundation — one core concept at a time."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Core Subjects' }]}
        badge={
          <Badge variant="default">
            <Sparkles className="h-3 w-3" />
            {subjects.length} Structured Tracks
          </Badge>
        }
        actions={
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search subjects..."
              className="pl-9"
            />
          </div>
        }
      />

      {/* Core Subjects Module Progress Summary */}
      {coreMetrics && (
        <div
          className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4"
          data-testid="core-subjects-progress-banner"
        >
          <Card className="studio-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Core Tracks</p>
            <p className="mt-1.5 text-2xl font-extrabold text-foreground">
              {coreMetrics.totalSubjects}
              <span className="ml-1 text-xs font-medium text-muted-foreground">subjects</span>
            </p>
          </Card>
          <Card className="studio-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Topics Completed</p>
            <p className="mt-1.5 text-2xl font-extrabold text-emerald-600 dark:text-[#34D399]">
              {coreMetrics.completedTopics}
              <span className="ml-1 text-xs font-medium text-muted-foreground">
                / {coreMetrics.totalTopics}
              </span>
            </p>
          </Card>
          <Card className="studio-card p-4">
            <p className="text-xs font-medium text-muted-foreground">Remaining Topics</p>
            <p className="mt-1.5 text-2xl font-extrabold text-foreground">
              {coreMetrics.remainingTopics}
            </p>
          </Card>
          <Card className="studio-card p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-muted-foreground">Overall Mastery</span>
              <span className="font-bold text-primary">{coreMetrics.progressPercent}%</span>
            </div>
            <Progress value={coreMetrics.progressPercent} className="mt-3 h-2" />
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              {coreMetrics.progressPercent > 0 ? 'Great momentum — keep going!' : 'Pick any subject below to begin'}
            </p>
          </Card>
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching subjects"
          description="Try a different keyword such as DBMS, Operating Systems, Java, SQL, or Spring Boot."
          action={
            <Button variant="outline" size="sm" onClick={() => setSearch('')}>
              Clear Search
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((subject) => {
            const Icon =
              SUBJECT_ICONS[subject.icon as keyof typeof SUBJECT_ICONS] ?? Database;
            const themeKey = subject.id.toLowerCase().replace(/[^a-z]/g, '');
            const theme = SUBJECT_THEMES[themeKey] ?? {
              iconWrap: 'bg-[#F3E8FF] text-[#6D28D9] dark:bg-violet-500/15 dark:text-[#A78BFA]',
              accentBar: 'from-[#6D28D9] to-[#8B5CF6]',
              difficulty: 'Core CS',
            };
            const completedCount = subject.topics.filter((t) =>
              completedCoreTopicIds.includes(t.id)
            ).length;
            const progress = Math.round(
              (completedCount / Math.max(1, subject.topics.length)) * 100
            );
            const totalMcqs = subject.topics.reduce((acc, t) => acc + t.mcqs.length, 0);

            return (
              <Card
                key={subject.id}
                className="studio-card group relative flex flex-col justify-between overflow-hidden hover:border-primary/45"
              >
                {/* Subtle Top Accent Ribbon */}
                <div
                  aria-hidden="true"
                  className={cn('h-1 w-full bg-gradient-to-r', theme.accentBar)}
                />

                <CardHeader className="space-y-3.5 pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={cn(
                        'studio-icon flex h-12 w-12 items-center justify-center rounded-2xl',
                        theme.iconWrap
                      )}
                    >
                      <Icon className="h-6 w-6" />
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <Badge variant="outline" className="text-[10px]">
                        {theme.difficulty}
                      </Badge>
                      <Badge variant="subtle" className="font-mono text-[10px]">
                        {subject.shortName}
                      </Badge>
                    </div>
                  </div>
                  <div>
                    <CardTitle className="text-base font-bold group-hover:text-primary transition-colors">
                      {subject.name}
                    </CardTitle>
                    <CardDescription className="mt-1.5 line-clamp-2 text-xs leading-relaxed">
                      {subject.tagline}
                    </CardDescription>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="secondary">{subject.topics.length} Topics</Badge>
                    <Badge variant="outline">{totalMcqs} MCQs</Badge>
                    <Badge variant="outline">{subject.mockTests.length} Mock Tests</Badge>
                  </div>

                  <div className="space-y-1.5 rounded-xl border border-border/70 bg-muted/35 p-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 font-medium text-muted-foreground">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-[#34D399]" />
                        {completedCount} of {subject.topics.length} topics done
                      </span>
                      <span className="font-mono font-bold text-foreground">{progress}%</span>
                    </div>
                    <Progress value={progress} className="h-1.5" />
                  </div>

                  <Button asChild variant="gradient" size="sm" className="w-full justify-between">
                    <Link to={`/core-subjects/${subject.id}`}>
                      <span className="inline-flex items-center gap-1.5">
                        <BookOpen className="h-3.5 w-3.5" />
                        {completedCount > 0 ? 'Continue Learning' : 'Start Learning'}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  </Button>

                  <LearnRevisionTestBar
                    moduleKey="CORE_SUBJECTS"
                    topicKey={subject.id}
                    topicTitle={subject.name}
                    learnHref={`/core-subjects/${subject.id}`}
                    revisionHref={`/core-subjects/${subject.id}?tab=revision`}
                    practiceHref={`/core-subjects/${subject.id}?tab=mcq`}
                    testHref={`/core-subjects/${subject.id}?tab=tests`}
                    revisionNotes={subject.topics.slice(0, 4).map((t) => t.title)}
                    progress={topicProgressMap[subject.id] ?? null}
                    learnedCountHint={{ done: completedCount, total: subject.topics.length }}
                    onProgressUpdated={() =>
                      void queryClient.invalidateQueries({
                        queryKey: ['workspace-module-progress', 'CORE_SUBJECTS'],
                      })
                    }
                    compact
                  />
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
