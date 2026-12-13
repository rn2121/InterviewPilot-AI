import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  Lightbulb,
  Menu,
  Save,
  Search,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Breadcrumbs } from '@/components/common/Breadcrumbs';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { CodeBlock } from '@/components/lld/CodeBlock';
import { MermaidDiagram } from '@/components/lld/MermaidDiagram';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import {
  lldService,
  type LldConceptDetail,
  type LldTopicWithConcepts,
} from '@/services/lldService';
import { useToast } from '@/store/toastStore';
import { cn } from '@/utils/cn';

const TOC_SECTIONS = [
  { id: 'overview', label: 'Introduction & Meaning' },
  { id: 'how-it-works', label: 'Why & How It Works' },
  { id: 'when-to-use', label: 'When to Use / Avoid' },
  { id: 'diagrams', label: 'UML Diagrams' },
  { id: 'code', label: 'Java Implementation' },
  { id: 'examples', label: 'Real-World Examples' },
  { id: 'tradeoffs', label: 'Pros, Cons & Mistakes' },
  { id: 'interview', label: 'Interview Relevance & Takeaways' },
  { id: 'notes', label: 'Personal Study Notes' },
];

export default function LLDConceptsPage({ embedded = false }: { embedded?: boolean }) {
  const { conceptId: routeConceptId } = useParams<{ conceptId?: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [selectedSlug, setSelectedSlug] = useState<string | undefined>(routeConceptId);
  const conceptId = embedded ? selectedSlug : routeConceptId;
  const [searchNav, setSearchNav] = useState('');

  const [curriculum, setCurriculum] = useState<LldTopicWithConcepts[]>([]);
  const [detail, setDetail] = useState<LldConceptDetail | null>(null);
  const [expandedTopics, setExpandedTopics] = useState<Record<string, boolean>>({});
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [savingProgress, setSavingProgress] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Load 8-module curriculum
  useEffect(() => {
    let active = true;
    lldService
      .getCurriculum()
      .then((rawMods) => {
        if (!active) return;
        const mods = Array.isArray(rawMods) ? rawMods : [];
        setCurriculum(mods);
        setListError(null);
        const initExpanded: Record<string, boolean> = {};
        mods.forEach((m) => {
          initExpanded[m.id] = true;
        });
        setExpandedTopics(initExpanded);

        // If no concept slug selected, open first lesson cleanly
        if (!conceptId && mods[0]?.concepts?.[0]?.slug) {
          if (embedded) {
            setSelectedSlug(mods[0].concepts[0].slug);
          } else {
            navigate(`/system-design/lld/concepts/${mods[0].concepts[0].slug}`, { replace: true });
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setListError(err instanceof Error ? err.message : 'Unable to load LLD curriculum.');
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load selected concept detail
  useEffect(() => {
    if (!conceptId) return;
    let active = true;
    setLoadingDetail(true);
    setDetailError(null);
    lldService
      .getConceptDetail(conceptId)
      .then((d) => {
        if (!active) return;
        setDetail(d);
        setNotesDraft(d?.notes ?? '');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      })
      .catch((err) => {
        if (active) {
          setDetail(null);
          setDetailError(err instanceof Error ? err.message : 'Unable to load this LLD lesson.');
        }
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [conceptId]);

  const curriculumProgress = useMemo(() => {
    const total = curriculum.reduce((sum, m) => sum + m.totalConcepts, 0);
    const done = curriculum.reduce((sum, m) => sum + m.completedConcepts, 0);
    return { total, done, pct: total > 0 ? Math.round((done * 100) / total) : 0 };
  }, [curriculum]);

  const filteredCurriculum = useMemo(() => {
    const q = searchNav.trim().toLowerCase();
    if (!q) return curriculum;
    return curriculum
      .map((mod) => ({
        ...mod,
        concepts: (mod.concepts ?? []).filter(
          (c) =>
            c.title.toLowerCase().includes(q) ||
            c.summary.toLowerCase().includes(q) ||
            mod.title.toLowerCase().includes(q)
        ),
      }))
      .filter((mod) => mod.concepts.length > 0);
  }, [curriculum, searchNav]);

  const handleToggleComplete = async () => {
    if (!detail) return;
    setSavingProgress(true);
    try {
      const next = !detail.completed;
      await lldService.saveConceptProgress(detail.id, {
        completed: next,
        readingProgressPct: next ? 100 : 50,
        notes: notesDraft,
      });
      setDetail({ ...detail, completed: next, readingProgressPct: next ? 100 : 50 });
      setCurriculum((prev) =>
        prev.map((m) =>
          m.id !== detail.topicId
            ? m
            : {
                ...m,
                completedConcepts: m.completedConcepts + (next ? 1 : -1),
                concepts: m.concepts.map((c) => (c.id === detail.id ? { ...c, completed: next } : c)),
              }
        )
      );
      toast({
        tone: next ? 'success' : 'default',
        title: next ? 'Lesson marked completed' : 'Marked as in progress',
        description: detail.title,
      });
    } catch {
      toast({ tone: 'error', title: 'Failed to save progress' });
    } finally {
      setSavingProgress(false);
    }
  };

  const handleSaveNotes = async () => {
    if (!detail) return;
    setSavingProgress(true);
    try {
      await lldService.saveConceptProgress(detail.id, { notes: notesDraft });
      setDetail({ ...detail, notes: notesDraft });
      toast({ tone: 'success', title: 'Study notes saved to PostgreSQL' });
    } catch {
      toast({ tone: 'error', title: 'Unable to save notes' });
    } finally {
      setSavingProgress(false);
    }
  };

  const handleToggleBookmark = async () => {
    if (!detail) return;
    try {
      const res = await lldService.toggleBookmark({
        itemKey: `lld-concept:${detail.id}`,
        title: detail.title,
        subtitle: `LLD Module ${detail.moduleNumber}: ${detail.topicTitle}`,
        href: `/system-design/lld/concepts/${detail.slug}`,
      });
      setDetail({ ...detail, bookmarked: res.bookmarked });
      setCurriculum((prev) =>
        prev.map((m) => ({
          ...m,
          concepts: m.concepts.map((c) => (c.id === detail.id ? { ...c, bookmarked: res.bookmarked } : c)),
        }))
      );
      toast({
        tone: res.bookmarked ? 'success' : 'default',
        title: res.bookmarked ? 'Bookmarked lesson' : 'Removed bookmark',
        description: detail.title,
      });
    } catch {
      toast({ tone: 'error', title: 'Unable to update bookmark' });
    }
  };

  if (loadingList) return <PageSkeleton />;
  if (listError) {
    return (
      <ErrorState
        title="Unable to load LLD Curriculum"
        description={listError}
        onRetry={() => window.location.reload()}
      />
    );
  }

  const selectConcept = (slug: string) => {
    setMobileNavOpen(false);
    if (embedded) {
      setSelectedSlug(slug);
    } else {
      navigate(`/system-design/lld/concepts/${slug}`);
    }
  };

  const sidebarNav = (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={searchNav}
          onChange={(e) => setSearchNav(e.target.value)}
          placeholder="Search LLD topics..."
          className="h-9 pl-8 text-xs"
        />
      </div>

      <div className="rounded-xl border border-border bg-muted/30 p-3">
        <div className="flex items-center justify-between text-xs font-medium">
          <span className="text-foreground">Lessons Completed</span>
          <span className="text-primary">
            {curriculumProgress.done}/{curriculumProgress.total}
          </span>
        </div>
        <Progress value={curriculumProgress.pct} className="mt-2 h-1.5" />
      </div>

      <nav className="space-y-2" aria-label="LLD Curriculum Navigation">
        {filteredCurriculum.map((mod) => {
          const isOpen = expandedTopics[mod.id] ?? true;
          // Group concepts by categoryGroup when topic has sub-groups (e.g., Design Patterns)
          const groups = new Map<string, typeof mod.concepts>();
          (mod.concepts ?? []).forEach((c) => {
            const g = c.categoryGroup || '';
            if (!groups.has(g)) groups.set(g, []);
            groups.get(g)!.push(c);
          });
          const showSubgroups = groups.size > 1;

          return (
            <div key={mod.id} className="rounded-xl border border-border bg-card/60">
              <button
                type="button"
                onClick={() => setExpandedTopics((prev) => ({ ...prev, [mod.id]: !isOpen }))}
                className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-muted/40"
              >
                <div className="min-w-0">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                    Topic {mod.moduleNumber}
                  </span>
                  <p className="truncate text-xs font-semibold text-foreground">{mod.title}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span>
                    {mod.completedConcepts}/{mod.totalConcepts}
                  </span>
                  {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                </div>
              </button>

              {isOpen && (
                <div className="border-t border-border px-2 py-2 space-y-2">
                  {Array.from(groups.entries()).map(([groupName, items]) => (
                    <div key={groupName || 'default'} className="space-y-0.5">
                      {showSubgroups && groupName && (
                        <p className="px-2 pt-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          {groupName}
                        </p>
                      )}
                      {items.map((c) => {
                        const active = detail?.id === c.id || conceptId === c.slug;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => selectConcept(c.slug)}
                            className={cn(
                              'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors',
                              active
                                ? 'bg-primary/15 font-semibold text-primary'
                                : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                            )}
                          >
                            <CheckCircle2
                              className={cn(
                                'h-3.5 w-3.5 shrink-0',
                                c.completed ? 'text-emerald-500' : 'text-muted-foreground/30'
                              )}
                            />
                            <span className="truncate">{c.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </div>
  );

  return (
    <div className="space-y-4">
      {!embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Breadcrumbs
            items={[
              { label: 'Low-Level Design', href: '/system-design/lld' },
              { label: 'Learn LLD Concepts', href: '/system-design/lld/concepts' },
              ...(detail ? [{ label: detail.title }] : []),
            ]}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="lg:hidden"
            onClick={() => setMobileNavOpen((v) => !v)}
          >
            {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            Topics Menu
          </Button>
        </div>
      ) : (
        <div className="flex items-center justify-end lg:hidden">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setMobileNavOpen((v) => !v)}
          >
            {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            Browse LLD Topics
          </Button>
        </div>
      )}

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="rounded-xl border border-border bg-card p-4 lg:hidden">{sidebarNav}</div>
      )}

      {/* 3-Column Documentation Layout */}
      <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)_210px]">
        {/* Left Sidebar */}
        <aside className="hidden lg:block">
          <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pr-1">{sidebarNav}</div>
        </aside>

        {/* Main Concept Content */}
        <main className="min-w-0 space-y-6">
          {loadingDetail ? (
            <PageSkeleton />
          ) : detailError || !detail || !detail.content ? (
            <ErrorState
              title="Unable to load lesson"
              description={detailError || 'Select a topic from the curriculum sidebar to begin.'}
              onRetry={() => window.location.reload()}
            />
          ) : (
            <>
              {/* Lesson Header */}
              <Card>
                <CardContent className="p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="default">
                        Module {detail.moduleNumber} · {detail.topicTitle}
                      </Badge>
                      {detail.categoryGroup && <Badge variant="outline">{detail.categoryGroup}</Badge>}
                      <Badge variant="outline">{detail.difficulty}</Badge>
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Clock className="h-3.5 w-3.5" /> {detail.readMinutes} min read
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleToggleBookmark()}
                        className={cn(detail.bookmarked && 'border-primary/40 bg-primary/15 text-primary')}
                      >
                        <Bookmark className={cn('h-3.5 w-3.5', detail.bookmarked && 'fill-current')} />
                        {detail.bookmarked ? 'Bookmarked' : 'Bookmark'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={detail.completed ? 'outline' : 'default'}
                        disabled={savingProgress}
                        onClick={() => void handleToggleComplete()}
                        className={cn(detail.completed && 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {detail.completed ? 'Completed' : 'Mark as Completed'}
                      </Button>
                    </div>
                  </div>

                  <h1 className="mt-4 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                    {detail.title}
                  </h1>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">{detail.summary}</p>
                </CardContent>
              </Card>

              {/* Section 1: Introduction & What It Means */}
              <Card id="overview">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <BookOpen className="h-4 w-4 text-primary" />
                    Concept Introduction &amp; What It Means
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 text-sm leading-7 text-foreground/90">
                  <p>{detail.content.introduction}</p>
                  <div className="rounded-xl border border-border bg-muted/30 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-primary">What It Really Means</p>
                    <p className="mt-1.5 text-sm leading-relaxed text-foreground">{detail.content.whatItMeans}</p>
                  </div>
                  {detail.content.realWorldAnalogy && (
                    <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                        Real-World Analogy
                      </p>
                      <p className="mt-1.5 text-sm leading-relaxed text-foreground">{detail.content.realWorldAnalogy}</p>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Section 2: Why It Matters & How It Works */}
              <Card id="how-it-works">
                <CardHeader>
                  <CardTitle className="text-lg">Why It Matters &amp; How It Works</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 text-sm leading-7">
                  <div>
                    <h3 className="font-semibold text-foreground">Why It Is Important</h3>
                    <p className="mt-1 text-muted-foreground">{detail.content.whyImportant}</p>
                  </div>
                  <div>
                    <h3 className="font-semibold text-foreground">Step-by-Step Mechanics</h3>
                    <ol className="mt-2 space-y-2">
                      {(detail.content.howItWorks || []).map((step, i) => (
                        <li key={i} className="flex gap-3 rounded-lg border border-border bg-muted/20 p-3">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                            {i + 1}
                          </span>
                          <span className="text-foreground/90">{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </CardContent>
              </Card>

              {/* Optional Comparison Table */}
              {detail.content.comparisonTable && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-lg">{detail.content.comparisonTable.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b border-border bg-muted/40">
                          {detail.content.comparisonTable.headers.map((h) => (
                            <th key={h} className="px-3 py-2.5 font-semibold text-foreground">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {detail.content.comparisonTable.rows.map((row, ri) => (
                          <tr key={ri} className="border-b border-border/60">
                            {row.map((cell, ci) => (
                              <td
                                key={ci}
                                className={cn(
                                  'px-3 py-2.5 align-top',
                                  ci === 0 ? 'font-semibold text-foreground' : 'text-muted-foreground'
                                )}
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>
              )}

              {/* Section 3: When to Use & When Not to Use */}
              <div id="when-to-use" className="grid gap-4 md:grid-cols-2">
                <Card className="border-emerald-500/25">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base text-emerald-400">When to Use</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-2 text-sm text-foreground/90">
                      {(detail.content.whenToUse || []).map((item, i) => (
                        <li key={i} className="flex gap-2">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>

                <Card className="border-amber-500/25">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base text-amber-400">When NOT to Use</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-2 text-sm text-foreground/90">
                      {(detail.content.whenNotToUse || []).map((item, i) => (
                        <li key={i} className="flex gap-2">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              </div>

              {/* Section 4: Rendered Visual Diagrams */}
              {detail.content.diagrams && detail.content.diagrams.length > 0 && (
                <section id="diagrams" className="space-y-2">
                  <h2 className="text-lg font-semibold text-foreground">Visual UML &amp; Architecture Diagrams</h2>
                  {detail.content.diagrams.map((d, i) => (
                    <MermaidDiagram key={i} title={d.title} caption={d.caption} chart={d.mermaid} />
                  ))}
                </section>
              )}

              {/* Section 5: Java Code Examples */}
              {detail.content.codeExamples && detail.content.codeExamples.length > 0 && (
                <section id="code" className="space-y-2">
                  <h2 className="text-lg font-semibold text-foreground">Production Java Code Examples</h2>
                  {detail.content.codeExamples.map((ex, i) => (
                    <CodeBlock
                      key={i}
                      title={ex.title}
                      filename={ex.filename}
                      language={ex.language || 'java'}
                      code={ex.code}
                    />
                  ))}
                </section>
              )}

              {/* Section 6: Real-World Examples */}
              <Card id="examples">
                <CardHeader>
                  <CardTitle className="text-lg">Real-World Software Engineering Examples</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2.5 text-sm leading-relaxed text-foreground/90">
                    {(detail.content.realWorldExamples || []).map((ex, i) => (
                      <li key={i} className="rounded-lg border border-border bg-muted/20 p-3">
                        {ex}
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>

              {/* Section 7: Advantages, Disadvantages & Common Mistakes */}
              <div id="tradeoffs" className="space-y-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="flex items-center gap-2 text-base text-emerald-400">
                        <ThumbsUp className="h-4 w-4" /> Advantages
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <ul className="list-disc space-y-1.5 pl-5 text-sm text-foreground/90">
                        {(detail.content.advantages || []).map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="flex items-center gap-2 text-base text-rose-400">
                        <ThumbsDown className="h-4 w-4" /> Disadvantages &amp; Trade-offs
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <ul className="list-disc space-y-1.5 pl-5 text-sm text-foreground/90">
                        {(detail.content.disadvantages || []).map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    </CardContent>
                  </Card>
                </div>

                <Card className="border-rose-500/25 bg-rose-500/[0.03]">
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-2 text-base text-rose-400">
                      <AlertTriangle className="h-4 w-4" /> Common Mistakes to Avoid
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="list-disc space-y-1.5 pl-5 text-sm text-foreground/90">
                      {(detail.content.commonMistakes || []).map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              </div>

              {/* Section 8: Interview Relevance, Key Takeaways & External References */}
              <Card id="interview" className="border-primary/25">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Sparkles className="h-4 w-4 text-primary" />
                    Interview Relevance &amp; Key Takeaways
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 text-sm">
                  <div className="rounded-xl border border-primary/20 bg-primary/5 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-primary">In Interviews</p>
                    <p className="mt-1 leading-relaxed text-foreground">{detail.content.interviewRelevance}</p>
                  </div>

                  <div>
                    <p className="mb-2 flex items-center gap-1.5 font-semibold text-foreground">
                      <Lightbulb className="h-4 w-4 text-amber-400" /> Summary &amp; Key Takeaways
                    </p>
                    <ul className="space-y-1.5">
                      {(detail.content.keyTakeaways || []).map((t, i) => (
                        <li key={i} className="flex gap-2 text-foreground/90">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                          <span>{t}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {detail.content.externalResources && detail.content.externalResources.length > 0 && (
                    <div className="border-t border-border pt-3">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        External Reference Reading
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {detail.content.externalResources.map((r) => (
                          <a
                            key={r.url}
                            href={r.url}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/30 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                          >
                            <span>{r.title}</span>
                            <span className="text-muted-foreground">({r.source})</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Section 9: Personal Notes persisted to PostgreSQL */}
              <Card id="notes">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Personal Revision Notes</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <textarea
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    rows={3}
                    placeholder="Jot down interview takeaways, mnemonics, or code snippets to remember..."
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                  <div className="flex justify-end">
                    <Button size="sm" variant="outline" disabled={savingProgress} onClick={() => void handleSaveNotes()}>
                      <Save className="h-3.5 w-3.5" /> Save Notes
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* Previous / Next Navigation Footer */}
              <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
                {detail.previousConcept ? (
                  <button
                    type="button"
                    onClick={() => selectConcept(detail.previousConcept!.slug)}
                    className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-3 text-left transition-colors hover:border-primary/40"
                  >
                    <ArrowLeft className="h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="text-[11px] text-muted-foreground">Previous Lesson</p>
                      <p className="text-sm font-semibold text-foreground">{detail.previousConcept.title}</p>
                    </div>
                  </button>
                ) : (
                  <div />
                )}

                {detail.nextConcept && (
                  <button
                    type="button"
                    onClick={() => selectConcept(detail.nextConcept!.slug)}
                    className="flex items-center justify-end gap-2 rounded-xl border border-border bg-card px-4 py-3 text-right transition-colors hover:border-primary/40"
                  >
                    <div>
                      <p className="text-[11px] text-muted-foreground">Next Lesson</p>
                      <p className="text-sm font-semibold text-foreground">{detail.nextConcept.title}</p>
                    </div>
                    <ArrowRight className="h-4 w-4 text-primary" />
                  </button>
                )}
              </div>
            </>
          )}
        </main>

        {/* Right Sticky Table of Contents (Desktop XL) */}
        <aside className="hidden xl:block">
          <div className="sticky top-20 space-y-4">
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">On This Page</p>
              <ul className="mt-3 space-y-2 text-xs">
                {TOC_SECTIONS.map((s) => (
                  <li key={s.id}>
                    <a
                      href={`#${s.id}`}
                      className="block text-muted-foreground transition-colors hover:text-primary"
                    >
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 text-xs space-y-2">
              <p className="font-semibold text-foreground">Ready to Apply?</p>
              <Link to="/system-design/lld/interview-prep" className="block text-primary hover:underline">
                → Practice LLD Interview Q&amp;A
              </Link>
              <Link to="/system-design/lld/examples" className="block text-primary hover:underline">
                → Study 14 Real-World Examples
              </Link>
              <Link to="/system-design/lld/practice" className="block text-primary hover:underline">
                → Take LLD Practice Quizzes
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
