/**
 * Pure TypeScript parser for Mermaid classDiagram, sequenceDiagram,
 * stateDiagram-v2, and flowchart TD/LR syntax used across the LLD module.
 * Shared between MermaidDiagram.tsx and automated diagram verification tests.
 */

export interface ClassNode {
  id: string;
  stereotype?: string;
  fields: string[];
  methods: string[];
}

export interface ClassRelation {
  from: string;
  to: string;
  kind: 'inheritance' | 'realization' | 'composition' | 'aggregation' | 'association' | 'dependency';
  label?: string;
}

export interface ParsedClassDiagram {
  type: 'classDiagram';
  classes: ClassNode[];
  relations: ClassRelation[];
}

export interface SequenceParticipant {
  id: string;
  label: string;
}

export interface SequenceMessage {
  from: string;
  to: string;
  dashed: boolean;
  label: string;
}

export interface ParsedSequenceDiagram {
  type: 'sequenceDiagram';
  participants: SequenceParticipant[];
  messages: SequenceMessage[];
}

export interface StateTransition {
  from: string;
  to: string;
  label?: string;
}

export interface ParsedStateDiagram {
  type: 'stateDiagram';
  states: string[];
  transitions: StateTransition[];
}

export interface FlowNode {
  id: string;
  label: string;
  shape: 'rect' | 'stadium' | 'diamond';
}

export interface FlowEdge {
  from: string;
  to: string;
  dashed: boolean;
  label?: string;
}

export interface ParsedFlowchart {
  type: 'flowchart';
  direction: 'TD' | 'LR';
  nodes: FlowNode[];
  edges: FlowEdge[];
}

export type ParsedMermaidDiagram =
  | ParsedClassDiagram
  | ParsedSequenceDiagram
  | ParsedStateDiagram
  | ParsedFlowchart;

function cleanMermaidType(text: string): string {
  return text.replace(/~([^~]+)~/g, '<$1>').replace(/<br\s*\/?>/gi, '\n').trim();
}

export function parseMermaidDiagram(source: string): ParsedMermaidDiagram {
  const safeSource = typeof source === 'string' ? source : '';
  const lines = safeSource
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('%%'));

  const header = lines[0] || '';
  if (header.startsWith('classDiagram')) {
    return parseClassDiagram(lines.slice(1));
  }
  if (header.startsWith('sequenceDiagram')) {
    return parseSequenceDiagram(lines.slice(1));
  }
  if (header.startsWith('stateDiagram')) {
    return parseStateDiagram(lines.slice(1));
  }
  const direction: 'TD' | 'LR' = /\bLR\b/i.test(header) ? 'LR' : 'TD';
  return parseFlowchart(lines.slice(1), direction);
}

