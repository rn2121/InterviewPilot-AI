import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Circle, Code2, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, PageSkeleton } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { platformService } from '@/services/platformService';
import { useAppStore } from '@/store/appStore';
import type { Difficulty } from '@/types';

export default function DSAListPage() {
  const { data: problems, isLoading } = useQuery({
    queryKey: ['dsa-problems'],
    queryFn: platformService.getDSAProblems,
  });

  const dsaSubmissions = useAppStore((s) => s.dsaSubmissions);

  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState<'All' | Difficulty>('All');
  const [topicFilter, setTopicFilter] = useState<string>('All');

  const solvedSet = useMemo(
    () =>
      new Set(dsaSubmissions.filter((s) => s.status === 'Accepted').map((s) => s.problemId)),
    [dsaSubmissions]
  );

  const allTopics = useMemo(() => {
    if (!problems) return ['All'];
    const set = new Set<string>();
    problems.forEach((p) => p.topics.forEach((t) => set.add(t)));
    return ['All', ...Array.from(set)];
  }, [problems]);

  const filtered = useMemo(() => {
    if (!problems) return [];
    return problems.filter((p) => {
      const matchesQ =
        !search.trim() ||
        p.title.toLowerCase().includes(search.toLowerCase()) ||
        p.topics.some((t) => t.toLowerCase().includes(search.toLowerCase())) ||
        p.companies.some((c) => c.toLowerCase().includes(search.toLowerCase()));
      const matchesDiff = difficulty === 'All' || p.difficulty === difficulty;
      const matchesTopic = topicFilter === 'All' || p.topics.includes(topicFilter);
      return matchesQ && matchesDiff && matchesTopic;
    });
  }, [problems, search, difficulty, topicFilter]);

  if (isLoading || !problems) return <PageSkeleton />;

  const solvedCount = solvedSet.size;
  const pct = Math.round((solvedCount / Math.max(1, problems.length)) * 100);

  return (
    <div className="space-y-6">
      <PageHeader
        title="DSA Coding Practice"
        description="Curated interview-grade algorithmic problems with a Monaco dark workspace, multi-language starter code, and simulated test-case evaluation."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'DSA Practice' }]}
        badge={
          <Badge variant="accent">
            {solvedCount}/{problems.length} Solved
          </Badge>
        }
      />

      {/* Progress & Filter Bar */}
      <Card className="p-4 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Code2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">
                Problem Solving Progress ({pct}%)
              </p>
              <p className="text-xs text-muted-foreground">
                {solvedCount} solved · {dsaSubmissions.length} simulated judge submissions logged
              </p>
            </div>
          </div>
          <div className="w-full sm:w-56">
            <Progress value={pct} indicatorClassName="bg-gradient-to-r from-emerald-500 to-teal-400" />
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-border pt-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search problem, topic, or company (e.g. Google)..."
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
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

        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {allTopics.map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => setTopicFilter(topic)}
              className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                topicFilter === topic
                  ? 'border-primary bg-primary/15 text-foreground'
                  : 'border-border bg-[#0F172A] text-muted-foreground hover:text-foreground'
              }`}
            >
              {topic}
            </button>
          ))}
        </div>
      </Card>

      {/* Problem Table */}
      {filtered.length === 0 ? (
        <EmptyState
          title="No problems match your filters"
          description="Try clearing your topic, difficulty, or search query."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch('');
                setDifficulty('All');
                setTopicFilter('All');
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
              <thead className="border-b border-border bg-[#0F172A]/90 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3.5 w-14">Status</th>
                  <th className="px-4 py-3.5">Problem</th>
                  <th className="px-4 py-3.5">Topics</th>
                  <th className="px-4 py-3.5">Difficulty</th>
                  <th className="px-4 py-3.5 hidden md:table-cell">Acceptance</th>
                  <th className="px-4 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((problem) => {
                  const solved = solvedSet.has(problem.id);
                  return (
                    <tr
                      key={problem.id}
                      className="transition-colors hover:bg-[#19233B]/70"
                    >
                      <td className="px-4 py-3.5">
                        {solved ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-label="Solved" />
                        ) : (
                          <Circle className="h-4 w-4 text-muted-foreground/40" aria-label="Todo" />
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <Link
                          to={`/dsa/${problem.id}`}
                          className="font-semibold text-foreground hover:text-[#C4B5FD]"
                        >
                          {problem.number}. {problem.title}
                        </Link>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {problem.companies.slice(0, 3).map((co) => (
                            <span
                              key={co}
                              className="text-[10px] font-medium text-muted-foreground"
                            >
                              {co}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1">
                          {problem.topics.map((t) => (
                            <Badge key={t} variant="outline" className="text-[10px]">
                              {t}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <DifficultyBadge difficulty={problem.difficulty} />
                      </td>
                      <td className="hidden px-4 py-3.5 font-mono text-xs text-muted-foreground md:table-cell">
                        {problem.acceptanceRate}%
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Button asChild size="sm" variant={solved ? 'outline' : 'default'}>
                          <Link to={`/dsa/${problem.id}`}>
                            {solved ? 'Review' : 'Solve'}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
