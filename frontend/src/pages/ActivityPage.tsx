import {
  Activity,
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  ClipboardList,
  Code2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CORE_SUBJECTS } from '@/data/coreSubjectsData';
import { LEARNING_TRACKS } from '@/data/learningHubData';
import { useAppStore } from '@/store/appStore';
import { formatDateShort, formatDuration, formatRelativeTime } from '@/utils/format';

export default function ActivityPage() {
  const activities = useAppStore((s) => s.activities);
  const testAttempts = useAppStore((s) => s.testAttempts);
  const dsaSubmissions = useAppStore((s) => s.dsaSubmissions);
  const interviewReports = useAppStore((s) => s.interviewReports);
  const completedLessonIds = useAppStore((s) => s.completedLessonIds);
  const completedCoreTopicIds = useAppStore((s) => s.completedCoreTopicIds);

  const completedLessons = LEARNING_TRACKS.flatMap((t) =>
    t.lessons
      .filter((l) => completedLessonIds.includes(l.id))
      .map((l) => ({ track: t, lesson: l }))
  );

  const completedCoreTopics = CORE_SUBJECTS.flatMap((s) =>
    s.topics
      .filter((t) => completedCoreTopicIds.includes(t.id))
      .map((t) => ({ subject: s, topic: t }))
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Activity"
        description="Complete chronological log of your actual tests, coding submissions, lessons completed, and AI mock interviews."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'My Activity' }]}
      />

      <Tabs defaultValue="timeline">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="timeline">
            <Activity className="h-3.5 w-3.5" />
            All Activity ({activities.length})
          </TabsTrigger>
          <TabsTrigger value="tests">
            <ClipboardList className="h-3.5 w-3.5" />
            Recent Tests ({testAttempts.length})
          </TabsTrigger>
          <TabsTrigger value="coding">
            <Code2 className="h-3.5 w-3.5" />
            Coding Submissions ({dsaSubmissions.length})
          </TabsTrigger>
          <TabsTrigger value="interviews">
            <Bot className="h-3.5 w-3.5" />
            Interviews ({interviewReports.length})
          </TabsTrigger>
          <TabsTrigger value="learning">
            <BookOpen className="h-3.5 w-3.5" />
            Learning History ({completedLessons.length + completedCoreTopics.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="timeline">
          {activities.length === 0 ? (
            <EmptyState
              icon={<Activity className="h-5 w-5" />}
              title="No activity recorded yet"
              description="Start a free Aptitude test, explore Core Subjects, or solve a DSA problem — every completed action will be logged here."
              action={
                <Button asChild size="sm" variant="gradient">
                  <Link to="/aptitude">Explore Aptitude Tests</Link>
                </Button>
              }
            />
          ) : (
            <Card>
              <CardContent className="divide-y divide-border p-5">
                {activities.map((ev) => (
                  <Link
                    key={ev.id}
                    to={ev.href}
                    className="flex flex-col gap-2 py-3.5 transition-colors hover:bg-muted/30 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="capitalize">
                          {ev.type}
                        </Badge>
                        <p className="text-sm font-semibold text-foreground">{ev.title}</p>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{ev.subtitle}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      {ev.metric && (
                        <span className="font-mono text-xs font-bold text-[#22D3EE]">
                          {ev.metric}
                        </span>
                      )}
                      <span className="text-xs text-muted-foreground">
                        {formatRelativeTime(ev.timestamp)}
                      </span>
                    </div>
                  </Link>
                ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="tests">
          {testAttempts.length === 0 ? (
            <EmptyState
              icon={<ClipboardList className="h-5 w-5" />}
              title="No test attempts yet"
              description="Take any free Aptitude or Core Subject assessment to view detailed reports here."
              action={
                <Button asChild size="sm" variant="outline">
                  <Link to="/aptitude">Browse Aptitude Tests</Link>
                </Button>
              }
            />
          ) : (
            <Card>
              <CardContent className="divide-y divide-border p-5">
                {testAttempts.map((att) => (
                  <div
                    key={att.id}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary">{att.module}</Badge>
                        <p className="text-sm font-semibold text-foreground">{att.testTitle}</p>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatDateShort(att.completedAt)} · {att.correct}/{att.totalQuestions}{' '}
                        correct · {formatDuration(att.timeTakenSeconds)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge variant="success">{att.accuracy}%</Badge>
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/aptitude/results/${att.id}`}>
                          Report <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="coding">
          {dsaSubmissions.length === 0 ? (
            <EmptyState
              icon={<Code2 className="h-5 w-5" />}
              title="No coding submissions yet"
              description="Submit a solution inside the DSA Practice workspace to track your runtime and accepted problems."
              action={
                <Button asChild size="sm" variant="outline">
                  <Link to="/dsa">Open DSA Practice</Link>
                </Button>
              }
            />
          ) : (
            <Card>
              <CardContent className="divide-y divide-border p-5">
                {dsaSubmissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-sm font-semibold text-foreground">{sub.problemTitle}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {sub.language} · {sub.passedCases}/{sub.totalCases} cases ·{' '}
                        {formatRelativeTime(sub.submittedAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge variant={sub.status === 'Accepted' ? 'success' : 'destructive'}>
                        {sub.status}
                      </Badge>
                      <span className="font-mono text-xs text-muted-foreground">
                        {sub.runtimeMs} ms
                      </span>
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/dsa/${sub.problemId}`}>Open</Link>
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="interviews">
          {interviewReports.length === 0 ? (
            <EmptyState
              icon={<Bot className="h-5 w-5" />}
              title="No AI mock interviews yet"
              description="Complete a simulated interview session to review your hiring verdict and scorecard."
              action={
                <Button asChild size="sm" variant="outline">
                  <Link to="/mock-interview/configure">Start AI Mock</Link>
                </Button>
              }
            />
          ) : (
            <Card>
              <CardContent className="divide-y divide-border p-5">
                {interviewReports.map((rep) => (
                  <div
                    key={rep.id}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {rep.config.role} · {rep.config.type}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {formatDateShort(rep.completedAt)} · {rep.config.experience} ·{' '}
                        {rep.durationSpentMinutes} min
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge variant="success">{rep.verdict}</Badge>
                      <span className="font-mono text-sm font-bold text-[#22D3EE]">
                        {rep.overallScore}/100
                      </span>
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/mock-interview/report/${rep.id}`}>Scorecard</Link>
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="learning" className="grid gap-4 md:grid-cols-2">
          <Card className="p-5 space-y-3">
            <h3 className="text-sm font-semibold text-foreground">Completed Learning Hub Lessons</h3>
            {completedLessons.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No Learning Hub lessons marked complete yet.
              </p>
            ) : (
              completedLessons.map(({ track, lesson }) => (
                <Link
                  key={lesson.id}
                  to={`/learning-hub?track=${track.id}&lesson=${lesson.id}`}
                  className="flex items-center justify-between rounded-xl border border-border/80 bg-muted/35 p-3 hover:border-primary/40 transition-colors"
                >
                  <div>
                    <p className="text-xs font-semibold text-foreground">{lesson.title}</p>
                    <p className="text-[11px] text-muted-foreground">{track.title}</p>
                  </div>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                </Link>
              ))
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <h3 className="text-sm font-semibold text-foreground">Mastered Core CS Topics</h3>
            {completedCoreTopics.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No Core CS topics marked complete yet.
              </p>
            ) : (
              completedCoreTopics.map(({ subject, topic }) => (
                <Link
                  key={topic.id}
                  to={`/core-subjects/${subject.id}`}
                  className="flex items-center justify-between rounded-xl border border-border/80 bg-muted/35 p-3 hover:border-primary/40 transition-colors"
                >
                  <div>
                    <p className="text-xs font-semibold text-foreground">{topic.title}</p>
                    <p className="text-[11px] text-muted-foreground">{subject.name}</p>
                  </div>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                </Link>
              ))
            )}
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
