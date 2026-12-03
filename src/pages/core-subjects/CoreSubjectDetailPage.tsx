import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  HelpCircle,
  Lock,
  Play,
  Trophy,
  XCircle,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BookmarkButton } from '@/components/common/BookmarkButton';
import { PaidLockTooltip } from '@/components/common/LockedContentGate';
import { PageHeader } from '@/components/common/PageHeader';
import { PurchaseModal, type CheckoutItem } from '@/components/common/PurchaseModal';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { AccessBadge, DifficultyBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useContentAccess } from '@/hooks/useContentAccess';
import { platformService } from '@/services/platformService';
import { useAppStore } from '@/store/appStore';
import { useToast } from '@/store/toastStore';
import type { CoreSubjectId } from '@/types';
import { cn } from '@/utils/cn';
import { formatCurrencyINR, formatDateShort } from '@/utils/format';

export default function CoreSubjectDetailPage() {
  const { subjectId = 'dbms' } = useParams<{ subjectId: CoreSubjectId }>();
  const navigate = useNavigate();
  const { data: subject, isLoading } = useQuery({
    queryKey: ['core-subject', subjectId],
    queryFn: () => platformService.getCoreSubjectById(subjectId as CoreSubjectId),
  });

  const completedCoreTopicIds = useAppStore((s) => s.completedCoreTopicIds);
  const toggleCoreTopicComplete = useAppStore((s) => s.toggleCoreTopicComplete);
  const { canAccessTest, getTestAccessStatus, getContentPrice } = useContentAccess();
  const testAttempts = useAppStore((s) => s.testAttempts);
  const { toast } = useToast();

  const [selectedTopicId, setSelectedTopicId] = useState<string>('');
  const [mcqSelections, setMcqSelections] = useState<Record<string, number>>({});
  const [mcqRevealed, setMcqRevealed] = useState<Record<string, boolean>>({});
  const [checkoutItem, setCheckoutItem] = useState<CheckoutItem | null>(null);

  useEffect(() => {
    if (subject && subject.topics.length > 0) {
      setSelectedTopicId(subject.topics[0].id);
      setMcqSelections({});
      setMcqRevealed({});
    }
  }, [subject]);

  if (isLoading) return <PageSkeleton />;
  if (!subject) {
    return (
      <ErrorState
        title="Subject not found"
        description="Choose one of the 7 Core CS subjects from the directory."
      />
    );
  }

  const activeTopic =
    subject.topics.find((t) => t.id === selectedTopicId) ?? subject.topics[0];
  const isTopicDone = completedCoreTopicIds.includes(activeTopic.id);
  const completedCount = subject.topics.filter((t) =>
    completedCoreTopicIds.includes(t.id)
  ).length;
  const subjectProgress = Math.round(
    (completedCount / Math.max(1, subject.topics.length)) * 100
  );

  const subjectAttempts = testAttempts.filter((a) =>
    subject.mockTests.some((m) => m.id === a.testId)
  );

  const handleToggleTopicDone = () => {
    toggleCoreTopicComplete(activeTopic.id, activeTopic.title, subject.name);
    toast({
      tone: isTopicDone ? 'default' : 'success',
      title: isTopicDone ? 'Marked as in progress' : 'Topic marked complete',
      description: `${subject.shortName} · ${activeTopic.title}`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={subject.name}
        description={subject.description}
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Core Subjects', href: '/core-subjects' },
          { label: subject.shortName },
        ]}
        badge={<Badge variant="accent">{subjectProgress}% Completed</Badge>}
        actions={
          <BookmarkButton
            size="sm"
            item={{
              id: `core-sub-${subject.id}`,
              title: `${subject.name} (${subject.shortName})`,
              module: 'Core Subjects',
              subtitle: subject.tagline,
              href: `/core-subjects/${subject.id}`,
            }}
          />
        }
      />

      {/* Overview Progress Bar */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Subject Mastery Progress
            </p>
            <p className="text-sm text-foreground">
              <strong>{completedCount}</strong> of <strong>{subject.topics.length}</strong> topics
              completed · <strong>{subjectAttempts.length}</strong> mock test attempts
            </p>
          </div>
          <div className="w-full sm:w-64">
            <Progress value={subjectProgress} />
          </div>
        </div>
      </Card>

      {/* Separate Tabs: Theory | MCQ Practice | Mock Tests & Results */}
      <Tabs defaultValue="theory">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="theory">
            <BookOpen className="h-4 w-4" />
            Theory & Topics ({subject.topics.length})
          </TabsTrigger>
          <TabsTrigger value="mcq">
            <HelpCircle className="h-4 w-4" />
            Topic-wise MCQ Practice
          </TabsTrigger>
          <TabsTrigger value="tests">
            <ClipboardCheck className="h-4 w-4" />
            Subject Mock Tests ({subject.mockTests.length})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: THEORY */}
        <TabsContent value="theory">
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Topic Selector Sidebar */}
            <Card className="lg:col-span-4 h-fit">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Topics in {subject.shortName}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {subject.topics.map((topic, idx) => {
                  const active = topic.id === activeTopic.id;
                  const done = completedCoreTopicIds.includes(topic.id);
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      onClick={() => setSelectedTopicId(topic.id)}
                      className={cn(
                        'flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all',
                        active
                          ? 'border-primary bg-primary/12 text-foreground'
                          : 'border-transparent hover:border-border hover:bg-[#0F172A]/70 text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="font-mono text-[11px] text-muted-foreground">
                          0{idx + 1}
                        </span>
                        <span className="truncate text-sm font-medium">{topic.title}</span>
                      </div>
                      {done && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />}
                    </button>
                  );
                })}
              </CardContent>
            </Card>

            {/* Active Topic Learning Canvas */}
            <Card className="lg:col-span-8">
              <CardHeader className="border-b border-border space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <DifficultyBadge difficulty={activeTopic.difficulty} />
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Clock className="h-3.5 w-3.5" />
                      {activeTopic.readMinutes} min read
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant={isTopicDone ? 'outline' : 'gradient'}
                    onClick={handleToggleTopicDone}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {isTopicDone ? 'Completed' : 'Mark Topic Completed'}
                  </Button>
                </div>
                <CardTitle className="text-xl">{activeTopic.title}</CardTitle>
                <CardDescription>{activeTopic.summary}</CardDescription>
              </CardHeader>

              <CardContent className="space-y-6 pt-5">
                {activeTopic.theorySections.map((sec, idx) => (
                  <div key={idx} className="space-y-3">
                    <h3 className="text-base font-semibold text-foreground">{sec.heading}</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">{sec.body}</p>
                    {sec.keyPoints && (
                      <ul className="space-y-2 rounded-xl border border-border bg-[#0F172A]/70 p-4 text-xs text-foreground/90">
                        {sec.keyPoints.map((pt, pIdx) => (
                          <li key={pIdx} className="flex items-start gap-2">
                            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#22D3EE]" />
                            <span className="leading-relaxed">{pt}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {sec.codeSnippet && (
                      <pre className="overflow-x-auto rounded-xl border border-border bg-[#0A0F1E] p-4 font-mono text-xs leading-relaxed text-[#E2E8F0]">
                        <code>{sec.codeSnippet.code}</code>
                      </pre>
                    )}
                  </div>
                ))}

                {/* Frequently Asked Interview Questions */}
                <div className="space-y-3 border-t border-border pt-5">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-[#A78BFA]">
                    High-Frequency Interview Questions
                  </h3>
                  {activeTopic.interviewQuestions.map((iq, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-border bg-[#0F172A]/60 p-4 space-y-1.5"
                    >
                      <p className="text-sm font-semibold text-foreground">{iq.question}</p>
                      <p className="text-xs leading-relaxed text-muted-foreground">{iq.answer}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 2: TOPIC-WISE MCQ PRACTICE */}
        <TabsContent value="mcq" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {subject.topics.map((topic) => (
              <Button
                key={topic.id}
                size="sm"
                variant={topic.id === activeTopic.id ? 'default' : 'outline'}
                onClick={() => setSelectedTopicId(topic.id)}
              >
                {topic.title}
              </Button>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{activeTopic.title} — Practice MCQs</CardTitle>
              <CardDescription>
                Select an option and check your reasoning immediately with detailed explanations.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {activeTopic.mcqs.map((q, idx) => {
                const chosen = mcqSelections[q.id];
                const revealed = Boolean(mcqRevealed[q.id]);
                const isCorrect = chosen === q.correctIndex;

                return (
                  <div
                    key={q.id}
                    className="rounded-xl border border-border bg-[#0F172A]/65 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="secondary">Question {idx + 1}</Badge>
                      <DifficultyBadge difficulty={q.difficulty} />
                    </div>
                    <p className="text-sm font-medium text-foreground">{q.question}</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {q.options.map((opt, oIdx) => {
                        const selected = chosen === oIdx;
                        const correctOpt = revealed && oIdx === q.correctIndex;
                        const wrongOpt = revealed && selected && oIdx !== q.correctIndex;
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            onClick={() =>
                              setMcqSelections((prev) => ({ ...prev, [q.id]: oIdx }))
                            }
                            className={cn(
                              'rounded-lg border px-3.5 py-2.5 text-left text-xs transition-all',
                              correctOpt
                                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 font-semibold'
                                : wrongOpt
                                  ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                                  : selected
                                    ? 'border-primary bg-primary/15 text-foreground'
                                    : 'border-border bg-card/50 text-muted-foreground hover:text-foreground'
                            )}
                          >
                            <span className="mr-2 font-mono font-bold">
                              {String.fromCharCode(65 + oIdx)}.
                            </span>
                            {opt}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={chosen === undefined}
                        onClick={() =>
                          setMcqRevealed((prev) => ({ ...prev, [q.id]: true }))
                        }
                      >
                        Check Answer
                      </Button>
                      {revealed && (
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 text-xs font-semibold',
                            isCorrect ? 'text-emerald-400' : 'text-rose-400'
                          )}
                        >
                          {isCorrect ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" /> Correct!
                            </>
                          ) : (
                            <>
                              <XCircle className="h-3.5 w-3.5" /> Review explanation below
                            </>
                          )}
                        </span>
                      )}
                    </div>

                    {revealed && (
                      <div className="rounded-lg border border-border bg-card p-3 text-xs leading-relaxed text-muted-foreground">
                        <strong className="text-foreground">Explanation: </strong>
                        {q.explanation}
                      </div>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: SUBJECT MOCK TESTS & PERFORMANCE */}
        <TabsContent value="tests" className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            {subject.mockTests.map((mock) => {
              const unlocked = canAccessTest(mock);
              const accessStatus = getTestAccessStatus(mock);
              const configuredPrice = getContentPrice(mock.id, mock.priceInr);

              const openPurchaseFlow = () =>
                setCheckoutItem({
                  itemId: mock.id,
                  itemTitle: mock.title,
                  itemType: 'Core Subject Mock',
                  contentType: 'core_subject_mock',
                  amountInr: configuredPrice,
                  description: `Unlock ${mock.title} permanently (${mock.questionCount} questions, ${mock.durationMinutes} min).`,
                  onStartActionLabel: 'Open Test',
                  onStartAction: () => navigate(`/aptitude/test/${mock.id}/instructions`),
                });

              return (
                <PaidLockTooltip key={mock.id} locked={!unlocked} priceInr={configuredPrice}>
                  <Card
                    onClick={!unlocked ? openPurchaseFlow : undefined}
                    role={!unlocked ? 'button' : undefined}
                    tabIndex={!unlocked ? 0 : undefined}
                    onKeyDown={
                      !unlocked
                        ? (e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openPurchaseFlow();
                            }
                          }
                        : undefined
                    }
                    className={cn(
                      'flex flex-col justify-between transition-all hover:border-primary/45',
                      !unlocked && 'cursor-pointer border-dashed border-primary/30 hover:bg-muted/20'
                    )}
                  >
                    <CardHeader className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <AccessBadge
                          isFree={mock.isFree}
                          isUnlocked={unlocked}
                          priceInr={configuredPrice}
                          accessStatus={accessStatus}
                        />
                        <DifficultyBadge difficulty={mock.difficulty} />
                      </div>
                      <CardTitle className="flex items-center gap-1.5 text-base">
                        {!unlocked && <Lock className="h-3.5 w-3.5 shrink-0 text-primary" />}
                        <span>{mock.title}</span>
                      </CardTitle>
                      <CardDescription>{mock.description}</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="flex items-center gap-4 text-xs text-muted-foreground">
                        <span>{mock.questionCount} Questions</span>
                        <span>·</span>
                        <span>{mock.durationMinutes} min</span>
                        <span>·</span>
                        <span>+{mock.marksPerQuestion} / −{mock.negativeMarking}</span>
                      </div>
                      {unlocked ? (
                        <Button asChild variant="gradient" className="w-full">
                          <Link to={`/aptitude/test/${mock.id}/instructions`}>
                            <Play className="h-4 w-4" />
                            Open Test
                            <ArrowRight className="h-4 w-4" />
                          </Link>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="gradient"
                          className="w-full"
                          onClick={(e) => {
                            e.stopPropagation();
                            openPurchaseFlow();
                          }}
                        >
                          <Lock className="h-4 w-4" />
                          {accessStatus === 'payment_pending'
                            ? 'Payment Pending — View Status'
                            : accessStatus === 'payment_failed'
                              ? `Retry Payment · ${formatCurrencyINR(configuredPrice)}`
                              : `Unlock & Pay ${formatCurrencyINR(configuredPrice)}`}
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                </PaidLockTooltip>
              );
            })}
          </div>

          {/* Subject Performance History */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Trophy className="h-4 w-4 text-amber-400" />
                {subject.shortName} Mock Test Performance History
              </CardTitle>
            </CardHeader>
            <CardContent>
              {subjectAttempts.length === 0 ? (
                <p className="py-4 text-sm text-muted-foreground">
                  No completed mock attempts for {subject.shortName} yet. Start the free assessment
                  above to record your score.
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {subjectAttempts.map((att) => (
                    <div
                      key={att.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-foreground">{att.testTitle}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatDateShort(att.completedAt)} · {att.correct}/{att.totalQuestions}{' '}
                          correct
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <Badge variant="success">{att.accuracy}% accuracy</Badge>
                        <Button asChild size="sm" variant="outline">
                          <Link to={`/aptitude/results/${att.id}`}>Open Report</Link>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <PurchaseModal
        item={checkoutItem}
        open={Boolean(checkoutItem)}
        onOpenChange={(open) => !open && setCheckoutItem(null)}
      />
    </div>
  );
}
