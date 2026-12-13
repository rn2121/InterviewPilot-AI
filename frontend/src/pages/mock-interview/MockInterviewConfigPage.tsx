import { useEffect, useState } from 'react';
import { ArrowRight, Bot, Clock, Lock, Plus, Sparkles, UserCheck } from 'lucide-react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { PurchaseModal, type CheckoutItem } from '@/components/common/PurchaseModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  DSA_INTERVIEW_LANGUAGES,
  INTERVIEWER_PERSONAS,
  normalizeDSALanguage,
} from '@/data/dsaInterviewScripts';
import {
  EXPERIENCE_BANDS,
  INTERVIEW_LANGUAGES,
  INTERVIEW_ROLES,
  INTERVIEW_TYPES,
} from '@/data/mockInterviewData';
import { useContentAccess } from '@/hooks/useContentAccess';
import { useAuthStore } from '@/store/authStore';
import type {
  Difficulty,
  ExperienceBand,
  InterviewAvatarGender,
  InterviewConfig,
  InterviewRole,
  InterviewType,
  ProgrammingLanguage,
} from '@/types';
import { cn } from '@/utils/cn';
import { storage } from '@/utils/storage';

export default function MockInterviewConfigPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const user = useAuthStore((s) => s.user);
  const { canAccessContent, interviewCredits, isProSubscriber } = useContentAccess();

  const isDedicatedDSARoute = location.pathname.includes('/mock-interview/dsa');

  const initialRole =
    (INTERVIEW_ROLES.find((r) => r.role === searchParams.get('role'))?.role as InterviewRole) ??
    'Software Engineer';
  const initialType: InterviewType = isDedicatedDSARoute
    ? 'DSA'
    : ((INTERVIEW_TYPES.find((t) => t.type === searchParams.get('type'))
        ?.type as InterviewType) ?? 'Full Technical');

  const [role, setRole] = useState<InterviewRole>(initialRole);
  const [experience, setExperience] = useState<ExperienceBand>(
    user?.experienceBand ?? '2–4 years'
  );
  const [type, setType] = useState<InterviewType>(initialType);
  const [difficulty, setDifficulty] = useState<Difficulty>('Medium');
  const [durationMinutes, setDurationMinutes] = useState<30 | 45 | 60>(45);
  const [language, setLanguage] = useState<ProgrammingLanguage>(
    initialType === 'DSA'
      ? normalizeDSALanguage(user?.preferredLanguage ?? 'Java')
      : (user?.preferredLanguage ?? 'Java')
  );
  const [avatarGender, setAvatarGender] = useState<InterviewAvatarGender>('female');
  const [selectedTopics, setSelectedTopics] = useState<string[]>(
    INTERVIEW_ROLES.find((r) => r.role === initialRole)?.recommendedTopics.slice(0, 3) ?? [
      'DSA',
      'System Design',
    ]
  );
  const [customTopic, setCustomTopic] = useState('');
  const [checkoutItem, setCheckoutItem] = useState<CheckoutItem | null>(null);

  const activeRoleMeta = INTERVIEW_ROLES.find((r) => r.role === role) ?? INTERVIEW_ROLES[0];
  const hasCredits = canAccessContent({
    contentId: 'ai-mock-interview-session',
    contentType: 'mock_interview_session',
    isFree: false,
    priceInr: 499,
  });
  const isDSA = type === 'DSA';
  const availableLanguages = isDSA ? DSA_INTERVIEW_LANGUAGES : INTERVIEW_LANGUAGES;

  useEffect(() => {
    if (isDedicatedDSARoute) {
      setType('DSA');
      setLanguage((curr) => normalizeDSALanguage(curr));
    } else {
      const paramType = searchParams.get('type');
      const matched = INTERVIEW_TYPES.find((t) => t.type === paramType)?.type as
        | InterviewType
        | undefined;
      if (matched) {
        setType(matched);
        if (matched === 'DSA') {
          setLanguage((curr) => normalizeDSALanguage(curr));
        }
      }
    }
  }, [isDedicatedDSARoute, searchParams]);

  const handleRoleSelect = (nextRole: InterviewRole) => {
    setRole(nextRole);
    const meta = INTERVIEW_ROLES.find((r) => r.role === nextRole);
    if (meta) setSelectedTopics(meta.recommendedTopics.slice(0, 3));
  };

  const handleTypeSelect = (nextType: InterviewType) => {
    setType(nextType);
    if (nextType === 'DSA') {
      setLanguage((curr) => normalizeDSALanguage(curr));
    }
  };

  const toggleTopic = (topic: string) => {
    setSelectedTopics((prev) =>
      prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]
    );
  };

  const addCustomTopic = () => {
    const clean = customTopic.trim();
    if (!clean) return;
    if (!selectedTopics.includes(clean)) {
      setSelectedTopics((prev) => [...prev, clean]);
    }
    setCustomTopic('');
  };

  const handleLaunch = () => {
    if (!hasCredits) {
      setCheckoutItem({
        itemId: 'interview-pack-5',
        itemTitle: 'AI Mock Interview 5-Pack',
        itemType: 'Interview Pack',
        amountInr: 499,
        description: 'Unlock 5 AI Mock Interview sessions immediately.',
      });
      return;
    }

    const effectiveLang = isDSA ? normalizeDSALanguage(language) : language;
    const config: InterviewConfig = {
      role,
      experience,
      type,
      difficulty,
      durationMinutes,
      language: effectiveLang,
      topics: selectedTopics.length > 0 ? selectedTopics : ['Core Engineering'],
      avatarGender,
    };

    storage.set('active_interview_config', config);
    navigate(isDSA ? '/mock-interview/dsa/live' : '/mock-interview/live');
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title={isDSA ? 'Configure DSA Live Interview' : 'Configure AI Mock Interview'}
        description={
          isDSA
            ? 'Configure your role bar, difficulty, duration, programming language, and virtual interviewer before entering the 3-panel live DSA coding room.'
            : 'Customize your role bar, experience level, interview round format, and technical focus before entering the live simulation room.'
        }
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'AI Mock Interview', href: '/mock-interview' },
          { label: isDSA ? 'DSA Configure' : 'Configure' },
        ]}
        badge={
          <Badge variant="outline">
            {isProSubscriber ? 'Unlimited (Pro)' : `${interviewCredits} credits available`}
          </Badge>
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Main Form Panel */}
        <div className="space-y-5 lg:col-span-8">
          {/* Role & Experience */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">1. Role & Experience Calibration</CardTitle>
              <CardDescription>
                Probes, follow-ups, and rubric expectations adapt to your selected seniority.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label>Interview Role</Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {INTERVIEW_ROLES.map((item) => (
                    <button
                      key={item.role}
                      type="button"
                      onClick={() => handleRoleSelect(item.role)}
                      className={cn(
                        'rounded-xl border p-3 text-left transition-all',
                        role === item.role
                          ? 'border-primary bg-primary/15 text-foreground'
                          : 'border-border bg-muted/45 text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <p className="text-sm font-semibold text-foreground">{item.role}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{item.tagline}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label>Experience Level</Label>
                <div className="flex flex-wrap gap-2">
                  {EXPERIENCE_BANDS.map((band) => (
                    <Button
                      key={band}
                      type="button"
                      size="sm"
                      variant={experience === band ? 'default' : 'outline'}
                      onClick={() => setExperience(band)}
                    >
                      {band}
                    </Button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Format, Difficulty, Duration, Language */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">2. Interview Format & Workspace Setup</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label>Interview Type</Label>
                <div className="grid gap-2 sm:grid-cols-3">
                  {INTERVIEW_TYPES.map((t) => (
                    <button
                      key={t.type}
                      type="button"
                      onClick={() => handleTypeSelect(t.type)}
                      className={cn(
                        'rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all',
                        type === t.type
                          ? 'border-primary bg-primary/15 text-foreground'
                          : 'border-border bg-muted/45 text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span>{t.type}</span>
                        {t.type === 'DSA' && (
                          <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[9px] text-accent">
                            Video + IDE
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Difficulty Bar</Label>
                  <div className="flex gap-2">
                    {(['Easy', 'Medium', 'Hard'] as const).map((lvl) => (
                      <Button
                        key={lvl}
                        type="button"
                        size="sm"
                        variant={difficulty === lvl ? 'default' : 'outline'}
                        onClick={() => setDifficulty(lvl)}
                        className="flex-1"
                      >
                        {lvl}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Duration</Label>
                  <div className="flex gap-2">
                    {([30, 45, 60] as const).map((mins) => (
                      <Button
                        key={mins}
                        type="button"
                        size="sm"
                        variant={durationMinutes === mins ? 'default' : 'outline'}
                        onClick={() => setDurationMinutes(mins)}
                        className="flex-1"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {mins}m
                      </Button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <Label>
                  Programming Language {isDSA && '(Monaco Live Editor)'}
                </Label>
                <div className="flex flex-wrap gap-2">
                  {availableLanguages.map((lang) => (
                    <Button
                      key={lang}
                      type="button"
                      size="sm"
                      variant={language === lang ? 'subtle' : 'outline'}
                      onClick={() => setLanguage(lang)}
                    >
                      {lang}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5 text-accent" />
                  AI Interviewer Persona (Switchable in Lobby too)
                </Label>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {(['female', 'male'] as const).map((g) => {
                    const p = INTERVIEWER_PERSONAS[g];
                    const portraitPath =
                      g === 'female'
                        ? '/avatars/interviewer-ananya.jpg'
                        : '/avatars/interviewer-arjun.jpg';
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setAvatarGender(g)}
                        className={cn(
                          'flex items-center gap-3 rounded-xl border p-3 text-left transition-all',
                          avatarGender === g
                            ? 'border-accent bg-accent/10 text-foreground'
                            : 'border-border bg-muted/45 text-muted-foreground hover:text-foreground'
                        )}
                      >
                        <img
                          src={portraitPath}
                          alt={p.name}
                          className="h-12 w-12 shrink-0 rounded-xl border border-border object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <p className="truncate text-xs font-bold text-foreground">{p.name}</p>
                            <Badge variant="outline" className="text-[10px] capitalize">
                              {g}
                            </Badge>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                            {p.title}
                          </p>
                          <p className="mt-0.5 truncate text-[10px] text-muted-foreground/80">
                            {p.companyStyle}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <Label>Focus Topics</Label>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from(
                    new Set([...activeRoleMeta.recommendedTopics, ...selectedTopics])
                  ).map((topic) => {
                    const active = selectedTopics.includes(topic);
                    return (
                      <button
                        key={topic}
                        type="button"
                        onClick={() => toggleTopic(topic)}
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                          active
                            ? 'border-accent bg-accent/15 text-accent'
                            : 'border-border bg-muted/45 text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {topic}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2 pt-1">
                  <Input
                    value={customTopic}
                    onChange={(e) => setCustomTopic(e.target.value)}
                    placeholder="Add custom focus topic (e.g. Kafka, GraphQL)..."
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addCustomTopic())}
                  />
                  <Button type="button" variant="outline" onClick={addCustomTopic}>
                    <Plus className="h-4 w-4" />
                    Add
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Sticky Session Summary Card */}
        <div className="lg:col-span-4">
          <Card className="sticky top-20 border-primary/35">
            <CardHeader>
              <Badge variant="accent" className="w-fit">
                <Sparkles className="h-3 w-3" />
                Session Blueprint
              </Badge>
              <CardTitle className="pt-2 text-lg">{role}</CardTitle>
              <CardDescription>
                {type} · {experience} · {difficulty}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2 rounded-xl border border-border bg-muted/50 p-3.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Duration</span>
                  <span className="font-semibold text-foreground">{durationMinutes} minutes</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Workspace Language</span>
                  <span className="font-semibold text-foreground">{language}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Selected Topics</span>
                  <span className="font-semibold text-foreground">{selectedTopics.length}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">AI Interviewer</span>
                  <span className="font-semibold text-foreground">
                    {INTERVIEWER_PERSONAS[avatarGender].name}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Room Experience</span>
                  <span className="font-semibold text-accent">
                    {isDSA ? 'Video Room + DSA IDE' : 'Video Room + Code Pad'}
                  </span>
                </div>
              </div>

              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Clicking <strong>Join Interview</strong> opens the Pre-Interview Lobby first so you
                can test your camera, microphone, and interviewer setup before the timer begins.
              </p>

              <Button variant="gradient" size="lg" className="w-full" onClick={handleLaunch}>
                {hasCredits ? (
                  <>
                    <Bot className="h-4 w-4" />
                    Join Interview
                    <ArrowRight className="h-4 w-4" />
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4" />
                    Unlock Interview Credits
                  </>
                )}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      <PurchaseModal
        item={checkoutItem}
        open={Boolean(checkoutItem)}
        onOpenChange={(open) => !open && setCheckoutItem(null)}
      />
    </div>
  );
}
