import { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Code2,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { TopicNotesCard } from '@/components/common/TopicNotesCard';
import { ACTION_SEMANTICS, healthStatusStyle } from '@/design/actionSemantics';
import {
  workspaceService,
  type ModuleKey,
  type TopicLearningProgressView,
} from '@/services/workspaceService';
import { useToast } from '@/store/toastStore';
import { cn } from '@/utils/cn';
import { formatDateShort } from '@/utils/format';

export interface LearnRevisionTestBarProps {
  moduleKey: ModuleKey;
  topicKey: string;
  topicTitle: string;
  learnHref: string;
  revisionHref?: string;
  practiceHref?: string;
  testHref: string;
  revisionNotes?: string[];
  progress?: TopicLearningProgressView | null;
  learnedCountHint?: { done: number; total: number };
  onProgressUpdated?: (updated: TopicLearningProgressView) => void;
  compact?: boolean;
}

/**
 * Standardized color-coded action bar:
 * - LEARN (Emerald)
 * - REVISION (Amber) + interactive Quick Revision & Personal Notes modal
 * - PRACTICE (Violet — optional 4th action for HLD/LLD/DSA/Core Subjects)
 * - TEST (Coral / Rose — non-destructive exam/assessment styling)
 */
export function LearnRevisionTestBar({
  moduleKey,
  topicKey,
  topicTitle,
  learnHref,
  revisionHref,
  practiceHref,
  testHref,
  revisionNotes = [],
  progress,
  learnedCountHint,
  onProgressUpdated,
  compact = false,
}: LearnRevisionTestBarProps) {
  const { toast } = useToast();
  const [showRevisionModal, setShowRevisionModal] = useState(false);
  const [savingRevision, setSavingRevision] = useState(false);

  const effectiveLearnStatus =
    progress?.learnStatus ??
    (learnedCountHint && learnedCountHint.total > 0 && learnedCountHint.done >= learnedCountHint.total
      ? 'COMPLETED'
      : learnedCountHint && learnedCountHint.done > 0
        ? 'IN_PROGRESS'
        : 'NOT_STARTED');

  const completionBadge = healthStatusStyle(
    progress?.completionStatus ??
      (effectiveLearnStatus === 'COMPLETED' ? 'IN_PROGRESS' : effectiveLearnStatus)
  );

  const handleRecordRevision = async () => {
    setSavingRevision(true);
    try {
      const updated = await workspaceService.recordTopicAction({
        moduleKey,
        topicKey,
        topicTitle,
        actionType: 'REVISION_COMPLETE',
        notesReviewed:
          revisionNotes.length > 0
            ? revisionNotes.slice(0, 3).join(' | ')
            : `Reviewed key concepts and interview takeaways for ${topicTitle}`,
        durationSeconds: 180,
      });
      onProgressUpdated?.(updated);
      setShowRevisionModal(false);
      toast({
        tone: 'success',
        title: 'Revision recorded',
        description: `${topicTitle} revision #${updated.revisionCount} saved to your progress.`,
      });
    } catch {
      toast({
        tone: 'error',
        title: 'Could not save revision',
        description: 'Please verify your connection and try again.',
      });
    } finally {
      setSavingRevision(false);
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Standardized Action Buttons: LEARN (Emerald) | REVISION (Amber) | [PRACTICE (Violet)] | TEST (Coral) */}
      <div
        className={cn(
          'grid gap-1.5',
          practiceHref ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3',
          !compact && 'gap-2'
        )}
      >
        <Link
          to={learnHref}
          data-testid={`action-learn-${topicKey}`}
          className={cn(
            'inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-all',
            ACTION_SEMANTICS.learn.button
          )}
        >
          <BookOpen className="h-3.5 w-3.5 shrink-0" />
          <span>LEARN</span>
        </Link>

        <button
          type="button"
          data-testid={`action-revision-${topicKey}`}
          onClick={() => setShowRevisionModal(true)}
          className={cn(
            'inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-all',
            ACTION_SEMANTICS.revision.button
          )}
        >
          <RotateCcw className="h-3.5 w-3.5 shrink-0" />
          <span>REVISION</span>
        </button>

        {practiceHref && (
          <Link
            to={practiceHref}
            data-testid={`action-practice-${topicKey}`}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-all',
              ACTION_SEMANTICS.practice.button
            )}
          >
            <Code2 className="h-3.5 w-3.5 shrink-0" />
            <span>PRACTICE</span>
          </Link>
        )}

        <Link
          to={testHref}
          data-testid={`action-test-${topicKey}`}
          className={cn(
            'inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-all',
            ACTION_SEMANTICS.test.button
          )}
        >
          <ClipboardCheck className="h-3.5 w-3.5 shrink-0" />
          <span>TEST</span>
        </Link>
      </div>

      {/* Persisted Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={cn('rounded-md border px-1.5 py-0.5 font-medium', completionBadge.className)}>
            {completionBadge.label}
          </span>
          {(progress?.revisionCount ?? 0) > 0 && (
            <span className={cn('rounded-md border px-1.5 py-0.5 font-medium', ACTION_SEMANTICS.revision.badge)}>
              Revised {progress!.revisionCount}×
            </span>
          )}
          {(progress?.testAttempts ?? 0) > 0 && (
            <span className={cn('rounded-md border px-1.5 py-0.5 font-medium', ACTION_SEMANTICS.test.badge)}>
              Best {progress!.bestTestScore ?? 0}% ({progress!.testAttempts} {progress!.testAttempts === 1 ? 'try' : 'tries'})
            </span>
          )}
        </div>
        {progress?.lastActivityAt && (
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <Clock className="h-2.5 w-2.5" />
            {formatDateShort(progress.lastActivityAt)}
          </span>
        )}
      </div>

      {/* Interactive Revision & Personal Notes Modal */}
      {showRevisionModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Revision Sheet: ${topicTitle}`}
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-amber-500/35 bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  <Sparkles className="h-3 w-3" />
                  {moduleKey} · Quick Revision Mode
                </div>
                <h3 className="text-lg font-semibold text-foreground">{topicTitle}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRevisionModal(false)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="Close revision sheet"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.05] p-4 space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                Key Revision Checklist
              </p>
              <ul className="space-y-2 text-xs leading-relaxed text-foreground/90">
                {(revisionNotes.length > 0
                  ? revisionNotes
                  : [
                      `Review core definitions, architectural trade-offs, and failure modes for ${topicTitle}.`,
                      'Walk through one real-world production example without looking at notes.',
                      'Verify you can explain key bottlenecks and alternatives in under 2 minutes.',
                    ]
                ).map((note, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400" />
                    <span>{note}</span>
                  </li>
                ))}
              </ul>
            </div>

            <TopicNotesCard
              moduleKey={moduleKey}
              topicKey={topicKey}
              topicTitle={topicTitle}
              compact
            />

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
              <div className="flex flex-wrap gap-2">
                {revisionHref && (
                  <Link
                    to={revisionHref}
                    onClick={() => setShowRevisionModal(false)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/50 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                  >
                    Interview Q&amp;A Notes
                  </Link>
                )}
                <Link
                  to={testHref}
                  onClick={() => setShowRevisionModal(false)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold',
                    ACTION_SEMANTICS.test.button
                  )}
                >
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  Take Topic Test
                </Link>
              </div>
              <button
                type="button"
                disabled={savingRevision}
                onClick={handleRecordRevision}
                data-testid={`confirm-revision-${topicKey}`}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all disabled:opacity-60',
                  ACTION_SEMANTICS.revision.button
                )}
              >
                {savingRevision ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                Complete Revision Check
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
