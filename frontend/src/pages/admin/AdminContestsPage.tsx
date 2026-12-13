import { useEffect, useState } from 'react';
import { Calendar, Plus, Trophy, XCircle } from 'lucide-react';
import { PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { enterpriseAdminService } from '@/services/enterpriseAdminService';
import { useToast } from '@/store/toastStore';

export default function AdminContestsPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [contests, setContests] = useState<Array<Record<string, unknown>>>([]);
  const [creating, setCreating] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startLocal, setStartLocal] = useState('');
  const [endLocal, setEndLocal] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      setContests(await enterpriseAdminService.listContests());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async () => {
    if (!title.trim() || !description.trim() || !startLocal || !endLocal) {
      toast({ tone: 'warning', title: 'Fill all contest scheduling fields' });
      return;
    }
    setCreating(true);
    try {
      await enterpriseAdminService.createContest({
        title: title.trim(),
        description: description.trim(),
        startTimeIso: new Date(startLocal).toISOString(),
        endTimeIso: new Date(endLocal).toISOString(),
        status: 'UPCOMING',
      });
      toast({ tone: 'success', title: 'Contest created and scheduled in UTC' });
      setTitle('');
      setDescription('');
      await load();
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Create failed',
        description: err instanceof Error ? err.message : 'Please check timestamps.',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleCancel = async (contestId: string) => {
    const reason = window.prompt('Provide cancellation reason (audit-logged & recorded):');
    if (!reason?.trim()) return;
    try {
      await enterpriseAdminService.cancelContest(contestId, reason.trim());
      toast({ tone: 'success', title: 'Contest cancelled' });
      await load();
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Cancellation failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
          Weekly Contest Administration
        </h1>
        <p className="text-xs text-muted-foreground">
          Recurring schedule: Every Saturday 7:00 PM IST &amp; Sunday 10:00 AM IST (Asia/Kolkata, stored in UTC). Scoring remains strictly server-authoritative.
        </p>
      </div>

      <Card className="p-5 space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
          <Plus className="h-4 w-4 text-primary" /> Schedule Custom Contest
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          <Input placeholder="Contest Title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
            <Input type="datetime-local" value={startLocal} onChange={(e) => setStartLocal(e.target.value)} />
            <Input type="datetime-local" value={endLocal} onChange={(e) => setEndLocal(e.target.value)} />
          </div>
        </div>
        <Textarea rows={2} placeholder="Contest description & rules..." value={description} onChange={(e) => setDescription(e.target.value)} />
        <Button size="sm" variant="gradient" loading={creating} onClick={() => void handleCreate()}>
          <Calendar className="h-3.5 w-3.5" /> Create Contest
        </Button>
      </Card>

      {loading ? (
        <PageSkeleton />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {contests.map((c) => {
            const id = String(c.id);
            const status = String(c.status ?? 'UPCOMING');
            return (
              <Card key={id} className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                      <Trophy className="h-4 w-4 text-amber-500" />
                      {String(c.title)}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {c.recurring_slot ? `Recurring: ${String(c.recurring_slot)}` : id}
                    </p>
                  </div>
                  <Badge variant={status === 'LIVE' ? 'success' : status === 'CANCELLED' ? 'destructive' : 'secondary'}>
                    {status}
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                  <span>Participants: <strong className="text-foreground">{String(c.participants_count ?? 0)}</strong></span>
                  <span>Submissions: <strong className="text-foreground">{String(c.submissions_count ?? 0)}</strong></span>
                  <span>Prep: <strong className="text-foreground">{String(c.preparation_status ?? 'READY')}</strong></span>
                </div>
                {status !== 'CANCELLED' && status !== 'COMPLETED' && (
                  <Button size="sm" variant="outline" onClick={() => void handleCancel(id)}>
                    <XCircle className="h-3.5 w-3.5 text-rose-500" /> Cancel Contest
                  </Button>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
