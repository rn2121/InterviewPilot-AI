import { useMemo, useState } from 'react';
import { Check, Code2, Copy, Info, ListOrdered, Maximize2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  parseHldMermaid,
  type HldFlowNode,
  type ParsedHldFlowchart,
  type ParsedHldSequence,
  type ParsedHldState,
} from './hldMermaidParser';

interface HldMermaidDiagramProps {
  chart: string;
  title?: string;
  caption?: string;
  componentExplanations?: string[];
  stepByStepFlow?: string[];
}

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

/**
 * Computes clean topological layers (Sugiyama-style BFS longest-path rank assignment)
 * so LR architecture diagrams flow smoothly left-to-right and TD diagrams flow top-to-bottom.
 */
function computeFlowLayout(parsed: ParsedHldFlowchart) {
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  parsed.nodes.forEach((n) => {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  });

  parsed.edges.forEach((e) => {
    if (e.from !== e.to && adj.has(e.from) && inDegree.has(e.to)) {
      adj.get(e.from)!.push(e.to);
      inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1);
    }
  });

  const layer = new Map<string, number>();
  const queue: string[] = [];

  parsed.nodes.forEach((n) => {
    if ((inDegree.get(n.id) ?? 0) === 0) {
      layer.set(n.id, 0);
      queue.push(n.id);
    }
  });

  // Fallback if graph is cyclic
  if (queue.length === 0 && parsed.nodes.length > 0) {
    layer.set(parsed.nodes[0].id, 0);
    queue.push(parsed.nodes[0].id);
  }

  let safety = 0;
  while (queue.length > 0 && safety < 500) {
    safety++;
    const curr = queue.shift()!;
    const currL = layer.get(curr) ?? 0;
    for (const next of adj.get(curr) ?? []) {
      const prevL = layer.get(next);
      // Cap depth to prevent runaway cycles
      const candidate = Math.min(currL + 1, parsed.nodes.length);
      if (prevL === undefined || (candidate > prevL && candidate <= 8)) {
        layer.set(next, candidate);
        queue.push(next);
      }
    }
  }

  // Assign any disconnected nodes
  parsed.nodes.forEach((n) => {
    if (!layer.has(n.id)) layer.set(n.id, 0);
  });

  const buckets = new Map<number, HldFlowNode[]>();
  parsed.nodes.forEach((n) => {
    const l = layer.get(n.id) ?? 0;
    if (!buckets.has(l)) buckets.set(l, []);
    buckets.get(l)!.push(n);
  });

  const sortedLayers = Array.from(buckets.keys()).sort((a, b) => a - b);
  return sortedLayers.map((l) => buckets.get(l)!);
}

