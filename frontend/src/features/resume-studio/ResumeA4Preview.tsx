import type { ResumeStructuredData, ResumeStyleConfig } from '@/services/resumeStudioService';
import { cn } from '@/utils/cn';

interface ResumeA4PreviewProps {
  data: ResumeStructuredData;
  styleConfig: ResumeStyleConfig;
  sectionOrder: string[];
  templateId: string;
  scale?: number;
  className?: string;
}

const SECTION_TITLES: Record<string, string> = {
  summary: 'Professional Summary',
  workExperience: 'Work Experience',
  education: 'Education',
  technicalSkills: 'Technical Skills',
  projects: 'Projects',
  certifications: 'Certifications',
  achievements: 'Achievements',
  publications: 'Publications',
  additionalInfo: 'Additional Information',
};

function hasContent(data: ResumeStructuredData, key: string): boolean {
  switch (key) {
    case 'summary':
      return Boolean(data.professionalSummary?.trim());
    case 'workExperience':
      return (data.workExperience?.length ?? 0) > 0;
    case 'education':
      return (data.education?.length ?? 0) > 0;
    case 'technicalSkills':
      return (data.technicalSkills?.length ?? 0) > 0;
    case 'projects':
      return (data.projects?.length ?? 0) > 0;
    case 'certifications':
      return (data.certifications?.length ?? 0) > 0;
    case 'achievements':
      return (data.achievements?.length ?? 0) > 0;
    case 'publications':
      return (data.publications?.length ?? 0) > 0;
    case 'additionalInfo':
      return (data.additionalInfo?.length ?? 0) > 0;
    default:
      return false;
  }
}

/**
 * Live A4 Printable Resume Renderer supporting all 8 genuinely distinct layouts.
 * Always renders as a clean, accurate white A4 document (794 x 1123px aspect)
 * regardless of whether the surrounding app chrome is in Light or Dark mode.
 */
