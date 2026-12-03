import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock, Lock, Search } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { BookmarkButton } from '@/components/common/BookmarkButton';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { useContentAccess } from '@/hooks/useContentAccess';
import { platformService } from '@/services/platformService';
import { useAppStore } from '@/store/appStore';
import type { AptitudeCategoryId, Difficulty } from '@/types';

export default function AptitudeTopicsPage() {
  const { categoryId = 'quantitative' } = useParams<{ categoryId: AptitudeCategoryId }>();
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState<'All' | Difficulty>('All');

  const testAttempts = useAppStore((s) => s.testAttempts);
  const { canAccessTest } = useContentAccess();

  const { data, isLoading } = useQuery({
    queryKey: ['aptitude-category', categoryId],
    queryFn: () => platformService.getAptitudeCategoryBundle(categoryId as AptitudeCategoryId),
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

  if (isLoading) return <PageSkeleton />;
  if (!data?.category) {
    return (
      <ErrorState
        title="Category not found"
        description="The requested aptitude category does not exist."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${data.category.name} — Topics (${data.topics.length})`}
        description="Select a topic to view its 20 progressive tests. Tests 1 and 2 of every topic are FREE; Tests 3–20 are individually unlockable."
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
            const freeCount = topicTests.filter((t) => t.isFree).length;
            const paidCount = topicTests.length - freeCount;
            const unlockedPaid = topicTests.filter((t) => !t.isFree && canAccessTest(t)).length;
            const completedCount = topicTests.filter((t) => completedTestIds.has(t.id)).length;
            const progressPct = Math.round((completedCount / Math.max(1, topicTests.length)) * 100);

            return (
              <Card key={topic.id} className="flex flex-col justify-between hover:border-primary/40">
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
                        {completedCount}/{topicTests.length} completed
                      </span>
                    </div>
                    <Progress value={progressPct} className="h-1.5" />
                  </div>

                  <Button asChild variant="default" size="sm" className="w-full">
                    <Link to={`/aptitude/${data.category!.id}/topics/${topic.id}/tests`}>
                      Open {topicTests.length} Topic Tests
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
