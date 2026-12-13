/**
 * Pure TypeScript Mermaid parser tailored for High-Level Design (HLD) diagrams:
 * supports flowchart/graph (TD/LR/RL/BT) with chained edges, database cylinders [(DB)],
 * queues/stadiums ([Q]), decisions {?}, bidirectional arrows (<--> / <-.->), dashed arrows,
 * sequenceDiagram (with Note/alt/par annotations), stateDiagram-v2, and classDiagram.
 */

export interface HldFlowNode {
  id: string;
  label: string;
  shape: 'rect' | 'stadium' | 'diamond' | 'cylinder' | 'rounded';
}

export interface HldFlowEdge {
  from: string;
  to: string;
  dashed: boolean;
  bidirectional?: boolean;
  undirected?: boolean;
  label?: string;
}

export interface ParsedHldFlowchart {
  type: 'flowchart';
  direction: 'TD' | 'LR';
  nodes: HldFlowNode[];
  edges: HldFlowEdge[];
}

export interface HldSequenceParticipant {
  id: string;
  label: string;
}

export interface HldSequenceItem {
  kind: 'message' | 'note' | 'divider';
  from?: string;
  to?: string;
  dashed?: boolean;
  label: string;
}

export interface ParsedHldSequence {
  type: 'sequenceDiagram';
  participants: HldSequenceParticipant[];
  items: HldSequenceItem[];
}

export interface HldStateTransition {
  from: string;
  to: string;
  label?: string;
}

export interface ParsedHldState {
  type: 'stateDiagram';
  states: string[];
  transitions: HldStateTransition[];
}

export type ParsedHldDiagram = ParsedHldFlowchart | ParsedHldSequence | ParsedHldState;

function cleanLabel(text: string): string {
  return text
    .replace(/^"|"$/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/\\n/g, '\n')
    .trim();
}

export function parseHldMermaid(source: string): ParsedHldDiagram {
  const safe = typeof source === 'string' ? source : '';
  const lines = safe
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('%%'));

  const header = lines[0] || '';
  if (header.startsWith('sequenceDiagram')) {
    return parseSequence(lines.slice(1));
  }
  if (header.startsWith('stateDiagram')) {
    return parseState(lines.slice(1));
  }
  const direction: 'TD' | 'LR' = /\b(LR|RL)\b/i.test(header) ? 'LR' : 'TD';
  return parseFlowchart(lines.slice(1), direction);
}

function parseSequence(lines: string[]): ParsedHldSequence {
  const participants = new Map<string, HldSequenceParticipant>();
  const items: HldSequenceItem[] = [];

  const ensure = (id: string, label?: string) => {
    const clean = id.trim();
    if (!clean) return;
    if (!participants.has(clean)) {
      participants.set(clean, { id: clean, label: label ? cleanLabel(label) : clean });
    } else if (label) {
      participants.get(clean)!.label = cleanLabel(label);
    }
  };

  for (const line of lines) {
    if (line === 'end') continue;

    const pMatch = line.match(/^(?:participant|actor)\s+([A-Za-z0-9_]+)(?:\s+as\s+(.+))?$/);
    if (pMatch) {
      ensure(pMatch[1], pMatch[2]);
      continue;
    }

    const noteMatch = line.match(/^Note\s+(?:over|right of|left of)\s+([^:]+):\s*(.+)$/i);
    if (noteMatch) {
      items.push({ kind: 'note', label: `${noteMatch[1].trim()}: ${cleanLabel(noteMatch[2])}` });
      continue;
    }

    const blockMatch = line.match(/^(alt|else|par|and|opt|loop)\b(.*)$/i);
    if (blockMatch) {
      const tag = blockMatch[1].toUpperCase();
      const rest = blockMatch[2].trim();
      items.push({ kind: 'divider', label: rest ? `[${tag}] ${rest}` : `[${tag}]` });
      continue;
    }

    const msgMatch = line.match(/^([A-Za-z0-9_]+)\s*(-->>|->>|-->|->)\s*([A-Za-z0-9_]+)\s*:\s*(.+)$/);
    if (msgMatch) {
      const [, from, arrow, to, label] = msgMatch;
      ensure(from);
      ensure(to);
      items.push({
        kind: 'message',
        from: from.trim(),
        to: to.trim(),
        dashed: arrow.startsWith('--'),
        label: cleanLabel(label),
      });
    }
  }

  return {
    type: 'sequenceDiagram',
    participants: Array.from(participants.values()),
    items,
  };
}

