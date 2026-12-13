import { useMemo, useState } from 'react';
import { Check, Code2, Copy, Maximize2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  parseMermaidDiagram,
  type ParsedClassDiagram,
  type ParsedFlowchart,
  type ParsedSequenceDiagram,
  type ParsedStateDiagram,
} from './mermaidParser';

interface MermaidDiagramProps {
  chart: string;
  title?: string;
  caption?: string;
}

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

function renderClassDiagramSvg(parsed: ParsedClassDiagram) {
  const cols = parsed.classes.length <= 2 ? parsed.classes.length : parsed.classes.length <= 4 ? 2 : 3;
  const colW = 270;
  const gapX = 48;
  const gapY = 58;
  const pad = 28;

  const boxDims = parsed.classes.map((c) => {
    const headerH = c.stereotype ? 44 : 32;
    const fieldsH = c.fields.length > 0 ? c.fields.length * 18 + 14 : 10;
    const methodsH = c.methods.length > 0 ? c.methods.length * 18 + 14 : 10;
    return { w: colW, h: headerH + fieldsH + methodsH, headerH, fieldsH };
  });

  const rows = Math.ceil(parsed.classes.length / Math.max(1, cols));
  const rowHeights: number[] = [];
  for (let r = 0; r < rows; r++) {
    let maxH = 90;
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      if (idx < boxDims.length) maxH = Math.max(maxH, boxDims[idx].h);
    }
    rowHeights.push(maxH);
  }

  const positions = new Map<string, { x: number; y: number; w: number; h: number }>();
  let curY = pad;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      if (idx >= parsed.classes.length) break;
      const cls = parsed.classes[idx];
      const dim = boxDims[idx];
      positions.set(cls.id, { x: pad + c * (colW + gapX), y: curY, w: dim.w, h: dim.h });
    }
    curY += rowHeights[r] + gapY;
  }

  const totalW = Math.max(580, pad * 2 + cols * colW + (cols - 1) * gapX);
  const totalH = Math.max(240, curY + 34);

  const relationColor: Record<string, string> = {
    inheritance: '#818CF8',
    realization: '#38BDF8',
    composition: '#F472B6',
    aggregation: '#FBBF24',
    association: '#94A3B8',
    dependency: '#34D399',
  };

  return (
    <svg
      viewBox={`0 0 ${totalW} ${totalH}`}
      className="h-auto w-full select-none"
      role="img"
      aria-label="UML Class Diagram"
    >
      <defs>
        <marker id="uml-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#94A3B8" />
        </marker>
        <marker id="uml-inherit" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="9" markerHeight="9" orient="auto">
          <path d="M 1 1 L 11 6 L 1 11 Z" fill="#0F172A" stroke="#818CF8" strokeWidth="1.6" />
        </marker>
        <marker id="uml-realize" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="9" markerHeight="9" orient="auto">
          <path d="M 1 1 L 11 6 L 1 11 Z" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.6" />
        </marker>
        <marker id="uml-comp" viewBox="0 0 14 10" refX="1" refY="5" markerWidth="11" markerHeight="8" orient="auto">
          <path d="M 1 5 L 7 1 L 13 5 L 7 9 Z" fill="#F472B6" />
        </marker>
        <marker id="uml-agg" viewBox="0 0 14 10" refX="1" refY="5" markerWidth="11" markerHeight="8" orient="auto">
          <path d="M 1 5 L 7 1 L 13 5 L 7 9 Z" fill="#0F172A" stroke="#FBBF24" strokeWidth="1.6" />
        </marker>
      </defs>

      {/* Connector Edges */}
      {parsed.relations.map((rel, i) => {
        const a = positions.get(rel.from);
        const b = positions.get(rel.to);
        if (!a || !b) return null;

        // For inheritance/realization A <|-- B, arrow points from B (child) to A (parent)
        const isReverse = rel.kind === 'inheritance' || rel.kind === 'realization';
        const src = isReverse ? b : a;
        const dst = isReverse ? a : b;

        const sx = src.x + src.w / 2;
        const sy = src.y + src.h / 2;
        const dx = dst.x + dst.w / 2;
        const dy = dst.y + dst.h / 2;

        // Anchor on box edges cleanly
        let x1 = sx;
        let y1 = sy;
        let x2 = dx;
        let y2 = dy;
        if (Math.abs(dx - sx) > Math.abs(dy - sy)) {
          x1 = dx > sx ? src.x + src.w : src.x;
          x2 = dx > sx ? dst.x : dst.x + dst.w;
        } else {
          y1 = dy > sy ? src.y + src.h : src.y;
          y2 = dy > sy ? dst.y : dst.y + dst.h;
        }
        const midX = (x1 + x2) / 2;
        const midY = (y1 + y2) / 2;
        const stroke = relationColor[rel.kind] || '#94A3B8';
        const dashed = rel.kind === 'realization' || rel.kind === 'dependency';
        const markerEnd =
          rel.kind === 'inheritance'
            ? 'url(#uml-inherit)'
            : rel.kind === 'realization'
              ? 'url(#uml-realize)'
              : rel.kind === 'association' || rel.kind === 'dependency'
                ? 'url(#uml-arrow)'
                : undefined;
        const markerStart =
          rel.kind === 'composition' ? 'url(#uml-comp)' : rel.kind === 'aggregation' ? 'url(#uml-agg)' : undefined;

        return (
          <g key={`rel-${i}`}>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={stroke}
              strokeWidth="1.8"
              strokeDasharray={dashed ? '5,4' : undefined}
              markerStart={markerStart}
              markerEnd={markerEnd}
              opacity="0.9"
            />
            {rel.label && (
              <g transform={`translate(${midX}, ${midY})`}>
                <rect x="-54" y="-10" width="108" height="18" rx="4" fill="#0F172A" stroke={stroke} strokeOpacity="0.4" />
                <text textAnchor="middle" y="3" fill="#E2E8F0" fontSize="10" fontFamily="ui-monospace, monospace">
                  {truncate(rel.label, 20)}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* UML Class Boxes */}
      {parsed.classes.map((cls, idx) => {
        const pos = positions.get(cls.id)!;
        const dim = boxDims[idx];
        const isInterface = cls.stereotype?.toLowerCase().includes('interface');
        const isAbstract = cls.stereotype?.toLowerCase().includes('abstract');
        const accent = isInterface ? '#38BDF8' : isAbstract ? '#A78BFA' : '#6366F1';

        return (
          <g key={cls.id} transform={`translate(${pos.x}, ${pos.y})`}>
            <rect width={pos.w} height={pos.h} rx="8" fill="#0F172A" stroke={accent} strokeWidth="1.5" />
            <rect width={pos.w} height={dim.headerH} rx="8" fill={accent} fillOpacity="0.18" />
            <line x1="0" y1={dim.headerH} x2={pos.w} y2={dim.headerH} stroke={accent} strokeOpacity="0.45" />
            {cls.stereotype && (
              <text x={pos.w / 2} y="15" textAnchor="middle" fill={accent} fontSize="10" fontWeight="600">
                «{cls.stereotype}»
              </text>
            )}
            <text
              x={pos.w / 2}
              y={cls.stereotype ? 34 : 21}
              textAnchor="middle"
              fill="#F8FAFC"
              fontSize="13"
              fontWeight="700"
              fontStyle={isAbstract ? 'italic' : 'normal'}
            >
              {cls.id}
            </text>

            {/* Fields compartment */}
            {cls.fields.map((f, fi) => (
              <text
                key={`f-${fi}`}
                x="10"
                y={dim.headerH + 16 + fi * 18}
                fill="#CBD5E1"
                fontSize="11"
                fontFamily="ui-monospace, SFMono-Regular, monospace"
              >
                {truncate(f, 34)}
              </text>
            ))}

            <line
              x1="0"
              y1={dim.headerH + dim.fieldsH}
              x2={pos.w}
              y2={dim.headerH + dim.fieldsH}
              stroke="#334155"
              strokeWidth="1"
            />

            {/* Methods compartment */}
            {cls.methods.map((m, mi) => (
              <text
                key={`m-${mi}`}
                x="10"
                y={dim.headerH + dim.fieldsH + 16 + mi * 18}
                fill="#A5F3FC"
                fontSize="11"
                fontFamily="ui-monospace, SFMono-Regular, monospace"
              >
                {truncate(m, 34)}
              </text>
            ))}
          </g>
        );
      })}

      {/* Compact UML Legend */}
      <g transform={`translate(${pad}, ${totalH - 20})`} fontSize="10" fill="#94A3B8">
        <text x="0" y="0">
          Legend:  ──▷ Inheritance  |  ╌╌▷ Implements  |  ◆── Composition  |  ◇── Aggregation  |  ──&gt; Association  |  ╌╌&gt; Dependency
        </text>
      </g>
    </svg>
  );
}

function renderSequenceDiagramSvg(parsed: ParsedSequenceDiagram) {
  const count = Math.max(1, parsed.participants.length);
  const colW = 190;
  const padX = 28;
  const topY = 24;
  const boxH = 40;
  const rowStep = 46;
  const totalW = Math.max(600, padX * 2 + count * colW);
  const lifelineEndY = topY + boxH + 28 + parsed.messages.length * rowStep + 20;
  const totalH = lifelineEndY + 24;

  const centerX = new Map<string, number>();
  parsed.participants.forEach((p, idx) => {
    centerX.set(p.id, padX + idx * colW + colW / 2);
  });

  return (
    <svg viewBox={`0 0 ${totalW} ${totalH}`} className="h-auto w-full select-none" role="img" aria-label="UML Sequence Diagram">
      <defs>
        <marker id="seq-solid" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#818CF8" />
        </marker>
        <marker id="seq-dashed" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#34D399" />
        </marker>
      </defs>

      {parsed.participants.map((p) => {
        const cx = centerX.get(p.id)!;
        return (
          <g key={p.id}>
            <line x1={cx} y1={topY + boxH} x2={cx} y2={lifelineEndY} stroke="#475569" strokeDasharray="5,5" strokeWidth="1.4" />
            <rect x={cx - 78} y={topY} width="156" height={boxH} rx="8" fill="#1E293B" stroke="#6366F1" strokeWidth="1.4" />
            <text x={cx} y={topY + 24} textAnchor="middle" fill="#F8FAFC" fontSize="11.5" fontWeight="600">
              {truncate(p.label, 22)}
            </text>
          </g>
        );
      })}

      {parsed.messages.map((msg, idx) => {
        const x1 = centerX.get(msg.from) ?? padX + 80;
        const x2 = centerX.get(msg.to) ?? padX + 240;
        const y = topY + boxH + 34 + idx * rowStep;
        const stroke = msg.dashed ? '#34D399' : '#818CF8';
        const midX = (x1 + x2) / 2;
        return (
          <g key={`msg-${idx}`}>
            <line
              x1={x1}
              y1={y}
              x2={x2}
              y2={y}
              stroke={stroke}
              strokeWidth="1.8"
              strokeDasharray={msg.dashed ? '6,4' : undefined}
              markerEnd={msg.dashed ? 'url(#seq-dashed)' : 'url(#seq-solid)'}
            />
            <rect x={midX - 105} y={y - 22} width="210" height="17" rx="4" fill="#0F172A" fillOpacity="0.92" />
            <text x={midX} y={y - 10} textAnchor="middle" fill="#E2E8F0" fontSize="10.5" fontFamily="ui-monospace, monospace">
              {truncate(`${idx + 1}. ${msg.label}`, 36)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function renderStateDiagramSvg(parsed: ParsedStateDiagram) {
  const states = parsed.states;
  const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(states.length + 1))));
  const cellW = 210;
  const cellH = 105;
  const pad = 42;

  const pos = new Map<string, { x: number; y: number }>();
  pos.set('[*]_start', { x: pad + 18, y: pad + 26 });
  states.forEach((st, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    pos.set(st, { x: pad + 75 + c * cellW, y: pad + r * cellH });
  });
  const rows = Math.ceil(states.length / cols);
  pos.set('[*]_end', { x: pad + 75 + Math.min(cols - 1, states.length - 1) * cellW + 170, y: pad + (rows - 1) * cellH + 26 });

  const totalW = Math.max(660, pad * 2 + 120 + cols * cellW + 90);
  const totalH = Math.max(220, pad * 2 + rows * cellH + 20);

  return (
    <svg viewBox={`0 0 ${totalW} ${totalH}`} className="h-auto w-full select-none" role="img" aria-label="UML State Diagram">
      <defs>
        <marker id="st-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#38BDF8" />
        </marker>
      </defs>

      {parsed.transitions.map((t, i) => {
        const fromKey = t.from === '[*]' ? '[*]_start' : t.from;
        const toKey = t.to === '[*]' ? '[*]_end' : t.to;
        const a = pos.get(fromKey);
        const b = pos.get(toKey);
        if (!a || !b) return null;
        const ax = t.from === '[*]' ? a.x + 12 : a.x + 70;
        const ay = t.from === '[*]' ? a.y : a.y + 22;
        const bx = t.to === '[*]' ? b.x - 14 : b.x + 70;
        const by = t.to === '[*]' ? b.y : b.y + 22;
        const mx = (ax + bx) / 2;
        const my = (ay + by) / 2 - (i % 2 === 0 ? 18 : -18);
        return (
          <g key={`tr-${i}`}>
            <path d={`M ${ax} ${ay} Q ${mx} ${my} ${bx} ${by}`} fill="none" stroke="#38BDF8" strokeWidth="1.6" markerEnd="url(#st-arrow)" />
            {t.label && (
              <text x={mx} y={my - 4} textAnchor="middle" fill="#BAE6FD" fontSize="10" fontFamily="ui-monospace, monospace">
                {truncate(t.label, 24)}
              </text>
            )}
          </g>
        );
      })}

      {/* Start circle */}
      {pos.get('[*]_start') && (
        <circle cx={pos.get('[*]_start')!.x} cy={pos.get('[*]_start')!.y} r="10" fill="#38BDF8" />
      )}
      {/* End bullseye */}
      {pos.get('[*]_end') && (
        <g>
          <circle cx={pos.get('[*]_end')!.x} cy={pos.get('[*]_end')!.y} r="12" fill="none" stroke="#F472B6" strokeWidth="2" />
          <circle cx={pos.get('[*]_end')!.x} cy={pos.get('[*]_end')!.y} r="6" fill="#F472B6" />
        </g>
      )}

      {states.map((st) => {
        const p = pos.get(st)!;
        return (
          <g key={st} transform={`translate(${p.x}, ${p.y})`}>
            <rect width="140" height="44" rx="22" fill="#1E293B" stroke="#818CF8" strokeWidth="1.6" />
            <text x="70" y="26" textAnchor="middle" fill="#F8FAFC" fontSize="12" fontWeight="700">
              {truncate(st, 18)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function renderFlowchartSvg(parsed: ParsedFlowchart) {
  const isLR = parsed.direction === 'LR';
  const nodeW = 210;
  const nodeH = 54;
  const cols = isLR ? Math.min(4, Math.max(2, parsed.nodes.length)) : Math.min(3, Math.max(1, Math.ceil(Math.sqrt(parsed.nodes.length))));
  const gapX = 52;
  const gapY = 56;
  const pad = 32;

  const pos = new Map<string, { x: number; y: number }>();
  parsed.nodes.forEach((n, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    pos.set(n.id, { x: pad + c * (nodeW + gapX), y: pad + r * (nodeH + gapY) });
  });

  const rows = Math.ceil(parsed.nodes.length / Math.max(1, cols));
  const totalW = Math.max(600, pad * 2 + cols * nodeW + (cols - 1) * gapX);
  const totalH = Math.max(200, pad * 2 + rows * nodeH + (rows - 1) * gapY);

  return (
    <svg viewBox={`0 0 ${totalW} ${totalH}`} className="h-auto w-full select-none" role="img" aria-label="Architecture Flowchart Diagram">
      <defs>
        <marker id="fl-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#818CF8" />
        </marker>
      </defs>

      {parsed.edges.map((e, i) => {
        const a = pos.get(e.from);
        const b = pos.get(e.to);
        if (!a || !b) return null;
        const x1 = a.x + nodeW / 2;
        const y1 = a.y + nodeH / 2;
        const x2 = b.x + nodeW / 2;
        const y2 = b.y + nodeH / 2;
        const sx = Math.abs(x2 - x1) > Math.abs(y2 - y1) ? (x2 > x1 ? a.x + nodeW : a.x) : x1;
        const sy = Math.abs(x2 - x1) > Math.abs(y2 - y1) ? y1 : (y2 > y1 ? a.y + nodeH : a.y);
        const tx = Math.abs(x2 - x1) > Math.abs(y2 - y1) ? (x2 > x1 ? b.x : b.x + nodeW) : x2;
        const ty = Math.abs(x2 - x1) > Math.abs(y2 - y1) ? y2 : (y2 > y1 ? b.y : b.y + nodeH);
        const mx = (sx + tx) / 2;
        const my = (sy + ty) / 2;
        return (
          <g key={`fe-${i}`}>
            <line
              x1={sx}
              y1={sy}
              x2={tx}
              y2={ty}
              stroke="#818CF8"
              strokeWidth="1.6"
              strokeDasharray={e.dashed ? '5,4' : undefined}
              markerEnd="url(#fl-arrow)"
            />
            {e.label && (
              <g transform={`translate(${mx}, ${my})`}>
                <rect x="-48" y="-9" width="96" height="17" rx="4" fill="#0F172A" stroke="#6366F1" strokeOpacity="0.5" />
                <text textAnchor="middle" y="3" fill="#E0E7FF" fontSize="9.5">
                  {truncate(e.label, 18)}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {parsed.nodes.map((n) => {
        const p = pos.get(n.id)!;
        const lines = n.label.split('\n').slice(0, 3);
        const isDiamond = n.shape === 'diamond';
        const isStadium = n.shape === 'stadium';
        const stroke = isDiamond ? '#F59E0B' : isStadium ? '#34D399' : '#6366F1';
        return (
          <g key={n.id} transform={`translate(${p.x}, ${p.y})`}>
            {isDiamond ? (
              <polygon
                points={`${nodeW / 2},0 ${nodeW},${nodeH / 2} ${nodeW / 2},${nodeH} 0,${nodeH / 2}`}
                fill="#1E293B"
                stroke={stroke}
                strokeWidth="1.6"
              />
            ) : (
              <rect
                width={nodeW}
                height={nodeH}
                rx={isStadium ? 27 : 10}
                fill="#1E293B"
                stroke={stroke}
                strokeWidth="1.5"
              />
            )}
            {lines.map((line, li) => (
              <text
                key={li}
                x={nodeW / 2}
                y={nodeH / 2 - ((lines.length - 1) * 7) + li * 14 + 4}
                textAnchor="middle"
                fill="#F8FAFC"
                fontSize={lines.length > 2 ? '10' : '11.5'}
                fontWeight={li === 0 ? '600' : '400'}
              >
                {truncate(line, 28)}
              </text>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

export function MermaidDiagram({ chart, title, caption }: MermaidDiagramProps) {
  const [showSource, setShowSource] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const safeChart = typeof chart === 'string' ? chart : '';

  const parsed = useMemo(() => {
    try {
      return parseMermaidDiagram(safeChart);
    } catch {
      return null;
    }
  }, [safeChart]);

  const diagramSvg = useMemo(() => {
    if (!parsed) return null;
    try {
      if (parsed.type === 'classDiagram') return renderClassDiagramSvg(parsed);
      if (parsed.type === 'sequenceDiagram') return renderSequenceDiagramSvg(parsed);
      if (parsed.type === 'stateDiagram') return renderStateDiagramSvg(parsed);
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
      // ignore clipboard errors in restricted contexts
    }
  };

  return (
    <div className="my-4 overflow-hidden rounded-xl border border-border bg-[#0B1120] shadow-sm">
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
            aria-label="Expand diagram"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {showSource || !diagramSvg ? (
        <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-200">{safeChart}</pre>
      ) : (
        <div className="overflow-x-auto p-4">{diagramSvg}</div>
      )}

      {expanded && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0B1120] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
              <div>
                <p className="font-semibold text-white">{title || 'UML Diagram View'}</p>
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
