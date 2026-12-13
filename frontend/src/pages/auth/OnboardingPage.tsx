import { useState } from 'react';
import { ArrowRight, Briefcase, Code2, GraduationCap } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandLogo';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EXPERIENCE_BANDS, INTERVIEW_LANGUAGES } from '@/data/mockInterviewData';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/toastStore';
import type { ExperienceBand, ExperienceProfile, ProgrammingLanguage } from '@/types';
import { sanitizeReturnPath } from '@/utils/authRedirect';
import { cn } from '@/utils/cn';

const PROFILE_OPTIONS: Array<{
  type: ExperienceProfile;
  label: string;
  description: string;
  defaultBand: ExperienceBand;
  defaultDesignation: string;
  icon: typeof GraduationCap;
}> = [
  {
    type: 'College Student',
    label: 'College Student',
    description:
      'Roadmap-first campus placement & semester preparation across Programming, DSA, Aptitude, Core CS, LLD, HLD, and Technical Mocks.',
    defaultBand: 'Fresher',
    defaultDesignation: 'B.Tech CSE · 3rd Year',
    icon: GraduationCap,
  },
  {
    type: 'Working Professional',
    label: 'Working Professional',
    description:
      'Experience-calibrated growth roadmap (1–2, 2–4, 6+ years) for System Design, Advanced DSA, Technical & Managerial Interview Rounds.',
    defaultBand: '2–4 years',
    defaultDesignation: 'Software Engineer II',
    icon: Briefcase,
  },
];

export default function OnboardingPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const completeOnboarding = useAuthStore((s) => s.completeOnboarding);
  const { toast } = useToast();
  const requestedFrom = sanitizeReturnPath(
    (location.state as { from?: string } | null)?.from
  );

  const [profileType, setProfileType] = useState<ExperienceProfile>(
    user?.profileType ?? 'Working Professional'
  );
  const [experienceBand, setExperienceBand] = useState<ExperienceBand>(
    user?.experienceBand ?? '2–4 years'
  );
  const [designation, setDesignation] = useState(user?.designation ?? 'Software Engineer II');
  const [collegeOrCompany, setCollegeOrCompany] = useState(
    user?.collegeOrCompany ?? 'Tech Engineering Institute'
  );
  const [targetRole, setTargetRole] = useState(user?.targetRole ?? 'Backend Developer');
  const [preferredLanguage, setPreferredLanguage] = useState<ProgrammingLanguage>(
    user?.preferredLanguage ?? 'Java'
  );

  const handleSelectProfile = (option: (typeof PROFILE_OPTIONS)[number]) => {
    setProfileType(option.type);
    setExperienceBand(option.defaultBand);
    setDesignation(option.defaultDesignation);
  };

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await completeOnboarding({
        profileType,
        experienceBand,
        designation: designation.trim() || profileType,
        preferredLanguage,
        targetRole: targetRole.trim() || 'Software Engineer',
        collegeOrCompany: collegeOrCompany.trim() || 'Independent',
      });
      toast({
        tone: 'success',
        title: 'Workspace personalized',
        description: `Dashboard calibrated for ${profileType} (${preferredLanguage}).`,
      });
      navigate(requestedFrom ?? '/dashboard', { replace: true });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Could not save onboarding',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  return (
    <div className="min-h-screen bg-background px-5 py-10 text-foreground">
      <div className="mx-auto max-w-3xl space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <BrandLogo showTagline />
          <div className="flex items-center gap-2.5">
            <span className="hidden rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground sm:inline-flex">
              Profile Personalization
            </span>
            <ThemeToggle showLabel />
          </div>
        </div>

        <form onSubmit={handleFinish} className="space-y-7">
          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Tailor InterviewPilot AI to your career stage
            </h1>
            <p className="text-sm text-muted-foreground">
              Your selection customizes your Dashboard roadmap, topic recommendations, and default
              AI Mock Interview difficulty.
            </p>
          </div>

          {/* Career Stage Cards */}
          <div className="grid gap-3.5 sm:grid-cols-2">
            {PROFILE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = profileType === opt.type;
              return (
                <button
                  key={opt.type}
                  type="button"
                  onClick={() => handleSelectProfile(opt)}
                  className={cn(
                    'flex items-start gap-3.5 rounded-xl border p-4 text-left transition-all',
                    active
                      ? 'border-primary bg-primary/12 shadow-glow'
                      : 'border-border bg-card hover:border-primary/40'
                  )}
                >
                  <div
                    className={cn(
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
                      active ? 'bg-primary text-white' : 'bg-muted text-muted-foreground'
                    )}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">{opt.label}</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {opt.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Details Card */}
          <div className="rounded-2xl border border-border bg-card p-6 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="onb-designation">Current Designation / Academic Track</Label>
                <Input
                  id="onb-designation"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="e.g., B.Tech CSE 3rd Year or SDE-2"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="onb-org">
                  {profileType === 'College Student' ? 'College / University' : 'Current Company / College'}
                </Label>
                <Input
                  id="onb-org"
                  value={collegeOrCompany}
                  onChange={(e) => setCollegeOrCompany(e.target.value)}
                  placeholder="e.g., NIT Trichy or Acme Cloud"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="onb-target">Target Role</Label>
                <Input
                  id="onb-target"
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  placeholder="e.g., Java Backend Engineer"
                />
              </div>
              <div className="space-y-1.5">
                <Label>
                  {profileType === 'College Student' ? 'Academic Year' : 'Experience Level'}
                </Label>
                {profileType === 'College Student' ? (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {['1st Year', '2nd Year', '3rd Year', 'Final Year'].map((yr) => (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => {
                          setExperienceBand('Fresher');
                          setDesignation(`B.Tech CSE · ${yr}`);
                        }}
                        className={cn(
                          'rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                          designation.includes(yr)
                            ? 'border-primary bg-primary/15 text-foreground'
                            : 'border-border bg-muted/50 text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {yr}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {EXPERIENCE_BANDS.filter((b) => b !== 'Fresher').map((band) => (
                      <button
                        key={band}
                        type="button"
                        onClick={() => setExperienceBand(band)}
                        className={cn(
                          'rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                          experienceBand === band
                            ? 'border-primary bg-primary/15 text-foreground'
                            : 'border-border bg-muted/50 text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {band === '0–2 years' ? '1–2 years' : band}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2 border-t border-border pt-4">
              <Label className="flex items-center gap-1.5">
                <Code2 className="h-3.5 w-3.5 text-[#22D3EE]" />
                Preferred Programming Language
              </Label>
              <div className="flex flex-wrap gap-2">
                {INTERVIEW_LANGUAGES.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setPreferredLanguage(lang)}
                    className={cn(
                      'rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors',
                      preferredLanguage === lang
                        ? 'border-accent bg-accent/12 text-accent'
                        : 'border-border bg-muted/50 text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3">
            <Button type="submit" variant="gradient" size="lg">
              Launch My Workspace
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
