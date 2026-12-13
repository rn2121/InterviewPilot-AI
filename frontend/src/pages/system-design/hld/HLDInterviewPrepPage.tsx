import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  BookOpen,
  CheckCircle2,
  HelpCircle,
  MessageSquareText,
  Mic,
  Save,
  Scale,
  Search,
  Sparkles,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { Breadcrumbs } from '@/components/common/Breadcrumbs';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { HldMermaidDiagram } from '@/components/hld/HldMermaidDiagram';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  hldService,
  type HldInterviewQuestionCatalog,
  type HldInterviewQuestionDetail,
} from '@/services/hldService';
import { useToast } from '@/store/toastStore';
import type { Difficulty } from '@/types';
import { cn } from '@/utils/cn';

const DIFFICULTIES = ['All', 'Easy', 'Medium', 'Hard'] as const;

export default function HLDInterviewPrepPage({ embedded = false }: { embedded?: boolean }) {
  const { questionId: routeQuestionId } = useParams<{ questionId?: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [embeddedQuestionId, setEmbeddedQuestionId] = useState<string | undefined>(undefined);
  const questionId = embedded ? embeddedQuestionId : routeQuestionId;

  const openQuestion = (id: string) => {
    if (embedded) setEmbeddedQuestionId(id);
    else navigate(`/system-design/hld/interview-prep/${id}`);
  };

  const backToList = () => {
    if (embedded) setEmbeddedQuestionId(undefined);
    else navigate('/system-design/hld/interview-prep');
  };

  // Catalog state
  const [category, setCategory] = useState('All');
  const [difficulty, setDifficulty] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PRACTICED' | 'UNPRACTICED'>('ALL');
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [catalog, setCatalog] = useState<HldInterviewQuestionCatalog | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Detail state
  const [detail, setDetail] = useState<HldInterviewQuestionDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [answerView, setAnswerView] = useState<'both' | 'interview' | 'detailed'>('both');
  const [notesDraft, setNotesDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const loadCatalog = () => {
    setLoadingCatalog(true);
    setCatalogError(null);
    hldService
      .listInterviewQuestions({
        category,
        difficulty,
        status: statusFilter,
        bookmarked: bookmarkedOnly || undefined,
        search,
        page: 0,
        size: 60,
      })
      .then((res) => setCatalog(res))
      .catch((err) => {
        setCatalog(null);
        setCatalogError(err instanceof Error ? err.message : 'Unable to load HLD interview questions.');
      })
      .finally(() => setLoadingCatalog(false));
  };

  useEffect(() => {
    if (!questionId) {
      loadCatalog();
    }
  }, [questionId, category, difficulty, statusFilter, bookmarkedOnly, search]);

  useEffect(() => {
    if (!questionId) {
      setDetail(null);
      setDetailError(null);
      return;
    }
    let active = true;
    setLoadingDetail(true);
    setDetailError(null);
    hldService
      .getInterviewQuestionDetail(questionId)
      .then((d) => {
        if (!active) return;
        setDetail(d);
        setNotesDraft(d?.notes ?? '');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      })
      .catch((err) => {
        if (!active) return;
        setDetail(null);
        setDetailError(err instanceof Error ? err.message : 'Unable to load HLD interview question.');
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [questionId]);

  const handleTogglePracticed = async (nextConf?: string) => {
    if (!detail) return;
    setSaving(true);
    try {
      const nextPracticed = nextConf ? true : !detail.practiced;
      const conf = nextConf || detail.confidenceLevel || 'MEDIUM';
      await hldService.saveQuestionProgress(detail.id, {
        practiced: nextPracticed,
        confidenceLevel: conf,
        notes: notesDraft,
      });
      setDetail({ ...detail, practiced: nextPracticed, confidenceLevel: conf, notes: notesDraft });
      toast({
        tone: nextPracticed ? 'success' : 'default',
        title: nextPracticed ? 'Marked as practiced' : 'Marked as unpracticed',
      });
    } catch {
      toast({ tone: 'error', title: 'Failed to update practice status' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBookmark = async (q: { id: string; questionTitle: string; category: string; bookmarked: boolean }) => {
    try {
      const res = await hldService.toggleBookmark({
        itemKey: `hld-question:${q.id}`,
        title: q.questionTitle,
        subtitle: `HLD Interview Prep · ${q.category}`,
        href: `/system-design/hld/interview-prep/${q.id}`,
      });
      if (detail && detail.id === q.id) {
        setDetail({ ...detail, bookmarked: res.bookmarked });
      }
      if (catalog) {
        setCatalog({
          ...catalog,
          items: catalog.items.map((item) => (item.id === q.id ? { ...item, bookmarked: res.bookmarked } : item)),
        });
      }
      toast({
        tone: res.bookmarked ? 'success' : 'default',
        title: res.bookmarked ? 'Question bookmarked' : 'Bookmark removed',
      });
    } catch {
      toast({ tone: 'error', title: 'Unable to update bookmark' });
    }
  };

  // =========================================================================
  // Detailed Question View
  // =========================================================================
  if (questionId) {
    if (loadingDetail) return <PageSkeleton />;
    if (detailError || !detail) {
      return (
        <ErrorState
          title="Unable to load HLD Interview Question"
          description={detailError || 'The requested question could not be loaded.'}
          onRetry={() => window.location.reload()}
        />
      );
    }

    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {!embedded ? (
            <Breadcrumbs
              items={[
                { label: 'High-Level Design', href: '/system-design/hld' },
                { label: 'HLD Interview Preparation', href: '/system-design/hld/interview-prep' },
                { label: detail.category },
              ]}
            />
          ) : (
            <span className="text-xs font-medium text-muted-foreground">
              HLD Interview Prep · {detail.category}
            </span>
          )}
          <Button variant="outline" size="sm" onClick={backToList}>
            <ArrowLeft className="h-3.5 w-3.5" /> All Questions
          </Button>
        </div>

        {/* Question Header */}
        <Card>
          <CardContent className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="default">{detail.category}</Badge>
                <DifficultyBadge difficulty={detail.difficulty as Difficulty} />
                {detail.practiced && (
                  <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
                    Practiced ({detail.confidenceLevel})
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleToggleBookmark(detail)}
                  className={cn(detail.bookmarked && 'border-primary/40 bg-primary/15 text-primary')}
                >
                  <Bookmark className={cn('h-3.5 w-3.5', detail.bookmarked && 'fill-current')} />
                  {detail.bookmarked ? 'Bookmarked' : 'Bookmark'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={detail.practiced ? 'outline' : 'default'}
                  disabled={saving}
                  onClick={() => void handleTogglePracticed()}
                  className={cn(detail.practiced && 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400')}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {detail.practiced ? 'Marked Practiced' : 'Mark as Practiced'}
                </Button>
              </div>
            </div>

            <h1 className="mt-4 text-xl font-bold leading-snug text-foreground sm:text-2xl">
              {detail.questionTitle}
            </h1>

            {/* Confidence & Answer Format Mode Controls */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground">Confidence:</span>
                {(['LOW', 'MEDIUM', 'HIGH'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => void handleTogglePracticed(lvl)}
                    className={cn(
                      'rounded-md border px-2.5 py-1 font-medium transition-colors',
                      detail.practiced && detail.confidenceLevel === lvl
                        ? 'border-primary bg-primary/15 text-primary'
                        : 'border-border bg-muted/30 text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {lvl}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/30 p-0.5">
                {[
                  { k: 'both', label: 'Both Formats' },
                  { k: 'interview', label: 'Interview-Ready' },
                  { k: 'detailed', label: 'Detailed Deep Dive' },
                ].map((m) => (
                  <button
                    key={m.k}
                    type="button"
                    onClick={() => setAnswerView(m.k as 'both' | 'interview' | 'detailed')}
                    className={cn(
                      'rounded-md px-2.5 py-1 font-medium transition-colors',
                      answerView === m.k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 1. What the Interviewer Expects */}
        <Card className="border-sky-500/25 bg-sky-500/[0.03]">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base text-sky-400">
              <Sparkles className="h-4 w-4" /> What the Interviewer Expects
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-foreground/90">
            {detail.whatInterviewerExpects}
          </CardContent>
        </Card>

        {/* 2. Interview-Ready Answer (Concise Speakable Format) */}
        {(answerView === 'both' || answerView === 'interview') && (
          <Card className="border-primary/35 bg-primary/[0.04]">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base text-primary">
                <Mic className="h-4 w-4" /> Interview-Ready Answer
              </CardTitle>
              <CardDescription>
                A crisp, technically strong 45–60 second response ready to deliver directly in a system design interview.
              </CardDescription>
            </CardHeader>
            <CardContent className="text-sm leading-7 text-foreground">“{detail.interviewReadyAnswer}”</CardContent>
          </Card>
        )}

        {/* 3. Detailed Explanation & Step-by-Step Reasoning */}
        {(answerView === 'both' || answerView === 'detailed') && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <BookOpen className="h-4 w-4 text-sky-400" /> Detailed Explanation &amp; Step-by-Step Reasoning
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm leading-7">
              <p className="text-foreground/90">{detail.detailedExplanation}</p>
              <div className="space-y-2">
                <p className="font-semibold text-foreground">Step-by-Step Reasoning Flow</p>
                {detail.stepByStepReasoning.map((step, i) => (
                  <div key={i} className="rounded-lg border border-border bg-muted/25 p-3 text-foreground/90">
                    {step}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* 4. Real-World Example + Architecture Diagram */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Real-World Engineering Example &amp; Architecture Diagram</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm leading-relaxed text-foreground/90">
            <p>{detail.realWorldExample}</p>
            {detail.diagramMermaid && (
              <HldMermaidDiagram title="Supporting Architecture / Flow Diagram" chart={detail.diagramMermaid} />
            )}
          </CardContent>
        </Card>

        {/* 5. Trade-Offs */}
        {detail.tradeOffs && detail.tradeOffs.length > 0 && (
          <Card className="border-sky-500/25">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base text-sky-400">
                <Scale className="h-4 w-4" /> Key Architectural Trade-Offs
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-sm text-foreground/90">
                {detail.tradeOffs.map((t, i) => (
                  <li key={i} className="rounded-lg border border-border bg-muted/20 p-3">
                    {t}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        {/* 6. Follow-Up Questions & Common Mistakes */}
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base text-amber-400">
                <HelpCircle className="h-4 w-4" /> Interviewer Follow-Up Questions
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-sm text-foreground/90">
                {detail.followUpQuestions.map((f, i) => (
                  <li key={i} className="rounded-lg border border-border bg-muted/20 p-2.5">
                    {f}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card className="border-rose-500/25">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base text-rose-400">
                <AlertTriangle className="h-4 w-4" /> Common Mistakes to Avoid
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="list-disc space-y-2 pl-5 text-sm text-foreground/90">
                {detail.commonMistakes.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>

        {/* 7. Personal Interview Notes */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Personal Interview Notes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <textarea
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              rows={3}
              placeholder="Anchor this concept with a production project or war story from your own experience..."
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            <div className="flex justify-end">
              <Button
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={() => void handleTogglePracticed(detail.confidenceLevel)}
              >
                <Save className="h-3.5 w-3.5" /> Save Notes
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // =========================================================================
  // Question Bank Catalog View (11 Categories)
  // =========================================================================
  const categories = catalog?.categoryCounts ? ['All', ...Object.keys(catalog.categoryCounts)] : ['All'];
  const practicedPct =
    catalog && catalog.totalCount > 0 ? Math.round((catalog.practicedCount * 100) / catalog.totalCount) : 0;

  return (
    <div className="space-y-6">
      {!embedded && (
        <>
          <Breadcrumbs
            items={[
              { label: 'High-Level Design', href: '/system-design/hld' },
              { label: 'HLD Interview Preparation' },
            ]}
          />

          <div className="rounded-2xl border border-border bg-card p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <Badge variant="default">HLD Interview Bank</Badge>
                <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground">
                  HLD Interview Preparation
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  High-signal distributed architecture questions across 11 core categories with both Detailed Explanations
                  and concise Interview-Ready Answers, rendered architecture diagrams, trade-offs, and follow-up probes.
                </p>
              </div>
              {catalog && (
                <div className="w-full rounded-xl border border-border bg-muted/30 p-4 md:w-64">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span>Questions Practiced</span>
                    <span className="font-semibold text-primary">
                      {catalog.practicedCount} / {catalog.totalCount}
                    </span>
                  </div>
                  <Progress value={practicedPct} className="mt-2 h-2" />
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* 11 Category Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={cn(
              'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
              category === cat
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-border bg-card text-muted-foreground hover:text-foreground'
            )}
          >
            {cat}
            {cat !== 'All' && catalog?.categoryCounts[cat] !== undefined && (
              <span className="ml-1.5 opacity-70">({catalog.categoryCounts[cat]})</span>
            )}
          </button>
        ))}
      </div>

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search CAP, Sharding, Kafka, Idempotency, Caching, Raft..."
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {DIFFICULTIES.map((d) => (
            <Button
              key={d}
              size="sm"
              variant={difficulty === d ? 'default' : 'outline'}
              onClick={() => setDifficulty(d)}
            >
              {d}
            </Button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {(['ALL', 'PRACTICED', 'UNPRACTICED'] as const).map((st) => (
            <Button
              key={st}
              size="sm"
              variant={statusFilter === st ? 'default' : 'outline'}
              onClick={() => setStatusFilter(st)}
            >
              {st === 'ALL' ? 'All Status' : st === 'PRACTICED' ? 'Practiced' : 'Unpracticed'}
            </Button>
          ))}
          <Button
            size="sm"
            variant={bookmarkedOnly ? 'default' : 'outline'}
            onClick={() => setBookmarkedOnly((v) => !v)}
          >
            <Bookmark className="h-3.5 w-3.5" /> Bookmarked
          </Button>
        </div>
      </div>

      {/* Question List */}
      {loadingCatalog ? (
        <PageSkeleton />
      ) : catalogError ? (
        <ErrorState
          title="Unable to load HLD Interview Question Bank"
          description={catalogError}
          onRetry={loadCatalog}
        />
      ) : !catalog || !Array.isArray(catalog.items) || catalog.items.length === 0 ? (
        <EmptyState
          icon={<MessageSquareText className="h-6 w-6" />}
          title="No matching interview questions"
          description="Try clearing your search or switching category/difficulty filters."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setCategory('All');
                setDifficulty('All');
                setStatusFilter('ALL');
                setBookmarkedOnly(false);
                setSearch('');
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {catalog.items.map((q) => (
            <Card key={q.id} className="transition-colors hover:border-primary/40">
              <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{q.category}</Badge>
                    <DifficultyBadge difficulty={q.difficulty as Difficulty} />
                    {q.hasDiagram && <Badge variant="outline">Architecture Diagram</Badge>}
                    {q.practiced && (
                      <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
                        <CheckCircle2 className="mr-1 h-3 w-3" /> Practiced
                      </Badge>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openQuestion(q.id)}
                    className="block text-left text-base font-semibold text-foreground hover:text-primary"
                  >
                    {q.questionTitle}
                  </button>
                  <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                    <strong>Interviewer expects:</strong> {q.whatInterviewerExpects}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label="Toggle question bookmark"
                    onClick={() => void handleToggleBookmark(q)}
                    className={cn(q.bookmarked && 'border-primary/40 bg-primary/15 text-primary')}
                  >
                    <Bookmark className={cn('h-3.5 w-3.5', q.bookmarked && 'fill-current')} />
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => openQuestion(q.id)}>
                    Study Answer
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
