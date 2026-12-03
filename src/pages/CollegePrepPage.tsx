import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BookMarked,
  CheckCircle2,
  FileText,
  FlaskConical,
  GraduationCap,
  HelpCircle,
  ListChecks,
  MessageSquareText,
  ScrollText,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { platformService } from '@/services/platformService';
import { isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { useToast } from '@/store/toastStore';
import { cn } from '@/utils/cn';

export default function CollegePrepPage() {
  const { data: degrees, isLoading } = useQuery({
    queryKey: ['college-degrees'],
    queryFn: platformService.getCollegeDegrees,
  });

  const { toast } = useToast();

  const [degreeId, setDegreeId] = useState('btech');
  const [branchId, setBranchId] = useState('btech-cse');
  const [semesterId, setSemesterId] = useState('btech-cse-sem4');
  const [subjectId, setSubjectId] = useState('cs401-os');
  const [unitId, setUnitId] = useState('cs401-u1');

  const [revealedAnswers, setRevealedAnswers] = useState<Record<string, boolean>>({});
  const [mcqChoice, setMcqChoice] = useState<Record<string, number>>({});
  const [mcqSubmitted, setMcqSubmitted] = useState(false);
  const [completedUnits, setCompletedUnits] = useState<Record<string, boolean>>({});
  const [savingUnitProgress, setSavingUnitProgress] = useState(false);

  const toggleUnitCompletion = async (targetUnitId: string, title: string) => {
    const nextCompleted = !completedUnits[targetUnitId];
    setCompletedUnits((prev) => ({ ...prev, [targetUnitId]: nextCompleted }));
    if (isBackendApiEnabled() && tokenStorage.get()) {
      setSavingUnitProgress(true);
      try {
        await platformService.updateCollegeUnitProgress(targetUnitId, nextCompleted);
      } catch {
        setCompletedUnits((prev) => ({ ...prev, [targetUnitId]: !nextCompleted }));
        toast({
          tone: 'error',
          title: 'Failed to save progress',
          description: 'Could not persist unit completion to the server.',
        });
        setSavingUnitProgress(false);
        return;
      } finally {
        setSavingUnitProgress(false);
      }
    }
    toast({
      tone: nextCompleted ? 'success' : 'default',
      title: nextCompleted ? 'Unit marked completed' : 'Unit marked incomplete',
      description: title,
    });
  };

  if (isLoading || !degrees) return <PageSkeleton />;

  const degree = degrees.find((d) => d.id === degreeId) ?? degrees[0];
  const branch = degree.branches.find((b) => b.id === branchId) ?? degree.branches[0];
  const semester = branch.semesters.find((s) => s.id === semesterId) ?? branch.semesters[0];
  const subject = semester.subjects.find((s) => s.id === subjectId) ?? semester.subjects[0];
  const unit = subject.units.find((u) => u.id === unitId) ?? subject.units[0];

  const handleDegreeChange = (nextDegreeId: string) => {
    const nextDeg = degrees.find((d) => d.id === nextDegreeId) ?? degrees[0];
    const nextBr = nextDeg.branches[0];
    const nextSem = nextBr.semesters[0];
    const nextSub = nextSem.subjects[0];
    const nextUnit = nextSub.units[0];
    setDegreeId(nextDeg.id);
    setBranchId(nextBr.id);
    setSemesterId(nextSem.id);
    setSubjectId(nextSub.id);
    setUnitId(nextUnit.id);
    setMcqChoice({});
    setMcqSubmitted(false);
  };

  const handleBranchChange = (nextBranchId: string) => {
    const nextBr = degree.branches.find((b) => b.id === nextBranchId) ?? degree.branches[0];
    const nextSem = nextBr.semesters[0];
    const nextSub = nextSem.subjects[0];
    setBranchId(nextBr.id);
    setSemesterId(nextSem.id);
    setSubjectId(nextSub.id);
    setUnitId(nextSub.units[0].id);
    setMcqChoice({});
    setMcqSubmitted(false);
  };

  const handleSemesterChange = (nextSemId: string) => {
    const nextSem = branch.semesters.find((s) => s.id === nextSemId) ?? branch.semesters[0];
    const nextSub = nextSem.subjects[0];
    setSemesterId(nextSem.id);
    setSubjectId(nextSub.id);
    setUnitId(nextSub.units[0].id);
    setMcqChoice({});
    setMcqSubmitted(false);
  };

  const handleSubjectChange = (nextSubId: string) => {
    const nextSub = semester.subjects.find((s) => s.id === nextSubId) ?? semester.subjects[0];
    setSubjectId(nextSub.id);
    setUnitId(nextSub.units[0].id);
    setMcqChoice({});
    setMcqSubmitted(false);
  };

  const unitMcqCorrect = unit.mcqs.filter((q) => mcqChoice[q.id] === q.correctIndex).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="College & Semester Preparation"
        description="Dedicated university examination workspace separated from job-interview tracks: syllabus, unit notes, 10-mark model questions, practicals, viva, and previous-year papers."
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'College Preparation' },
        ]}
        badge={
          <Badge variant="accent">
            <GraduationCap className="h-3.5 w-3.5" />
            Academic Curriculum Mode
          </Badge>
        }
      />

      {/* Hierarchical Selector Path: Degree -> Branch -> Semester -> Subject -> Unit */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span className="font-semibold text-[#22D3EE]">College</span>
          <span>→</span>
          <span className="font-medium text-foreground">{degree.name}</span>
          <span>→</span>
          <span className="font-medium text-foreground">{branch.shortName}</span>
          <span>→</span>
          <span className="font-medium text-foreground">{semester.label}</span>
          <span>→</span>
          <span className="font-medium text-foreground">
            {subject.code} {subject.name}
          </span>
          <span>→</span>
          <span className="font-semibold text-[#C4B5FD]">Unit {unit.unitNumber}</span>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
          {/* Degree */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              1. Degree Program
            </p>
            <div className="flex flex-wrap gap-1.5">
              {degrees.map((d) => (
                <Button
                  key={d.id}
                  size="sm"
                  variant={d.id === degree.id ? 'default' : 'outline'}
                  onClick={() => handleDegreeChange(d.id)}
                >
                  {d.name}
                </Button>
              ))}
            </div>
          </div>

          {/* Branch */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              2. Branch
            </p>
            <div className="flex flex-wrap gap-1.5">
              {degree.branches.map((b) => (
                <Button
                  key={b.id}
                  size="sm"
                  variant={b.id === branch.id ? 'default' : 'outline'}
                  onClick={() => handleBranchChange(b.id)}
                >
                  {b.shortName}
                </Button>
              ))}
            </div>
          </div>

          {/* Semester */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              3. Semester
            </p>
            <div className="flex flex-wrap gap-1.5">
              {branch.semesters.map((s) => (
                <Button
                  key={s.id}
                  size="sm"
                  variant={s.id === semester.id ? 'default' : 'outline'}
                  onClick={() => handleSemesterChange(s.id)}
                >
                  Sem {s.number}
                </Button>
              ))}
            </div>
          </div>

          {/* Subject */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              4. Subject
            </p>
            <div className="flex flex-wrap gap-1.5">
              {semester.subjects.map((sub) => (
                <Button
                  key={sub.id}
                  size="sm"
                  variant={sub.id === subject.id ? 'default' : 'outline'}
                  onClick={() => handleSubjectChange(sub.id)}
                >
                  {sub.code}
                </Button>
              ))}
            </div>
          </div>

          {/* Unit */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              5. Unit
            </p>
            <div className="flex flex-wrap gap-1.5">
              {subject.units.map((u) => (
                <Button
                  key={u.id}
                  size="sm"
                  variant={u.id === unit.id ? 'gradient' : 'outline'}
                  onClick={() => {
                    setUnitId(u.id);
                    setMcqChoice({});
                    setMcqSubmitted(false);
                  }}
                >
                  Unit {u.unitNumber}
                </Button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {/* Active Unit Workspace */}
      <Card>
        <CardHeader className="border-b border-border">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="secondary">
              {degree.fullName} · {subject.code} ({subject.credits} Credits)
            </Badge>
            <div className="flex items-center gap-2">
              <Badge variant="outline">Unit {unit.unitNumber}</Badge>
              <Button
                size="sm"
                variant={completedUnits[unit.id] ? 'outline' : 'gradient'}
                disabled={savingUnitProgress}
                onClick={() => void toggleUnitCompletion(unit.id, `${subject.code} — ${unit.title}`)}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {completedUnits[unit.id] ? 'Completed' : 'Mark Unit Complete'}
              </Button>
            </div>
          </div>
          <CardTitle className="pt-1 text-xl">
            {subject.name} — {unit.title}
          </CardTitle>
          <CardDescription>
            Complete semester exam preparation kit for {branch.name}, {semester.label}.
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-5">
          <Tabs defaultValue="syllabus">
            <TabsList className="h-auto flex-wrap">
              <TabsTrigger value="syllabus">
                <ListChecks className="h-3.5 w-3.5" />
                Syllabus & Notes
              </TabsTrigger>
              <TabsTrigger value="important">
                <BookMarked className="h-3.5 w-3.5" />
                Important Questions
              </TabsTrigger>
              <TabsTrigger value="mcq">
                <HelpCircle className="h-3.5 w-3.5" />
                MCQs & Unit Mock
              </TabsTrigger>
              <TabsTrigger value="practicals">
                <FlaskConical className="h-3.5 w-3.5" />
                Practicals
              </TabsTrigger>
              <TabsTrigger value="viva">
                <MessageSquareText className="h-3.5 w-3.5" />
                Viva Prep
              </TabsTrigger>
              <TabsTrigger value="pyq">
                <ScrollText className="h-3.5 w-3.5" />
                Previous-Year Papers
              </TabsTrigger>
            </TabsList>

            {/* Syllabus & Notes */}
            <TabsContent value="syllabus" className="grid gap-5 lg:grid-cols-12">
              <div className="rounded-xl border border-border bg-[#0F172A]/70 p-4 lg:col-span-5">
                <h3 className="text-sm font-semibold text-foreground">Official Unit Syllabus</h3>
                <ul className="mt-3 space-y-2.5 text-xs text-muted-foreground">
                  {unit.syllabusTopics.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#22D3EE]" />
                      <span className="leading-relaxed">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-4 lg:col-span-7">
                {unit.notes.map((note, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-border bg-[#0F172A]/60 p-4 space-y-2"
                  >
                    <h4 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                      <FileText className="h-4 w-4 text-[#A78BFA]" />
                      {note.heading}
                    </h4>
                    <p className="text-sm leading-relaxed text-muted-foreground">{note.content}</p>
                  </div>
                ))}
              </div>
            </TabsContent>

            {/* Important Questions */}
            <TabsContent value="important" className="space-y-3">
              {unit.importantQuestions.map((iq, idx) => {
                const key = `${unit.id}-iq-${idx}`;
                const shown = Boolean(revealedAnswers[key]);
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-border bg-[#0F172A]/65 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="default">{iq.marks} Marks</Badge>
                        <Badge variant={iq.frequency === 'High' ? 'warning' : 'outline'}>
                          {iq.frequency} Exam Frequency
                        </Badge>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setRevealedAnswers((prev) => ({ ...prev, [key]: !prev[key] }))
                        }
                      >
                        {shown ? 'Hide Model Answer' : 'Show Model Answer'}
                      </Button>
                    </div>
                    <p className="text-sm font-medium text-foreground">{iq.question}</p>
                    {shown && (
                      <div className="rounded-lg border border-border bg-card p-3.5 text-xs leading-relaxed text-muted-foreground">
                        <strong className="text-[#22D3EE]">Scoring Guide: </strong>
                        {iq.modelAnswer}
                      </div>
                    )}
                  </div>
                );
              })}
            </TabsContent>

            {/* MCQs & Unit Mock */}
            <TabsContent value="mcq" className="space-y-4">
              {unit.mcqs.map((q, idx) => (
                <div
                  key={q.id}
                  className="rounded-xl border border-border bg-[#0F172A]/65 p-4 space-y-3"
                >
                  <p className="text-sm font-medium text-foreground">
                    Q{idx + 1}. {q.question}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {q.options.map((opt, oIdx) => {
                      const selected = mcqChoice[q.id] === oIdx;
                      return (
                        <button
                          key={oIdx}
                          type="button"
                          onClick={() =>
                            !mcqSubmitted &&
                            setMcqChoice((prev) => ({ ...prev, [q.id]: oIdx }))
                          }
                          className={cn(
                            'rounded-lg border px-3 py-2 text-left text-xs transition-colors',
                            mcqSubmitted && oIdx === q.correctIndex
                              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 font-semibold'
                              : mcqSubmitted && selected
                                ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                                : selected
                                  ? 'border-primary bg-primary/15 text-foreground'
                                  : 'border-border bg-card/50 text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {String.fromCharCode(65 + oIdx)}. {opt}
                        </button>
                      );
                    })}
                  </div>
                  {mcqSubmitted && (
                    <p className="text-xs text-muted-foreground">
                      <strong className="text-foreground">Explanation: </strong>
                      {q.explanation}
                    </p>
                  )}
                </div>
              ))}

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
                {mcqSubmitted ? (
                  <p className="text-sm font-semibold text-emerald-400">
                    Unit Mock Score: {unitMcqCorrect} / {unit.mcqs.length} correct
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Answer all unit MCQs and submit to score your semester readiness.
                  </p>
                )}
                <div className="flex gap-2">
                  {mcqSubmitted ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setMcqChoice({});
                        setMcqSubmitted(false);
                      }}
                    >
                      Retake Unit Mock
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="gradient"
                      onClick={() => {
                        setMcqSubmitted(true);
                        toast({
                          tone: 'success',
                          title: 'Unit Mock Graded',
                          description: `Scored ${unitMcqCorrect}/${unit.mcqs.length} in ${subject.code} Unit ${unit.unitNumber}.`,
                        });
                      }}
                    >
                      Submit Unit Mock
                    </Button>
                  )}
                </div>
              </div>
            </TabsContent>

            {/* Practicals */}
            <TabsContent value="practicals" className="space-y-4">
              {unit.practicals.map((lab, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-border bg-[#0F172A]/65 p-5 space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <FlaskConical className="h-4 w-4 text-[#22D3EE]" />
                    <h4 className="text-sm font-semibold text-foreground">{lab.title}</h4>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    <strong className="text-foreground">Objective: </strong>
                    {lab.objective}
                  </p>
                  <ol className="space-y-1.5 text-xs text-muted-foreground">
                    {lab.steps.map((step, sIdx) => (
                      <li key={sIdx} className="flex items-start gap-2">
                        <span className="font-mono font-bold text-[#A78BFA]">{sIdx + 1}.</span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </TabsContent>

            {/* Viva Prep */}
            <TabsContent value="viva" className="space-y-3">
              {unit.vivaQuestions.map((vq, idx) => {
                const key = `${unit.id}-viva-${idx}`;
                const shown = Boolean(revealedAnswers[key]);
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-border bg-[#0F172A]/65 p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-semibold text-foreground">{vq.question}</p>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setRevealedAnswers((prev) => ({ ...prev, [key]: !prev[key] }))
                        }
                      >
                        {shown ? 'Hide' : 'Reveal Answer'}
                      </Button>
                    </div>
                    {shown && (
                      <p className="rounded-lg bg-card p-3 text-xs leading-relaxed text-muted-foreground">
                        {vq.answer}
                      </p>
                    )}
                  </div>
                );
              })}
            </TabsContent>

            {/* Previous-Year Papers */}
            <TabsContent value="pyq" className="grid gap-4 md:grid-cols-2">
              {unit.previousYearPapers.map((paper, idx) => (
                <div
                  key={idx}
                  className="flex flex-col justify-between rounded-xl border border-border bg-[#0F172A]/65 p-4 space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Badge variant="default">{paper.year}</Badge>
                      <Badge variant="outline">{paper.examType}</Badge>
                    </div>
                    <h4 className="text-sm font-semibold text-foreground">{paper.university}</h4>
                    <ul className="space-y-1.5 text-xs text-muted-foreground">
                      {paper.highlights.map((h, hIdx) => (
                        <li key={hIdx}>• {h}</li>
                      ))}
                    </ul>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      toast({
                        title: 'Paper Preview Placeholder',
                        description: `${paper.year} ${paper.examType} archive PDF download connects when backend storage is enabled.`,
                      })
                    }
                  >
                    Preview Archive Placeholder
                  </Button>
                </div>
              ))}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