export function ResumeA4Preview({
  data,
  styleConfig,
  sectionOrder,
  templateId,
  scale = 1,
  className,
}: ResumeA4PreviewProps) {
  const accent = styleConfig.accentColor || '#6D28D9';
  const isSerif =
    styleConfig.fontFamily === 'Georgia' ||
    styleConfig.fontFamily === 'Times' ||
    templateId === 'classic-ats' ||
    templateId === 'minimal-executive';

  const textSizeClass =
    styleConfig.fontSize === 'COMPACT'
      ? 'text-[10.5px] leading-[1.42]'
      : styleConfig.fontSize === 'COMFORTABLE'
        ? 'text-[12px] leading-[1.56]'
        : 'text-[11.2px] leading-[1.48]';

  const sectionGapClass =
    styleConfig.spacing === 'TIGHT'
      ? 'space-y-2.5'
      : styleConfig.spacing === 'RELAXED'
        ? 'space-y-5'
        : 'space-y-3.5';

  const pi = data.personalInfo;
  const contacts = [
    pi.email,
    pi.phone,
    pi.location,
    pi.linkedin,
    pi.github,
    pi.portfolio,
  ].filter((v) => v && v.trim().length > 0);

  const activeSections = sectionOrder.filter((k) => hasContent(data, k));
  const isTwoColExecutive = templateId === 'minimal-executive';
  const isCenteredHeader = templateId === 'classic-ats' || templateId === 'college-fresher';
  const isAccentBand = templateId === 'modern-professional' || templateId === 'full-stack';
  const isBackendGrid = templateId === 'java-backend';
  const isSweSkillsFirst = templateId === 'software-engineer';
  const isTimelinePro = templateId === 'experienced-pro';

  const sidebarSectionKeys = new Set(['technicalSkills', 'education', 'certifications', 'additionalInfo']);

  const renderSectionHeading = (key: string) => {
    const label = SECTION_TITLES[key] ?? key;
    if (isBackendGrid) {
      return (
        <div className="mb-1.5 flex items-center gap-2">
          <span className="h-3.5 w-1 rounded-full" style={{ backgroundColor: accent }} />
          <h3
            className="text-[11px] font-bold uppercase tracking-[0.12em]"
            style={{ color: accent }}
          >
            {label}
          </h3>
          {styleConfig.showSectionDividers && <span className="h-px flex-1 bg-slate-200" />}
        </div>
      );
    }
    if (isSweSkillsFirst) {
      return (
        <div
          className="mb-1.5 rounded px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.11em]"
          style={{ backgroundColor: `${accent}14`, color: accent }}
        >
          {label}
        </div>
      );
    }
    return (
      <div
        className={cn(
          'mb-1.5 pb-0.5',
          styleConfig.showSectionDividers && 'border-b border-slate-200'
        )}
      >
        <h3
          className="text-[11px] font-bold uppercase tracking-[0.11em]"
          style={{ color: accent }}
        >
          {label}
        </h3>
      </div>
    );
  };

  const renderSectionBody = (key: string) => {
    switch (key) {
      case 'summary':
        return <p className="text-slate-700 whitespace-pre-line">{data.professionalSummary}</p>;

      case 'workExperience':
        return (
          <div className="space-y-2.5">
            {data.workExperience.map((w) => (
              <div
                key={w.id}
                className={cn(
                  isTimelinePro && 'border-l-2 pl-3'
                )}
                style={isTimelinePro ? { borderColor: `${accent}55` } : undefined}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <div className="font-bold text-slate-900">
                    {w.role || 'Role'}
                    {w.company ? <span className="font-semibold text-slate-700"> · {w.company}</span> : null}
                  </div>
                  <div className="text-[10px] font-medium text-slate-500">
                    {[w.startDate, w.current ? 'Present' : w.endDate].filter(Boolean).join(' – ')}
                    {w.location ? ` · ${w.location}` : ''}
                  </div>
                </div>
                {w.bullets?.length > 0 && (
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-700">
                    {w.bullets.filter(Boolean).map((b, idx) => (
                      <li key={idx}>{b}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        );

      case 'education':
        return (
          <div className="space-y-2">
            {data.education.map((e) => (
              <div key={e.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <div className="font-bold text-slate-900">{e.institution || 'Institution'}</div>
                  <div className="text-[10px] font-medium text-slate-500">
                    {[e.startDate, e.endDate].filter(Boolean).join(' – ')}
                  </div>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-slate-700">
                  <span>
                    {[e.degree, e.fieldOfStudy].filter(Boolean).join(' in ')}
                    {e.location ? ` · ${e.location}` : ''}
                  </span>
                  {e.gpa ? <span className="font-semibold text-slate-800">GPA: {e.gpa}</span> : null}
                </div>
                {e.coursework?.length > 0 && (
                  <p className="mt-0.5 text-[10px] text-slate-600">
                    <span className="font-semibold text-slate-700">Coursework:</span>{' '}
                    {e.coursework.join(', ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        );

      case 'technicalSkills':
        if (templateId === 'full-stack') {
          return (
            <div className="space-y-1.5">
              {data.technicalSkills.map((g) => (
                <div key={g.id} className="flex flex-wrap items-center gap-1">
                  {g.category && (
                    <span className="mr-1 text-[10px] font-bold text-slate-800">{g.category}:</span>
                  )}
                  {g.skills.map((s, idx) => (
                    <span
                      key={idx}
                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9.5px] font-medium text-slate-700"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          );
        }
        return (
          <div className="space-y-1">
            {data.technicalSkills.map((g) => (
              <div key={g.id} className="text-slate-700">
                {g.category ? <span className="font-bold text-slate-900">{g.category}: </span> : null}
                <span>{g.skills.join(', ')}</span>
              </div>
            ))}
          </div>
        );

      case 'projects':
        return (
          <div className="space-y-2.5">
            {data.projects.map((p) => (
              <div key={p.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <div className="font-bold text-slate-900">
                    {p.name || 'Project'}
                    {p.techStack ? (
                      <span className="ml-1.5 text-[10px] font-medium" style={{ color: accent }}>
                        [{p.techStack}]
                      </span>
                    ) : null}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {[p.startDate, p.endDate].filter(Boolean).join(' – ')}
                    {p.link ? ` · ${p.link}` : ''}
                  </div>
                </div>
                {p.bullets?.length > 0 && (
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-700">
                    {p.bullets.filter(Boolean).map((b, idx) => (
                      <li key={idx}>{b}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        );

      case 'certifications':
        return (
          <ul className="list-disc space-y-0.5 pl-4 text-slate-700">
            {data.certifications.map((c) => (
              <li key={c.id}>
                <span className="font-semibold text-slate-900">{c.name}</span>
                {c.issuer ? ` — ${c.issuer}` : ''}
                {c.issueDate ? ` (${c.issueDate})` : ''}
              </li>
            ))}
          </ul>
        );

      case 'achievements':
        return (
          <ul className="list-disc space-y-0.5 pl-4 text-slate-700">
            {data.achievements.map((a) => (
              <li key={a.id}>
                {a.title ? <span className="font-semibold text-slate-900">{a.title}</span> : null}
                {a.description && a.description !== a.title ? `: ${a.description}` : ''}
                {a.date ? ` (${a.date})` : ''}
              </li>
            ))}
          </ul>
        );

      case 'publications':
        return (
          <ul className="list-disc space-y-0.5 pl-4 text-slate-700">
            {data.publications.map((pub) => (
              <li key={pub.id}>
                <span className="font-semibold text-slate-900">{pub.title}</span>
                {pub.venue ? ` — ${pub.venue}` : ''}
                {pub.date ? ` (${pub.date})` : ''}
              </li>
            ))}
          </ul>
        );

      case 'additionalInfo':
        return (
          <div className="space-y-1 text-slate-700">
            {data.additionalInfo.map((item) => (
              <div key={item.id}>
                {item.label ? <span className="font-bold text-slate-900">{item.label}: </span> : null}
                <span>{item.value}</span>
              </div>
            ))}
          </div>
        );

      default:
        return null;
    }
  };

  const renderSection = (key: string) => {
    const hasManualPageBreak = styleConfig.pageBreakBeforeSections?.includes(key);
    return (
      <section key={key}>
        {hasManualPageBreak && (
          <div className="my-3 flex items-center gap-2 text-[9px] font-semibold uppercase tracking-widest text-slate-400">
            <span className="h-px flex-1 border-t border-dashed border-slate-300" />
            Page Break
            <span className="h-px flex-1 border-t border-dashed border-slate-300" />
          </div>
        )}
        {renderSectionHeading(key)}
        {renderSectionBody(key)}
      </section>
    );
  };

  return (
    <div
      className={cn('mx-auto origin-top transition-transform duration-200', className)}
      style={scale !== 1 ? { transform: `scale(${scale})`, width: `${100 / scale}%` } : undefined}
    >
      <div
        className={cn(
          'mx-auto w-full max-w-[794px] min-h-[1040px] rounded-md border border-slate-200 bg-white text-slate-900 shadow-lg overflow-hidden',
          textSizeClass
        )}
        style={{
          fontFamily: isSerif
            ? 'Georgia, "Times New Roman", serif'
            : '"Plus Jakarta Sans", Inter, system-ui, sans-serif',
        }}
      >
        {/* Top Accent Strip for Modern / Full-Stack layouts */}
        {isAccentBand && <div className="h-2.5 w-full" style={{ backgroundColor: accent }} />}

        {/* Header Area */}
        <header
          className={cn(
            'px-9',
            styleConfig.compactHeader ? 'pt-5 pb-3.5' : 'pt-7 pb-4',
            isCenteredHeader && 'text-center',
            isAccentBand && 'bg-slate-50/75 border-b border-slate-200',
            !isAccentBand && 'border-b-2'
          )}
          style={!isAccentBand ? { borderBottomColor: accent } : undefined}
        >
          <h1
            className={cn(
              'font-extrabold tracking-tight',
              styleConfig.compactHeader ? 'text-[20px]' : 'text-[24px]'
            )}
            style={{ color: isAccentBand || isSweSkillsFirst || isBackendGrid ? accent : '#0F172A' }}
          >
            {pi.fullName?.trim() || 'Your Full Name'}
          </h1>
          {pi.headline?.trim() && (
            <p className="mt-0.5 text-[12px] font-medium text-slate-600">{pi.headline}</p>
          )}
          {contacts.length > 0 ? (
            <div
              className={cn(
                'mt-2 flex flex-wrap gap-x-2.5 gap-y-1 text-[10px] text-slate-600',
                isCenteredHeader && 'justify-center'
              )}
            >
              {contacts.map((c, idx) => (
                <span key={idx} className="inline-flex items-center gap-2">
                  {idx > 0 && <span className="text-slate-300">|</span>}
                  <span>{c}</span>
                </span>
              ))}
            </div>
          ) : (
            <p className="mt-1.5 text-[10px] italic text-slate-400">
              email@example.com | +91 00000 00000 | City, Country | linkedin.com/in/profile
            </p>
          )}
        </header>

        {/* Body Content */}
        {isTwoColExecutive ? (
          <div className="grid grid-cols-12 gap-6 px-9 py-6">
            <aside className="col-span-4 space-y-4 border-r border-slate-200 pr-5">
              {activeSections.filter((k) => sidebarSectionKeys.has(k)).map(renderSection)}
            </aside>
            <main className={cn('col-span-8', sectionGapClass)}>
              {activeSections.filter((k) => !sidebarSectionKeys.has(k)).map(renderSection)}
            </main>
          </div>
        ) : (
          <main className={cn('px-9 py-5', sectionGapClass)}>
            {activeSections.length > 0 ? (
              activeSections.map(renderSection)
            ) : (
              <div className="py-16 text-center text-slate-400">
                <p className="text-sm font-medium text-slate-500">Your live A4 resume preview</p>
                <p className="mt-1 text-xs">
                  Add your personal info, summary, skills, projects, or experience on the left to see updates immediately.
                </p>
              </div>
            )}
          </main>
        )}
      </div>
    </div>
  );
}
