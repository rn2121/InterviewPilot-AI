import { Brain, CheckCircle2, Compass, Layers, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type {
  InterviewMemoryContext,
  StructuredAIInterviewerResponse,
} from '@/services/interviewPlatformContracts';
import type { InterviewTranscriptQuestionType } from '@/types';
import { cn } from '@/utils/cn';

const QUESTION_TYPE_LABELS: Record<InterviewTranscriptQuestionType, string> = {
  opening: 'Opening',
  follow_up: 'Contextual Follow-Up',
  cross_question: 'Cross-Question',
  clarification: 'Clarification',
  challenge_misconception: 'Technical Challenge',
  depth_escalation: 'Difficulty Escalated',
  foundational_probe: 'Foundational Probe',
  code_review: 'Code Review',
  complexity: 'Complexity Probe',
  system_design: 'Architecture Probe',
  wrap_up: 'Wrap-Up',
};

interface ConversationTimelineBarProps {
  memory: InterviewMemoryContext | null;
  latestTurn: StructuredAIInterviewerResponse | null;
  isRealAIConfigured: boolean;
  compact?: boolean;
}

/**
 * Visible Conversation Timeline + Current Question & Adaptive Difficulty Banner.
 * Clearly distinguishes DEMO MODE from Real AI Backend mode.
 */
export function ConversationTimelineBar({
  memory,
  latestTurn,
  isRealAIConfigured,
  compact = false,
}: ConversationTimelineBarProps) {
  if (!memory && !latestTurn) return null;

  const activeTopic = latestTurn?.topic ?? memory?.activeTopic ?? 'Technical Interview';
  const difficulty = latestTurn?.difficulty ?? memory?.currentDifficulty ?? 'Medium';
  const qType = latestTurn?.questionType ?? 'opening';
  const topicsCovered = memory?.topicsCovered ?? [];
  const uncovered = memory?.uncoveredAssessmentAreas ?? [];

  const difficultyVariant =
    difficulty === 'Easy' ? 'success' : difficulty === 'Medium' ? 'warning' : 'destructive';

  return (
    <div className="rounded-2xl border border-white/10 bg-[#0E1526] p-3 space-y-2.5">
      {/* Top Status & Mode Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge
            variant={isRealAIConfigured ? 'success' : 'warning'}
            className="text-[10px]"
            title={
              isRealAIConfigured
                ? 'Connected to server-side LLM interview orchestrator'
                : 'Frontend contextual rule-based demo mode — connect VITE_INTERVIEW_API_BASE_URL for live LLM intelligence'
            }
          >
            <Brain className="h-3 w-3" />
            {isRealAIConfigured ? 'AI LIVE' : 'DEMO MODE'}
          </Badge>

          <Badge variant="accent" className="text-[10px]">
            <Sparkles className="h-3 w-3" />
            {QUESTION_TYPE_LABELS[qType]}
          </Badge>

          <Badge variant={difficultyVariant} className="text-[10px]">
            Bar: {difficulty}
          </Badge>
        </div>

        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400">
          <Layers className="h-3 w-3 text-[#22D3EE]" />
          {topicsCovered.length} covered · {uncovered.length} remaining
        </span>
      </div>

      {/* Current Active Question Highlight */}
      {!compact && latestTurn?.question && (
        <div className="rounded-xl border border-[#7657F6]/30 bg-[#121A31] px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#C4B5FD]">
            Current Question · {activeTopic}
          </p>
          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-100">
            {latestTurn.question}
          </p>
        </div>
      )}

      {/* Horizontal Visible Conversation Timeline */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          <Compass className="h-3 w-3" />
          Timeline:
        </span>

        {topicsCovered.map((topic) => {
          const isCurrent = topic.toLowerCase() === activeTopic.toLowerCase();
          return (
            <span
              key={`cov-${topic}`}
              className={cn(
                'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium',
                isCurrent
                  ? 'border-[#7657F6] bg-[#7657F6]/25 text-white'
                  : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
              )}
            >
              {!isCurrent && <CheckCircle2 className="h-2.5 w-2.5 text-emerald-400" />}
              {topic}
            </span>
          );
        })}

        {uncovered.slice(0, compact ? 2 : 4).map((area) => (
          <span
            key={`rem-${area}`}
            className="inline-flex shrink-0 items-center rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-400"
          >
            {area}
          </span>
        ))}
      </div>
    </div>
  );
}
