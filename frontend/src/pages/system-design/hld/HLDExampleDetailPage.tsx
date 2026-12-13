import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Eye,
  EyeOff,
  HelpCircle,
  Lightbulb,
  Lock,
  Scale,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { Breadcrumbs } from '@/components/common/Breadcrumbs';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { HldCodeBlock } from '@/components/hld/HldCodeBlock';
import { HldDesignSubmissionPanel } from '@/components/hld/HldDesignSubmissionPanel';
import { HldMermaidDiagram } from '@/components/hld/HldMermaidDiagram';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { hldService, type HldDesignExampleDetail } from '@/services/hldService';
import { useToast } from '@/store/toastStore';
import type { Difficulty } from '@/types';
import { cn } from '@/utils/cn';

const STEP_ANCHORS = [
  { id: 'step-1', num: 1, label: '1. Problem Understanding' },
  { id: 'step-2', num: 2, label: '2. Capacity Estimation' },
  { id: 'step-3', num: 3, label: '3. API Design' },
  { id: 'step-4', num: 4, label: '4. Database Design' },
  { id: 'step-5', num: 5, label: '5. High-Level Architecture' },
  { id: 'step-6', num: 6, label: '6. Data Flow' },
  { id: 'step-7', num: 7, label: '7. Scalability' },
  { id: 'step-8', num: 8, label: '8. Reliability' },
  { id: 'step-9', num: 9, label: '9. Trade-offs' },
  { id: 'step-10', num: 10, label: '10. Interview Discussion' },
  { id: 'practice-submit', num: 11, label: 'Submit Your Architecture' },
];

