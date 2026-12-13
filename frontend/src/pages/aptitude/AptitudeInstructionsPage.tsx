import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  FileQuestion,
  MinusCircle,
  Play,
  ShieldCheck,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LockedContentGate } from '@/components/common/LockedContentGate';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { AccessBadge, DifficultyBadge } from '@/components/common/StatusBadges';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { APTITUDE_CATEGORIES } from '@/data/aptitudeData';
import { CORE_SUBJECTS } from '@/data/coreSubjectsData';
import { useContentAccess } from '@/hooks/useContentAccess';
import { buildContentDescriptorForAssessment } from '@/services/contentAccessService';
import { platformService } from '@/services/platformService';

export default function AptitudeInstructionsPage() {
  const { testId = '' } = useParams<{ testId: string }>();
  const navigate = useNavigate();
  const [agreed, setAgreed] = useState(true);
  const { canAccessTest, getTestAccessStatus, getContentPrice } = useContentAccess();

  const { data: aptTest, isLoading } = useQuery({
    queryKey: ['aptitude-test', testId],
    queryFn: () => platformService.getAptitudeTestById(testId),
  });

  const coreMock = CORE_SUBJECTS.flatMap((s) => s.mockTests).find((m) => m.id === testId);
  const test = aptTest ?? coreMock ?? null;

  if (isLoading) return <PageSkeleton />;
  if (!test) {
    return (
      <ErrorState
        title="Assessment not found"
        description="The requested test could not be found."
      />
    );
  }

  const hasAccess = canAccessTest(test);
  const accessStatus = getTestAccessStatus(test);
  const configuredPrice = getContentPrice(test.id, test.priceInr);
  const contentDescriptor = buildContentDescriptorForAssessment(test);
  const category = aptTest
    ? APTITUDE_CATEGORIES.find((c) => c.id === aptTest.categoryId)
    : undefined;

  const breadcrumbs = aptTest
    ? [
        { label: 'Dashboard', href: '/dashboard' },
        { label: 'Aptitude', href: '/aptitude' },
        { label: category?.name ?? 'Category', href: `/aptitude/${aptTest.categoryId}/topics` },
        {
          label: aptTest.topicName,
          href: `/aptitude/${aptTest.categoryId}/topics/${aptTest.topicId}/tests`,
        },
        { label: `Test #${String(aptTest.testNumber).padStart(2, '0')}`, href: `/aptitude/test/${aptTest.id}` },
        { label: 'Instructions' },
      ]
    : [
        { label: 'Dashboard', href: '/dashboard' },
        { label: 'Core Subjects', href: '/core-subjects' },
        { label: 'Test Instructions' },
      ];

  const rules =
    test.instructions.length > 0
      ? test.instructions
      : [
          `The test contains ${test.questionCount} multiple-choice questions to be completed in ${test.durationMinutes} minutes.`,
          `Each correct answer awards +${test.marksPerQuestion} marks; each incorrect attempt incurs −${test.negativeMarking} negative marks.`,
          'Unanswered questions carry zero penalty.',
          'You may navigate freely between questions without losing selected answers.',
        ];

  return (
    <LockedContentGate
      content={contentDescriptor}
      title={test.title}
      description={`This paid assessment (${test.questionCount} questions · ${test.durationMinutes} min · ${test.difficulty}) requires purchase before opening instructions or questions.`}
      backHref={
        aptTest
          ? `/aptitude/${aptTest.categoryId}/topics/${aptTest.topicId}/tests`
          : '/core-subjects'
      }
      backLabel={aptTest ? `Back to ${aptTest.topicName} Tests` : 'Back to Core Subjects'}
      onUnlockedActionLabel="Start Test Now"
      onUnlockedAction={() => navigate(`/aptitude/test/${test.id}/attempt`)}
    >
      <div className="mx-auto max-w-4xl space-y-6">
        <PageHeader
          title={test.title}
          description={test.description}
          breadcrumbs={breadcrumbs}
          badge={
            <div className="flex items-center gap-2">
              <DifficultyBadge difficulty={test.difficulty} />
              <AccessBadge
                isFree={test.isFree}
                isUnlocked={hasAccess}
                priceInr={configuredPrice}
                accessStatus={accessStatus}
              />
            </div>
          }
        />

      {/* Metric Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <FileQuestion className="h-4 w-4 text-[#A78BFA]" />
            Total Questions
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-foreground">{test.questionCount}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Clock className="h-4 w-4 text-[#22D3EE]" />
            Time Duration
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-foreground">
            {test.durationMinutes} min
          </p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            Marks / Question
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-400">
            +{test.marksPerQuestion}
          </p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <MinusCircle className="h-4 w-4 text-rose-400" />
            Negative Marking
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-rose-400">
            {test.negativeMarking > 0 ? `−${test.negativeMarking}` : '0'}
          </p>
        </Card>
      </div>

      {/* Instructions Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#22D3EE]" />
            Examination Instructions
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <ul className="space-y-2.5 text-sm text-muted-foreground">
            {rules.map((rule, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-[11px] font-semibold text-[#C4B5FD]">
                  {idx + 1}
                </span>
                <span className="leading-relaxed">{rule}</span>
              </li>
            ))}
          </ul>

            <div className="space-y-4 border-t border-border pt-4">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="h-4 w-4 rounded border-border bg-background accent-[#6D28D9]"
                />
                I have read the marking scheme and am ready to start the timed assessment.
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline">
                  <Link to={aptTest ? `/aptitude/test/${aptTest.id}` : '/core-subjects'}>
                    {aptTest ? 'Back to Test Details' : 'Back to Core Subjects'}
                  </Link>
                </Button>
                <Button
                  variant="gradient"
                  size="lg"
                  disabled={!agreed}
                  onClick={() => navigate(`/aptitude/test/${test.id}/attempt`)}
                >
                  <Play className="h-4 w-4" />
                  Start Test Now
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </LockedContentGate>
  );
}
