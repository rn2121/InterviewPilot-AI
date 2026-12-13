import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Bookmark, CheckCircle2, Clock, Layers, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Breadcrumbs } from '@/components/common/Breadcrumbs';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { lldService, type LldDesignExampleSummary } from '@/services/lldService';
import { useToast } from '@/store/toastStore';
import type { Difficulty } from '@/types';
import { cn } from '@/utils/cn';

export default function LLDExamplesPage({
  embedded = false,
  onSelectExample,
}: {
  embedded?: boolean;
  onSelectExample?: (slug: string) => void;
}) {
  const { toast } = useToast();
  const [examples, setExamples] = useState<LldDesignExampleSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState<'All' | Difficulty>('All');

  useEffect(() => {
    let active = true;
    lldService
      .listDesignExamples()
      .then((list) => {
        if (active) {
          setExamples(Array.isArray(list) ? list : []);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load LLD design examples.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return examples.filter((ex) => {
      const matchDiff = difficulty === 'All' || ex.difficulty === difficulty;
      const matchQ =
        !q ||
        ex.title.toLowerCase().includes(q) ||
        ex.subtitle.toLowerCase().includes(q) ||
        (ex.conceptsCovered ?? []).some((c) => c.toLowerCase().includes(q));
      return matchDiff && matchQ;
    });
  }, [examples, search, difficulty]);

  const completedCount = examples.filter((e) => e.completed).length;
  const pct = examples.length > 0 ? Math.round((completedCount * 100) / examples.length) : 0;

  const handleToggleBookmark = async (ex: LldDesignExampleSummary) => {
    try {
      const res = await lldService.toggleBookmark({
        itemKey: `lld-example:${ex.id}`,
        title: ex.title,
        subtitle: `Real-World LLD Walkthrough (${ex.difficulty})`,
        href: `/system-design/lld/examples/${ex.slug}`,
      });
      setExamples((prev) => prev.map((i) => (i.id === ex.id ? { ...i, bookmarked: res.bookmarked } : i)));
      toast({
        tone: res.bookmarked ? 'success' : 'default',
        title: res.bookmarked ? 'Case study bookmarked' : 'Bookmark removed',
      });
    } catch {
      toast({ tone: 'error', title: 'Unable to update bookmark' });
    }
  };

  if (loading) return <PageSkeleton />;
  if (error) {
    return (
      <ErrorState
        title="Unable to load LLD Design Examples"
        description={error}
        onRetry={() => window.location.reload()}
      />
    );
  }

  return (
    <div className="space-y-6">
      {!embedded && (
        <>
          <Breadcrumbs
            items={[
              { label: 'Low-Level Design', href: '/system-design/lld' },
              { label: 'Practice LLD Questions' },
            ]}
          />

          <div className="rounded-2xl border border-border bg-card p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <Badge variant="default">{examples.length} Real-World LLD Interview Problems</Badge>
                <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground">
                  Practice LLD Questions
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Attempt each machine-coding problem first using requirements, hints, and evaluation criteria — then
                  unlock the reference UML diagrams, Java implementation, and trade-off walkthrough.
                </p>
              </div>
              <div className="w-full rounded-xl border border-border bg-muted/30 p-4 md:w-64">
                <div className="flex items-center justify-between text-xs font-medium">
                  <span>Questions Completed</span>
                  <span className="font-semibold text-primary">
                    {completedCount} / {examples.length}
                  </span>
                </div>
                <Progress value={pct} className="mt-2 h-2" />
              </div>
            </div>
          </div>
        </>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by system name or pattern (e.g., Parking Lot, State, CAS)..."
            className="pl-9"
          />
        </div>
        <div className="flex gap-1.5">
          {(['All', 'Easy', 'Medium', 'Hard'] as const).map((d) => (
            <Button key={d} size="sm" variant={difficulty === d ? 'default' : 'outline'} onClick={() => setDifficulty(d)}>
              {d}
            </Button>
          ))}
        </div>
      </div>

      {/* 14 Design Problem Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((ex, idx) => (
          <Card key={ex.id} className="flex flex-col justify-between transition-colors hover:border-primary/40">
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-muted-foreground">
                    #{String(idx + 1).padStart(2, '0')}
                  </span>
                  <DifficultyBadge difficulty={ex.difficulty as Difficulty} />
                  {ex.completed && (
                    <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
                      <CheckCircle2 className="mr-1 h-3 w-3" /> Done
                    </Badge>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label="Bookmark design example"
                  onClick={() => void handleToggleBookmark(ex)}
                  className={cn(ex.bookmarked && 'border-primary/40 bg-primary/15 text-primary')}
                >
                  <Bookmark className={cn('h-3.5 w-3.5', ex.bookmarked && 'fill-current')} />
                </Button>
              </div>

              <CardTitle className="pt-2 text-base">{ex.title}</CardTitle>
              <CardDescription className="line-clamp-2 text-xs leading-relaxed">{ex.subtitle}</CardDescription>
            </CardHeader>

            <CardContent className="space-y-4 pt-0">
              <div className="flex flex-wrap gap-1.5">
                {(ex.conceptsCovered ?? []).map((c) => (
                  <span
                    key={c}
                    className="rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground"
                  >
                    {c}
                  </span>
                ))}
              </div>

              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> {ex.estimatedMinutes} min
                </span>
                <span className="inline-flex items-center gap-1">
                  <Layers className="h-3.5 w-3.5" /> 10-Step Walkthrough
                </span>
              </div>

              {onSelectExample ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full justify-between"
                  onClick={() => onSelectExample(ex.slug)}
                >
                  <span>Attempt LLD Question</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              ) : (
                <Link to={`/system-design/lld/examples/${ex.slug}`} className="block">
                  <Button variant="outline" size="sm" className="w-full justify-between">
                    <span>Attempt LLD Question</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
