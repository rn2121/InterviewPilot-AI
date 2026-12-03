import { Suspense, lazy, useState } from 'react';
import { Code2 } from 'lucide-react';
import { useAppStore } from '@/store/appStore';
import type { ProgrammingLanguage } from '@/types';

const MonacoEditor = lazy(() => import('@monaco-editor/react'));

const MONACO_LANG_MAP: Record<ProgrammingLanguage, string> = {
  Java: 'java',
  'C++': 'cpp',
  Python: 'python',
  JavaScript: 'javascript',
  TypeScript: 'typescript',
  Go: 'go',
};

interface CodeEditorPanelProps {
  value: string;
  onChange: (next: string) => void;
  language: ProgrammingLanguage;
  height?: string;
  /** Forces dark IDE surface inside focused dark workspaces like the Video Interview Room */
  forceDark?: boolean;
}

export function CodeEditorPanel({
  value,
  onChange,
  language,
  height = '380px',
  forceDark = false,
}: CodeEditorPanelProps) {
  const theme = useAppStore((s) => s.theme);
  const [fallbackMode, setFallbackMode] = useState(false);
  const isDark = forceDark || theme === 'dark';

  if (fallbackMode) {
    return (
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        style={{ height }}
        aria-label={`${language} code editor`}
        className={
          isDark
            ? 'w-full resize-none bg-[#0A0F1E] p-4 font-mono text-xs leading-6 text-[#E2E8F0] focus:outline-none'
            : 'w-full resize-none bg-slate-50 p-4 font-mono text-xs leading-6 text-slate-900 focus:outline-none'
        }
      />
    );
  }

  return (
    <div
      style={{ height }}
      className={isDark ? 'relative w-full bg-[#0A0F1E]' : 'relative w-full bg-white'}
    >
      <Suspense
        fallback={
          <div className="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground">
            <Code2 className="h-4 w-4 animate-pulse text-accent" />
            Loading code workspace...
          </div>
        }
      >
        <MonacoEditor
          height={height}
          language={MONACO_LANG_MAP[language]}
          theme={isDark ? 'vs-dark' : 'light'}
          value={value}
          onChange={(val) => onChange(val ?? '')}
          loading={
            <div className="flex h-full flex-col items-center justify-center gap-2 bg-card text-xs text-muted-foreground">
              <Code2 className="h-4 w-4 animate-pulse text-accent" />
              <span>Initializing Monaco Editor...</span>
              <button
                type="button"
                onClick={() => setFallbackMode(true)}
                className="text-[11px] text-primary underline"
              >
                Switch to lightweight editor
              </button>
            </div>
          }
          options={{
            fontSize: 13,
            fontFamily: 'JetBrains Mono, ui-monospace, monospace',
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            padding: { top: 14, bottom: 14 },
            automaticLayout: true,
            tabSize: 2,
            lineNumbersMinChars: 3,
            smoothScrolling: true,
            cursorBlinking: 'smooth',
          }}
        />
      </Suspense>
    </div>
  );
}
