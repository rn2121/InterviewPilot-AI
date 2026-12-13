import { Badge } from '@/components/ui/badge';
import type { SystemDesignDiagramBlock } from '@/types';
import { cn } from '@/utils/cn';

const LAYER_STYLES: Record<string, string> = {
  Client: 'border-[#22D3EE]/35 bg-[#22D3EE]/10 text-[#67E8F9]',
  Edge: 'border-[#4F8CFF]/35 bg-[#4F8CFF]/10 text-[#93B8FF]',
  Core: 'border-primary/40 bg-primary/15 text-[#C4B5FD]',
  Async: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
  Data: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
  Interface: 'border-[#22D3EE]/40 bg-[#22D3EE]/12 text-[#67E8F9]',
  Class: 'border-primary/40 bg-primary/15 text-[#C4B5FD]',
  Pattern: 'border-purple-500/40 bg-purple-500/15 text-purple-300',
};

export function DiagramCanvas({ diagram }: { diagram: SystemDesignDiagramBlock }) {
  return (
    <div className="rounded-2xl border border-border bg-muted/30 bg-grid-subtle p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {diagram.title}
        </p>
        <Badge variant="outline">Architecture & Flow Blueprint</Badge>
      </div>
      <div className="space-y-3">
        {diagram.nodes.map((node, idx) => (
          <div key={node.id} className="flex flex-col items-stretch">
            <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3.5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={cn(
                    'rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase',
                    LAYER_STYLES[node.layer] ?? LAYER_STYLES.Core
                  )}
                >
                  {node.layer}
                </span>
                <span className="text-sm font-semibold text-foreground">{node.label}</span>
              </div>
              <span className="text-xs text-muted-foreground">{node.details}</span>
            </div>
            {idx < diagram.nodes.length - 1 && (
              <div className="mx-auto h-4 w-px bg-gradient-to-b from-primary/70 to-[#22D3EE]/70" />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
