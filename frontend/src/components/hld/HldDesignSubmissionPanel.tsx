import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  History,
  Image as ImageIcon,
  Send,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { ApiClientError } from '@/services/apiClient';
import { hldService, type HldDesignSubmission } from '@/services/hldService';
import { useToast } from '@/store/toastStore';
import { formatDateShort } from '@/utils/format';
import { HldMermaidDiagram } from './HldMermaidDiagram';

interface Props {
  exampleId: string;
  systemTitle: string;
}

const DEFAULT_MERMAID_HINT = `flowchart LR
  CLIENT[Clients] --> GW[API Gateway & Rate Limiter]
  GW --> SVC[Stateless Services]
  SVC --> REDIS[(Redis Cache)]
  SVC --> DB[(Sharded Database)]`;

export function HldDesignSubmissionPanel({ exampleId, systemTitle }: Props) {
  const { toast } = useToast();

  const [designNotes, setDesignNotes] = useState('');
  const [diagramMermaid, setDiagramMermaid] = useState('');
  const [diagramFileName, setDiagramFileName] = useState<string | null>(null);
  const [diagramFileData, setDiagramFileData] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [submissions, setSubmissions] = useState<HldDesignSubmission[]>([]);

  const loadHistory = async () => {
    setLoadingHistory(true);
    try {
      const items = await hldService.listDesignSubmissions(exampleId);
      setSubmissions(Array.isArray(items) ? items : []);
    } catch {
      setSubmissions([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    void loadHistory();
  }, [exampleId]);

  const handleDiagramFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ tone: 'error', title: 'Invalid file type', description: 'Please upload a PNG, JPG, SVG, or WebP diagram.' });
      return;
    }
    if (file.size > 900 * 1024) {
      toast({ tone: 'warning', title: 'Diagram too large', description: 'Please keep uploaded diagrams under 900 KB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDiagramFileName(file.name);
        setDiagramFileData(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (designNotes.trim().length < 30) {
      toast({
        tone: 'warning',
        title: 'Add more architectural detail',
        description: 'Please write at least 30 characters covering requirements, capacity, storage, scaling, and trade-offs.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const created = await hldService.submitDesignAssignment(exampleId, {
        designNotes: designNotes.trim(),
        diagramMermaid: diagramMermaid.trim() || undefined,
        diagramFileName: diagramFileName || undefined,
        diagramFileData: diagramFileData || undefined,
      });
      setSubmissions((prev) => [created, ...prev]);
      setDesignNotes('');
      setDiagramMermaid('');
      setDiagramFileName(null);
      setDiagramFileData(null);
      toast({
        tone: created.complete ? 'success' : 'warning',
        title: created.complete
          ? `Complete Architecture Saved (${created.score}/100)`
          : `Saved as Incomplete Draft (${created.score}/100)`,
        description: created.evaluationRubric?.note || 'Persisted in PostgreSQL.',
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Submission failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to save architecture submission.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ClipboardList className="h-4 w-4 text-sky-400" />
          Submit Your HLD Architecture — {systemTitle}
        </CardTitle>
        <CardDescription>
          Submit your end-to-end architecture notes, optional Mermaid diagram (with live preview), or upload an architecture
          diagram image. Evaluated deterministically against a 7-pillar HLD rubric and persisted to PostgreSQL. Incomplete drafts
          are saved cleanly without falsely marking the assignment complete.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={`hld-notes-${exampleId}`}>Architecture Description &amp; Trade-Offs (Required)</Label>
            <textarea
              id={`hld-notes-${exampleId}`}
              rows={6}
              value={designNotes}
              onChange={(e) => setDesignNotes(e.target.value)}
              placeholder="1. Functional & non-functional requirements (SLAs, consistency)&#10;2. Capacity math (DAU, peak RPS, storage, bandwidth)&#10;3. API contracts & idempotency&#10;4. Database selection, schema, indexing & sharding&#10;5. Caching, queues, load balancing & scaling&#10;6. Failure modes, failover, retries & architectural trade-offs..."
              className="w-full rounded-xl border border-input bg-background p-3 text-xs leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Optional Mermaid Diagram Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor={`hld-mermaid-${exampleId}`}>Optional Mermaid Architecture Diagram</Label>
                <button
                  type="button"
                  onClick={() => setDiagramMermaid(DEFAULT_MERMAID_HINT)}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  Insert Starter Template
                </button>
              </div>
              <textarea
                id={`hld-mermaid-${exampleId}`}
                rows={4}
                value={diagramMermaid}
                onChange={(e) => setDiagramMermaid(e.target.value)}
                placeholder={DEFAULT_MERMAID_HINT}
                className="w-full rounded-xl border border-input bg-background p-3 font-mono text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
              />
            </div>

            {/* Optional Diagram Image Upload */}
            <div className="space-y-1.5">
              <Label>Optional Architecture Diagram Upload (PNG / JPG / SVG)</Label>
              <div className="flex min-h-[108px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 p-4 text-center">
                {diagramFileData ? (
                  <div className="w-full space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 truncate font-medium text-foreground">
                        <ImageIcon className="h-3.5 w-3.5 text-sky-400" />
                        {diagramFileName}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-rose-400"
                        onClick={() => {
                          setDiagramFileName(null);
                          setDiagramFileData(null);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </Button>
                    </div>
                    <img
                      src={diagramFileData}
                      alt="Uploaded architecture preview"
                      className="mx-auto max-h-28 rounded-lg border border-border object-contain"
                    />
                  </div>
                ) : (
                  <label className="flex cursor-pointer flex-col items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
                    <Upload className="h-5 w-5 text-primary" />
                    <span className="font-medium text-foreground">Click to upload diagram image</span>
                    <span className="text-[11px]">PNG, JPG, SVG, or WebP (max 900 KB)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/svg+xml,image/webp"
                      onChange={handleDiagramFileUpload}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            </div>
          </div>

          {diagramMermaid.trim().length > 10 && (
            <HldMermaidDiagram title="Live Preview of Your Mermaid Diagram" chart={diagramMermaid} />
          )}

          <Button type="submit" variant="default" disabled={submitting}>
            <Send className="h-4 w-4" />
            {submitting ? 'Evaluating & Saving...' : 'Submit HLD Architecture'}
          </Button>
        </form>

        {/* Persisted Submission History */}
        <div className="space-y-3 border-t border-border pt-5">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <History className="h-3.5 w-3.5" />
            Saved HLD Submissions ({submissions.length})
          </h4>

          {loadingHistory ? (
            <p className="text-xs text-muted-foreground">Loading submission history...</p>
          ) : submissions.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No submissions yet for {systemTitle}. Submit your architecture above to get structured 7-pillar rubric feedback.
            </p>
          ) : (
            <div className="space-y-4">
              {submissions.map((sub) => (
                <div key={sub.id} className="space-y-3 rounded-xl border border-border bg-muted/20 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {sub.complete ? (
                        <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
                          <CheckCircle2 className="mr-1 h-3 w-3" /> Complete Architecture ({sub.score}/100)
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-amber-400">
                          <AlertTriangle className="mr-1 h-3 w-3" /> Incomplete Draft ({sub.score}/100)
                        </Badge>
                      )}
                      {typeof sub.evaluationRubric?.pillarsCovered === 'number' && (
                        <Badge variant="outline">
                          Pillars: {sub.evaluationRubric.pillarsCovered}/{sub.evaluationRubric.pillarsTotal}
                        </Badge>
                      )}
                    </div>
                    <span className="text-[11px] text-muted-foreground">{formatDateShort(sub.submittedAt)}</span>
                  </div>

                  <p className="whitespace-pre-wrap leading-relaxed text-foreground/90">{sub.designNotes}</p>

                  {sub.diagramMermaid && (
                    <HldMermaidDiagram title="Submitted Mermaid Architecture Diagram" chart={sub.diagramMermaid} />
                  )}

                  {sub.diagramFileData && (
                    <div className="rounded-lg border border-border bg-[#080E1E] p-3">
                      <p className="mb-2 text-[11px] text-slate-400">
                        Uploaded Diagram: {sub.diagramFileName || 'architecture-diagram'}
                      </p>
                      <img
                        src={sub.diagramFileData}
                        alt={sub.diagramFileName || 'Submitted architecture diagram'}
                        className="max-h-72 rounded-lg object-contain"
                      />
                    </div>
                  )}

                  {Array.isArray(sub.evaluationRubric?.checks) && sub.evaluationRubric.checks.length > 0 && (
                    <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                      {sub.evaluationRubric.checks.map((chk) => (
                        <div
                          key={chk.pillar}
                          className="flex items-center gap-1.5 rounded-lg border border-border/70 bg-background/70 px-2.5 py-1.5"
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

                  {sub.evaluationRubric?.note && (
                    <p className="text-[11px] italic text-muted-foreground">{sub.evaluationRubric.note}</p>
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