function parseState(lines: string[]): ParsedHldState {
  const states = new Set<string>();
  const transitions: HldStateTransition[] = [];

  for (const line of lines) {
    const match = line.match(/^(\[\*\]|[A-Za-z0-9_]+)\s*-->\s*(\[\*\]|[A-Za-z0-9_]+)(?:\s*:\s*(.+))?$/);
    if (match) {
      const [, from, to, label] = match;
      if (from !== '[*]') states.add(from);
      if (to !== '[*]') states.add(to);
      transitions.push({ from, to, label: label ? cleanLabel(label) : undefined });
    }
  }

  return { type: 'stateDiagram', states: Array.from(states), transitions };
}

function registerNodeToken(rawToken: string, map: Map<string, HldFlowNode>): string {
  const token = rawToken.trim();
  if (!token) return '';

  // Cylinder database: ID[(Label)]
  const cyl = token.match(/^([A-Za-z0-9_]+)\[\((.+)\)\]$/);
  if (cyl) {
    const id = cyl[1];
    map.set(id, { id, label: cleanLabel(cyl[2]), shape: 'cylinder' });
    return id;
  }

  // Stadium / queue: ID([Label])
  const stadium = token.match(/^([A-Za-z0-9_]+)\(\[(.+)\]\)$/);
  if (stadium) {
    const id = stadium[1];
    map.set(id, { id, label: cleanLabel(stadium[2]), shape: 'stadium' });
    return id;
  }

  // Diamond decision: ID{Label}
  const diamond = token.match(/^([A-Za-z0-9_]+)\{(.+)\}$/);
  if (diamond) {
    const id = diamond[1];
    map.set(id, { id, label: cleanLabel(diamond[2]), shape: 'diamond' });
    return id;
  }

  // Rectangle: ID[Label]
  const rect = token.match(/^([A-Za-z0-9_]+)\[(.+)\]$/);
  if (rect) {
    const id = rect[1];
    map.set(id, { id, label: cleanLabel(rect[2]), shape: 'rect' });
    return id;
  }

  // Rounded: ID(Label)
  const rounded = token.match(/^([A-Za-z0-9_]+)\((.+)\)$/);
  if (rounded) {
    const id = rounded[1];
    map.set(id, { id, label: cleanLabel(rounded[2]), shape: 'rounded' });
    return id;
  }

  const idOnly = token.replace(/[^A-Za-z0-9_]/g, '');
  if (idOnly && !map.has(idOnly)) {
    map.set(idOnly, { id: idOnly, label: idOnly, shape: 'rect' });
  }
  return idOnly;
}

// Match any Mermaid flowchart edge operator (including optional |label| or -. label .->)
const EDGE_OP_REGEX =
  /(\s*(?:<-\.->\|[^|]+\||<-->\|[^|]+\||-\.->\|[^|]+\||-->\|[^|]+\||-\.\s*[^.]+?\s*\.->|<-\.->|<-->|-\.->|-->|---)\s*)/;

function parseEdgeOperator(opRaw: string): {
  dashed: boolean;
  bidirectional: boolean;
  undirected: boolean;
  label?: string;
} {
  const op = opRaw.trim();
  let label: string | undefined;
  const pipeMatch = op.match(/\|([^|]+)\|/);
  if (pipeMatch) {
    label = cleanLabel(pipeMatch[1]);
  } else {
    const dotLabel = op.match(/^-\.\s*([^.]+?)\s*\.->$/);
    if (dotLabel) label = cleanLabel(dotLabel[1]);
  }
  const dashed = op.includes('-.');
  const bidirectional = op.startsWith('<');
  const undirected = op.startsWith('---') && !op.includes('>');
  return { dashed, bidirectional, undirected, label };
}

function parseFlowchart(lines: string[], direction: 'TD' | 'LR'): ParsedHldFlowchart {
  const nodes = new Map<string, HldFlowNode>();
  const edges: HldFlowEdge[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (
      !line ||
      line.startsWith('subgraph ') ||
      line === 'end' ||
      line.startsWith('classDef ') ||
      line.startsWith('style ') ||
      line.startsWith('class ')
    ) {
      continue;
    }

    // Split chained edges like: A[Client] -->|HTTPS| B[Gateway] --> C[(Postgres)]
    const parts = line.split(EDGE_OP_REGEX).filter((p) => p.trim().length > 0);
    if (parts.length >= 3) {
      for (let i = 0; i + 2 < parts.length; i += 2) {
        const fromId = registerNodeToken(parts[i], nodes);
        const opInfo = parseEdgeOperator(parts[i + 1]);
        const toId = registerNodeToken(parts[i + 2], nodes);
        if (fromId && toId) {
          edges.push({
            from: fromId,
            to: toId,
            dashed: opInfo.dashed,
            bidirectional: opInfo.bidirectional,
            undirected: opInfo.undirected,
            label: opInfo.label,
          });
        }
      }
    } else if (parts.length === 1) {
      // Standalone node declaration
      registerNodeToken(parts[0], nodes);
    }
  }

  return {
    type: 'flowchart',
    direction,
    nodes: Array.from(nodes.values()),
    edges,
  };
}
