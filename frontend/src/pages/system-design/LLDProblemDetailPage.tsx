import { CheckCircle2, Clock, Code2, Cpu, GitCompareArrows, Layers } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { BookmarkButton } from '@/components/common/BookmarkButton';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getLLDProblemById } from '@/data/systemDesignData';
import { SystemDesignSubmissionPanel } from '@/features/system-design/SystemDesignSubmissionPanel';
import { useAppStore } from '@/store/appStore';
import { useToast } from '@/store/toastStore';

export default function LLDProblemDetailPage() {
  const { problemId = '' } = useParams<{ problemId: string }>();
  const problem = getLLDProblemById(problemId);

  const completedIds = useAppStore((s) => s.completedSystemDesignIds);
  const toggleComplete = useAppStore((s) => s.toggleSystemDesignComplete);
  const { toast } = useToast();

  if (!problem) {
    return (
      <ErrorState
        title="LLD problem not found"
        description="Return to the LLD Dashboard to choose a practice problem."
      />
    );
  }

  const isDone = completedIds.includes(problem.id);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title={`LLD Problem: ${problem.title}`}
        description={problem.problemStatement}
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'System Design', href: '/system-design' },
          { label: 'Low Level Design (LLD)', href: '/system-design/lld' },
          { label: problem.title },
        ]}
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default">LLD</Badge>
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
                title: `LLD: ${problem.title}`,
                module: 'System Design',
                subtitle: problem.subtitle,
                href: `/system-design/lld/problems/${problem.id}`,
              }}
            />
            <Button
              size="sm"
              variant={isDone ? 'outline' : 'gradient'}
              onClick={() => {
                toggleComplete(problem.id, `LLD: ${problem.title}`);
                toast({
                  tone: isDone ? 'default' : 'success',
                  title: isDone ? 'Marked incomplete' : 'LLD Problem marked completed',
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

      {/* Suggested Classes & Interfaces */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Cpu className="h-4 w-4 text-[#A78BFA]" />
            Suggested Classes & Interfaces
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3.5 md:grid-cols-2">
          {problem.classesAndInterfaces.map((cls) => (
            <div
              key={cls.name}
              className="rounded-xl border border-border/80 bg-muted/35 p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-bold text-foreground">{cls.name}</span>
                <Badge variant={cls.kind === 'Interface' ? 'accent' : 'secondary'}>{cls.kind}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">{cls.responsibility}</p>
              {cls.attributes.length > 0 && (
                <div className="font-mono text-[11px] text-muted-foreground">
                  <span className="text-[#93B8FF]">Fields:</span> {cls.attributes.join(', ')}
                </div>
              )}
              {cls.methods.length > 0 && (
                <div className="font-mono text-[11px] text-[#67E8F9]">
                  <span className="text-muted-foreground">Methods:</span> {cls.methods.join(' · ')}
                </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Object Relationships & Design Principles */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <GitCompareArrows className="h-4 w-4 text-[#22D3EE]" />
              Object Relationships
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {problem.objectRelationships.map((rel, i) => (
              <div
                key={i}
                className="rounded-xl border border-border/80 bg-muted/35 p-3.5 text-xs space-y-1"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-foreground">{rel.from}</span>
                  <Badge variant="default" className="text-[10px]">
                    {rel.relationship} ({rel.cardinality})
                  </Badge>
                  <span className="font-mono font-bold text-foreground">{rel.to}</span>
                </div>
                <p className="text-muted-foreground">{rel.note}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Layers className="h-4 w-4 text-[#A78BFA]" />
              Design Principles Applied
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {problem.designPrinciples.map((dp, i) => (
              <div
                key={i}
                className="rounded-xl border border-border/80 bg-muted/35 p-3.5 text-xs space-y-1"
              >
                <p className="font-bold text-foreground">{dp.principle}</p>
                <p className="text-muted-foreground leading-relaxed">{dp.application}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Expected Design Approach & Code Skeleton */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Code2 className="h-4 w-4 text-[#22D3EE]" />
            Expected Design Approach & Key Code Skeleton
          </CardTitle>
          <CardDescription>{problem.codeSkeleton.filename}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ol className="space-y-2 text-sm text-muted-foreground">
            {problem.expectedDesignApproach.map((step, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-[11px] font-bold text-[#C4B5FD]">
                  {i + 1}
                </span>
                <span className="leading-relaxed">{step}</span>
              </li>
            ))}
          </ol>
          <pre className="keep-dark-surface overflow-x-auto rounded-xl border border-slate-800 bg-[#0B1120] p-4 font-mono text-xs leading-6 text-[#E2E8F0]">
            <code>{problem.codeSkeleton.code}</code>
          </pre>
        </CardContent>
      </Card>

      {/* Interview Q&A */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Interview Questions & Expected Answers</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {problem.interviewQAs.map((qa, i) => (
            <div key={i} className="rounded-xl border border-border/80 bg-muted/35 p-4 space-y-2">
              <p className="text-sm font-semibold text-foreground">Q: {qa.question}</p>
              <p className="text-xs leading-relaxed text-muted-foreground">{qa.answer}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Structured Design Submission & Structural Rubric */}
      <SystemDesignSubmissionPanel problemId={problem.id} trackLabel="LLD" />

      <div>
        <Button asChild variant="outline">
          <Link to="/system-design/lld">← Back to LLD Dashboard</Link>
        </Button>
      </div>
    </div>
  );
}
