import { Captions } from 'lucide-react';

interface LiveCaptionsBarProps {
  visible: boolean;
  speaker: string | null;
  text: string | null;
  isLiveInterim?: boolean;
}

/**
 * Translucent Google Meet-inspired closed caption overlay bar.
 */
export function LiveCaptionsBar({
  visible,
  speaker,
  text,
  isLiveInterim = false,
}: LiveCaptionsBarProps) {
  if (!visible || !text?.trim()) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-start gap-2.5 rounded-xl border border-white/15 bg-[#070B14]/90 px-3.5 py-2.5 text-xs shadow-xl backdrop-blur-md"
    >
      <Captions className="mt-0.5 h-4 w-4 shrink-0 text-[#22D3EE]" />
      <div className="min-w-0 flex-1 leading-relaxed">
        {speaker && (
          <span className="mr-1.5 font-semibold text-[#C4B5FD]">{speaker}:</span>
        )}
        <span className={isLiveInterim ? 'italic text-emerald-200' : 'text-slate-100'}>
          {text}
        </span>
      </div>
    </div>
  );
}