export default function HLDExampleDetailPage({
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

  const [detail, setDetail] = useState<HldDesignExampleDetail | null>(null);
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
    hldService
      .getDesignExampleDetail(exampleId)
      .then((d) => {
        if (active) {
          setDetail(d);
          if (d?.completed) {
            setSolutionRevealed(true);
          }
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      })
      .catch((err) => {
        if (active) {
          setDetail(null);
          setError(err instanceof Error ? err.message : 'Unable to load HLD case study.');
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
      await hldService.saveExampleProgress(detail.id, { completed: next, currentStep: next ? 10 : 5 });
      setDetail({ ...detail, completed: next, currentStep: next ? 10 : 5 });
      toast({
        tone: next ? 'success' : 'default',
        title: next ? 'System design marked completed' : 'Marked as in progress',
      });
    } catch {
      toast({ tone: 'error', title: 'Failed to save completion status' });
    } finally {
      setSaving(false);
    }
  };

  const handleTrackStep = async (stepNum: number) => {
    if (!detail || stepNum > 10 || stepNum <= detail.currentStep) return;
    try {
      await hldService.saveExampleProgress(detail.id, { currentStep: stepNum });
      setDetail((prev) => (prev ? { ...prev, currentStep: stepNum } : prev));
    } catch {
      // silent step checkpoint
    }
  };

  const handleToggleBookmark = async () => {
    if (!detail) return;
    try {
      const res = await hldService.toggleBookmark({
        itemKey: `hld-example:${detail.id}`,
        title: detail.title,
        subtitle: `Real-World HLD Walkthrough (${detail.difficulty})`,
        href: `/system-design/hld/examples/${detail.slug}`,
      });
      setDetail({ ...detail, bookmarked: res.bookmarked });
      toast({
        tone: res.bookmarked ? 'success' : 'default',
        title: res.bookmarked ? 'Bookmarked system design' : 'Bookmark removed',
      });
    } catch {
      toast({ tone: 'error', title: 'Unable to update bookmark' });
    }
  };

  if (loading) return <PageSkeleton />;
  if (error || !detail || !detail.walkthrough) {
    return (
      <ErrorState
        title="Unable to load HLD System Design"
        description={error || 'The requested system design walkthrough could not be loaded.'}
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
              { label: 'High-Level Design', href: '/system-design/hld' },
              { label: 'Practice HLD Questions', href: '/system-design/hld?tab=questions' },
              { label: detail.title },
            ]}
          />
        ) : (
          <span className="text-xs font-medium text-muted-foreground">
            Practice HLD Questions · {detail.title}
          </span>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={() => (onBack ? onBack() : navigate('/system-design/hld?tab=questions'))}
        >
          <ArrowLeft className="h-3.5 w-3.5" /> All HLD Questions
        </Button>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_235px]">
        <div className="min-w-0 space-y-6">
          {/* Header */}
          <Card>
            <CardContent className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="default">10-Step HLD Architecture Walkthrough</Badge>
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

          {/* Step 1: Problem Understanding */}
          <Card id="step-1">
            <CardHeader>
              <CardTitle className="text-lg">Step 1 — Problem Understanding &amp; Scope</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="rounded-xl border border-border bg-muted/25 p-3.5 text-sm leading-relaxed text-foreground">
                {w.step1ProblemUnderstanding.problemStatement}
              </p>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">Functional Requirements</p>
                  <ul className="list-disc space-y-1.5 pl-5 text-sm text-foreground/90">
                    {w.step1ProblemUnderstanding.functionalRequirements.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-sky-400">
                      Non-Functional Requirements
                    </p>
                    <ul className="list-disc space-y-1.5 pl-5 text-sm text-foreground/90">
                      {w.step1ProblemUnderstanding.nonFunctionalRequirements.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-1.5 rounded-lg border border-border bg-muted/25 p-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Scope &amp; Assumptions
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                      {w.step1ProblemUnderstanding.scopeAndAssumptions.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
              {/* Design Expectations, Scale Assumptions & Evaluation Rubric */}
              <div className="grid gap-3 border-t border-border pt-4 md:grid-cols-2">
                <div className="rounded-xl border border-border bg-muted/20 p-3.5 text-xs space-y-1.5">
                  <p className="font-semibold text-foreground">Architecture Expectations</p>
                  <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                    <li>Define clear REST/gRPC API contracts, auth, and idempotency semantics.</li>
                    <li>Outline high-level services, load balancing, CDN/caching, and async messaging.</li>
                    <li>Justify SQL vs NoSQL database choice, schema, indexing, and sharding/replication.</li>
                    <li>Address bottlenecks, single points of failure, and graceful degradation.</li>
                  </ul>
                </div>
                <div className="rounded-xl border border-border bg-muted/20 p-3.5 text-xs space-y-1.5">
                  <p className="font-semibold text-foreground">Scale Assumptions &amp; Evaluation Rubric</p>
                  <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                    {w.step2CapacityEstimation.assumptions.slice(0, 3).map((a, idx) => (
                      <li key={idx}>{a}</li>
                    ))}
                    <li>Evaluated on clarity of trade-offs, capacity math, data model, and reliability.</li>
                  </ul>
                </div>
              </div>

              {/* Progressive Hints */}
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                    <Lightbulb className="h-3.5 w-3.5" />
                    Need a Hint? View Architecture Pointers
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
                      Core architectural building blocks to consider:{' '}
                      <strong>{detail.conceptsCovered.join(', ')}</strong>.
                    </li>
                    <li>
                      Start by separating the read path and write path, then identify which tier needs caching or async queues.
                    </li>
                    <li>
                      Consider how data is partitioned across shards and what happens when a downstream dependency slows down.
                    </li>
                  </ul>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Attempt Architecture Workspace FIRST before revealing solution */}
          <section id="practice-submit" className="space-y-3">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-primary" />
              <h2 className="text-lg font-semibold text-foreground">
                Attempt Your Architecture for {detail.title}
              </h2>
            </div>
            <HldDesignSubmissionPanel exampleId={detail.id} systemTitle={detail.title} />
          </section>

          {/* Reference Architecture Solution Gate */}
          <Card className="border-sky-500/30 bg-sky-500/[0.04]">
            <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  {solutionRevealed ? (
                    <Sparkles className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  ) : (
                    <Lock className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  )}
                  {solutionRevealed
                    ? 'Suggested HLD Architecture Unlocked'
                    : 'Suggested Architecture Hidden Until You Attempt'}
                </div>
                <p className="text-xs text-muted-foreground">
                  {solutionRevealed
                    ? 'Compare your capacity math, APIs, database design, diagrams, and trade-offs with the reference solution below.'
                    : 'Sketch and submit your architecture above first to sharpen system design instincts. Reveal the full 10-step blueprint whenever you are ready.'}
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
                    <EyeOff className="h-3.5 w-3.5" /> Hide Suggested Architecture
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" /> Reveal Suggested Approach
                  </>
                )}
              </Button>
            </CardContent>
          </Card>

          {solutionRevealed && (
          <>
          {/* Step 2: Capacity Estimation */}
          <Card id="step-2">
            <CardHeader>
              <CardTitle className="text-lg">Step 2 — Back-of-the-Envelope Capacity Estimation</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs text-muted-foreground">
                <p className="mb-1 font-semibold text-foreground">Baseline Assumptions:</p>
                <ul className="list-disc space-y-1 pl-4">
                  {w.step2CapacityEstimation.assumptions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      <th className="px-3 py-2 font-semibold">Metric</th>
                      <th className="px-3 py-2 font-semibold">Calculation</th>
                      <th className="px-3 py-2 font-semibold">Estimated Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {w.step2CapacityEstimation.metrics.map((m, i) => (
                      <tr key={i} className="border-b border-border/60">
                        <td className="px-3 py-2 font-semibold text-foreground">{m.metric}</td>
                        <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{m.calculation}</td>
                        <td className="px-3 py-2 font-semibold text-sky-400">{m.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-xl border border-primary/25 bg-primary/5 p-3.5 text-sm text-foreground">
                <strong>Engineering Takeaway:</strong> {w.step2CapacityEstimation.summary}
              </div>
            </CardContent>
          </Card>

          {/* Step 3: API Design */}
          <Card id="step-3">
            <CardHeader>
              <CardTitle className="text-lg">Step 3 — API Contracts, Authentication &amp; Idempotency</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-xl border border-border bg-muted/20 p-3 text-xs">
                  <p className="font-semibold text-primary">Authentication &amp; Security</p>
                  <p className="mt-1 text-muted-foreground">{w.step3ApiDesign.authentication}</p>
                </div>
                <div className="rounded-xl border border-border bg-muted/20 p-3 text-xs">
                  <p className="font-semibold text-emerald-400">Idempotency Guarantee</p>
                  <p className="mt-1 text-muted-foreground">{w.step3ApiDesign.idempotency}</p>
                </div>
              </div>

              <div className="space-y-4">
                {w.step3ApiDesign.endpoints.map((ep, i) => (
                  <div key={i} className="space-y-2 rounded-xl border border-border bg-muted/15 p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="default" className="font-mono">
                        {ep.method}
                      </Badge>
                      <code className="font-mono text-xs font-semibold text-foreground sm:text-sm">{ep.path}</code>
                    </div>
                    <p className="text-xs text-muted-foreground">{ep.purpose}</p>
                    <div className="grid gap-3 lg:grid-cols-2">
                      <HldCodeBlock filename="Request" language="json" code={ep.requestExample} />
                      <HldCodeBlock filename="Response" language="json" code={ep.responseExample} />
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Step 4: Database Design */}
          <Card id="step-4">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Database className="h-4 w-4 text-sky-400" />
                Step 4 — Database Selection, Schema, Partitioning &amp; Replication
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <p className="leading-relaxed text-foreground/90">{w.step4DatabaseDesign.selectionRationale}</p>

              <div className="grid gap-3 md:grid-cols-3">
                {w.step4DatabaseDesign.engines.map((eng) => (
                  <div key={eng.engine} className="rounded-xl border border-border bg-muted/20 p-3.5 text-xs">
                    <p className="font-bold text-sky-400">{eng.engine}</p>
                    <p className="mt-0.5 font-medium text-foreground">{eng.role}</p>
                    <p className="mt-1.5 leading-relaxed text-muted-foreground">{eng.why}</p>
                  </div>
                ))}
              </div>

              <HldCodeBlock
                filename={`${detail.slug}-schema.sql`}
                title="Primary Schema & Storage Specification"
                language="sql"
                code={w.step4DatabaseDesign.schemaSql}
              />

              <div className="grid gap-3 md:grid-cols-3 text-xs">
                <div className="rounded-xl border border-border bg-muted/20 p-3">
                  <p className="font-semibold text-foreground">Indexing Strategy</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-muted-foreground">
                    {w.step4DatabaseDesign.indexes.map((ix, i) => (
                      <li key={i}>{ix}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-border bg-muted/20 p-3">
                  <p className="font-semibold text-foreground">Partitioning / Sharding</p>
                  <p className="mt-1.5 leading-relaxed text-muted-foreground">
                    {w.step4DatabaseDesign.partitioningStrategy}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-muted/20 p-3">
                  <p className="font-semibold text-foreground">Replication &amp; Durability</p>
                  <p className="mt-1.5 leading-relaxed text-muted-foreground">
                    {w.step4DatabaseDesign.replicationStrategy}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Step 5: High-Level Architecture */}
          <Card id="step-5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Cpu className="h-4 w-4 text-primary" />
                Step 5 — High-Level System Architecture
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <p className="leading-relaxed text-foreground/90">{w.step5HighLevelArchitecture.overview}</p>

              <HldMermaidDiagram
                title={`${detail.title} — High-Level Architecture Diagram`}
                chart={w.step5HighLevelArchitecture.architectureDiagramMermaid}
              />

              <div className="grid gap-3 md:grid-cols-2">
                {w.step5HighLevelArchitecture.components.map((comp) => (
                  <div key={comp.name} className="rounded-xl border border-border bg-muted/20 p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-foreground">{comp.name}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {comp.communication}
                      </Badge>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-muted-foreground">{comp.responsibility}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Step 6: Data Flow */}
          <Card id="step-6">
            <CardHeader>
              <CardTitle className="text-lg">Step 6 — End-to-End Request &amp; Data Flow</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <p className="text-muted-foreground">{w.step6DataFlow.description}</p>
              <HldMermaidDiagram
                title={`${detail.title} — Request Lifecycle Sequence Diagram`}
                chart={w.step6DataFlow.sequenceDiagramMermaid}
              />
              <ol className="space-y-2">
                {w.step6DataFlow.steps.map((st, i) => (
                  <li key={i} className="rounded-lg border border-border bg-muted/20 p-3 text-sm text-foreground/90">
                    {st}
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>

          {/* Step 7: Scalability */}
          <Card id="step-7">
            <CardHeader>
              <CardTitle className="text-lg">Step 7 — Scalability &amp; Bottleneck Engineering</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-3">
              {w.step7Scalability.strategies.map((s) => (
                <div key={s.dimension} className="rounded-xl border border-border bg-muted/20 p-4 text-xs">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">{s.dimension}</p>
                  <p className="mt-1 text-sm font-bold text-foreground">{s.approach}</p>
                  <p className="mt-1.5 leading-relaxed text-muted-foreground">{s.detail}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Step 8: Reliability */}
          <Card id="step-8">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <ShieldAlert className="h-4 w-4 text-amber-400" />
                Step 8 — Reliability, Failure Scenarios &amp; Recovery
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30">
                    <th className="px-3 py-2 font-semibold">Failure Scenario</th>
                    <th className="px-3 py-2 font-semibold">Detection</th>
                    <th className="px-3 py-2 font-semibold">Mitigation</th>
                    <th className="px-3 py-2 font-semibold">Recovery</th>
                  </tr>
                </thead>
                <tbody>
                  {w.step8Reliability.failureScenarios.map((f, i) => (
                    <tr key={i} className="border-b border-border/60 align-top">
                      <td className="px-3 py-2.5 font-semibold text-foreground">{f.failure}</td>
                      <td className="px-3 py-2.5 text-muted-foreground">{f.detection}</td>
                      <td className="px-3 py-2.5 text-foreground/90">{f.mitigation}</td>
                      <td className="px-3 py-2.5 text-emerald-400">{f.recovery}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          {/* Step 9: Trade-offs */}
          <Card id="step-9">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Scale className="h-4 w-4 text-sky-400" />
                Step 9 — Architectural Trade-Offs &amp; Alternatives
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {w.step9Tradeoffs.map((t, i) => (
                <div key={i} className="space-y-1.5 rounded-xl border border-border bg-muted/20 p-4">
                  <p className="font-semibold text-foreground">{t.decision}</p>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
                      Chosen: {t.chosen}
                    </Badge>
                    <Badge variant="outline" className="text-muted-foreground">
                      Alternative: {t.alternative}
                    </Badge>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">{t.rationale}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Step 10: Interview Discussion */}
          <Card id="step-10" className="border-primary/25">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <HelpCircle className="h-4 w-4 text-primary" />
                Step 10 — Interview Follow-Ups &amp; Strong Sample Answers
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {w.step10InterviewDiscussion.map((item, i) => (
                <div key={i} className="space-y-1.5 rounded-xl border border-border bg-muted/20 p-4 text-sm">
                  <p className="font-semibold text-primary">Q: {item.question}</p>
                  <p className="leading-relaxed text-foreground/90">{item.strongAnswer}</p>
                </div>
              ))}
            </CardContent>
          </Card>
          </>
          )}
        </div>

        {/* Right Sticky 10-Step Index */}
        <aside className="hidden xl:block">
          <div className="sticky top-20 rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              10-Step Blueprint
            </p>
            <ul className="mt-3 space-y-2 text-xs">
              {STEP_ANCHORS.map((s) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    onClick={() => void handleTrackStep(s.num)}
                    className="block text-muted-foreground transition-colors hover:text-primary"
                  >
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
