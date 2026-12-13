import { motion } from 'framer-motion';
import { Bot, CheckCircle2, Code2, Cpu, FileText, Layers, Sparkles } from 'lucide-react';
import { WelcomeHeroIllustration } from '@/components/common/WelcomeHeroIllustration';
import { cn } from '@/utils/cn';

const PLATFORM_PILLARS = [
  { label: 'Aptitude', icon: Sparkles },
  { label: 'Coding & DSA', icon: Code2 },
  { label: 'LLD & HLD', icon: Layers },
  { label: 'Resume Studio', icon: FileText },
  { label: 'AI Interviews', icon: Bot },
];

/**
 * Right-panel visual showcase for the split-screen authentication experience.
 * Renders an original abstract AI / engineering workspace composition with
 * floating UI cards and full Dark & Light mode craftsmanship.
 */
export function AuthShowcasePanel() {
  return (
    <div className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-gradient-to-br from-[#FAF5FF] via-[#FFFFFF] to-[#F3E8FF] p-8 text-[#17152B] transition-colors duration-300 dark:from-[#0B1020] dark:via-[#0D1428] dark:to-[#141D35] dark:text-[#F8FAFC] xl:p-12">
      {/* Architectural Grid Overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-grid-subtle opacity-60 dark:opacity-45"
      />

      {/* Ambient Luminous Orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[#7657F6]/20 blur-3xl dark:bg-[#7657F6]/25"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 -left-20 h-96 w-96 rounded-full bg-[#22D3EE]/20 blur-3xl dark:bg-[#22D3EE]/16"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#4F8CFF]/15 blur-3xl dark:bg-[#4F8CFF]/15"
      />

      {/* Abstract AI Neural Rings SVG Backdrop */}
      <svg
        aria-hidden="true"
        viewBox="0 0 600 600"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[540px] w-[540px] -translate-x-1/2 -translate-y-1/2 opacity-35 dark:opacity-30"
        fill="none"
      >
        <defs>
          <linearGradient id="authOrbitGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7657F6" />
            <stop offset="55%" stopColor="#4F8CFF" />
            <stop offset="100%" stopColor="#22D3EE" />
          </linearGradient>
        </defs>
        <circle cx="300" cy="300" r="145" stroke="url(#authOrbitGrad)" strokeWidth="1" strokeDasharray="5 7" />
        <circle cx="300" cy="300" r="215" stroke="url(#authOrbitGrad)" strokeWidth="1" strokeOpacity="0.6" />
        <circle cx="300" cy="300" r="280" stroke="url(#authOrbitGrad)" strokeWidth="0.9" strokeOpacity="0.35" strokeDasharray="3 9" />
        <circle cx="445" cy="300" r="4.5" fill="#22D3EE" />
        <circle cx="155" cy="300" r="4" fill="#7657F6" />
        <circle cx="300" cy="85" r="4" fill="#4F8CFF" />
        <circle cx="452" cy="148" r="3.5" fill="#7657F6" />
      </svg>

      {/* Top Subtle Brand Pill + Friendly Coding Illustration */}
      <div className="relative z-10 flex items-center justify-between gap-4 pr-24">
        <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-primary shadow-sm backdrop-blur-md dark:border-primary/35 dark:bg-[#141D35]/90 dark:text-[#C4B5FD]">
          <Cpu className="h-3.5 w-3.5 text-primary dark:text-[#22D3EE]" />
          InterviewPilot AI · Career Learning Platform
        </span>
        <WelcomeHeroIllustration className="hidden h-20 w-auto xl:block" />
      </div>

      {/* Center: Floating AI SaaS Workspace Visual Composition */}
      <div className="relative z-10 mx-auto my-6 w-full max-w-[520px]">
        {/* Top-Left Floating Architecture Card */}
        <motion.div
          animate={{ y: [0, -6, 0] }}
          transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
          className="mb-3 ml-auto w-fit rounded-xl border border-slate-200/90 bg-white/90 px-3.5 py-2.5 shadow-lg shadow-indigo-950/5 backdrop-blur-md dark:border-[#2A3958] dark:bg-[#131D36]/90 dark:shadow-black/30"
        >
          <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-800 dark:text-slate-100">
            <Layers className="h-3.5 w-3.5 text-primary dark:text-[#A78BFA]" />
            <span>HLD Blueprint · Distributed Scale</span>
          </div>
          <div className="mt-2 flex items-center gap-1.5 font-mono text-[10px]">
            {['CDN', 'L7 LB', 'Redis', 'Sharded DB'].map((node, i) => (
              <span key={node} className="inline-flex items-center gap-1.5">
                <span className="rounded-md border border-indigo-200 bg-indigo-50/90 px-2 py-0.5 font-medium text-indigo-700 dark:border-primary/30 dark:bg-primary/15 dark:text-[#C4B5FD]">
                  {node}
                </span>
                {i < 3 && <span className="text-slate-400 dark:text-slate-500">→</span>}
              </span>
            ))}
          </div>
        </motion.div>

        {/* Main Center Glass Card: Live AI Coding & Interview Studio Preview */}
        <div className="rounded-2xl border border-slate-200/90 bg-white/92 p-5 shadow-2xl shadow-indigo-950/10 backdrop-blur-xl dark:border-[#2B3B5C] dark:bg-[#111A30]/92 dark:shadow-black/50">
          {/* Window Chrome */}
          <div className="flex items-center justify-between border-b border-slate-200/80 pb-3 dark:border-[#24324D]">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-400/90" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400/90" />
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/90" />
              <span className="ml-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                AI Mock Studio · DSA & System Design
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-600/20 bg-cyan-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-cyan-700 dark:border-[#22D3EE]/30 dark:bg-[#22D3EE]/12 dark:text-[#67E8F9]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-600 dark:bg-[#22D3EE]" />
              Live Workspace
            </span>
          </div>

          {/* Simulated Interviewer Prompt + Waveform */}
          <div className="mt-4 flex items-start gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3 dark:border-primary/25 dark:bg-primary/10">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#7657F6] to-[#4F8CFF] text-white shadow-sm">
              <Bot className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                  AI Panelist · Complexity Check
                </span>
                <div className="flex h-3.5 items-end gap-0.5" aria-hidden="true">
                  {[45, 90, 60, 100, 70, 50].map((pct, idx) => (
                    <span
                      key={idx}
                      style={{ height: `${pct}%` }}
                      className="w-0.5 rounded-full bg-primary dark:bg-[#22D3EE]"
                    />
                  ))}
                </div>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                “Great sliding-window invariant. Walk me through auxiliary space if input expands to full Unicode.”
              </p>
            </div>
          </div>

          {/* Code Snippet Preview (always clean IDE surface) */}
          <div className="keep-dark-surface mt-3.5 overflow-hidden rounded-xl border border-slate-800 bg-[#0B1120] p-3.5 font-mono text-[11px] leading-relaxed text-slate-200">
            <div className="mb-2 flex items-center justify-between text-[10px] text-slate-400">
              <span>Solution.java · Monaco Live Editor</span>
              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-400">
                O(n) Time
              </span>
            </div>
            <div className="space-y-0.5">
              <p>
                <span className="text-[#A78BFA]">int</span> left ={' '}
                <span className="text-[#22D3EE]">0</span>, best ={' '}
                <span className="text-[#22D3EE]">0</span>;
              </p>
              <p>
                <span className="text-[#A78BFA]">for</span> (<span className="text-[#A78BFA]">int</span> r ={' '}
                <span className="text-[#22D3EE]">0</span>; r &lt; s.length(); r++) {'{'}
              </p>
              <p className="pl-4 text-slate-300">
                left = Math.max(left, seen.getOrDefault(ch, -1) + 1);
              </p>
              <p className="pl-4 text-slate-300">
                best = Math.max(best, r - left + 1);
              </p>
              <p>{'}'}</p>
            </div>
          </div>

          {/* Bottom Metric Chips */}
          <div className="mt-3.5 grid grid-cols-3 gap-2">
            {[
              { label: 'Test Suite', value: '5 / 5 Pass', accent: 'text-emerald-600 dark:text-emerald-400' },
              { label: 'Code Quality', value: 'Clean O(n)', accent: 'text-primary dark:text-[#C4B5FD]' },
              { label: 'Rubric Stage', value: '7 / 8 Done', accent: 'text-cyan-700 dark:text-[#67E8F9]' },
            ].map((chip) => (
              <div
                key={chip.label}
                className="rounded-lg border border-slate-200/80 bg-slate-50/90 px-2.5 py-2 dark:border-[#24324D] dark:bg-[#0D1528]"
              >
                <p className="text-[10px] text-slate-500 dark:text-slate-400">{chip.label}</p>
                <p className={cn('mt-0.5 text-xs font-bold', chip.accent)}>{chip.value}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom-Left Floating Readiness Pill */}
        <motion.div
          animate={{ y: [0, 5, 0] }}
          transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
          className="mt-3 inline-flex items-center gap-2.5 rounded-xl border border-slate-200/90 bg-white/92 px-3.5 py-2 shadow-lg shadow-indigo-950/5 backdrop-blur-md dark:border-[#2A3958] dark:bg-[#131D36]/90 dark:shadow-black/30"
        >
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
              End-to-End Career Tracks
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              Students · Freshers · Working Professionals
            </p>
          </div>
        </motion.div>
      </div>

      {/* Bottom: Core Tagline & Supporting Copy */}
      <div className="relative z-10 space-y-4">
        <div className="space-y-2">
          <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white xl:text-[32px] leading-tight">
            Your Journey to a{' '}
            <span className="bg-gradient-to-r from-[#6D28D9] via-[#8B5CF6] to-[#0EA5E9] bg-clip-text text-transparent dark:from-[#A78BFA] dark:to-[#22D3EE]">
              Dream Tech Career
            </span>{' '}
            Starts Here.
          </h2>
          <p className="max-w-lg text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Learn smarter, practice consistently, and become interview-ready with InterviewPilot.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {PLATFORM_PILLARS.map((item) => {
            const Icon = item.icon;
            return (
              <span
                key={item.label}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/75 px-3 py-1 text-[11px] font-medium text-slate-700 backdrop-blur-sm dark:border-[#273654] dark:bg-[#131C35]/75 dark:text-slate-300"
              >
                <Icon className="h-3 w-3 text-primary dark:text-[#22D3EE]" />
                {item.label}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
