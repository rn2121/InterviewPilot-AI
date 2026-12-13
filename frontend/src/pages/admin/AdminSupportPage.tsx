import { useEffect, useState } from 'react';
import { LifeBuoy, Lock, MessageSquare, Send } from 'lucide-react';
import { EmptyState, PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import {
  enterpriseAdminService,
  type SupportTicketView,
} from '@/services/enterpriseAdminService';
import { useToast } from '@/store/toastStore';

const STATUSES = ['ALL', 'OPEN', 'IN_PROGRESS', 'WAITING_FOR_USER', 'RESOLVED', 'CLOSED'];

export default function AdminSupportPage() {
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [tickets, setTickets] = useState<SupportTicketView[]>([]);
  const [selected, setSelected] = useState<SupportTicketView | null>(null);

  const [publicResponse, setPublicResponse] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async (st = statusFilter) => {
    setLoading(true);
    try {
      const list = await enterpriseAdminService.listSupportTickets(st);
      setTickets(list);
      if (selected) {
        const refreshed = list.find((t) => t.id === selected.id) ?? list[0] ?? null;
        setSelected(refreshed);
        setPublicResponse(refreshed?.publicResponse ?? '');
      } else if (list[0]) {
        setSelected(list[0]);
        setPublicResponse(list[0].publicResponse ?? '');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(statusFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const handleUpdateTicket = async (nextStatus?: string) => {
    if (!selected) return;
    setSaving(true);
    try {
      const updated = await enterpriseAdminService.updateSupportTicket(selected.id, {
        status: nextStatus ?? selected.status,
        publicResponse,
      });
      setSelected(updated);
      toast({ tone: 'success', title: 'Support ticket updated' });
      await load();
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddInternalNote = async () => {
    if (!selected || !internalNote.trim()) return;
    setSaving(true);
    try {
      const updated = await enterpriseAdminService.addSupportNote(selected.id, {
        note: internalNote.trim(),
        internalOnly: true,
      });
      setSelected(updated);
      setInternalNote('');
      toast({ tone: 'success', title: 'Internal note recorded (hidden from user)' });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Could not add note',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
          Support &amp; Feedback Desk
        </h1>
        <p className="text-xs text-muted-foreground">
          Respond to user issues and collaborate with private internal notes (never visible to end users).
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {STATUSES.map((s) => (
          <Button
            key={s}
            size="sm"
            variant={statusFilter === s ? 'gradient' : 'outline'}
            onClick={() => setStatusFilter(s)}
          >
            {s}
          </Button>
        ))}
      </div>

      {loading ? (
        <PageSkeleton />
      ) : tickets.length === 0 ? (
        <EmptyState
          icon={<LifeBuoy className="h-5 w-5" />}
          title="No support tickets in this queue"
          description="Learner support requests and feedback reports will appear here as they arrive."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          <Card className="p-3 space-y-2 lg:col-span-5 max-h-[75vh] overflow-y-auto">
            {tickets.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setSelected(t);
                  setPublicResponse(t.publicResponse ?? '');
                }}
                className={`w-full rounded-xl border p-3.5 text-left text-xs transition-all ${
                  selected?.id === t.id
                    ? 'border-primary bg-[#F3E8FF]/60 dark:bg-[#192442]'
                    : 'border-border/70 bg-card hover:bg-muted/35'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-foreground truncate">{t.subject}</span>
                  <Badge variant={t.status === 'RESOLVED' ? 'success' : 'secondary'} className="text-[10px]">
                    {t.status}
                  </Badge>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground truncate">
                  {t.userEmail} · {t.category} · {t.priority}
                </p>
              </button>
            ))}
          </Card>

          {selected && (
            <Card className="p-5 space-y-4 lg:col-span-7">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
                <div>
                  <h2 className="text-base font-bold text-foreground">{selected.subject}</h2>
                  <p className="text-xs text-muted-foreground">
                    From {selected.userName || selected.userEmail} ({selected.userEmail})
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(['IN_PROGRESS', 'WAITING_FOR_USER', 'RESOLVED', 'CLOSED'] as const).map((st) => (
                    <Button
                      key={st}
                      size="sm"
                      variant={selected.status === st ? 'gradient' : 'outline'}
                      className="h-7 px-2 text-[10px]"
                      onClick={() => void handleUpdateTicket(st)}
                    >
                      {st}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-border/80 bg-muted/35 p-3.5 text-xs leading-relaxed text-foreground">
                {selected.message}
              </div>

              {/* Public Reply */}
              <div className="space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <MessageSquare className="h-3.5 w-3.5 text-primary" /> Public Response (Visible to User)
                </label>
                <Textarea
                  rows={3}
                  value={publicResponse}
                  onChange={(e) => setPublicResponse(e.target.value)}
                  placeholder="Write a helpful response visible to the user..."
                />
                <Button size="sm" variant="gradient" loading={saving} onClick={() => void handleUpdateTicket()}>
                  <Send className="h-3.5 w-3.5" /> Save Public Response
                </Button>
              </div>

              {/* Internal Notes */}
              <div className="space-y-2 border-t border-border pt-4">
                <label className="flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-[#FBBF24]">
                  <Lock className="h-3.5 w-3.5" /> Internal Staff Notes (Strictly Hidden From User)
                </label>
                <div className="space-y-2">
                  {selected.notes.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs dark:border-amber-500/25 dark:bg-amber-500/10"
                    >
                      <p className="font-semibold text-foreground">{n.authorEmail ?? 'Staff'}</p>
                      <p className="mt-0.5 text-muted-foreground">{n.note}</p>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Textarea
                    rows={2}
                    value={internalNote}
                    onChange={(e) => setInternalNote(e.target.value)}
                    placeholder="Add internal investigation note..."
                  />
                  <Button size="sm" variant="outline" loading={saving} onClick={() => void handleAddInternalNote()}>
                    Add Note
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
