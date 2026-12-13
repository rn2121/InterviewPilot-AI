import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, NotebookPen, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ACTION_SEMANTICS } from '@/design/actionSemantics';
import { workspaceService, type ModuleKey, type TopicNoteView } from '@/services/workspaceService';
import { useToast } from '@/store/toastStore';
import { cn } from '@/utils/cn';
import { formatDateShort } from '@/utils/format';

interface TopicNotesCardProps {
  moduleKey: ModuleKey;
  topicKey: string;
  topicTitle: string;
  placeholder?: string;
  compact?: boolean;
  className?: string;
}

/**
 * Reusable persisted Personal Study Notes card backed by PostgreSQL
 * (`/api/v1/workspace/notes`). Scoped strictly to the logged-in user + module + topic.
 */
export function TopicNotesCard({
  moduleKey,
  topicKey,
  topicTitle,
  placeholder,
  compact = false,
  className,
}: TopicNotesCardProps) {
  const { toast } = useToast();
  const [content, setContent] = useState('');
  const [savedNote, setSavedNote] = useState<TopicNoteView | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    workspaceService
      .listNotes(moduleKey, topicKey)
      .then((notes) => {
        if (cancelled) return;
        const first = Array.isArray(notes) && notes.length > 0 ? notes[0] : null;
        setSavedNote(first);
        setContent(first?.content ?? '');
      })
      .catch(() => {
        if (!cancelled) {
          setSavedNote(null);
          setContent('');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [moduleKey, topicKey]);

  const isDirty = content.trim() !== (savedNote?.content ?? '').trim();

  const handleSave = async () => {
    if (!content.trim()) {
      toast({
        tone: 'error',
        title: 'Note is empty',
        description: 'Write your key takeaways or interview reminders before saving.',
      });
      return;
    }
    setSaving(true);
    try {
      const updated = await workspaceService.saveNote({
        moduleKey,
        topicKey,
        topicTitle,
        content: content.trim(),
      });
      setSavedNote(updated);
      setContent(updated.content);
      toast({
        tone: 'success',
        title: 'Personal note saved',
        description: `Synced to your account for ${topicTitle}.`,
      });
    } catch {
      toast({
        tone: 'error',
        title: 'Could not save note',
        description: 'Please check your session and try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!savedNote) return;
    setDeleting(true);
    try {
      await workspaceService.deleteNote(moduleKey, topicKey);
      setSavedNote(null);
      setContent('');
      toast({
        tone: 'default',
        title: 'Note cleared',
        description: `Removed personal notes for ${topicTitle}.`,
      });
    } catch {
      toast({
        tone: 'error',
        title: 'Could not delete note',
        description: 'Please try again.',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      data-testid={`topic-notes-${topicKey}`}
      className={cn(
        'rounded-xl border border-amber-500/30 bg-amber-500/[0.04]',
        compact ? 'p-3.5 space-y-2.5' : 'p-4 space-y-3',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-500/35 bg-amber-500/15 text-amber-600 dark:text-amber-300">
            <NotebookPen className="h-3.5 w-3.5" />
          </div>
          <div>
            <h4 className="text-xs font-semibold text-foreground">Personal Study Notes</h4>
            <p className="text-[11px] text-muted-foreground">
              Saved privately to your account for quick revision before interviews
            </p>
          </div>
        </div>
        {savedNote && !isDirty && (
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium',
              ACTION_SEMANTICS.learn.badge
            )}
          >
            <CheckCircle2 className="h-3 w-3" />
            Saved {formatDateShort(savedNote.updatedAt)}
          </span>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Loading your saved notes...
        </div>
      ) : (
        <>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={compact ? 3 : 4}
            maxLength={8000}
            data-testid={`topic-notes-input-${topicKey}`}
            placeholder={
              placeholder ??
              `Capture key formulas, edge cases, trade-offs, or mistakes to revisit for ${topicTitle}...`
            }
            className="w-full rounded-lg border border-border bg-background/80 p-3 text-xs leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-amber-400 focus:outline-none focus:ring-1 focus:ring-amber-400/50"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] text-muted-foreground">
              {content.length} / 8,000 chars
            </span>
            <div className="flex items-center gap-2">
              {savedNote && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={deleting || saving}
                  onClick={handleDelete}
                  className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-destructive"
                >
                  {deleting ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Trash2 className="h-3 w-3" />
                  )}
                  Clear
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                disabled={saving || !content.trim() || (!isDirty && Boolean(savedNote))}
                onClick={handleSave}
                data-testid={`topic-notes-save-${topicKey}`}
                className={cn('h-7 gap-1.5 px-3 text-xs font-semibold', ACTION_SEMANTICS.revision.button)}
              >
                {saving ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Save className="h-3 w-3" />
                )}
                {savedNote ? 'Update Note' : 'Save Note'}
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
