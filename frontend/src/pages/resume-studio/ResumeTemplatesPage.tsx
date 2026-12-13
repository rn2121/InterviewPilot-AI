import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  Loader2,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ResumeA4Preview } from '@/features/resume-studio/ResumeA4Preview';
import { ResumeTemplateThumbnail } from '@/features/resume-studio/ResumeTemplateThumbnail';
import {
  resumeStudioService,
  type ResumeStructuredData,
  type ResumeTemplateView,
} from '@/services/resumeStudioService';
import { useToast } from '@/store/toastStore';

const FILTER_TABS = [
  'All',
  'ATS-friendly',
  'Fresher',
  'Experienced',
  'Software Engineering',
  'Backend',
  'Full Stack',
  'General Professional',
];

const SAMPLE_PREVIEW_DATA: ResumeStructuredData = {
  personalInfo: {
    fullName: 'Aarav Sharma',
    headline: 'Software Engineer · Java, Spring Boot & React',
    email: 'aarav.sharma@example.com',
    phone: '+91 98765 43210',
    location: 'Bengaluru, India',
    linkedin: 'linkedin.com/in/aaravsharma',
    github: 'github.com/aaravsharma',
    portfolio: '',
  },
  professionalSummary:
    'Software Engineer specializing in backend APIs, relational data modeling, and responsive web interfaces. Focused on writing maintainable, well-tested production code.',
  workExperience: [
    {
      id: 'exp-1',
      company: 'FinStack Technologies',
      role: 'Software Engineer',
      location: 'Bengaluru',
      startDate: 'Jul 2024',
      endDate: 'Present',
      current: true,
      bullets: [
        'Designed and implemented Spring Boot REST APIs backed by PostgreSQL with Flyway migrations and integration tests.',
        'Optimized transaction lookup queries using composite indexes, reducing p95 response latency in staging benchmarks.',
      ],
    },
  ],
  education: [
    {
      id: 'edu-1',
      institution: 'National Institute of Technology',
      degree: 'B.Tech',
      fieldOfStudy: 'Computer Science and Engineering',
      location: 'India',
      startDate: '2020',
      endDate: '2024',
      gpa: '8.7 / 10',
      coursework: ['Data Structures & Algorithms', 'DBMS', 'Operating Systems', 'Computer Networks'],
    },
  ],
  technicalSkills: [
    { id: 'sk-1', category: 'Languages', skills: ['Java', 'TypeScript', 'Python', 'SQL'] },
    { id: 'sk-2', category: 'Frameworks', skills: ['Spring Boot', 'React', 'Hibernate', 'JUnit'] },
    { id: 'sk-3', category: 'Databases & Tools', skills: ['PostgreSQL', 'Redis', 'Docker', 'Git'] },
  ],
  projects: [
    {
      id: 'pr-1',
      name: 'Distributed Task Scheduler',
      role: 'Creator',
      techStack: 'Java, Spring Boot, PostgreSQL, Redis',
      link: 'github.com/aaravsharma/task-scheduler',
      startDate: 'Jan 2024',
      endDate: 'Apr 2024',
      bullets: [
        'Built an idempotent recurring job scheduler with lease-based worker coordination and retry backoff.',
        'Added automated JUnit integration tests verifying duplicate-execution prevention across concurrent workers.',
      ],
    },
  ],
  certifications: [
    {
      id: 'cert-1',
      name: 'AWS Certified Cloud Practitioner',
      issuer: 'Amazon Web Services',
      issueDate: '2024',
      credentialUrl: '',
    },
  ],
  achievements: [
    {
      id: 'ach-1',
      title: 'Top 5% in Weekly Algorithmic Contests',
      description: 'Solved 250+ DSA problems across graphs, dynamic programming, and trees.',
      date: '2024',
    },
  ],
  publications: [],
  additionalInfo: [],
};

