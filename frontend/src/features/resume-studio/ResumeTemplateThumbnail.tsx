import type { ResumeTemplateView } from '@/services/resumeStudioService';
import { cn } from '@/utils/cn';

/**
 * Miniature structural schematic preview showing the genuine layout differences
 * across all 8 Resume Studio templates (classic centered, accent band, SWE skill bars,
 * backend architecture rail, fresher education/projects first, full-stack pill tags,
 * experienced timeline, and minimal executive two-column).
 */
export function ResumeTemplateThumbnail({
  template,
  className,
}: {
  template: ResumeTemplateView;
  className?: string;
}) {
  const accent = template.defaultAccent || '#6D28D9';
  const id = template.id;

  return (
    <div
      className={cn(
        'relative aspect-[210/270] w-full overflow-hidden rounded-xl border border-slate-200 bg-white p-3.5 text-[7px] text-slate-700 shadow-sm select-none',
        className
      )}
    >
      {/* Top band for modern & full-stack */}
      {(id === 'modern-professional' || id === 'full-stack') && (
        <div
          className="absolute inset-x-0 top-0 h-2"
          style={{ backgroundColor: accent }}
        />
      )}

      {/* Header */}
      <div
        className={cn(
          'pb-2 border-b',
          (id === 'classic-ats' || id === 'college-fresher') && 'text-center',
          (id === 'modern-professional' || id === 'full-stack') && 'pt-1.5'
        )}
        style={{ borderColor: `${accent}66` }}
      >
        <div
          className={cn(
            'h-2.5 w-24 rounded-sm',
            (id === 'classic-ats' || id === 'college-fresher') && 'mx-auto'
          )}
          style={{ backgroundColor: id === 'classic-ats' ? '#0F172A' : accent }}
        />
        <div
          className={cn(
            'mt-1.5 h-1.5 w-32 rounded-sm bg-slate-200',
            (id === 'classic-ats' || id === 'college-fresher') && 'mx-auto'
          )}
        />
      </div>

      {/* Distinct Body Layouts */}
      {id === 'minimal-executive' ? (
        <div className="mt-2.5 grid grid-cols-12 gap-2.5 h-[78%]">
          <div className="col-span-4 space-y-2.5 border-r border-slate-200 pr-2">
            <div>
              <div className="h-1.5 w-10 rounded-sm" style={{ backgroundColor: accent }} />
              <div className="mt-1 space-y-1">
                <div className="h-1 w-full rounded bg-slate-200" />
                <div className="h-1 w-4/5 rounded bg-slate-200" />
                <div className="h-1 w-3/4 rounded bg-slate-200" />
              </div>
            </div>
            <div>
              <div className="h-1.5 w-11 rounded-sm" style={{ backgroundColor: accent }} />
              <div className="mt-1 space-y-1">
                <div className="h-1 w-full rounded bg-slate-200" />
                <div className="h-1 w-2/3 rounded bg-slate-200" />
              </div>
            </div>
          </div>
          <div className="col-span-8 space-y-2.5">
            {[0, 1, 2].map((i) => (
              <div key={i}>
                <div className="h-1.5 w-16 rounded-sm" style={{ backgroundColor: accent }} />
                <div className="mt-1 space-y-1">
                  <div className="h-1 w-full rounded bg-slate-200" />
                  <div className="h-1 w-11/12 rounded bg-slate-200" />
                  <div className="h-1 w-4/5 rounded bg-slate-200" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : id === 'full-stack' ? (
        <div className="mt-2.5 space-y-2.5">
          <div>
            <div className="h-1.5 w-16 rounded-sm" style={{ backgroundColor: accent }} />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {['React', 'TS', 'Java', 'SQL', 'Docker'].map((t) => (
                <span
                  key={t}
                  className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-[6px] font-semibold text-slate-600"
                >
                  {t}
                </span>
              ))}
            </div>
          </div>
          {[0, 1].map((i) => (
            <div key={i} className="space-y-1">
              <div className="h-1.5 w-20 rounded-sm" style={{ backgroundColor: accent }} />
              <div className="h-1 w-full rounded bg-slate-200" />
              <div className="h-1 w-11/12 rounded bg-slate-200" />
              <div className="h-1 w-5/6 rounded bg-slate-200" />
            </div>
          ))}
        </div>
      ) : id === 'experienced-pro' ? (
        <div className="mt-2.5 space-y-2.5">
          <div className="space-y-1">
            <div className="h-1.5 w-16 rounded-sm" style={{ backgroundColor: accent }} />
            <div className="h-1 w-full rounded bg-slate-200" />
            <div className="h-1 w-4/5 rounded bg-slate-200" />
          </div>
          <div className="space-y-2 border-l-2 pl-2" style={{ borderColor: `${accent}88` }}>
            {[0, 1].map((i) => (
              <div key={i} className="space-y-1">
                <div className="flex justify-between">
                  <div className="h-1.5 w-20 rounded bg-slate-800/80" />
                  <div className="h-1 w-10 rounded bg-slate-300" />
                </div>
                <div className="h-1 w-full rounded bg-slate-200" />
                <div className="h-1 w-10/12 rounded bg-slate-200" />
              </div>
            ))}
          </div>
        </div>
      ) : id === 'software-engineer' ? (
        <div className="mt-2.5 space-y-2.5">
          {['SKILLS', 'EXPERIENCE', 'PROJECTS'].map((sec) => (
            <div key={sec} className="space-y-1">
              <div
                className="rounded px-1.5 py-0.5 text-[6px] font-bold tracking-wider"
                style={{ backgroundColor: `${accent}18`, color: accent }}
              >
                {sec}
              </div>
              <div className="h-1 w-full rounded bg-slate-200" />
              <div className="h-1 w-11/12 rounded bg-slate-200" />
              <div className="h-1 w-4/5 rounded bg-slate-200" />
            </div>
          ))}
        </div>
      ) : id === 'java-backend' ? (
        <div className="mt-2.5 space-y-2.5">
          {['BACKEND STACK', 'EXPERIENCE', 'DISTRIBUTED PROJECTS'].map((sec) => (
            <div key={sec} className="space-y-1">
              <div className="flex items-center gap-1">
                <span className="h-2 w-0.5 rounded-full" style={{ backgroundColor: accent }} />
                <span className="text-[6px] font-bold tracking-wider" style={{ color: accent }}>
                  {sec}
                </span>
                <span className="h-px flex-1 bg-slate-200" />
              </div>
              <div className="h-1 w-full rounded bg-slate-200" />
              <div className="h-1 w-10/12 rounded bg-slate-200" />
              <div className="h-1 w-5/6 rounded bg-slate-200" />
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-2.5 space-y-2.5">
          {(id === 'college-fresher'
            ? ['EDUCATION', 'TECHNICAL SKILLS', 'PROJECTS', 'ACHIEVEMENTS']
            : ['SUMMARY', 'EXPERIENCE', 'PROJECTS', 'EDUCATION']
          ).map((sec) => (
            <div key={sec} className="space-y-1">
              <div className="flex items-center justify-between border-b border-slate-200 pb-0.5">
                <span className="text-[6px] font-bold tracking-wider" style={{ color: accent }}>
                  {sec}
                </span>
              </div>
              <div className="h-1 w-full rounded bg-slate-200" />
              <div className="h-1 w-11/12 rounded bg-slate-200" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
