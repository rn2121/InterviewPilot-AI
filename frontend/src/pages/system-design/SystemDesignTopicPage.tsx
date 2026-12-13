import { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  HelpCircle,
  Lightbulb,
  MessageSquareQuote,
  Sparkles,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { BookmarkButton } from '@/components/common/BookmarkButton';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/States';
import { DifficultyBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  getSystemDesignTopicById,
  HLD_TOPICS,
  LLD_TOPICS,
} from '@/data/systemDesignData';
import { DiagramCanvas } from '@/features/system-design/DiagramCanvas';
import { useAppStore } from '@/store/appStore';
import { useToast } from '@/store/toastStore';

export default function SystemDesignTopicPage() {
  const { topicId = '' } = useParams<{ topicId: string }>();
  const [activeTab, setActiveTab] = useState('learn');
  const [copied, setCopied] = useState(false);

  const completedIds = useAppStore((s) => s.completedSystemDesignIds);
  const toggleComplete = useAppStore((s) => s.toggleSystemDesignComplete);
  const { toast } = useToast();

  const topic = getSystemDesignTopicById(topicId);
  if (!topic) {
    return (
      <ErrorState
        title="System Design topic not found"
        description="Return to the LLD or HLD dashboard to pick a topic."
      />
    );
  }

  const isLLD = topic.category === 'LLD';
  const trackHref = isLLD ? '/system-design/lld' : '/system-design/hld';
  const trackLabel = isLLD ? 'Low Level Design (LLD)' : 'High Level Design (HLD)';
  const siblingList = isLLD ? LLD_TOPICS : HLD_TOPICS;
  const idx = siblingList.findIndex((t) => t.id === topic.id);
  const prevTopic = idx > 0 ? siblingList[idx - 1] : null;
  const nextTopic = idx >= 0 && idx < siblingList.length - 1 ? siblingList[idx + 1] : null;

  const isDone = completedIds.includes(topic.id);

  const handleCopyCode = () => {
    if (!topic.codeExample) return;
    navigator.clipboard?.writeText(topic.codeExample.code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title={topic.title}
        description={topic.shortDescription}
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'System Design', href: '/system-design' },
          { label: trackLabel, href: trackHref },
          { label: topic.title },
        ]}
        badge={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={isLLD ? 'default' : 'accent'}>{topic.category}</Badge>
            <DifficultyBadge difficulty={topic.difficulty} />
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5" /> {topic.readMinutes} min read
            </span>
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <BookmarkButton
              size="sm"
              item={{
                id: `sd-${topic.id}`,
                title: `${topic.category}: ${topic.title}`,
                module: 'System Design',
                subtitle: topic.shortDescription,
                href: `${trackHref}/topics/${topic.id}`,
              }}
            />
            <Button
              size="sm"
              variant={isDone ? 'outline' : 'gradient'}
              onClick={() => {
                toggleComplete(topic.id, `${topic.category}: ${topic.title}`);
                toast({
                  tone: isDone ? 'default' : 'success',
                  title: isDone ? 'Marked as not completed' : 'Topic marked completed',
                  description: `${topic.category} · ${topic.title}`,
                });
              }}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {isDone ? 'Completed' : 'Mark Completed'}
            </Button>
          </div>
        }
      />

      {/* 4 Dedicated Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="h-auto w-full flex-wrap justify-start">
          <TabsTrigger value="learn">
            <BookOpen className="h-4 w-4" />
            1. Learn Concepts
          </TabsTrigger>
          <TabsTrigger value="questions">
            <HelpCircle className="h-4 w-4" />
            2. Interview Questions ({topic.interviewQAs.length})
          </TabsTrigger>
          <TabsTrigger value="explain">
            <MessageSquareQuote className="h-4 w-4" />
            3. How to Explain
          </TabsTrigger>
          <TabsTrigger value="answers">
            <Sparkles className="h-4 w-4" />
            4. Expected Answers
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: LEARN CONCEPTS */}
        <TabsContent value="learn" className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Core Concept Explanation</CardTitle>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {topic.tags.map((t) => (
                  <Badge key={t} variant="secondary">
                    {t}
                  </Badge>
                ))}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {topic.conceptExplanation.map((para, i) => (
                <p key={i} className="text-sm leading-7 text-foreground/90">
                  {para}
                </p>
              ))}
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card className="p-5 space-y-2 border-[#22D3EE]/25 bg-[#111B30]">
              <Badge variant="accent">Simple Example</Badge>
              <h3 className="text-base font-semibold text-foreground">
                {topic.simpleExample.title}
              </h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {topic.simpleExample.description}
              </p>
            </Card>
            <Card className="p-5 space-y-2 border-primary/25 bg-[#141A35]">
              <Badge variant="default">Real-World Engineering Example</Badge>
              <h3 className="text-base font-semibold text-foreground">
                {topic.realWorldExample.title}
              </h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {topic.realWorldExample.description}
              </p>
            </Card>
          </div>

          <DiagramCanvas diagram={topic.diagram} />

          {topic.codeExample && (
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-border bg-[#10172A] px-4 py-2.5">
                <span className="font-mono text-xs text-muted-foreground">
                  {topic.codeExample.filename}
                </span>
                <Button size="sm" variant="ghost" onClick={handleCopyCode}>
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy Code
                    </>
                  )}
                </Button>
              </div>
              <pre className="keep-dark-surface overflow-x-auto bg-[#0B1120] p-4 font-mono text-xs leading-6 text-[#E2E8F0]">
                <code>{topic.codeExample.code}</code>
              </pre>
            </Card>
          )}

          <Card className="border-amber-500/25 bg-amber-500/5 p-5 space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-amber-300">
              <AlertTriangle className="h-4 w-4" />
              Common Mistakes to Avoid
            </h3>
            <ul className="space-y-2 text-xs leading-relaxed text-muted-foreground">
              {topic.commonMistakes.map((m, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                  <span>{m}</span>
                </li>
              ))}
            </ul>
          </Card>
        </TabsContent>

        {/* TAB 2: INTERVIEW QUESTIONS */}
        <TabsContent value="questions" className="space-y-4">
          {topic.interviewQAs.map((qa, i) => (
            <Card key={qa.id}>
              <CardHeader className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="font-mono">
                      Q{i + 1}
                    </Badge>
                    <Badge variant="secondary">{qa.focusTag}</Badge>
                    <DifficultyBadge difficulty={qa.difficulty} />
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setActiveTab('answers')}
                  >
                    View Model Answer →
                  </Button>
                </div>
                <CardTitle className="text-base leading-snug">{qa.question}</CardTitle>
              </CardHeader>
              {qa.followUpProbes.length > 0 && (
                <CardContent className="space-y-2 border-t border-border pt-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Likely Follow-Up Probes
                  </p>
                  <ul className="space-y-1.5 text-xs text-muted-foreground">
                    {qa.followUpProbes.map((probe, pIdx) => (
                      <li key={pIdx} className="flex items-start gap-2">
                        <span className="text-[#22D3EE]">→</span>
                        <span>{probe}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              )}
            </Card>
          ))}
        </TabsContent>

        {/* TAB 3: HOW TO EXPLAIN */}
        <TabsContent value="explain" className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Lightbulb className="h-4 w-4 text-amber-400" />
                Step-by-Step Guide to Explaining {topic.title} in an Interview
              </CardTitle>
              <CardDescription>
                Structured pacing and verbal anchors that demonstrate senior engineering clarity.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {topic.howToExplainSteps.map((step) => (
                <div
                  key={step.stepNumber}
                  className="rounded-xl border border-border/80 bg-muted/35 p-4 space-y-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-xs font-bold text-primary dark:text-[#C4B5FD]">
                      {step.stepNumber}
                    </span>
                    <h4 className="text-sm font-bold text-foreground">{step.title}</h4>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">{step.guidance}</p>
                  <blockquote className="rounded-lg border-l-2 border-primary dark:border-[#22D3EE] bg-card px-3.5 py-2.5 text-xs italic text-foreground">
                    {step.samplePhrase}
                  </blockquote>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="border-rose-500/25 bg-rose-500/5 p-5 space-y-2.5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-rose-400">
              <AlertTriangle className="h-4 w-4" />
              Interviewer Red Flags
            </h3>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              {topic.interviewerRedFlags.map((rf, i) => (
                <li key={i}>• {rf}</li>
              ))}
            </ul>
          </Card>
        </TabsContent>

        {/* TAB 4: EXPECTED ANSWERS */}
        <TabsContent value="answers" className="space-y-4">
          {topic.interviewQAs.map((qa, i) => (
            <Card key={qa.id}>
              <CardHeader className="space-y-2 border-b border-border pb-4">
                <div className="flex items-center gap-2">
                  <Badge variant="default">Model Answer #{i + 1}</Badge>
                  <DifficultyBadge difficulty={qa.difficulty} />
                </div>
                <CardTitle className="text-base">{qa.question}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 pt-4">
                <p className="text-sm leading-7 text-foreground/95">{qa.modelAnswer}</p>
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/8 p-3.5 space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                    Key Hiring Signals Covered
                  </p>
                  <ul className="space-y-1 text-xs text-emerald-200/90">
                    {qa.keySignals.map((sig, sIdx) => (
                      <li key={sIdx} className="flex items-center gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        <span>{sig}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </CardContent>
            </Card>
          ))}
        </TabsContent>
      </Tabs>

      {/* Previous / Next Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
        {prevTopic ? (
          <Button asChild variant="outline" size="sm">
            <Link to={`${trackHref}/topics/${prevTopic.id}`}>
              <ChevronLeft className="h-4 w-4" />
              {prevTopic.title}
            </Link>
          </Button>
        ) : (
          <Button asChild variant="outline" size="sm">
            <Link to={trackHref}>← Back to {topic.category} Dashboard</Link>
          </Button>
        )}

        {nextTopic && (
          <Button asChild variant="default" size="sm">
            <Link to={`${trackHref}/topics/${nextTopic.id}`}>
              Next: {nextTopic.title}
              <ChevronRight className="h-4 w-4" />
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}
