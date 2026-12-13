import {
  Calculator,
  CheckCircle2,
  Clock,
  Database,
  Scale,
  Server,
  TrendingUp,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { BookmarkButton } from '@/components/common/BookmarkButton';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { getHLDProblemById } from '@/data/systemDesignData';
import { DiagramCanvas } from '@/features/system-design/DiagramCanvas';
import { SystemDesignSubmissionPanel } from '@/features/system-design/SystemDesignSubmissionPanel';
import { useAppStore } from '@/store/appStore';
import { useToast } from '@/store/toastStore';

export default function HLDProblemDetailPage() {
  const { problemId = '' } = useParams<{ problemId: string }>();
  const problem = getHLDProblemById(problemId);

  const completedIds = useAppStore((s) => s.completedSystemDesignIds);
  const toggleComplete = useAppStore((s) => s.toggleSystemDesignComplete);
  const { toast } = useToast();

  if (!problem) {
    return (
      <ErrorState
        title="HLD architecture problem not found"
        description="Return to the HLD Dashboard to pick a design problem."
      />
    );
  }

  const isDone = completedIds.includes(problem.id);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title={problem.title}
        description={problem.problemStatement}
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'System Design', href: '/system-design' },
          { label: 'High Level Design (HLD)', href: '/system-design/hld' },
          { label: problem.title },
        ]}
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent">HLD</Badge>
            <DifficultyBadge difficulty={problem.difficulty} />
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5" /> ~{problem.estimatedMinutes} min
            </span>
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <BookmarkButton
              size="sm"
              item={{
                id: `sd-${problem.id}`,
                title: `HLD: ${problem.title}`,
                module: 'System Design',
                subtitle: problem.subtitle,
                href: `/system-design/hld/problems/${problem.id}`,
              }}
            />
            <Button
              size="sm"
              variant={isDone ? 'outline' : 'gradient'}
              onClick={() => {
                toggleComplete(problem.id, `HLD: ${problem.title}`);
                toast({
                  tone: isDone ? 'default' : 'success',
                  title: isDone ? 'Marked incomplete' : 'HLD Architecture marked completed',
                  description: problem.title,
                });
              }}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {isDone ? 'Completed' : 'Mark Completed'}
            </Button>
          </div>
        }
      />

      {/* Functional & Non-Functional Requirements */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-5 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
            Functional Requirements
          </h3>
          <ul className="space-y-2 text-xs leading-relaxed text-muted-foreground">
            {problem.functionalRequirements.map((r, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-5 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A78BFA]">
            Non-Functional Requirements
          </h3>
          <ul className="space-y-2 text-xs leading-relaxed text-muted-foreground">
            {problem.nonFunctionalRequirements.map((r, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#22D3EE]" />
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Capacity Estimation */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Calculator className="h-4 w-4 text-[#22D3EE]" />
            Back-of-the-Envelope Capacity Estimation
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          {problem.capacityEstimation.map((cap) => (
            <div
              key={cap.metric}
              className="rounded-xl border border-border/80 bg-muted/35 p-4 space-y-1.5"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {cap.metric}
              </p>
              <p className="font-mono text-sm font-bold text-[#67E8F9]">{cap.estimate}</p>
              <p className="text-xs text-muted-foreground leading-relaxed">{cap.reasoning}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* High-Level Architecture Diagram */}
      <DiagramCanvas diagram={problem.architectureDiagram} />

      {/* Components & Database Decisions */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Server className="h-4 w-4 text-[#A78BFA]" />
              Core Component Descriptions
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {problem.components.map((c) => (
              <div
                key={c.name}
                className="rounded-xl border border-border/80 bg-muted/35 p-3.5 text-xs space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-foreground">{c.name}</span>
                  <Badge variant="outline" className="text-[10px]">
                    {c.technologyChoices}
                  </Badge>
                </div>
                <p className="text-muted-foreground leading-relaxed">{c.role}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Database className="h-4 w-4 text-emerald-400" />
              Database & Storage Decisions
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {problem.databaseDecisions.map((db) => (
              <div
                key={db.workload}
                className="rounded-xl border border-border/80 bg-muted/35 p-3.5 text-xs space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-foreground">{db.workload}</span>
                  <Badge variant="success" className="text-[10px]">
                    {db.storeChoice}
                  </Badge>
                </div>
                <p className="text-muted-foreground leading-relaxed">{db.rationale}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Scaling Strategies & Trade-Offs */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4 text-[#22D3EE]" />
              Scaling Strategies
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5 text-xs leading-relaxed text-muted-foreground">
              {problem.scalingStrategies.map((s, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="font-mono font-bold text-[#22D3EE]">0{i + 1}</span>
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Scale className="h-4 w-4 text-amber-400" />
              Key Architectural Trade-offs
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {problem.tradeOffs.map((t, i) => (
              <div
                key={i}
                className="rounded-xl border border-border/80 bg-muted/35 p-3.5 text-xs space-y-1.5"
              >
                <p className="font-bold text-foreground">{t.decision}</p>
                <p className="text-emerald-700 dark:text-emerald-300/90">
                  <strong>Pros:</strong> {t.pros}
                </p>
                <p className="text-amber-700 dark:text-amber-300/90">
                  <strong>Cons:</strong> {t.cons}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Step-by-Step Model Interview Answers */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Interview Questions & Step-by-Step Model Answers</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {problem.interviewQAs.map((qa, i) => (
            <div key={i} className="rounded-xl border border-border/80 bg-muted/35 p-4 space-y-2.5">
              <p className="text-sm font-semibold text-foreground">Q: {qa.question}</p>
              <div className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
                {qa.stepByStepAnswer.map((step, sIdx) => (
                  <p key={sIdx}>{step}</p>
                ))}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Structured Design Submission & Structural Rubric */}
      <SystemDesignSubmissionPanel problemId={problem.id} trackLabel="HLD" />

      <div>
        <Button asChild variant="outline">
          <Link to="/system-design/hld">← Back to HLD Dashboard</Link>
        </Button>
      </div>
    </div>
  );
}
