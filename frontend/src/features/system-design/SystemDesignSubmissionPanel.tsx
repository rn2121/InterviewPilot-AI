import { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardList, History, Send, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { ApiClientError, isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { platformService } from '@/services/platformService';
import { useToast } from '@/store/toastStore';
import { formatDateShort } from '@/utils/format';

interface SystemDesignSubmissionItem {
  id: string;
  problemId: string;
  designNotes: string;
  diagram: Record<string, unknown>;
  rubricChecklist: {
    evaluationType?: string;
    wordCount?: number;
    hasDiagram?: boolean;
    pillarsCovered?: number;
    pillarsTotal?: number;
    checks?: Array<{ pillar: string; covered: boolean }>;
    problemCriteria?: string[];
    disclaimer?: string;
  };
  submittedAt: string;
}

interface Props {
  problemId: string;
  trackLabel: 'LLD' | 'HLD';
}

export function SystemDesignSubmissionPanel({ problemId, trackLabel }: Props) {
  const { toast } = useToast();
  const hasLiveBackend = isBackendApiEnabled() && Boolean(tokenStorage.get());

  const [designNotes, setDesignNotes] = useState('');
  const [diagramJson, setDiagramJson] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [submissions, setSubmissions] = useState<SystemDesignSubmissionItem[]>([]);

  const loadHistory = async () => {
    if (!hasLiveBackend) return;
    setLoadingHistory(true);
    try {
      const items = await platformService.listSystemDesignSubmissions(problemId);
      setSubmissions(Array.isArray(items) ? items : []);
    } catch {
      // ignore if problem id is local-only or offline
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    void loadHistory();
  }, [problemId, hasLiveBackend]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (designNotes.trim().length < 20) {
      toast({
        tone: 'warning',
        title: 'Add more detail',
        description: 'Please write at least 20 characters explaining your architecture or class design.',
      });
      return;
    }
    if (diagramJson.trim()) {
      try {
        JSON.parse(diagramJson.trim());
      } catch {
        toast({
          tone: 'error',
          title: 'Invalid diagram JSON',
          description: 'Leave diagram JSON empty or provide valid JSON (e.g. {"nodes":["API","DB"]}).',
        });
        return;
      }
    }
    if (!hasLiveBackend) {
      toast({
        tone: 'warning',
        title: 'Backend required',
        description: 'Sign in with the live backend to persist design submissions.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const created = (await platformService.saveSystemDesignSubmission(
        problemId,
        designNotes.trim(),
        diagramJson.trim() || undefined
      )) as SystemDesignSubmissionItem;
      setSubmissions((prev) => [created, ...prev]);
      setDesignNotes('');
      setDiagramJson('');
      toast({
        tone: 'success',
        title: `${trackLabel} design submission saved`,
        description: 'Persisted to PostgreSQL with deterministic structural rubric checklist.',
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Submission failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to save submission right now.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ClipboardList className="h-4 w-4 text-[#22D3EE]" />
          Your {trackLabel} Design Submission &amp; Structural Rubric
        </CardTitle>
        <CardDescription>
          Submit your structured design notes and optional architecture JSON. Submissions are saved in
          PostgreSQL and checked against a deterministic structural checklist (not fabricated AI scoring).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={`sd-notes-${problemId}`}>Design Notes &amp; Trade-Offs</Label>
            <textarea
              id={`sd-notes-${problemId}`}
              rows={5}
              value={designNotes}
              onChange={(e) => setDesignNotes(e.target.value)}
              placeholder={
                trackLabel === 'LLD'
                  ? 'Describe core classes, interfaces, SOLID/design patterns, concurrency control, and edge cases...'
                  : 'Describe API contracts, database/schema choices, caching, scaling bottlenecks, fault tolerance, and observability...'
              }
              className="w-full rounded-xl border border-input bg-[hsl(var(--input-surface))] p-3 text-xs leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/35"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`sd-diagram-${problemId}`}>Optional Architecture / Class Diagram JSON</Label>
            <textarea
              id={`sd-diagram-${problemId}`}
              rows={2}
              value={diagramJson}
              onChange={(e) => setDiagramJson(e.target.value)}
              placeholder='{"nodes": ["Client", "API Gateway", "Service", "PostgreSQL", "Redis"], "edges": ["Client->API Gateway"]}'
              className="w-full rounded-xl border border-input bg-[hsl(var(--input-surface))] p-3 font-mono text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/35"
            />
          </div>

          <Button type="submit" variant="gradient" disabled={submitting}>
            <Send className="h-4 w-4" />
            {submitting ? 'Saving Submission...' : 'Save Design Submission'}
          </Button>
        </form>

        {/* Submission History */}
        <div className="space-y-3 border-t border-border pt-5">
          <div className="flex items-center justify-between">
            <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <History className="h-3.5 w-3.5" />
              Saved Submissions ({submissions.length})
            </h4>
          </div>

          {loadingHistory ? (
            <p className="text-xs text-muted-foreground">Loading persisted submissions...</p>
          ) : submissions.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No saved submissions yet for this problem. Write your design above to track progress.
            </p>
          ) : (
            <div className="space-y-3">
              {submissions.map((sub) => (
                <div
                  key={sub.id}
                  className="rounded-xl border border-border/80 bg-muted/35 p-4 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">
                        {sub.rubricChecklist?.evaluationType ?? 'DETERMINISTIC_STRUCTURAL_CHECKLIST'}
                      </Badge>
                      {typeof sub.rubricChecklist?.pillarsCovered === 'number' && (
                        <Badge variant="accent">
                          Pillars Covered: {sub.rubricChecklist.pillarsCovered}/
                          {sub.rubricChecklist.pillarsTotal}
                        </Badge>
                      )}
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      {formatDateShort(sub.submittedAt)}
                    </span>
                  </div>

                  <p className="whitespace-pre-wrap leading-relaxed text-foreground/90">
                    {sub.designNotes}
                  </p>

                  {Array.isArray(sub.rubricChecklist?.checks) && sub.rubricChecklist.checks.length > 0 && (
                    <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                      {sub.rubricChecklist.checks.map((chk) => (
                        <div
                          key={chk.pillar}
                          className="flex items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 py-1.5"
                        >
                          {chk.covered ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          )}
                          <span className={chk.covered ? 'text-foreground' : 'text-muted-foreground'}>
                            {chk.pillar}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {sub.rubricChecklist?.disclaimer && (
                    <p className="text-[11px] italic text-muted-foreground">
                      {sub.rubricChecklist.disclaimer}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
