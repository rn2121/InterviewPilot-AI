import { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, Clock, Cpu, Search, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BookmarkButton } from '@/components/common/BookmarkButton';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { LLD_PROBLEMS, LLD_TOPICS } from '@/data/systemDesignData';
import { useAppStore } from '@/store/appStore';
import type { Difficulty } from '@/types';

export default function LLDDashboardPage() {
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState<'All' | Difficulty>('All');
  const completedIds = useAppStore((s) => s.completedSystemDesignIds);

  const filteredTopics = useMemo(() => {
    const q = search.trim().toLowerCase();
    return LLD_TOPICS.filter((t) => {
      const matchQ =
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.shortDescription.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q));
      const matchDiff = difficulty === 'All' || t.difficulty === difficulty;
      return matchQ && matchDiff;
    });
  }, [search, difficulty]);

  const filteredProblems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return LLD_PROBLEMS.filter((p) => {
      const matchQ =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q) ||
        p.tags.some((tag) => tag.toLowerCase().includes(q));
      const matchDiff = difficulty === 'All' || p.difficulty === difficulty;
      return matchQ && matchDiff;
    });
  }, [search, difficulty]);

  const totalItems = LLD_TOPICS.length + LLD_PROBLEMS.length;
  const doneCount = [
    ...LLD_TOPICS.map((t) => t.id),
    ...LLD_PROBLEMS.map((p) => p.id),
  ].filter((id) => completedIds.includes(id)).length;
  const progressPct = Math.round((doneCount / Math.max(1, totalItems)) * 100);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Low Level Design (LLD)"
        description="Structured object-oriented design curriculum covering OOP, SOLID, Design Patterns, UML, Object Relationships, and 7 flagship machine-coding problems."
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'System Design', href: '/system-design' },
          { label: 'Low Level Design (LLD)' },
        ]}
        badge={
          <Badge variant="default">
            <Cpu className="h-3 w-3" />
            {LLD_TOPICS.length} Topics · {LLD_PROBLEMS.length} Problems
          </Badge>
        }
        actions={
          <Button asChild variant="outline">
            <Link to="/system-design/hld">Switch to HLD →</Link>
          </Button>
        }
      />

      {/* Progress & Filter Bar */}
      <Card className="p-4 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              LLD Completion Progress
            </p>
            <p className="mt-0.5 text-sm text-foreground">
              <strong>{doneCount}</strong> of <strong>{totalItems}</strong> topics & problems completed ({progressPct}%)
            </p>
          </div>
          <div className="w-full sm:w-64">
            <Progress value={progressPct} />
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search LLD topics, patterns, or problems..."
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
      </Card>

      {/* Section 1: 10 LLD Topics */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            <BookOpen className="h-4 w-4 text-[#A78BFA]" />
            Core LLD Topics ({filteredTopics.length})
          </h2>
          <span className="text-xs text-muted-foreground">
            4 tabs per topic: Concepts · Questions · How to Explain · Expected Answers
          </span>
        </div>

        {filteredTopics.length === 0 ? (
          <EmptyState
            title="No LLD topics match your filters"
            description="Try clearing your search or difficulty filter."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredTopics.map((topic, idx) => {
              const done = completedIds.includes(topic.id);
              return (
                <Card key={topic.id} className="flex flex-col justify-between hover:border-primary/45">
                  <CardHeader className="pb-3 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="font-mono">
                          {String(idx + 1).padStart(2, '0')}
                        </Badge>
                        <DifficultyBadge difficulty={topic.difficulty} />
                        {done && (
                          <Badge variant="success">
                            <CheckCircle2 className="h-3 w-3" /> Completed
                          </Badge>
                        )}
                      </div>
                      <BookmarkButton
                        item={{
                          id: `sd-${topic.id}`,
                          title: `LLD: ${topic.title}`,
                          module: 'System Design',
                          subtitle: topic.shortDescription,
                          href: `/system-design/lld/topics/${topic.id}`,
                        }}
                      />
                    </div>
                    <CardTitle className="text-base">{topic.title}</CardTitle>
                    <CardDescription className="text-xs">{topic.shortDescription}</CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" /> {topic.readMinutes} min read
                      </span>
                      <span>{topic.interviewQAs.length} Q&As · 4 Tabs</span>
                    </div>
                    <Button asChild size="sm" variant={done ? 'outline' : 'default'} className="w-full">
                      <Link to={`/system-design/lld/topics/${topic.id}`}>
                        {done ? 'Review Topic' : 'Study Topic'}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: 7 LLD Practice Problems */}
      <section className="space-y-3.5 pt-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          <Wrench className="h-4 w-4 text-[#22D3EE]" />
          LLD Interview Practice Problems ({filteredProblems.length})
        </h2>

        {filteredProblems.length === 0 ? (
          <EmptyState
            title="No LLD problems match your filters"
            description="Reset filters to view all 7 LLD design problems."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filteredProblems.map((prob) => {
              const done = completedIds.includes(prob.id);
              return (
                <Card key={prob.id} className="flex flex-col justify-between hover:border-primary/45">
                  <CardHeader className="pb-3 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="accent">LLD Problem</Badge>
                        <DifficultyBadge difficulty={prob.difficulty} />
                        {done && (
                          <Badge variant="success">
                            <CheckCircle2 className="h-3 w-3" /> Done
                          </Badge>
                        )}
                      </div>
                      <BookmarkButton
                        item={{
                          id: `sd-${prob.id}`,
                          title: `LLD Problem: ${prob.title}`,
                          module: 'System Design',
                          subtitle: prob.subtitle,
                          href: `/system-design/lld/problems/${prob.id}`,
                        }}
                      />
                    </div>
                    <CardTitle className="text-base">{prob.title}</CardTitle>
                    <CardDescription className="text-xs">{prob.subtitle}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex flex-wrap gap-1.5">
                      {prob.tags.map((tag) => (
                        <Badge key={tag} variant="outline" className="text-[10px]">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                    <Button asChild size="sm" variant="gradient" className="w-full">
                      <Link to={`/system-design/lld/problems/${prob.id}`}>
                        Open Problem Blueprint
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
