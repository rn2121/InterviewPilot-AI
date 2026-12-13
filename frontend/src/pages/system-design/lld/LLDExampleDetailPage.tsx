import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Lightbulb,
  Lock,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { Breadcrumbs } from '@/components/common/Breadcrumbs';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { CodeBlock } from '@/components/lld/CodeBlock';
import { MermaidDiagram } from '@/components/lld/MermaidDiagram';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SystemDesignSubmissionPanel } from '@/features/system-design/SystemDesignSubmissionPanel';
import { lldService, type LldDesignExampleDetail } from '@/services/lldService';
import { useToast } from '@/store/toastStore';
import type { Difficulty } from '@/types';
import { cn } from '@/utils/cn';

const STEP_ANCHORS = [
  { id: 'step-1', label: '1. Requirements' },
  { id: 'step-2', label: '2. Entities & Classes' },
  { id: 'step-3', label: '3. Relationships' },
  { id: 'step-4', label: '4. SOLID Principles' },
  { id: 'step-5', label: '5. Design Patterns' },
  { id: 'step-6', label: '6. UML Class Diagram' },
  { id: 'step-7', label: '7. Sequence Diagram' },
  { id: 'step-8', label: '8. Java Code' },
  { id: 'step-9', label: '9. Trade-offs' },
  { id: 'step-10', label: '10. Interview Discussion' },
  { id: 'practice-submit', label: 'Submit Your Design' },
];

