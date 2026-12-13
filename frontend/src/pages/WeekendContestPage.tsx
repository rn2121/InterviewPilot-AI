import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  Bell,
  BellRing,
  Calendar,
  CheckCircle2,
  Clock,
  Flame,
  Info,
  Medal,
  Play,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiClientError, isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { platformService } from '@/services/platformService';
import { useToast } from '@/store/toastStore';
import { cn } from '@/utils/cn';

type ContestSummary = Awaited<ReturnType<typeof platformService.listContests>>[number];
type LeaderboardEntry = Awaited<ReturnType<typeof platformService.getContestLeaderboard>>[number];
type HistoryEntry = Awaited<ReturnType<typeof platformService.getMyContestHistory>>[number];
type RecurringSchedule = Awaited<ReturnType<typeof platformService.getContestRecurringSchedule>>;
type NotificationPrefs = Awaited<ReturnType<typeof platformService.getContestNotificationPreferences>>;

function formatCountdown(totalSeconds: number): string {
  if (totalSeconds <= 0) return '00d 00h 00m 00s';
  const d = Math.floor(totalSeconds / 86400);
  const h = Math.floor((totalSeconds % 86400) / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (d > 0) {
    return `${d}d ${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  }
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

function formatDurationMinutes(startIso: string, endIso: string): string {
  const mins = Math.max(0, Math.round((Date.parse(endIso) - Date.parse(startIso)) / 60_000));
  if (mins >= 60 && mins % 60 === 0) return `${mins / 60}h (${mins} min)`;
  return `${mins} min`;
}

function formatIstDateTime(iso: string, tz = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: tz,
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function statusDisplay(status: ContestSummary['status']): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'LIVE':
      return {
        label: 'Live Now',
        badgeClass: 'border-emerald-500/45 bg-emerald-500/18 text-emerald-700 dark:text-emerald-300',
      };
    case 'REGISTRATION_OPEN':
      return {
        label: 'Registration Open',
        badgeClass: 'border-violet-500/40 bg-violet-500/15 text-violet-700 dark:text-violet-200',
      };
    case 'UPCOMING':
      return {
        label: 'Upcoming',
        badgeClass: 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300',
      };
    case 'COMPLETED':
    default:
      return {
        label: 'Ended · Results Available',
        badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-200',
      };
  }
}

export default function WeekendContestPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const hasLiveBackend = isBackendApiEnabled() && Boolean(tokenStorage.get());

  const [loading, setLoading] = useState(true);
  const [contests, setContests] = useState<ContestSummary[]>([]);
  const [leaderboardPreview, setLeaderboardPreview] = useState<LeaderboardEntry[]>([]);
  const [leaderboardTitle, setLeaderboardTitle] = useState<string>('');
  const [leaderboardContestId, setLeaderboardContestId] = useState<string>('');
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [recurringSchedule, setRecurringSchedule] = useState<RecurringSchedule | null>(null);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs | null>(null);
  const [showNotifPanel, setShowNotifPanel] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [registeringId, setRegisteringId] = useState<string | null>(null);
  const [tickOffset, setTickOffset] = useState(0);

  const loadContests = async () => {
    if (!hasLiveBackend) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [list, myHist, schedule, prefs] = await Promise.all([
        platformService.listContests(),
        platformService.getMyContestHistory().catch(() => []),
        platformService.getContestRecurringSchedule().catch(() => null),
        platformService.getContestNotificationPreferences().catch(() => null),
      ]);
      setContests(list);
      setHistory(myHist);
      setRecurringSchedule(schedule);
      setNotifPrefs(prefs);
      setTickOffset(0);

      // Load live or most recent leaderboard preview
      const previewTarget =
        list.find((c) => c.status === 'LIVE') ??
        list.find((c) => c.status === 'COMPLETED') ??
        list[0];
      if (previewTarget) {
        setLeaderboardTitle(previewTarget.title);
        setLeaderboardContestId(previewTarget.id);
        const lb = await platformService.getContestLeaderboard(previewTarget.id).catch(() => []);
        setLeaderboardPreview(lb.slice(0, 5));
      }
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Unable to load contests',
        description: err instanceof ApiClientError ? err.message : 'Ensure backend is running.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadContests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasLiveBackend]);

  useEffect(() => {
    const id = window.setInterval(() => setTickOffset((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleRegister = async (contest: ContestSummary, enterAfter = false) => {
    setRegisteringId(contest.id);
    try {
      await platformService.registerContest(contest.id);
      toast({
        tone: 'success',
        title: contest.status === 'LIVE' ? 'Joined Live Contest Arena!' : 'Contest registration confirmed!',
        description:
          contest.status === 'LIVE'
            ? 'Good luck! All 4 scenario problems are unlocked.'
            : 'You are registered. Return when the server clock goes live.',
      });
      if (enterAfter) {
        navigate(`/contests/${contest.id}/arena`);
        return;
      }
      await loadContests();
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Registration failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to register.',
      });
    } finally {
      setRegisteringId(null);
    }
  };

  const handleToggleNotifPref = async (key: keyof NotificationPrefs, nextVal: boolean) => {
    if (!notifPrefs) return;
    if (key === 'browserPushEnabled' && nextVal && typeof window !== 'undefined' && 'Notification' in window) {
      if (window.Notification.permission === 'default') {
        const perm = await window.Notification.requestPermission();
        if (perm !== 'granted') {
          toast({
            tone: 'warning',
            title: 'Browser notifications blocked',
            description: 'Grant browser notification permission in your browser settings to enable desktop push alerts.',
          });
          return;
        }
      } else if (window.Notification.permission === 'denied') {
        toast({
          tone: 'warning',
          title: 'Browser push permission denied',
          description: 'Enable notifications for this site in your browser settings first.',
        });
        return;
      }
    }
    setSavingPrefs(true);
    try {
      const updated = await platformService.updateContestNotificationPreferences({
        ...notifPrefs,
        [key]: nextVal,
      });
      setNotifPrefs(updated);
      toast({
        tone: 'success',
        title: 'Reminder preferences saved',
        description: 'Your Saturday & Sunday contest notification settings have been updated.',
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Failed to save preferences',
        description: err instanceof ApiClientError ? err.message : 'Please try again.',
      });
    } finally {
      setSavingPrefs(false);
    }
  };

  if (loading) return <PageSkeleton />;

  const liveContests = contests.filter((c) => c.status === 'LIVE');
  const upcomingContests = contests.filter(
    (c) => c.status === 'REGISTRATION_OPEN' || c.status === 'UPCOMING'
  );
  const completedContests = contests.filter((c) => c.status === 'COMPLETED');
  const spotlight = liveContests[0] ?? upcomingContests[0] ?? null;

  return (
    <div className="space-y-7 pb-6">
      <PageHeader
        tone="coral"
        title="Weekly Coding Contests"
        description="Compete in 90-minute rated rounds built around original, real-world engineering scenarios — with server-authoritative timers, live code execution, partial credit, and post-contest editorials."
        motivation="Every timed contest sharpens composure, speed, and analytical clarity under interview pressure."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Weekly Contests' }]}
        badge={
          <Badge variant="outline" className="border-orange-500/35 bg-orange-500/12 text-orange-700 dark:text-orange-200">
            <Trophy className="h-3.5 w-3.5" />
            Sat 7:00 PM IST · Sun 10:00 AM IST
          </Badge>
        }
        actions={
          <Button
            type="button"
            variant="outline"
            size="default"
            onClick={() => setShowNotifPanel((v) => !v)}
            data-testid="contest-reminders-btn"
          >
            <BellRing className="h-4 w-4 text-cyan-500" />
            {showNotifPanel ? 'Hide Reminder Settings' : 'Contest Reminders'}
          </Button>
        }
      />

      {/* Contest Notification & Reminder Preferences Panel */}
      {showNotifPanel && notifPrefs && (
        <Card className="border-cyan-500/35 bg-gradient-to-br from-cyan-500/[0.06] via-card to-indigo-500/[0.05] p-5 shadow-soft">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
                <Bell className="h-4 w-4 text-cyan-500" />
                Weekly Contest Notification Preferences
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Powered by backend server scheduling (Asia/Kolkata). Each reminder is sent once per contest and respects disabled channels.
              </p>
            </div>
            <Badge variant="outline" className="text-[11px]">
              <ShieldCheck className="mr-1 h-3 w-3 text-emerald-500" />
              Deduplicated · Timezone: IST
            </Badge>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            {(
              [
                ['inAppEnabled', 'In-App Notifications', 'Show Saturday/Sunday & countdown alerts in the top bell menu'],
                ['browserPushEnabled', 'Browser Push Alerts', 'Desktop notifications when browser permission is granted'],
                ['emailEnabled', 'Email Reminders', 'Send reminder emails via configured mail provider'],
                ['dayOfEnabled', 'Day-Of Alerts (Sat & Sun)', 'Notify every Saturday (7 PM IST) & Sunday (10 AM IST)'],
                ['remind30mEnabled', '30-Minute Reminder', 'Heads-up 30 minutes before contest kickoff'],
                ['remind5mEnabled', '5-Minute Final Call', 'Direct Contest Arena link 5 minutes before start'],
              ] as const
            ).map(([key, label, desc]) => (
              <label
                key={key}
                className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-border bg-card/85 p-3 hover:border-cyan-500/40"
              >
                <div>
                  <p className="font-semibold text-foreground">{label}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{desc}</p>
                </div>
                <input
                  type="checkbox"
                  disabled={savingPrefs}
                  checked={notifPrefs[key]}
                  onChange={(e) => void handleToggleNotifPref(key, e.target.checked)}
                  className="mt-1 h-4 w-4 accent-cyan-500"
                />
              </label>
            ))}
          </div>
        </Card>
      )}

      {/* Permanent Fixed Weekly Schedule Cards (Saturday 7:00 PM IST & Sunday 10:00 AM IST) */}
      {recurringSchedule && (
        <section className="space-y-3" data-testid="permanent-weekly-schedule">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold tracking-tight text-foreground">
              Permanent Weekly Contest Schedule
            </h3>
            <span className="text-xs text-muted-foreground">
              Automatic Weekly Recurrence · Authoritative Timezone: {recurringSchedule.timezone} (IST)
            </span>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {[
              {
                slot: recurringSchedule.saturdaySlot,
                themeClass:
                  'border-orange-500/35 bg-gradient-to-br from-orange-500/[0.08] via-card to-indigo-500/[0.06]',
                pillClass: 'border-orange-500/40 bg-orange-500/15 text-orange-700 dark:text-orange-200',
                dayBadge: 'Every Saturday · 7:00 PM IST',
              },
              {
                slot: recurringSchedule.sundaySlot,
                themeClass:
                  'border-cyan-500/35 bg-gradient-to-br from-cyan-500/[0.08] via-card to-violet-500/[0.06]',
                pillClass: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-700 dark:text-cyan-200',
                dayBadge: 'Every Sunday · 10:00 AM IST',
              },
            ].map(({ slot, themeClass, pillClass, dayBadge }) => {
              const slotCountdown = Math.max(
                0,
                (slot.status === 'LIVE' ? slot.secondsRemaining : slot.secondsUntilStart) - tickOffset
              );
              return (
                <Card key={slot.recurringSlot} className={cn('border-2 p-5 shadow-soft', themeClass)}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold',
                        pillClass
                      )}
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      {dayBadge}
                    </span>
                    <span
                      className={cn(
                        'rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                        statusDisplay(slot.status).badgeClass
                      )}
                    >
                      {statusDisplay(slot.status).label}
                    </span>
                  </div>

                  <h4 className="mt-3 text-lg font-bold text-foreground">{slot.label}</h4>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Next Contest: <strong className="text-foreground">{formatIstDateTime(slot.startAt, slot.timezone)}</strong> · {slot.durationMinutes} min · {slot.problemCount} Story Problems
                  </p>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {slot.difficultyDistribution.map((d) => (
                      <Badge key={d} variant="outline" className="text-[10px]">
                        {d}
                      </Badge>
                    ))}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3.5">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        {slot.status === 'LIVE' ? 'Ends In' : 'Starts In'}
                      </p>
                      <p className="font-mono text-base font-extrabold text-primary">
                        {formatCountdown(slotCountdown)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {slot.status === 'LIVE' ? (
                        <Button asChild size="sm" variant="emerald">
                          <Link to={`/contests/${slot.contestId}/arena`}>
                            <Play className="h-3.5 w-3.5" />
                            Enter Locked Arena
                          </Link>
                        </Button>
                      ) : slot.registered ? (
                        <Badge variant="success" className="px-3 py-1.5 text-xs">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Registered
                        </Badge>
                      ) : (
                        <Button
                          size="sm"
                          variant="gradient"
                          disabled={registeringId === slot.contestId}
                          onClick={() => {
                            const match = contests.find((c) => c.id === slot.contestId);
                            if (match) {
                              void handleRegister(match);
                            } else {
                              navigate(`/contests/${slot.contestId}`);
                            }
                          }}
                        >
                          {registeringId === slot.contestId ? 'Registering...' : 'Register Now'}
                        </Button>
                      )}
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/contests/${slot.contestId}`}>Details</Link>
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {/* Live / Featured Contest Spotlight */}
      {spotlight && (
        <Card
          className={cn(
            'overflow-hidden border-2 p-6 sm:p-7 shadow-soft',
            spotlight.status === 'LIVE' ? 'studio-hero-emerald' : 'studio-hero-purple'
          )}
          data-testid="contest-spotlight-card"
        >
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-3 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold',
                    statusDisplay(spotlight.status).badgeClass
                  )}
                >
                  <Flame className="h-3.5 w-3.5" />
                  {statusDisplay(spotlight.status).label}
                </span>
                <Badge variant="outline">{formatDurationMinutes(spotlight.startAt, spotlight.endAt)}</Badge>
                <Badge variant="outline">{spotlight.problemCount} Story Problems</Badge>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                  <Users className="h-3.5 w-3.5" /> {spotlight.participantCount} participants
                </span>
              </div>

              <h2 className="text-2xl font-bold tracking-tight text-foreground">
                {spotlight.title}
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {spotlight.description}
              </p>

              {/* Difficulty Distribution Pills */}
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                <span className="font-semibold text-foreground/80">Difficulty Split:</span>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                  P1 Easy · 500 pts
                </span>
                <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 font-semibold text-sky-700 dark:text-sky-300">
                  P2 Easy-Med · 750 pts
                </span>
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-800 dark:text-amber-300">
                  P3 Medium · 1000 pts
                </span>
                <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 font-semibold text-rose-700 dark:text-rose-300">
                  P4 Med-Hard · 1500 pts
                </span>
              </div>

              <p className="text-xs text-foreground/85">
                <Calendar className="mr-1.5 inline h-3.5 w-3.5 text-primary" />
                {formatIstDateTime(spotlight.startAt, spotlight.timezone)} —{' '}
                {formatIstDateTime(spotlight.endAt, spotlight.timezone)} ({spotlight.timezone})
              </p>
            </div>

            <div className="flex flex-col items-stretch lg:items-end gap-3.5 shrink-0">
              <div className="rounded-2xl border border-border/90 bg-card/95 px-6 py-4 text-center shadow-xs">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {spotlight.status === 'LIVE'
                    ? 'Time Remaining (Server Clock)'
                    : 'Starts In (Server Clock)'}
                </p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-primary">
                  {formatCountdown(
                    Math.max(
                      0,
                      (spotlight.status === 'LIVE'
                        ? spotlight.secondsRemaining
                        : spotlight.secondsUntilStart) - tickOffset
                    )
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {spotlight.status === 'LIVE' && !spotlight.registered ? (
                  <Button
                    size="lg"
                    variant="emerald"
                    disabled={registeringId === spotlight.id}
                    onClick={() => void handleRegister(spotlight, true)}
                  >
                    <Play className="h-4 w-4" />
                    {registeringId === spotlight.id ? 'Joining...' : 'Join Contest & Start'}
                  </Button>
                ) : spotlight.status === 'LIVE' ? (
                  <Button asChild size="lg" variant="emerald">
                    <Link to={`/contests/${spotlight.id}`}>
                      <Play className="h-4 w-4" />
                      Start Contest Arena
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                ) : !spotlight.registered && spotlight.status === 'REGISTRATION_OPEN' ? (
                  <Button
                    size="lg"
                    variant="gradient"
                    disabled={registeringId === spotlight.id}
                    onClick={() => void handleRegister(spotlight)}
                  >
                    {registeringId === spotlight.id ? 'Registering...' : 'Join Contest (Register)'}
                  </Button>
                ) : (
                  <Badge variant="success" className="px-3.5 py-2 text-xs">
                    <CheckCircle2 className="h-4 w-4" /> Registered
                  </Badge>
                )}

                {spotlight.status !== 'LIVE' && (
                  <Button asChild size="lg" variant="outline">
                    <Link to={`/contests/${spotlight.id}`}>
                      View Rules &amp; Arena
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Official Scoring Banner */}
      <Card className="border-indigo-500/25 bg-indigo-500/[0.06] p-4">
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between text-xs">
          <div className="flex items-start gap-2.5">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" />
            <p className="leading-relaxed text-muted-foreground">
              <strong className="text-foreground">Server-Authoritative Scoring:</strong> Full points on Accepted, up to 50% proportional partial credit when passing a subset of test cases. Tie-breaking: Total Points → Problems Solved → Penalty Time (+5 min per wrong attempt before AC).
            </p>
          </div>
          <Badge variant="outline" className="shrink-0 bg-card/80">
            Zero Client-Side Scoring
          </Badge>
        </div>
      </Card>

      {/* Upcoming Contests Grid */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold tracking-tight text-foreground">
            Upcoming Contests ({upcomingContests.length})
          </h3>
          <span className="text-xs text-muted-foreground">Scheduled in Asia/Kolkata (IST)</span>
        </div>

        {upcomingContests.length === 0 ? (
          <EmptyState
            icon={<Trophy className="h-5 w-5" />}
            title="No upcoming contests scheduled right now"
            description="Jump into the live arena above or review completed contests below."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {upcomingContests.map((c) => {
              const badge = statusDisplay(c.status);
              return (
                <Card
                  key={c.id}
                  className="studio-card flex flex-col justify-between border-violet-500/25 bg-gradient-to-br from-violet-500/[0.07] via-card to-sky-500/[0.05] p-5 space-y-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={cn(
                          'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                          badge.badgeClass
                        )}
                      >
                        {badge.label}
                      </span>
                      <span className="text-xs font-medium text-muted-foreground">
                        {formatDurationMinutes(c.startAt, c.endAt)} · {c.problemCount} Problems · {c.participantCount} Registered
                      </span>
                    </div>
                    <h4 className="text-base font-bold text-foreground">{c.title}</h4>
                    <p className="text-xs leading-relaxed text-muted-foreground">{c.description}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-muted/35 px-3.5 py-2 text-xs">
                      <span className="text-foreground/85">
                        <Clock className="mr-1 inline h-3.5 w-3.5 text-primary" />
                        {formatIstDateTime(c.startAt, c.timezone)}
                      </span>
                      <span className="font-mono font-bold text-primary">
                        {formatCountdown(Math.max(0, c.secondsUntilStart - tickOffset))}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3.5">
                    {c.registered ? (
                      <Badge variant="success" className="px-3 py-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Registered
                      </Badge>
                    ) : c.status === 'REGISTRATION_OPEN' ? (
                      <Button
                        size="default"
                        variant="gradient"
                        disabled={registeringId === c.id}
                        onClick={() => void handleRegister(c)}
                      >
                        {registeringId === c.id ? 'Registering...' : 'Join Contest'}
                      </Button>
                    ) : (
                      <Badge variant="outline">Registration Opens Soon</Badge>
                    )}
                    <Button asChild size="default" variant="outline">
                      <Link to={`/contests/${c.id}`}>
                        Details <ArrowRight className="h-4 w-4" />
                      </Link>
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Leaderboard Preview + Your Past Performance (2-column balanced row) */}
      <section className="grid gap-5 lg:grid-cols-2">
        {/* Leaderboard Preview */}
        <Card className="studio-card border-amber-500/30 bg-gradient-to-br from-amber-500/[0.08] via-card to-orange-500/[0.04]">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="studio-icon flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm">
                <Trophy className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-base">Leaderboard Preview</CardTitle>
                <p className="text-xs text-muted-foreground line-clamp-1">
                  {leaderboardTitle || 'Latest Contest Standings'}
                </p>
              </div>
            </div>
            {leaderboardContestId && (
              <Button asChild size="sm" variant="outline">
                <Link to={`/contests/${leaderboardContestId}?tab=leaderboard`}>
                  Full Board <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-2">
            {leaderboardPreview.length === 0 ? (
              <p className="rounded-xl border border-border/80 bg-muted/30 p-4 text-center text-xs text-muted-foreground">
                No standings recorded yet for this round — join the contest to claim Rank #1!
              </p>
            ) : (
              leaderboardPreview.map((row) => (
                <div
                  key={row.userId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-card/85 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={cn(
                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold',
                        row.rank === 1
                          ? 'bg-amber-500/25 text-amber-800 dark:text-amber-200'
                          : row.rank === 2
                            ? 'bg-slate-400/25 text-slate-700 dark:text-slate-200'
                            : row.rank === 3
                              ? 'bg-orange-500/25 text-orange-800 dark:text-orange-200'
                              : 'bg-muted text-muted-foreground'
                      )}
                    >
                      #{row.rank}
                    </span>
                    <span className="truncate font-semibold text-foreground">{row.username}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 font-mono">
                    <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                      {row.totalPoints} pts
                    </span>
                    <span className="text-muted-foreground">{row.problemsSolved}/4</span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Your Past Performance */}
        <Card className="studio-card border-emerald-500/30 bg-gradient-to-br from-emerald-500/[0.08] via-card to-teal-500/[0.04]">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="studio-icon flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-teal-500 text-white shadow-sm">
                <Award className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-base">Your Contest Performance</CardTitle>
                <p className="text-xs text-muted-foreground">
                  Verified ranks, scores &amp; milestones
                </p>
              </div>
            </div>
            {history.length > 0 && (
              <Badge variant="success">
                <Medal className="h-3.5 w-3.5" /> {history.length} Joined
              </Badge>
            )}
          </CardHeader>
          <CardContent className="space-y-2.5">
            {history.length === 0 ? (
              <div className="rounded-xl border border-border/80 bg-muted/30 p-4 text-center space-y-2">
                <Sparkles className="mx-auto h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                <p className="text-xs text-muted-foreground">
                  You haven&apos;t joined a Weekly Contest yet. Register for the live or upcoming round to unlock your <strong>First Contest Joined</strong> milestone!
                </p>
              </div>
            ) : (
              history.slice(0, 4).map((h) => (
                <div
                  key={h.contestId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-card/85 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">{h.title}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {h.problemsSolved}/{h.totalProblems} solved · {h.totalPoints} pts
                      {h.rank ? ` · Rank #${h.rank}/${h.totalParticipants}` : ''}
                    </p>
                  </div>
                  <Button asChild size="sm" variant="outline">
                    <Link to={`/contests/${h.contestId}?tab=results`}>View Results</Link>
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </section>

      {/* Previous Contests (Archive — Results & Editorials Available) */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold tracking-tight text-foreground">
            Previous Contests — Results &amp; Editorials ({completedContests.length})
          </h3>
          <span className="text-xs text-muted-foreground">Practice past scenarios &amp; read editorials</span>
        </div>

        {completedContests.length === 0 ? (
          <EmptyState
            icon={<Trophy className="h-5 w-5" />}
            title="No archived contests yet"
            description="Completed rounds and editorials will appear here once contests conclude."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {completedContests.map((c) => (
              <Card
                key={c.id}
                className="studio-card flex flex-col justify-between border-amber-500/25 bg-card p-5 space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                        statusDisplay(c.status).badgeClass
                      )}
                    >
                      {statusDisplay(c.status).label}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatIstDateTime(c.startAt, c.timezone)}
                    </span>
                  </div>
                  <h4 className="text-base font-bold text-foreground">{c.title}</h4>
                  <p className="text-xs leading-relaxed text-muted-foreground">{c.description}</p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3.5">
                  <span className="text-xs font-medium text-muted-foreground">
                    {c.problemCount} Story Problems · Editorials Unlocked
                  </span>
                  <Button asChild size="default" variant="amber">
                    <Link to={`/contests/${c.id}?tab=results`}>
                      View Results &amp; Editorials
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
