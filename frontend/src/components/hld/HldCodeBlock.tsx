import { useState } from 'react';
import { Check, Copy, FileCode2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface HldCodeBlockProps {
  code: string;
  filename?: string;
  language?: string;
  title?: string;
}

const KEYWORDS = new Set([
  // SQL
  'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE',
  'CREATE', 'TABLE', 'INDEX', 'UNIQUE', 'PRIMARY', 'KEY', 'NOT', 'NULL', 'DEFAULT',
  'REFERENCES', 'CHECK', 'CONSTRAINT', 'ORDER', 'BY', 'DESC', 'ASC', 'LIMIT', 'OFFSET',
  'FOR', 'NOWAIT', 'AND', 'OR', 'IN', 'WITH', 'CLUSTERING', 'PARTITION', 'INCLUDE',
  'UUID', 'BIGINT', 'INT', 'TEXT', 'VARCHAR', 'CHAR', 'BOOLEAN', 'TIMESTAMPTZ', 'TIMESTAMP',
  'JSONB', 'JSON', 'NUMERIC', 'DOUBLE', 'PRECISION', 'BLOB', 'TIME', 'TRUE', 'FALSE', 'NOW',
  // HTTP / Proto / YAML / Lua / Java / Go
  'GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HTTP/2', 'HTTP/1.1', 'WS', 'WSS',
  'local', 'if', 'then', 'else', 'end', 'return', 'function', 'message', 'service', 'rpc',
  'returns', 'syntax', 'public', 'private', 'class', 'interface', 'record', 'final', 'void',
  'true', 'false', 'null', 'async', 'await', 'const', 'let',
]);

function highlightLine(line: string) {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('--') || trimmed.startsWith('#') || trimmed.startsWith('//')) {
    return <span className="italic text-slate-500">{line}</span>;
  }

  // YAML key: value highlighting
  const yamlMatch = line.match(/^(\s*)([A-Za-z0-9_.-]+)(:)(\s.*)?$/);
  if (yamlMatch && !trimmed.startsWith('{') && !trimmed.startsWith('"')) {
    return (
      <>
        <span>{yamlMatch[1]}</span>
        <span className="text-sky-300">{yamlMatch[2]}</span>
        <span className="text-slate-400">{yamlMatch[3]}</span>
        <span className="text-amber-200">{yamlMatch[4] ?? ''}</span>
      </>
    );
  }

  const tokens = line.split(/(\s+|[(){}[\].,;<>:=+\-/*"'`])/g).filter(Boolean);
  let quoteChar: string | null = null;

  return (
    <>
      {tokens.map((tok, i) => {
        if ((tok === '"' || tok === "'") && !quoteChar) {
          quoteChar = tok;
          return <span key={i} className="text-amber-300">{tok}</span>;
        }
        if (tok === quoteChar) {
          quoteChar = null;
          return <span key={i} className="text-amber-300">{tok}</span>;
        }
        if (quoteChar) {
          return <span key={i} className="text-amber-300">{tok}</span>;
        }
        if (KEYWORDS.has(tok) || KEYWORDS.has(tok.toUpperCase())) {
          return <span key={i} className="font-medium text-indigo-400">{tok}</span>;
        }
        if (/^\d+(\.\d+)?$/.test(tok)) {
          return <span key={i} className="text-emerald-300">{tok}</span>;
        }
        if (/^[A-Z][A-Z0-9_]{2,}$/.test(tok)) {
          return <span key={i} className="text-cyan-300">{tok}</span>;
        }
        return <span key={i} className="text-slate-200">{tok}</span>;
      })}
    </>
  );
}

export function HldCodeBlock({ code, filename, language = 'sql', title }: HldCodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const safeCode = typeof code === 'string' ? code : '';
  const lines = safeCode.trimEnd().split('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(safeCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-border bg-[#080E1E]">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] px-4 py-2">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <FileCode2 className="h-3.5 w-3.5 text-sky-400" />
          <span className="font-mono font-medium">{filename || `${language.toUpperCase()} Spec`}</span>
          {title && <span className="hidden text-slate-400 sm:inline">— {title}</span>}
        </div>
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
      </div>
      <div className="overflow-x-auto p-4 font-mono text-[12px] leading-relaxed">
        {lines.map((line, idx) => (
          <div key={idx} className="flex gap-4">
            <span className="w-6 shrink-0 select-none text-right text-slate-600">{idx + 1}</span>
            <span className="whitespace-pre">{highlightLine(line)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