export default function LLDExampleDetailPage({
  embedded = false,
  exampleSlug,
  onBack,
}: {
  embedded?: boolean;
  exampleSlug?: string;
  onBack?: () => void;
}) {
  const { exampleId: routeExampleId } = useParams<{ exampleId: string }>();
  const exampleId = exampleSlug ?? routeExampleId;
  const navigate = useNavigate();
  const { toast } = useToast();

  const [detail, setDetail] = useState<LldDesignExampleDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showHints, setShowHints] = useState(false);
  const [solutionRevealed, setSolutionRevealed] = useState(false);

  useEffect(() => {
    if (!exampleId) return;
    let active = true;
    setLoading(true);
    setError(null);
    setShowHints(false);
    setSolutionRevealed(false);
    lldService
      .getDesignExampleDetail(exampleId)
      .then((d) => {
        if (active) {
          setDetail(d);
          if (d?.completed) {
            setSolutionRevealed(true);
          }
        }
      })
      .catch((err) => {
        if (active) {
          setDetail(null);
          setError(err instanceof Error ? err.message : 'Unable to load LLD case study.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [exampleId]);

  const handleToggleCompleted = async () => {
    if (!detail) return;
    setSaving(true);
    try {
      const next = !detail.completed;
      await lldService.saveExampleProgress(detail.id, { completed: next, currentStep: next ? 10 : 5 });
      setDetail({ ...detail, completed: next, currentStep: next ? 10 : 5 });
      toast({
        tone: next ? 'success' : 'default',
        title: next ? 'Case study marked completed' : 'Marked as in progress',
      });
    } catch {
      toast({ tone: 'error', title: 'Failed to save completion status' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBookmark = async () => {
    if (!detail) return;
    try {
      const res = await lldService.toggleBookmark({
        itemKey: `lld-example:${detail.id}`,
        title: detail.title,
        subtitle: `Real-World LLD Walkthrough (${detail.difficulty})`,
        href: `/system-design/lld/examples/${detail.slug}`,
      });
      setDetail({ ...detail, bookmarked: res.bookmarked });
      toast({
        tone: res.bookmarked ? 'success' : 'default',
        title: res.bookmarked ? 'Bookmarked case study' : 'Bookmark removed',
      });
    } catch {
      toast({ tone: 'error', title: 'Unable to update bookmark' });
    }
  };

  if (loading) return <PageSkeleton />;
  if (error || !detail || !detail.walkthrough) {
    return (
      <ErrorState
        title="Unable to load LLD Case Study"
        description={error || 'The requested design example could not be loaded.'}
        onRetry={() => window.location.reload()}
      />
    );
  }

  const w = detail.walkthrough;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!embedded ? (
          <Breadcrumbs
            items={[
              { label: 'Low-Level Design', href: '/system-design/lld' },
              { label: 'Practice LLD Questions', href: '/system-design/lld?tab=questions' },
              { label: detail.title },
            ]}
          />
        ) : (
          <span className="text-xs font-medium text-muted-foreground">
            Practice LLD Questions · {detail.title}
          </span>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={() => (onBack ? onBack() : navigate('/system-design/lld?tab=questions'))}
        >
          <ArrowLeft className="h-3.5 w-3.5" /> All LLD Questions
        </Button>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_220px]">
        <div className="min-w-0 space-y-6">
          {/* Header */}
          <Card>
            <CardContent className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="default">10-Step LLD Case Study</Badge>
                  <DifficultyBadge difficulty={detail.difficulty as Difficulty} />
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="h-3.5 w-3.5" /> {detail.estimatedMinutes} min
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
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
                    disabled={saving}
                    onClick={() => void handleToggleCompleted()}
                    className={cn(detail.completed && 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400')}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {detail.completed ? 'Completed' : 'Mark Completed'}
                  </Button>
                </div>
              </div>
              <h1 className="mt-4 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{detail.title}</h1>
              <p className="mt-1.5 text-sm text-muted-foreground">{detail.subtitle}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {detail.conceptsCovered.map((c) => (
                  <Badge key={c} variant="outline">
                    {c}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Step 1: Requirements & Problem Brief */}
          <Card id="step-1">
            <CardHeader>
              <CardTitle className="text-lg">Problem Statement, Requirements &amp; Clarifying Scope</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">Functional Requirements</p>
                  <ul className="list-disc space-y-1.5 pl-5 text-sm text-foreground/90">
                    {w.step1Requirements.functional.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                      Non-Functional Requirements
                    </p>
                    <ul className="list-disc space-y-1.5 pl-5 text-sm text-foreground/90">
                      {w.step1Requirements.nonFunctional.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-1.5 rounded-xl border border-border bg-muted/30 p-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Clarifying Questions &amp; Assumptions
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                      {w.step1Requirements.assumptions.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              {/* Design Expectations & Evaluation Criteria */}
              <div className="grid gap-3 border-t border-border pt-4 md:grid-cols-2">
                <div className="rounded-xl border border-border bg-muted/20 p-3.5 text-xs space-y-1.5">
                  <p className="font-semibold text-foreground">Design Expectations</p>
                  <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                    <li>Identify core domain entities, interfaces, and clear single responsibilities.</li>
                    <li>Define class relationships (composition vs aggregation) and cardinalities.</li>
                    <li>Apply SOLID principles and justify design patterns where variation exists.</li>
                    <li>Handle concurrency, invalid state transitions, and extensibility cleanly.</li>
                  </ul>
                </div>
                <div className="rounded-xl border border-border bg-muted/20 p-3.5 text-xs space-y-1.5">
                  <p className="font-semibold text-foreground">Evaluation Criteria</p>
                  <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                    <li>Clarity of class model and separation of concerns.</li>
                    <li>Correct use of abstractions, interfaces, and extensibility hooks.</li>
                    <li>Thread-safety and edge-case handling under realistic usage.</li>
                    <li>Ability to articulate trade-offs clearly during follow-ups.</li>
                  </ul>
                </div>
              </div>

              {/* Progressive Hints */}
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                    <Lightbulb className="h-3.5 w-3.5" />
                    Need a Nudge? View Design Hints
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowHints((v) => !v)}
                  >
                    {showHints ? 'Hide Hints' : 'Show Hints'}
                  </Button>
                </div>
                {showHints && (
                  <ul className="mt-2.5 list-disc space-y-1 pl-5 text-xs text-foreground/85">
                    <li>
                      Key concepts &amp; patterns to consider:{' '}
                      <strong>{detail.conceptsCovered.join(', ')}</strong>.
                    </li>
                    {w.step4Solid.slice(0, 2).map((s) => (
                      <li key={s.principle}>
                        Think about <strong>{s.principle}</strong>: how can you isolate changing rules without modifying core orchestrators?
                      </li>
                    ))}
                    <li>
                      Sketch the primary workflow end-to-end before writing class method signatures.
                    </li>
                  </ul>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Attempt Workspace FIRST before revealing full reference solution */}
          <section id="practice-submit" className="space-y-3">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-primary" />
              <h2 className="text-lg font-semibold text-foreground">
                Attempt Your Design for {detail.title}
              </h2>
            </div>
            <SystemDesignSubmissionPanel problemId={detail.problemId} trackLabel="LLD" />
          </section>

          {/* Reference Solution Reveal Gate */}
          <Card className="border-primary/30 bg-primary/[0.04]">
            <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  {solutionRevealed ? (
                    <Sparkles className="h-4 w-4 text-primary" />
                  ) : (
                    <Lock className="h-4 w-4 text-primary" />
                  )}
                  {solutionRevealed
                    ? 'Reference LLD Walkthrough Unlocked'
                    : 'Reference Solution Hidden Until You Attempt'}
                </div>
                <p className="text-xs text-muted-foreground">
                  {solutionRevealed
                    ? 'Compare your class model, patterns, diagrams, and trade-offs with the reference solution below.'
                    : 'Draft your classes and submit your attempt above first to build interview recall. Reveal the full UML, Java code, and trade-offs whenever you are ready.'}
                </p>
              </div>
              <Button
                type="button"
                variant={solutionRevealed ? 'outline' : 'default'}
                size="sm"
                className="shrink-0"
                onClick={() => setSolutionRevealed((v) => !v)}
              >
                {solutionRevealed ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" /> Hide Reference Solution
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" /> Reveal Suggested Solution
                  </>
                )}
              </Button>
            </CardContent>
          </Card>

          {solutionRevealed && (
          <>
          {/* Step 2: Entities & Classes */}
          <Card id="step-2">
            <CardHeader>
              <CardTitle className="text-lg">Step 2 — Identify Entities, Classes &amp; Responsibilities</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-2">
              {w.step2Entities.map((ent) => (
                <div key={ent.name} className="rounded-xl border border-border bg-muted/20 p-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-foreground">{ent.name}</span>
                    <Badge variant="outline">{ent.kind}</Badge>
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">{ent.responsibility}</p>
                  {ent.attributes.length > 0 && (
                    <p className="mt-2 font-mono text-[11px] text-slate-400">
                      Fields: {ent.attributes.join(', ')}
                    </p>
                  )}
                  {ent.methods.length > 0 && (
                    <p className="mt-1 font-mono text-[11px] text-sky-400">
                      Methods: {ent.methods.join(', ')}
                    </p>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Step 3: Relationships */}
          <Card id="step-3">
            <CardHeader>
              <CardTitle className="text-lg">Step 3 — Define Class Relationships</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30">
                    <th className="px-3 py-2 font-semibold">From</th>
                    <th className="px-3 py-2 font-semibold">To</th>
                    <th className="px-3 py-2 font-semibold">Relationship</th>
                    <th className="px-3 py-2 font-semibold">Cardinality</th>
                    <th className="px-3 py-2 font-semibold">Design Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {w.step3Relationships.map((r, i) => (
                    <tr key={i} className="border-b border-border/60">
                      <td className="px-3 py-2 font-mono font-medium">{r.from}</td>
                      <td className="px-3 py-2 font-mono font-medium">{r.to}</td>
                      <td className="px-3 py-2 text-primary">{r.type}</td>
                      <td className="px-3 py-2 font-mono">{r.cardinality}</td>
                      <td className="px-3 py-2 text-muted-foreground">{r.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          {/* Step 4 & Step 5: SOLID + Design Patterns */}
          <div className="grid gap-4 md:grid-cols-2">
            <Card id="step-4">
              <CardHeader>
                <CardTitle className="text-base">Step 4 — Applying SOLID Principles</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {w.step4Solid.map((s) => (
                  <div key={s.principle} className="rounded-lg border border-border bg-muted/20 p-3">
                    <p className="font-semibold text-primary">{s.principle}</p>
                    <p className="mt-1 text-xs leading-relaxed text-foreground/90">{s.application}</p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card id="step-5">
              <CardHeader>
                <CardTitle className="text-base">Step 5 — Domain-Appropriate Design Patterns</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {w.step5Patterns.map((p) => (
                  <div key={p.pattern} className="rounded-lg border border-border bg-muted/20 p-3">
                    <p className="font-semibold text-emerald-400">{p.pattern}</p>
                    <p className="mt-1 text-xs leading-relaxed text-foreground/90">{p.why}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          {/* Step 6: UML Class Diagram */}
          <section id="step-6">
            <h2 className="text-lg font-semibold text-foreground">Step 6 — Complete UML Class Diagram</h2>
            <MermaidDiagram title={`${detail.title} — UML Class Diagram`} chart={w.step6ClassDiagram} />
          </section>

          {/* Step 7: Sequence Diagram */}
          <section id="step-7">
            <h2 className="text-lg font-semibold text-foreground">Step 7 — Critical Workflow Sequence Diagram</h2>
            <p className="mt-1 text-sm text-muted-foreground">{w.step7SequenceDescription}</p>
            <MermaidDiagram title={`${detail.title} — Sequence Flow`} chart={w.step7SequenceDiagram} />
          </section>

          {/* Step 8: Java Implementation */}
          <section id="step-8">
            <h2 className="text-lg font-semibold text-foreground">Step 8 — Structured Java Implementation</h2>
            <CodeBlock
              filename={`${detail.slug.replace(/-/g, '_')}.java`}
              title="Clean idiomatic Java design"
              code={w.step8JavaCode}
            />
          </section>

          {/* Step 9: Design Trade-offs */}
          <Card id="step-9">
            <CardHeader>
              <CardTitle className="text-lg">Step 9 — Engineering Design Trade-offs</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {w.step9Tradeoffs.map((t, i) => (
                <div key={i} className="rounded-xl border border-border bg-muted/20 p-4">
                  <p className="font-semibold text-foreground">{t.decision}</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t.rationale}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Step 10: Interview Discussion */}
          <Card id="step-10" className="border-primary/25">
            <CardHeader>
              <CardTitle className="text-lg">Step 10 — Interview Follow-ups &amp; Challenges</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2.5 text-sm text-foreground/90">
                {w.step10InterviewDiscussion.map((item, i) => (
                  <li key={i} className="rounded-lg border border-border bg-muted/20 p-3 leading-relaxed">
                    {item}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          </>
          )}
        </div>

        {/* Sticky Step Index */}
        <aside className="hidden xl:block">
          <div className="sticky top-20 rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Walkthrough Steps</p>
            <ul className="mt-3 space-y-2 text-xs">
              {STEP_ANCHORS.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="block text-muted-foreground transition-colors hover:text-primary">
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
