import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { GripVertical } from 'lucide-react';
import { cn } from '@/utils/cn';

interface ResizableSplitPaneProps {
  left: ReactNode;
  right: ReactNode;
  defaultLeftPercent?: number;
  minLeftPercent?: number;
  maxLeftPercent?: number;
  className?: string;
  storageKey?: string;
  focusMode?: 'split' | 'left' | 'right';
}

/**
 * Professional desktop resizable split-pane for LeetCode-style DSA & Contest coding workspaces.
 * Supports smooth mouse/pointer drag AND keyboard arrow adjustment; automatically stacks vertically on < lg screens.
 */
export function ResizableSplitPane({
  left,
  right,
  defaultLeftPercent = 43,
  minLeftPercent = 28,
  maxLeftPercent = 65,
  className,
  storageKey,
  focusMode = 'split',
}: ResizableSplitPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [leftPct, setLeftPct] = useState<number>(() => {
    if (!storageKey) return defaultLeftPercent;
    try {
      const saved = Number(window.localStorage.getItem(storageKey));
      if (!Number.isNaN(saved) && saved >= minLeftPercent && saved <= maxLeftPercent) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return defaultLeftPercent;
  });
  const [dragging, setDragging] = useState(false);

  const clamp = useCallback(
    (pct: number) => Math.min(maxLeftPercent, Math.max(minLeftPercent, pct)),
    [minLeftPercent, maxLeftPercent]
  );

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const pct = clamp(((e.clientX - rect.left) / rect.width) * 100);
      setLeftPct(Math.round(pct * 10) / 10);
    };
    const onUp = () => {
      setDragging(false);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, [dragging, clamp]);

  useEffect(() => {
    if (!storageKey || dragging) return;
    try {
      window.localStorage.setItem(storageKey, String(leftPct));
    } catch {
      // ignore storage errors
    }
  }, [leftPct, dragging, storageKey]);

  if (focusMode === 'left') {
    return <div className={cn('w-full', className)}>{left}</div>;
  }
  if (focusMode === 'right') {
    return <div className={cn('w-full', className)}>{right}</div>;
  }

  return (
    <div
      ref={containerRef}
      className={cn('flex flex-col gap-4 lg:flex-row lg:gap-0 lg:items-stretch', className)}
    >
      {/* Left Pane (Problem Statement) */}
      <div
        className="w-full min-w-0 lg:pr-1.5"
        style={{ flexBasis: `${leftPct}%`, flexGrow: 0, flexShrink: 0 }}
      >
        {left}
      </div>

      {/* Desktop Resize Handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize problem description and code editor panels"
        aria-valuenow={Math.round(leftPct)}
        aria-valuemin={minLeftPercent}
        aria-valuemax={maxLeftPercent}
        tabIndex={0}
        onPointerDown={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDoubleClick={() => setLeftPct(defaultLeftPercent)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            setLeftPct((p) => clamp(p - 3));
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            setLeftPct((p) => clamp(p + 3));
          } else if (e.key === 'Home') {
            e.preventDefault();
            setLeftPct(defaultLeftPercent);
          }
        }}
        title="Drag to resize panels (double-click to reset)"
        className={cn(
          'hidden lg:flex w-3 shrink-0 cursor-col-resize items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
          dragging ? 'bg-primary/25' : 'hover:bg-primary/15'
        )}
      >
        <div
          className={cn(
            'flex h-12 w-1.5 items-center justify-center rounded-full transition-colors',
            dragging ? 'bg-primary' : 'bg-border hover:bg-primary/70'
          )}
        >
          <GripVertical className="h-3.5 w-3.5 text-muted-foreground" />
        </div>
      </div>

      {/* Right Pane (Code Editor & Console) */}
      <div className="min-w-0 flex-1 lg:pl-1.5">{right}</div>
    </div>
  );
}