function renderFlowchartSvg(parsed: ParsedHldFlowchart) {
  const isLR = parsed.direction === 'LR';
  const layers = computeFlowLayout(parsed);

  const nodeW = 196;
  const nodeH = 62;
  const gapX = isLR ? 76 : 44;
  const gapY = isLR ? 38 : 68;
  const pad = 34;

  const maxPerLayer = Math.max(1, ...layers.map((l) => l.length));
  const pos = new Map<string, { x: number; y: number; w: number; h: number }>();

  let totalW: number;
  let totalH: number;

  if (isLR) {
    totalW = Math.max(660, pad * 2 + layers.length * nodeW + Math.max(0, layers.length - 1) * gapX);
    totalH = Math.max(220, pad * 2 + maxPerLayer * nodeH + Math.max(0, maxPerLayer - 1) * gapY);

    layers.forEach((group, colIdx) => {
      const colH = group.length * nodeH + (group.length - 1) * gapY;
      const startY = Math.max(pad, (totalH - colH) / 2);
      group.forEach((n, rowIdx) => {
        pos.set(n.id, {
          x: pad + colIdx * (nodeW + gapX),
          y: startY + rowIdx * (nodeH + gapY),
          w: nodeW,
          h: nodeH,
        });
      });
    });
  } else {
    totalW = Math.max(660, pad * 2 + maxPerLayer * nodeW + Math.max(0, maxPerLayer - 1) * gapX);
    totalH = Math.max(220, pad * 2 + layers.length * nodeH + Math.max(0, layers.length - 1) * gapY);

    layers.forEach((group, rowIdx) => {
      const rowW = group.length * nodeW + (group.length - 1) * gapX;
      const startX = Math.max(pad, (totalW - rowW) / 2);
      group.forEach((n, colIdx) => {
        pos.set(n.id, {
          x: startX + colIdx * (nodeW + gapX),
          y: pad + rowIdx * (nodeH + gapY),
          w: nodeW,
          h: nodeH,
        });
      });
    });
  }

  return (
    <svg
      viewBox={`0 0 ${totalW} ${totalH}`}
      className="h-auto w-full select-none"
      role="img"
      aria-label="System Architecture Flowchart"
    >
      <defs>
        <marker id="hld-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#38BDF8" />
        </marker>
        <marker id="hld-arrow-dashed" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#A78BFA" />
        </marker>
        <marker id="hld-arrow-start" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M 10 1 L 0 5 L 10 9 z" fill="#38BDF8" />
        </marker>
      </defs>

      {/* Subtle architectural grid background */}
      <rect width={totalW} height={totalH} fill="#080E1E" rx="8" />

      {/* Edges */}
      {parsed.edges.map((e, idx) => {
        const a = pos.get(e.from);
        const b = pos.get(e.to);
        if (!a || !b) return null;

        const ax = a.x + a.w / 2;
        const ay = a.y + a.h / 2;
        const bx = b.x + b.w / 2;
        const by = b.y + b.h / 2;

        let sx = ax;
        let sy = ay;
        let tx = bx;
        let ty = by;

        if (Math.abs(bx - ax) >= Math.abs(by - ay)) {
          sx = bx >= ax ? a.x + a.w : a.x;
          tx = bx >= ax ? b.x : b.x + b.w;
        } else {
          sy = by >= ay ? a.y + a.h : a.y;
          ty = by >= ay ? b.y : b.y + b.h;
        }

        const dx = tx - sx;
        const dy = ty - sy;
        const c1x = Math.abs(dx) >= Math.abs(dy) ? sx + dx * 0.45 : sx;
        const c1y = Math.abs(dx) >= Math.abs(dy) ? sy : sy + dy * 0.45;
        const c2x = Math.abs(dx) >= Math.abs(dy) ? tx - dx * 0.45 : tx;
        const c2y = Math.abs(dx) >= Math.abs(dy) ? ty : ty - dy * 0.45;

        const mx = (sx + tx) / 2;
        const my = (sy + ty) / 2;
        const stroke = e.dashed ? '#A78BFA' : '#38BDF8';

        return (
          <g key={`edge-${idx}`}>
            <path
              d={`M ${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tx} ${ty}`}
              fill="none"
              stroke={stroke}
              strokeWidth="1.8"
              strokeDasharray={e.dashed ? '6,4' : undefined}
              markerEnd={e.undirected ? undefined : e.dashed ? 'url(#hld-arrow-dashed)' : 'url(#hld-arrow)'}
              markerStart={e.bidirectional ? 'url(#hld-arrow-start)' : undefined}
              opacity="0.92"
            />
            {e.label && (
              <g transform={`translate(${mx}, ${my})`}>
                <rect
                  x={-Math.min(78, Math.max(38, e.label.length * 3.1 + 10))}
                  y="-10"
                  width={Math.min(156, Math.max(76, e.label.length * 6.2 + 20))}
                  height="19"
                  rx="5"
                  fill="#0B132B"
                  stroke={stroke}
                  strokeOpacity="0.55"
                />
                <text textAnchor="middle" y="3" fill="#E2E8F0" fontSize="9.5" fontWeight="500">
                  {truncate(e.label, 26)}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Nodes */}
      {parsed.nodes.map((n) => {
        const p = pos.get(n.id)!;
        const lines = n.label.split('\n').slice(0, 3);
        const isCyl = n.shape === 'cylinder';
        const isDiamond = n.shape === 'diamond';
        const isStadium = n.shape === 'stadium';

        const stroke = isCyl
          ? '#22D3EE'
          : isDiamond
            ? '#F59E0B'
            : isStadium
              ? '#34D399'
              : '#6366F1';
        const fill = isCyl ? '#0E2438' : isDiamond ? '#251D10' : '#131D36';

        return (
          <g key={n.id} transform={`translate(${p.x}, ${p.y})`}>
            {isCyl ? (
              <>
                <path
                  d={`M 0 10 L 0 ${p.h - 10} A ${p.w / 2} 10 0 0 0 ${p.w} ${p.h - 10} L ${p.w} 10 Z`}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth="1.6"
                />
                <ellipse
                  cx={p.w / 2}
                  cy="10"
                  rx={p.w / 2}
                  ry="10"
                  fill="#163552"
                  stroke={stroke}
                  strokeWidth="1.6"
                />
              </>
            ) : isDiamond ? (
              <polygon
                points={`${p.w / 2},0 ${p.w},${p.h / 2} ${p.w / 2},${p.h} 0,${p.h / 2}`}
                fill={fill}
                stroke={stroke}
                strokeWidth="1.6"
              />
            ) : (
              <rect
                width={p.w}
                height={p.h}
                rx={isStadium ? 31 : 10}
                fill={fill}
                stroke={stroke}
                strokeWidth="1.5"
              />
            )}

            {lines.map((line, li) => (
              <text
                key={li}
                x={p.w / 2}
                y={(isCyl ? p.h / 2 + 5 : p.h / 2) - (lines.length - 1) * 7 + li * 14 + 4}
                textAnchor="middle"
                fill={li === 0 ? '#F8FAFC' : '#CBD5E1'}
                fontSize={lines.length > 2 ? '9.8' : li === 0 ? '11.2' : '10'}
                fontWeight={li === 0 ? '600' : '400'}
              >
                {truncate(line, 27)}
              </text>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

function renderSequenceSvg(parsed: ParsedHldSequence) {
  const count = Math.max(1, parsed.participants.length);
  const colW = 190;
  const padX = 28;
  const topY = 22;
  const boxH = 42;
  const rowStep = 44;
  const totalW = Math.max(660, padX * 2 + count * colW);
  const lifelineEndY = topY + boxH + 26 + parsed.items.length * rowStep + 20;
  const totalH = lifelineEndY + 24;

  const centerX = new Map<string, number>();
  parsed.participants.forEach((p, idx) => {
    centerX.set(p.id, padX + idx * colW + colW / 2);
  });

  let stepNum = 0;

  return (
    <svg viewBox={`0 0 ${totalW} ${totalH}`} className="h-auto w-full select-none" role="img" aria-label="System Data Flow Sequence Diagram">
      <defs>
        <marker id="hld-seq-solid" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#38BDF8" />
        </marker>
        <marker id="hld-seq-dashed" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#34D399" />
        </marker>
      </defs>

      <rect width={totalW} height={totalH} fill="#080E1E" rx="8" />

      {parsed.participants.map((p) => {
        const cx = centerX.get(p.id)!;
        return (
          <g key={p.id}>
            <line x1={cx} y1={topY + boxH} x2={cx} y2={lifelineEndY} stroke="#334155" strokeDasharray="5,5" strokeWidth="1.4" />
            <rect x={cx - 80} y={topY} width="160" height={boxH} rx="8" fill="#131D36" stroke="#6366F1" strokeWidth="1.5" />
            <text x={cx} y={topY + 25} textAnchor="middle" fill="#F8FAFC" fontSize="11" fontWeight="600">
              {truncate(p.label, 23)}
            </text>
          </g>
        );
      })}

      {parsed.items.map((item, idx) => {
        const y = topY + boxH + 34 + idx * rowStep;

        if (item.kind === 'divider') {
          return (
            <g key={`div-${idx}`}>
              <line x1={padX} y1={y - 6} x2={totalW - padX} y2={y - 6} stroke="#F59E0B" strokeDasharray="4,4" strokeOpacity="0.6" />
              <rect x={padX} y={y - 17} width={Math.min(totalW - padX * 2, item.label.length * 6.5 + 24)} height="20" rx="4" fill="#2A1F0A" stroke="#F59E0B" strokeOpacity="0.7" />
              <text x={padX + 10} y={y - 3} fill="#FCD34D" fontSize="10" fontWeight="600">
                {truncate(item.label, 64)}
              </text>
            </g>
          );
        }

        if (item.kind === 'note') {
          return (
            <g key={`note-${idx}`}>
              <rect x={totalW / 2 - 190} y={y - 16} width="380" height="24" rx="6" fill="#1E293B" stroke="#A78BFA" strokeOpacity="0.6" />
              <text x={totalW / 2} y={y} textAnchor="middle" fill="#E9D5FF" fontSize="10.5" fontWeight="500">
                {truncate(item.label, 58)}
              </text>
            </g>
          );
        }

        stepNum++;
        const x1 = centerX.get(item.from!) ?? padX + 80;
        const x2 = centerX.get(item.to!) ?? padX + 260;
        const isSelf = x1 === x2;
        const stroke = item.dashed ? '#34D399' : '#38BDF8';
        const midX = isSelf ? x1 + 95 : (x1 + x2) / 2;

        return (
          <g key={`msg-${idx}`}>
            {isSelf ? (
              <path
                d={`M ${x1} ${y - 8} L ${x1 + 52} ${y - 8} L ${x1 + 52} ${y + 8} L ${x1} ${y + 8}`}
                fill="none"
                stroke={stroke}
                strokeWidth="1.7"
                markerEnd={item.dashed ? 'url(#hld-seq-dashed)' : 'url(#hld-seq-solid)'}
              />
            ) : (
              <line
                x1={x1}
                y1={y}
                x2={x2}
                y2={y}
                stroke={stroke}
                strokeWidth="1.8"
                strokeDasharray={item.dashed ? '6,4' : undefined}
                markerEnd={item.dashed ? 'url(#hld-seq-dashed)' : 'url(#hld-seq-solid)'}
              />
            )}
            <rect
              x={midX - Math.min(130, Math.max(70, item.label.length * 3.2 + 20))}
              y={y - 23}
              width={Math.min(260, Math.max(140, item.label.length * 6.4 + 40))}
              height="18"
              rx="4"
              fill="#0B132B"
              fillOpacity="0.95"
            />
            <text x={midX} y={y - 10} textAnchor="middle" fill="#E2E8F0" fontSize="10.2" fontFamily="ui-monospace, monospace">
              {truncate(`${stepNum}. ${item.label}`, 40)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function renderStateSvg(parsed: ParsedHldState) {
  const states = parsed.states;
  const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(states.length + 1))));
  const cellW = 215;
  const cellH = 110;
  const pad = 42;

  const pos = new Map<string, { x: number; y: number }>();
  pos.set('[*]_start', { x: pad + 18, y: pad + 26 });
  states.forEach((st, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    pos.set(st, { x: pad + 75 + c * cellW, y: pad + r * cellH });
  });
  const rows = Math.ceil(states.length / cols);
  pos.set('[*]_end', {
    x: pad + 75 + Math.min(cols - 1, Math.max(0, states.length - 1)) * cellW + 170,
    y: pad + Math.max(0, rows - 1) * cellH + 26,
  });

  const totalW = Math.max(660, pad * 2 + 120 + cols * cellW + 90);
  const totalH = Math.max(230, pad * 2 + rows * cellH + 24);

  return (
    <svg viewBox={`0 0 ${totalW} ${totalH}`} className="h-auto w-full select-none" role="img" aria-label="System State Machine Diagram">
      <defs>
        <marker id="hld-st-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#38BDF8" />
        </marker>
      </defs>

      <rect width={totalW} height={totalH} fill="#080E1E" rx="8" />

      {parsed.transitions.map((t, i) => {
        const fromKey = t.from === '[*]' ? '[*]_start' : t.from;
        const toKey = t.to === '[*]' ? '[*]_end' : t.to;
        const a = pos.get(fromKey);
        const b = pos.get(toKey);
        if (!a || !b) return null;
        const ax = t.from === '[*]' ? a.x + 12 : a.x + 74;
        const ay = t.from === '[*]' ? a.y : a.y + 22;
        const bx = t.to === '[*]' ? b.x - 14 : b.x + 74;
        const by = t.to === '[*]' ? b.y : b.y + 22;
        const isSelf = fromKey === toKey;
        const mx = isSelf ? ax + 70 : (ax + bx) / 2;
        const my = isSelf ? ay - 46 : (ay + by) / 2 - (i % 2 === 0 ? 22 : -22);
        return (
          <g key={`tr-${i}`}>
            <path
              d={isSelf ? `M ${ax + 40} ${ay - 20} Q ${mx + 30} ${my - 25} ${bx - 20} ${by - 20}` : `M ${ax} ${ay} Q ${mx} ${my} ${bx} ${by}`}
              fill="none"
              stroke="#38BDF8"
              strokeWidth="1.7"
              markerEnd="url(#hld-st-arrow)"
            />
            {t.label && (
              <text x={mx} y={my - 4} textAnchor="middle" fill="#BAE6FD" fontSize="9.8" fontFamily="ui-monospace, monospace">
                {truncate(t.label, 30)}
              </text>
            )}
          </g>
        );
      })}

      {pos.get('[*]_start') && (
        <circle cx={pos.get('[*]_start')!.x} cy={pos.get('[*]_start')!.y} r="10" fill="#38BDF8" />
      )}

      {states.map((st) => {
        const p = pos.get(st)!;
        return (
          <g key={st} transform={`translate(${p.x}, ${p.y})`}>
            <rect width="148" height="44" rx="22" fill="#131D36" stroke="#818CF8" strokeWidth="1.6" />
            <text x="74" y="26" textAnchor="middle" fill="#F8FAFC" fontSize="12" fontWeight="700">
              {truncate(st, 18)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function HldMermaidDiagram({
  chart,
  title,
  caption,
  componentExplanations,
  stepByStepFlow,
}: HldMermaidDiagramProps) {
  const [showSource, setShowSource] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const safeChart = typeof chart === 'string' ? chart : '';

  const parsed = useMemo(() => {
    try {
      return parseHldMermaid(safeChart);
    } catch {
      return null;
    }
  }, [safeChart]);

  const diagramSvg = useMemo(() => {
    if (!parsed) return null;
    try {
      if (parsed.type === 'sequenceDiagram') return renderSequenceSvg(parsed);
      if (parsed.type === 'stateDiagram') return renderStateSvg(parsed);
      return renderFlowchartSvg(parsed);
    } catch {
      return null;
    }
  }, [parsed]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(safeChart);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="my-4 overflow-hidden rounded-xl border border-border bg-[#080E1E] shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] px-4 py-2.5">
        <div>
          {title && <p className="text-sm font-semibold text-slate-100">{title}</p>}
          {caption && <p className="text-xs text-slate-400">{caption}</p>}
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-slate-300 hover:bg-white/10 hover:text-white"
            onClick={() => setShowSource((v) => !v)}
          >
            <Code2 className="h-3.5 w-3.5" />
            {showSource ? 'View Diagram' : 'Mermaid Source'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-slate-300 hover:bg-white/10 hover:text-white"
            onClick={() => void handleCopy()}
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-slate-300 hover:bg-white/10 hover:text-white"
            onClick={() => setExpanded(true)}
            aria-label="Expand architecture diagram"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {showSource || !diagramSvg ? (
        <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-200">{safeChart}</pre>
      ) : (
        <div className="overflow-x-auto p-3 sm:p-4">{diagramSvg}</div>
      )}

      {/* Mandatory Component Explanations & Step-by-Step Request/Data Flow */}
      {((componentExplanations && componentExplanations.length > 0) ||
        (stepByStepFlow && stepByStepFlow.length > 0)) && (
        <div className="grid gap-4 border-t border-white/10 bg-white/[0.02] p-4 md:grid-cols-2">
          {componentExplanations && componentExplanations.length > 0 && (
            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-400">
                <Info className="h-3.5 w-3.5" /> Major Component Responsibilities
              </p>
              <ul className="space-y-1.5 text-xs leading-relaxed text-slate-300">
                {componentExplanations.map((item, i) => (
                  <li key={i} className="rounded-lg border border-white/5 bg-white/[0.02] px-2.5 py-1.5">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {stepByStepFlow && stepByStepFlow.length > 0 && (
            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                <ListOrdered className="h-3.5 w-3.5" /> Step-by-Step Request / Data Flow
              </p>
              <ul className="space-y-1.5 text-xs leading-relaxed text-slate-300">
                {stepByStepFlow.map((step, i) => (
                  <li key={i} className="rounded-lg border border-white/5 bg-white/[0.02] px-2.5 py-1.5">
                    {step}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {expanded && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#080E1E] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
              <div>
                <p className="font-semibold text-white">{title || 'System Architecture Diagram'}</p>
                {caption && <p className="text-xs text-slate-400">{caption}</p>}
              </div>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => setExpanded(false)}>
                <X className="h-4 w-4 text-slate-200" />
              </Button>
            </div>
            <div className="overflow-auto p-6">{diagramSvg}</div>
          </div>
        </div>
      )}
    </div>
  );
}