export default function ResumeTemplatesPage() {
  const navigate = useNavigate();
  const { toast } = useToast();

  const [templates, setTemplates] = useState<ResumeTemplateView[]>([]);
  const [activeFilter, setActiveFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [previewTpl, setPreviewTpl] = useState<ResumeTemplateView | null>(null);
  const [creatingId, setCreatingId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    void resumeStudioService
      .listTemplates(activeFilter)
      .then(setTemplates)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [activeFilter]);

  const handleUseTemplate = async (tpl: ResumeTemplateView) => {
    if (!tpl.unlocked) {
      toast({
        tone: 'warning',
        title: 'Pro Template',
        description: 'Upgrade to InterviewPilot Pro to unlock specialized premium templates.',
      });
      navigate('/pricing');
      return;
    }

    setCreatingId(tpl.id);
    try {
      const expMode = tpl.id === 'college-fresher' ? 'FRESHER' : tpl.candidateLevel.toLowerCase().includes('experienced') || tpl.candidateLevel.toLowerCase().includes('senior') ? 'EXPERIENCED' : 'FRESHER';
      const targetRole =
        tpl.id === 'java-backend'
          ? 'Java Backend Developer'
          : tpl.id === 'full-stack'
            ? 'Full Stack Developer'
            : 'Software Engineer';

      const created = await resumeStudioService.createResume({
        title: `${tpl.name} Draft`,
        targetRole,
        experienceMode: expMode,
        templateId: tpl.id,
      });
      toast({
        tone: 'success',
        title: 'Template applied',
        description: `Created "${created.title}" with ${tpl.name}.`,
      });
      navigate(`/resume-studio/builder/${created.id}`);
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Could not start from template',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setCreatingId(null);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-1 text-xs text-muted-foreground">
          <Link to="/resume-studio">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Resume Studio
          </Link>
        </Button>
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
          Professional Resume Template Gallery
        </h1>
        <p className="text-xs text-muted-foreground">
          8 genuinely distinct, original layouts designed for ATS parsing accuracy and clean recruiter readability.
        </p>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-2">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveFilter(tab)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all ${
              activeFilter === tab
                ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                : 'border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex min-h-[280px] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {templates.map((tpl) => {
            const hasWarning = tpl.atsCompatibility === 'CREATIVE_ATS_WARNING';
            return (
              <Card key={tpl.id} className="studio-card flex flex-col justify-between overflow-hidden p-4">
                <div>
                  <div className="relative">
                    <ResumeTemplateThumbnail template={tpl} />
                    <div className="absolute right-2 top-2 flex flex-col items-end gap-1">
                      {tpl.isPremium ? (
                        <Badge variant={tpl.unlocked ? 'success' : 'warning'} className="text-[10px]">
                          {tpl.unlocked ? 'PRO UNLOCKED' : 'PRO'}
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="text-[10px]">
                          FREE
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="mt-3.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-sm font-bold text-foreground">{tpl.name}</h2>
                      <span className="shrink-0 text-[11px] font-bold text-primary">
                        ATS {tpl.atsScoreRating}%
                      </span>
                    </div>
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Best for: {tpl.candidateLevel}
                    </p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {tpl.shortDescription}
                    </p>
                  </div>

                  <div
                    className={`mt-3 rounded-xl p-2.5 text-[11px] leading-snug ${
                      hasWarning
                        ? 'border border-amber-200 bg-amber-50/75 text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200'
                        : 'border border-emerald-200/70 bg-emerald-50/50 text-emerald-900 dark:border-emerald-500/20 dark:bg-emerald-500/5 dark:text-emerald-200'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 font-semibold">
                      {hasWarning ? (
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                      ) : (
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                      )}
                      {hasWarning ? 'Creative Layout Notice:' : 'ATS Compatibility:'}
                    </span>{' '}
                    {tpl.atsNotes}
                  </div>
                </div>

                <div className="mt-4 flex gap-2 border-t border-border/70 pt-3">
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1"
                    onClick={() => setPreviewTpl(tpl)}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Preview
                  </Button>
                  <Button
                    size="sm"
                    variant={tpl.unlocked ? 'gradient' : 'secondary'}
                    className="flex-1"
                    disabled={creatingId === tpl.id}
                    onClick={() => void handleUseTemplate(tpl)}
                  >
                    {creatingId === tpl.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : tpl.unlocked ? (
                      <Sparkles className="h-3.5 w-3.5" />
                    ) : (
                      <Lock className="h-3.5 w-3.5" />
                    )}
                    {tpl.unlocked ? 'Use Template' : 'Unlock Pro'}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Full A4 Layout Preview Modal */}
      {previewTpl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  {previewTpl.name} — Sample A4 Preview
                </h3>
                <p className="text-xs text-muted-foreground">
                  {previewTpl.candidateLevel} · ATS Rating {previewTpl.atsScoreRating}%
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="gradient"
                  onClick={() => {
                    const chosen = previewTpl;
                    setPreviewTpl(null);
                    void handleUseTemplate(chosen);
                  }}
                >
                  Use This Template
                </Button>
                <Button size="icon-sm" variant="ghost" onClick={() => setPreviewTpl(null)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto bg-muted/40 p-6">
              <ResumeA4Preview
                data={SAMPLE_PREVIEW_DATA}
                styleConfig={{
                  accentColor: previewTpl.defaultAccent,
                  fontFamily: previewTpl.defaultFont,
                  fontSize: 'STANDARD',
                  spacing: 'BALANCED',
                  showSectionDividers: true,
                  compactHeader: false,
                  pageBreakBeforeSections: [],
                }}
                sectionOrder={
                  previewTpl.id === 'college-fresher'
                    ? ['summary', 'education', 'technicalSkills', 'projects', 'workExperience', 'achievements', 'certifications']
                    : ['summary', 'workExperience', 'technicalSkills', 'projects', 'education', 'certifications', 'achievements']
                }
                templateId={previewTpl.id}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
