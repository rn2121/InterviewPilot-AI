import { useState } from 'react';
import { Check, Copy, FileCode2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface CodeBlockProps {
  code: string;
  filename?: string;
  language?: string;
  title?: string;
}

const JAVA_KEYWORDS = new Set([
  'public', 'private', 'protected', 'class', 'interface', 'abstract', 'final', 'static',
  'void', 'return', 'new', 'if', 'else', 'for', 'while', 'switch', 'case', 'default',
  'try', 'catch', 'finally', 'throw', 'throws', 'extends', 'implements', 'import',
  'package', 'record', 'enum', 'synchronized', 'volatile', 'this', 'super', 'boolean',
  'int', 'long', 'double', 'float', 'char', 'true', 'false', 'null', 'var', 'sealed',
]);

function highlightLine(line: string) {
  const commentIdx = line.indexOf('//');
  const codePart = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
  const commentPart = commentIdx >= 0 ? line.slice(commentIdx) : '';

  const tokens = codePart.split(/(\s+|[(){}[\].,;<>:=+\-/*"]|@\w+)/g).filter(Boolean);
  let inString = false;

  return (
    <>
      {tokens.map((tok, i) => {
        if (tok === '"') {
          inString = !inString;
          return <span key={i} className="text-amber-300">{tok}</span>;
        }
        if (inString) {
          return <span key={i} className="text-amber-300">{tok}</span>;
        }
        if (tok.startsWith('@')) {
          return <span key={i} className="text-fuchsia-400">{tok}</span>;
        }
        if (JAVA_KEYWORDS.has(tok)) {
          return <span key={i} className="font-medium text-indigo-400">{tok}</span>;
        }
        if (/^[A-Z][A-Za-z0-9_]*$/.test(tok)) {
          return <span key={i} className="text-sky-300">{tok}</span>;
        }
        if (/^\d+(\.\d+)?[Ll]?$/.test(tok)) {
          return <span key={i} className="text-emerald-300">{tok}</span>;
        }
        return <span key={i} className="text-slate-200">{tok}</span>;
      })}
      {commentPart && <span className="italic text-slate-500">{commentPart}</span>}
    </>
  );
}

export function CodeBlock({ code, filename, language = 'java', title }: CodeBlockProps) {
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
    <div className="my-4 overflow-hidden rounded-xl border border-border bg-[#0B1120]">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] px-4 py-2">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <FileCode2 className="h-3.5 w-3.5 text-indigo-400" />
          <span className="font-mono font-medium">{filename || `${language.toUpperCase()} Example`}</span>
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
      <div className="overflow-x-auto p-4 font-mono text-[12.5px] leading-relaxed">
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
