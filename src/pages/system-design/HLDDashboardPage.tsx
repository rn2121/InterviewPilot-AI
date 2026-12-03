import { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, Clock, Layers, Network, Search } from 'lucide-react';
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
import { HLD_PROBLEMS, HLD_TOPICS } from '@/data/systemDesignData';
import { useAppStore } from '@/store/appStore';
import type { Difficulty } from '@/types';

export default function HLDDashboardPage() {
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState<'All' | Difficulty>('All');
  const completedIds = useAppStore((s) => s.completedSystemDesignIds);

  const filteredTopics = useMemo(() => {
    const q = search.trim().toLowerCase();
    return HLD_TOPICS.filter((t) => {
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
    return HLD_PROBLEMS.filter((p) => {
      const matchQ =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q) ||
        p.tags.some((tag) => tag.toLowerCase().includes(q));
      const matchDiff = difficulty === 'All' || p.difficulty === difficulty;
      return matchQ && matchDiff;
    });
  }, [search, difficulty]);

  const totalItems = HLD_TOPICS.length + HLD_PROBLEMS.length;
  const doneCount = [
    ...HLD_TOPICS.map((t) => t.id),
    ...HLD_PROBLEMS.map((p) => p.id),
  ].filter((id) => completedIds.includes(id)).length;
  const progressPct = Math.round((doneCount / Math.max(1, totalItems)) * 100);

  return (
    <div className="space-y-6">
      <PageHeader
        title="High Level Design (HLD)"
        description="Distributed architecture mastery across 14 core scalability & reliability topics and 7 real-world large-scale system designs (WhatsApp, YouTube, Instagram, URL Shortener, Notifications, Uber, E-commerce)."
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'System Design', href: '/system-design' },
          { label: 'High Level Design (HLD)' },
        ]}
        badge={
          <Badge variant="accent">
            <Network className="h-3 w-3" />
            {HLD_TOPICS.length} Topics · {HLD_PROBLEMS.length} Problems
          </Badge>
        }
        actions={
          <Button asChild variant="outline">
            <Link to="/system-design/lld">← Switch to LLD</Link>
          </Button>
        }
      />

      {/* Progress & Filter Bar */}
      <Card className="p-4 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              HLD Completion Progress
            </p>
            <p className="mt-0.5 text-sm text-foreground">
              <strong>{doneCount}</strong> of <strong>{totalItems}</strong> topics & architecture designs completed ({progressPct}%)
            </p>
          </div>
          <div className="w-full sm:w-64">
            <Progress value={progressPct} indicatorClassName="bg-gradient-to-r from-[#4F8CFF] to-[#22D3EE]" />
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search HLD topics (Caching, Sharding, Uber, YouTube)..."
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

      {/* Section 1: 14 HLD Topics */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            <BookOpen className="h-4 w-4 text-[#22D3EE]" />
            Core Distributed Systems Topics ({filteredTopics.length})
          </h2>
          <span className="text-xs text-muted-foreground">
            4 tabs per topic: Concepts · Questions · How to Explain · Expected Answers
          </span>
        </div>

        {filteredTopics.length === 0 ? (
          <EmptyState
            title="No HLD topics match your filters"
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
                          title: `HLD: ${topic.title}`,
                          module: 'System Design',
                          subtitle: topic.shortDescription,
                          href: `/system-design/hld/topics/${topic.id}`,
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
                      <Link to={`/system-design/hld/topics/${topic.id}`}>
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

      {/* Section 2: 7 Real-World HLD Problems */}
      <section className="space-y-3.5 pt-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          <Layers className="h-4 w-4 text-[#A78BFA]" />
          Real-World HLD Architecture Problems ({filteredProblems.length})
        </h2>

        {filteredProblems.length === 0 ? (
          <EmptyState
            title="No HLD problems match your filters"
            description="Reset filters to view all 7 architecture design problems."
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
                        <Badge variant="default">HLD Architecture</Badge>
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
                          title: `HLD: ${prob.title}`,
                          module: 'System Design',
                          subtitle: prob.subtitle,
                          href: `/system-design/hld/problems/${prob.id}`,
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
                      <Link to={`/system-design/hld/problems/${prob.id}`}>
                        Open Architecture Blueprint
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