function parseClassDiagram(lines: string[]): ParsedClassDiagram {
  const map = new Map<string, ClassNode>();
  const relations: ClassRelation[] = [];

  const ensureClass = (name: string): ClassNode => {
    const clean = name.trim();
    if (!map.has(clean)) {
      map.set(clean, { id: clean, fields: [], methods: [] });
    }
    return map.get(clean)!;
  };

  let current: ClassNode | null = null;

  for (const line of lines) {
    if (line === '}') {
      current = null;
      continue;
    }

    const openMatch = line.match(/^class\s+([A-Za-z0-9_]+)\s*\{$/);
    if (openMatch) {
      current = ensureClass(openMatch[1]);
      continue;
    }

    const singleClassMatch = line.match(/^class\s+([A-Za-z0-9_]+)$/);
    if (singleClassMatch) {
      ensureClass(singleClassMatch[1]);
      continue;
    }

    if (current) {
      const stereoMatch = line.match(/^<<(.+)>>$/);
      if (stereoMatch) {
        current.stereotype = stereoMatch[1].trim();
      } else {
        const cleaned = cleanMermaidType(line);
        if (cleaned.includes('(')) {
          current.methods.push(cleaned);
        } else {
          current.fields.push(cleaned);
        }
      }
      continue;
    }

    // Match relation arrows: A <|-- B, A <|.. B, A *-- B, A o-- B, A --> B, A ..> B
    const relMatch = line.match(
      /^([A-Za-z0-9_]+)\s*(<\|\-\-|<\|\.\.|\*\-\-|o\-\-|\-\->|\.\.>)\s*([A-Za-z0-9_]+)(?:\s*:\s*(.+))?$/
    );
    if (relMatch) {
      const [, lhs, op, rhs, label] = relMatch;
      ensureClass(lhs);
      ensureClass(rhs);
      let kind: ClassRelation['kind'] = 'association';
      if (op === '<|--') kind = 'inheritance';
      else if (op === '<|..') kind = 'realization';
      else if (op === '*--') kind = 'composition';
      else if (op === 'o--') kind = 'aggregation';
      else if (op === '..>') kind = 'dependency';
      relations.push({ from: lhs, to: rhs, kind, label: label?.trim() });
    }
  }

  return { type: 'classDiagram', classes: Array.from(map.values()), relations };
}

function parseSequenceDiagram(lines: string[]): ParsedSequenceDiagram {
  const map = new Map<string, SequenceParticipant>();
  const messages: SequenceMessage[] = [];

  const ensure = (id: string, label?: string) => {
    const clean = id.trim();
    if (!map.has(clean)) {
      map.set(clean, { id: clean, label: label ? label.trim() : clean });
    } else if (label) {
      map.get(clean)!.label = label.trim();
    }
  };

  for (const line of lines) {
    const pMatch = line.match(/^participant\s+([A-Za-z0-9_]+)(?:\s+as\s+(.+))?$/);
    if (pMatch) {
      ensure(pMatch[1], pMatch[2]);
      continue;
    }
    const msgMatch = line.match(/^([A-Za-z0-9_]+)\s*(-->>|->>|-->|->)\s*([A-Za-z0-9_]+)\s*:\s*(.+)$/);
    if (msgMatch) {
      const [, from, arrow, to, label] = msgMatch;
      ensure(from);
      ensure(to);
      messages.push({
        from: from.trim(),
        to: to.trim(),
        dashed: arrow.startsWith('--'),
        label: label.trim(),
      });
    }
  }

  return { type: 'sequenceDiagram', participants: Array.from(map.values()), messages };
}

function parseStateDiagram(lines: string[]): ParsedStateDiagram {
  const states = new Set<string>();
  const transitions: StateTransition[] = [];

  for (const line of lines) {
    const match = line.match(/^(\[\*\]|[A-Za-z0-9_]+)\s*-->\s*(\[\*\]|[A-Za-z0-9_]+)(?:\s*:\s*(.+))?$/);
    if (match) {
      const [, from, to, label] = match;
      if (from !== '[*]') states.add(from);
      if (to !== '[*]') states.add(to);
      transitions.push({ from, to, label: label?.trim() });
    }
  }

  return { type: 'stateDiagram', states: Array.from(states), transitions };
}

function extractFlowNodeToken(token: string, map: Map<string, FlowNode>): string {
  const trimmed = token.trim();
  const stadium = trimmed.match(/^([A-Za-z0-9_]+)\(\[(.+)\]\)$/);
  if (stadium) {
    const id = stadium[1];
    map.set(id, { id, label: cleanMermaidType(stadium[2].replace(/^"|"$/g, '')), shape: 'stadium' });
    return id;
  }
  const diamond = trimmed.match(/^([A-Za-z0-9_]+)\{(.+)\}$/);
  if (diamond) {
    const id = diamond[1];
    map.set(id, { id, label: cleanMermaidType(diamond[2].replace(/^"|"$/g, '')), shape: 'diamond' });
    return id;
  }
  const rect = trimmed.match(/^([A-Za-z0-9_]+)\[(.+)\]$/);
  if (rect) {
    const id = rect[1];
    map.set(id, { id, label: cleanMermaidType(rect[2].replace(/^"|"$/g, '')), shape: 'rect' });
    return id;
  }
  const idOnly = trimmed.replace(/[^A-Za-z0-9_]/g, '');
  if (idOnly && !map.has(idOnly)) {
    map.set(idOnly, { id: idOnly, label: idOnly, shape: 'rect' });
  }
  return idOnly;
}

function parseFlowchart(lines: string[], direction: 'TD' | 'LR'): ParsedFlowchart {
  const nodes = new Map<string, FlowNode>();
  const edges: FlowEdge[] = [];

  for (const line of lines) {
    // Support: A -->|label| B, A -. label .-> B, A --> B
    let match = line.match(/^(.+?)\s*-->\|([^|]+)\|\s*(.+)$/);
    if (match) {
      const from = extractFlowNodeToken(match[1], nodes);
      const to = extractFlowNodeToken(match[3], nodes);
      if (from && to) edges.push({ from, to, dashed: false, label: match[2].trim() });
      continue;
    }
    match = line.match(/^(.+?)\s*-\.\s*([^.]+?)\s*\.->\s*(.+)$/);
    if (match) {
      const from = extractFlowNodeToken(match[1], nodes);
      const to = extractFlowNodeToken(match[3], nodes);
      if (from && to) edges.push({ from, to, dashed: true, label: match[2].trim() });
      continue;
    }
    match = line.match(/^(.+?)\s*-->\s*(.+)$/);
    if (match) {
      const from = extractFlowNodeToken(match[1], nodes);
      const to = extractFlowNodeToken(match[2], nodes);
      if (from && to) edges.push({ from, to, dashed: false });
    }
  }

  return { type: 'flowchart', direction, nodes: Array.from(nodes.values()), edges };
}
