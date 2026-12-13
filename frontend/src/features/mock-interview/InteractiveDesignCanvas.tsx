import { useState } from 'react';
import { ArrowRight, Link2, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { cn } from '@/utils/cn';

export interface CanvasNode {
  id: string;
  label: string;
  category: string;
  note: string;
}

export interface CanvasEdge {
  id: string;
  from: string;
  to: string;
  label: string;
}

interface InteractiveDesignCanvasProps {
  mode: 'LLD' | 'HLD';
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  designNotes: string;
  onChangeNodes: (nodes: CanvasNode[]) => void;
  onChangeEdges: (edges: CanvasEdge[]) => void;
  onChangeNotes: (notes: string) => void;
}

const PALETTES: Record<'LLD' | 'HLD', Array<{ label: string; category: string; defaultNote: string }>> = {
  LLD: [
    { label: 'Interface / Strategy', category: 'Interface', defaultNote: 'Pluggable contract (OCP/DIP)' },
    { label: 'Domain Entity', category: 'Class', defaultNote: 'Core state + invariants' },
    { label: 'Service / Manager', category: 'Service', defaultNote: 'Orchestrates domain use cases' },
    { label: 'Factory / Builder', category: 'Pattern', defaultNote: 'Encapsulates object creation' },
    { label: 'Repository / Store', category: 'Data', defaultNote: 'Persistence abstraction' },
    { label: 'Concurrency Lock', category: 'Safety', defaultNote: 'Thread-safe state guard' },
  ],
  HLD: [
    { label: 'Client / CDN Edge', category: 'Edge', defaultNote: 'Static + edge TLS termination' },
    { label: 'Load Balancer', category: 'Edge', defaultNote: 'L7 routing & health checks' },
    { label: 'API Gateway', category: 'Gateway', defaultNote: 'Auth, rate limiting & routing' },
    { label: 'Core Microservice', category: 'Service', defaultNote: 'Stateless horizontally scaled pods' },
    { label: 'Redis Cache', category: 'Cache', defaultNote: 'Cache-aside / hot-key protection' },
    { label: 'Kafka Queue', category: 'Async', defaultNote: 'Partitioned event log & DLQ' },
    { label: 'Sharded Database', category: 'Database', defaultNote: 'Primary + read replicas' },
  ],
};

const CATEGORY_COLORS: Record<string, string> = {
  Interface: 'border-cyan-500/45 bg-cyan-500/12 text-cyan-200',
  Class: 'border-violet-500/45 bg-violet-500/12 text-violet-200',
  Service: 'border-indigo-500/45 bg-indigo-500/12 text-indigo-200',
  Pattern: 'border-emerald-500/45 bg-emerald-500/12 text-emerald-200',
  Data: 'border-amber-500/45 bg-amber-500/12 text-amber-200',
  Safety: 'border-rose-500/45 bg-rose-500/12 text-rose-200',
  Edge: 'border-cyan-500/45 bg-cyan-500/12 text-cyan-200',
  Gateway: 'border-violet-500/45 bg-violet-500/12 text-violet-200',
  Cache: 'border-amber-500/45 bg-amber-500/12 text-amber-200',
  Async: 'border-emerald-500/45 bg-emerald-500/12 text-emerald-200',
  Database: 'border-rose-500/45 bg-rose-500/12 text-rose-200',
};

/**
 * Interactive component & relationship design canvas for LLD (Classes/Interfaces/Patterns)
 * and HLD (Distributed Services/Caches/Queues/Databases). State syncs live to the backend
 * so the AI interviewer evaluates the candidate's actual design artifacts.
 */
export function InteractiveDesignCanvas({
  mode,
  nodes,
  edges,
  designNotes,
  onChangeNodes,
  onChangeEdges,
  onChangeNotes,
}: InteractiveDesignCanvasProps) {
  const [customLabel, setCustomLabel] = useState('');
  const [edgeFrom, setEdgeFrom] = useState('');
  const [edgeTo, setEdgeTo] = useState('');
  const [edgeLabel, setEdgeLabel] = useState(mode === 'LLD' ? 'implements / uses' : 'HTTPS / async');

  const addNode = (label: string, category: string, note: string) => {
    const id = `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    onChangeNodes([...nodes, { id, label, category, note }]);
  };

  const handleAddCustom = () => {
    if (!customLabel.trim()) return;
    addNode(customLabel.trim(), mode === 'LLD' ? 'Class' : 'Service', '');
    setCustomLabel('');
  };

  const removeNode = (id: string) => {
    onChangeNodes(nodes.filter((n) => n.id !== id));
    onChangeEdges(edges.filter((e) => e.from !== id && e.to !== id));
  };

  const handleConnect = () => {
    if (!edgeFrom || !edgeTo || edgeFrom === edgeTo) return;
    const id = `e-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    onChangeEdges([
      ...edges,
      { id, from: edgeFrom, to: edgeTo, label: edgeLabel.trim() || 'connects' },
    ]);
  };

  const labelById = (id: string) => nodes.find((n) => n.id === id)?.label ?? id;

  return (
    <div className="space-y-4" data-testid={`interactive-canvas-${mode.toLowerCase()}`}>
      {/* Component Palette */}
      <div className="rounded-xl border border-white/10 bg-[#0D1426] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
            {mode === 'LLD' ? 'Add Class / Interface / Pattern' : 'Add System Component'}
          </p>
          <span className="text-[11px] text-slate-400">
            {nodes.length} components · {edges.length} connections
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PALETTES[mode].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => addNode(item.label, item.category, item.defaultNote)}
              className={cn(
                'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-all hover:brightness-110',
                CATEGORY_COLORS[item.category] ?? 'border-white/15 bg-white/5 text-slate-200'
              )}
            >
              <Plus className="h-3 w-3" />
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex gap-2 pt-1">
          <Input
            value={customLabel}
            onChange={(e) => setCustomLabel(e.target.value)}
            placeholder={
              mode === 'LLD'
                ? 'Custom class name (e.g., ParkingSpotManager)...'
                : 'Custom service (e.g., KeyGenerationService)...'
            }
            className="h-8 bg-[#0A0F1E] text-xs"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddCustom();
              }
            }}
          />
          <Button type="button" size="sm" variant="outline" className="h-8 text-xs" onClick={handleAddCustom}>
            Add
          </Button>
        </div>
      </div>

      {/* Live Visual Component Grid */}
      <div className="min-h-[140px] rounded-xl border border-white/10 bg-[#080D1B] bg-grid-subtle p-3.5 space-y-3">
        {nodes.length === 0 ? (
          <div className="flex h-28 flex-col items-center justify-center text-center text-xs text-slate-400">
            <p className="font-medium text-slate-300">
              {mode === 'LLD'
                ? 'Click components above to sketch your class & interface hierarchy'
                : 'Click components above to build your distributed architecture diagram'}
            </p>
            <p className="mt-1 text-[11px]">
              Your AI interviewer observes components and connections you place here.
            </p>
          </div>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {nodes.map((node) => (
              <div
                key={node.id}
                className="rounded-xl border border-white/10 bg-[#121B31]/95 p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={cn(
                        'rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase',
                        CATEGORY_COLORS[node.category] ?? 'border-white/15 bg-white/5 text-slate-200'
                      )}
                    >
                      {node.category}
                    </span>
                    <span className="truncate text-xs font-semibold text-white">{node.label}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeNode(node.id)}
                    className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-rose-400"
                    aria-label={`Remove ${node.label}`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
                <input
                  value={node.note}
                  onChange={(e) =>
                    onChangeNodes(
                      nodes.map((n) => (n.id === node.id ? { ...n, note: e.target.value } : n))
                    )
                  }
                  placeholder={
                    mode === 'LLD'
                      ? 'Methods / fields / responsibility...'
                      : 'Scaling / caching / sharding note...'
                  }
                  className="w-full rounded border border-white/10 bg-[#0A0F1E] px-2 py-1 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              </div>
            ))}
          </div>
        )}

        {/* Relationship / Traffic Flow Connector */}
        {nodes.length >= 2 && (
          <div className="border-t border-white/10 pt-3 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <Link2 className="h-3.5 w-3.5 text-cyan-400" />
              <select
                value={edgeFrom}
                onChange={(e) => setEdgeFrom(e.target.value)}
                className="h-7 rounded border border-white/15 bg-[#0A0F1E] px-2 text-[11px] text-slate-200"
              >
                <option value="">From...</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </select>
              <ArrowRight className="h-3 w-3 text-slate-400" />
              <select
                value={edgeTo}
                onChange={(e) => setEdgeTo(e.target.value)}
                className="h-7 rounded border border-white/15 bg-[#0A0F1E] px-2 text-[11px] text-slate-200"
              >
                <option value="">To...</option>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </select>
              <Input
                value={edgeLabel}
                onChange={(e) => setEdgeLabel(e.target.value)}
                className="h-7 w-32 bg-[#0A0F1E] text-[11px]"
                placeholder="Relation"
              />
              <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={handleConnect}>
                Connect
              </Button>
            </div>

            {edges.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {edges.map((ed) => (
                  <Badge key={ed.id} variant="outline" className="gap-1.5 text-[10px]">
                    {labelById(ed.from)} → {labelById(ed.to)} ({ed.label})
                    <button
                      type="button"
                      onClick={() => onChangeEdges(edges.filter((x) => x.id !== ed.id))}
                      className="text-slate-400 hover:text-rose-400"
                    >
                      ×
                    </button>
                  </Badge>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Structured Design / Architecture Notes */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
          {mode === 'LLD'
            ? 'Design Notes (Interfaces, SOLID, Patterns & Concurrency)'
            : 'Architecture Notes (APIs, DB Sharding, Caching, Queues & Failover)'}
        </p>
        <Textarea
          rows={5}
          value={designNotes}
          onChange={(e) => onChangeNotes(e.target.value)}
          data-testid={`design-notes-${mode.toLowerCase()}`}
          placeholder={
            mode === 'LLD'
              ? 'Document class signatures, SOLID principles applied, design patterns (Strategy/Factory/State), and thread-safety guarantees...'
              : 'Document QPS estimates, REST/gRPC APIs, DB schema & partition key, Redis caching & TTLs, Kafka topics, and failure recovery...'
          }
          className="bg-[#0A0F1E] font-mono text-xs text-slate-100"
        />
      </div>
    </div>
  );
}
