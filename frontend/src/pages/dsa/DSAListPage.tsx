import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Circle,
  Code2,
  ExternalLink,
  Layers,
  Search,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { BookmarkButton } from '@/components/common/BookmarkButton';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, PageSkeleton } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { platformService } from '@/services/platformService';
import { workspaceService } from '@/services/workspaceService';
import { useAppStore } from '@/store/appStore';
import type { Difficulty } from '@/types';
import { cn } from '@/utils/cn';

export default function DSAListPage() {
  const hasLiveBackend = isBackendApiEnabled() && Boolean(tokenStorage.get());
  const dsaSubmissions = useAppStore((s) => s.dsaSubmissions);

  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [topicSearch, setTopicSearch] = useState('');
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState<'All' | Difficulty>('All');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SOLVED' | 'UNSOLVED'>('ALL');
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [page, setPage] = useState(0);

  const { data: topics = [], isLoading: topicsLoading } = useQuery({
    queryKey: ['dsa-topics'],
    queryFn: platformService.getDSATopics,
    enabled: hasLiveBackend,
  });

  const { data: dsaModuleProgress } = useQuery({
    queryKey: ['workspace-module-progress', 'DSA'],
    queryFn: () => workspaceService.getModuleProgress('DSA'),
    enabled: hasLiveBackend,
    staleTime: 30_000,
  });

  const { data: pagedProblems, isLoading: problemsLoading } = useQuery({
    queryKey: [
      'dsa-problems-paged',
      selectedTopic,
      difficulty,
      statusFilter,
      bookmarkedOnly,
      search,
      page,
    ],
    queryFn: () =>
      platformService.getDSAProblemsPaged({
        topic: selectedTopic ?? 'All',
        difficulty,
        status: statusFilter,
        bookmarked: bookmarkedOnly,
        search,
        page,
        size: 20,
      }),
    enabled: hasLiveBackend,
  });

  const { data: fallbackProblems = [] } = useQuery({
    queryKey: ['dsa-problems-fallback'],
    queryFn: platformService.getDSAProblems,
    enabled: !hasLiveBackend,
  });

  const filteredTopics = useMemo(() => {
    const q = topicSearch.trim().toLowerCase();
    return topics.filter((t) => !q || t.name.toLowerCase().includes(q));
  }, [topics, topicSearch]);

  const totalProblems = hasLiveBackend
    ? (pagedProblems?.totalElements ?? topics.reduce((s, t) => s + t.problemCount, 0))
    : fallbackProblems.length;
  const totalSolved = useMemo(() => {
    const localSolved = new Set(
      dsaSubmissions.filter((s) => s.status === 'Accepted').map((s) => s.problemId)
    ).size;
    if (hasLiveBackend && typeof dsaModuleProgress?.dsa?.problemsSolved === 'number') {
      return Math.max(dsaModuleProgress.dsa.problemsSolved, localSolved);
    }
    return localSolved;
  }, [hasLiveBackend, dsaModuleProgress?.dsa?.problemsSolved, dsaSubmissions]);

  if (hasLiveBackend && topicsLoading && topics.length === 0) return <PageSkeleton />;

  const activeTopicMeta = selectedTopic ? topics.find((t) => t.name === selectedTopic) : null;
  const problemRows = hasLiveBackend
    ? (pagedProblems?.items ?? [])
    : fallbackProblems.map((p) => ({
        id: p.id,
        problemNumber: p.number,
        title: p.title,
        slug: p.slug,
        difficulty: p.difficulty,
        topics: p.topics,
        subtopic: null,
        companies: p.companies,
        acceptanceRate: p.acceptanceRate,
        externalUrl: null,
        isFree: true,
        priceInr: 0,
        unlocked: true,
        userStatus: dsaSubmissions.some((s) => s.problemId === p.id && s.status === 'Accepted')
          ? 'SOLVED'
          : 'UNATTEMPTED',
        attemptsCount: dsaSubmissions.filter((s) => s.problemId === p.id).length,
        bestRuntimeMs: null,
        bookmarked: false,
      }));

  return (
    <div className="space-y-6">
      <PageHeader
        tone="blue"
        title={selectedTopic ? `DSA Topic: ${selectedTopic}` : 'Problem Solving Studio — DSA Practice'}
        description={
          selectedTopic
            ? `Curated Easy, Medium, and Hard problems for ${selectedTopic}. Solutions are evaluated server-side across public and hidden test cases.`
            : 'Welcome to Problem Solving Studio. Master 27 core interview topics with real compiler execution, progressive hints, and full submission history.'
        }
        motivation="Every problem you solve makes your problem-solving skills stronger."
        breadcrumbs={
          selectedTopic
            ? [
                { label: 'Dashboard', href: '/dashboard' },
                { label: 'DSA Practice', href: '/dsa' },
                { label: selectedTopic },
              ]
            : [{ label: 'Dashboard', href: '/dashboard' }, { label: 'DSA Practice' }]
        }
        badge={
          <Badge variant="accent">
            <Code2 className="h-3.5 w-3.5" />
            {topics.length || 27} Topics · {totalSolved} Solved
          </Badge>
        }
        actions={
          selectedTopic ? (
            <Button
              size="default"
              variant="outline"
              onClick={() => {
                setSelectedTopic(null);
                setPage(0);
              }}
            >
              <ArrowLeft className="h-4 w-4" />
              All 27 Topics
            </Button>
          ) : (
            <Button asChild size="lg" variant="coral">
              <Link to="/contests">Join Weekly Contest →</Link>
            </Button>
          )
        }
      />

      {/* Dedicated Violet-Themed DSA Module Progress Summary */}
      {!selectedTopic && dsaModuleProgress?.dsa && (
        <Card
          className="border-violet-500/30 bg-violet-500/[0.04] p-5"
          data-testid="dsa-module-progress"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-border/80 bg-background/50 p-3">
              <p className="text-[11px] text-muted-foreground">Problems Solved</p>
              <p className="mt-1 font-mono text-lg font-bold text-violet-300">
                {dsaModuleProgress.dsa.problemsSolved} / {dsaModuleProgress.dsa.totalProblems}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {dsaModuleProgress.dsa.problemsRemaining} remaining
              </p>
            </div>
            <div className="rounded-xl border border-border/80 bg-background/50 p-3">
              <p className="text-[11px] text-muted-foreground">Difficulty Breakdown</p>
              <div className="mt-1 flex flex-wrap gap-1.5 font-mono text-[11px]">
                <span className="text-emerald-400">
                  E:{dsaModuleProgress.dsa.solvedByDifficulty.Easy ?? 0}/
                  {dsaModuleProgress.dsa.totalByDifficulty.Easy ?? 0}
                </span>
                <span className="text-amber-400">
                  M:{dsaModuleProgress.dsa.solvedByDifficulty.Medium ?? 0}/
                  {dsaModuleProgress.dsa.totalByDifficulty.Medium ?? 0}
                </span>
                <span className="text-rose-400">
                  H:{dsaModuleProgress.dsa.solvedByDifficulty.Hard ?? 0}/
                  {dsaModuleProgress.dsa.totalByDifficulty.Hard ?? 0}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {dsaModuleProgress.dsa.completedTopics}/{dsaModuleProgress.dsa.totalTopics} topics active
              </p>
            </div>
            <div className="rounded-xl border border-border/80 bg-background/50 p-3">
              <p className="text-[11px] text-muted-foreground">Submission Accuracy</p>
              <p className="mt-1 font-mono text-lg font-bold text-foreground">
                {dsaModuleProgress.dsa.acceptanceRatePercent !== null
                  ? `${dsaModuleProgress.dsa.acceptanceRatePercent}%`
                  : 'No Submits'}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {dsaModuleProgress.dsa.totalSubmissions} total submission(s)
              </p>
            </div>
            <div className="rounded-xl border border-border/80 bg-background/50 p-3">
              <p className="text-[11px] text-muted-foreground">Bookmarked</p>
              <p className="mt-1 font-mono text-lg font-bold text-foreground">
                {dsaModuleProgress.dsa.bookmarkedCount}
              </p>
              <p className="text-[11px] text-muted-foreground">Saved for revision</p>
            </div>
            <div className="rounded-xl border border-border/80 bg-background/50 p-3 flex flex-col justify-between gap-2">
              <p className="text-[11px] text-muted-foreground">
                {dsaModuleProgress.dsa.weakTopics.length > 0
                  ? `Revisit: ${dsaModuleProgress.dsa.weakTopics[0]}`
                  : 'Pick any topic below or jump right into coding.'}
              </p>
              <Link
                to="/dsa/dsa-1"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/15 px-3 py-1.5 text-xs font-semibold text-violet-200 hover:bg-violet-500/25"
              >
                Continue Solving
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </Card>
      )}

      {/* TOPIC SELECTION DASHBOARD (27 Topics) */}
      {!selectedTopic && hasLiveBackend && (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              <Layers className="h-4 w-4 text-[#22D3EE]" />
              Choose a DSA Topic ({filteredTopics.length} of {topics.length})
            </h2>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={topicSearch}
                onChange={(e) => setTopicSearch(e.target.value)}
                placeholder="Filter 27 topics (e.g. Dynamic Programming, Trie)..."
                className="h-9 pl-9 text-xs"
              />
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredTopics.map((topic) => (
              <button
                key={topic.id}
                type="button"
                onClick={() => {
                  setSelectedTopic(topic.name);
                  setPage(0);
                }}
                className="studio-card group flex flex-col justify-between rounded-2xl border border-border bg-card p-4 text-left transition-all hover:border-primary/50"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-bold text-foreground group-hover:text-primary transition-colors">{topic.name}</span>
                    <Badge variant={topic.completionPercent === 100 ? 'success' : 'secondary'} className="shrink-0 font-mono text-[10px]">
                      {topic.solvedCount}/{topic.problemCount}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
                    <span className="text-emerald-600 dark:text-[#34D399]">E:{topic.easyCount}</span>
                    <span className="text-amber-600 dark:text-[#FBBF24]">M:{topic.mediumCount}</span>
                    <span className="text-rose-600 dark:text-rose-400">H:{topic.hardCount}</span>
                  </div>
                </div>
                <div className="mt-3 space-y-1">
                  <Progress value={topic.completionPercent} className="h-1.5" />
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>{topic.completionPercent}% complete</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-primary dark:text-[#22D3EE]">
                      Practice <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* ACTIVE TOPIC STATS BAR */}
      {activeTopicMeta && (
        <Card className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-bold text-foreground">
              {activeTopicMeta.name} Progress ({activeTopicMeta.completionPercent}%)
            </p>
            <p className="text-xs text-muted-foreground">
              {activeTopicMeta.solvedCount} solved of {activeTopicMeta.problemCount} curated problems · Easy ({activeTopicMeta.easyCount}) · Medium ({activeTopicMeta.mediumCount}) · Hard ({activeTopicMeta.hardCount})
            </p>
          </div>
          <div className="w-full sm:w-56">
            <Progress value={activeTopicMeta.completionPercent} />
          </div>
        </Card>
      )}

      {/* PROBLEM FILTER BAR */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Search question title or tag..."
              className="h-9 pl-9 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['All', 'Easy', 'Medium', 'Hard'] as const).map((lvl) => (
              <Button
                key={lvl}
                size="sm"
                variant={difficulty === lvl ? 'default' : 'outline'}
                onClick={() => {
                  setDifficulty(lvl);
                  setPage(0);
                }}
              >
                {lvl}
              </Button>
            ))}
            <span className="mx-1 h-4 w-px bg-border hidden sm:inline-block" />
            {(['ALL', 'SOLVED', 'UNSOLVED'] as const).map((st) => (
              <Button
                key={st}
                size="sm"
                variant={statusFilter === st ? 'secondary' : 'ghost'}
                onClick={() => {
                  setStatusFilter(st);
                  setPage(0);
                }}
              >
                {st === 'ALL' ? 'All Status' : st === 'SOLVED' ? 'Solved' : 'Unsolved'}
              </Button>
            ))}
            <Button
              size="sm"
              variant={bookmarkedOnly ? 'secondary' : 'outline'}
              onClick={() => {
                setBookmarkedOnly((v) => !v);
                setPage(0);
              }}
            >
              <Bookmark className={cn('h-3.5 w-3.5', bookmarkedOnly && 'fill-current text-[#22D3EE]')} />
              Bookmarked
            </Button>
          </div>
        </div>
      </Card>

      {/* PAGINATED QUESTION TABLE */}
      {problemsLoading && problemRows.length === 0 ? (
        <PageSkeleton />
      ) : problemRows.length === 0 ? (
        <EmptyState
          title="No DSA questions match your filters"
          description="Clear search, difficulty, status, or bookmark filters to view all questions."
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSearch('');
                setDifficulty('All');
                setStatusFilter('ALL');
                setBookmarkedOnly(false);
                setPage(0);
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 w-12">Status</th>
                  <th className="px-4 py-3">Question</th>
                  <th className="px-4 py-3">Topics &amp; Subtopic</th>
                  <th className="px-4 py-3">Difficulty</th>
                  <th className="px-4 py-3">Acceptance</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {problemRows.map((p) => {
                  const solved = p.userStatus === 'SOLVED';
                  return (
                    <tr key={p.id} className="hover:bg-muted/25">
                      <td className="px-4 py-3">
                        {solved ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <Circle className="h-4 w-4 text-muted-foreground" />
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          to={`/dsa/${p.id}`}
                          className="font-semibold text-foreground hover:text-[#22D3EE]"
                        >
                          {p.problemNumber}. {p.title}
                        </Link>
                        {p.externalUrl && (
                          <a
                            href={p.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ml-2 inline-flex items-center text-[11px] text-muted-foreground hover:text-[#22D3EE]"
                            title="External reference"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {p.topics.slice(0, 2).map((t) => (
                            <Badge key={t} variant="secondary" className="text-[10px]">
                              {t}
                            </Badge>
                          ))}
                          {p.subtopic && (
                            <span className="text-[11px] text-muted-foreground">{p.subtopic}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <DifficultyBadge difficulty={p.difficulty} />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                        {Number(p.acceptanceRate ?? 50).toFixed(1)}%
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <BookmarkButton
                            size="sm"
                            item={{
                              id: p.id,
                              title: `${p.title} (${p.difficulty})`,
                              module: 'DSA',
                              subtitle: p.topics.join(', '),
                              href: `/dsa/${p.id}`,
                            }}
                          />
                          <Button asChild size="sm" variant={solved ? 'outline' : 'gradient'}>
                            <Link to={`/dsa/${p.id}`}>
                              {solved ? 'Review' : 'Solve'}
                              <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {hasLiveBackend && pagedProblems && pagedProblems.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs">
              <span className="text-muted-foreground">
                Page {pagedProblems.page + 1} of {pagedProblems.totalPages} ({totalProblems} questions)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pagedProblems.first}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pagedProblems.last}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
