import * as React from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandLogo';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { AuthShowcasePanel } from '@/features/auth/AuthShowcasePanel';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

/**
 * Responsive Split-Screen SaaS Authentication Layout.
 * - Left Panel: Focused authentication card with brand identity.
 * - Right Panel (Desktop / Large Tablet): Abstract AI & engineering workspace visual showcase.
 * - Mobile / Compact Tablet: Centered single-column layout with compact branding and zero overflow.
 * - Global Theme Toggle positioned cleanly in the top-right corner across all breakpoints.
 */
export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  return (
    <div className="relative grid min-h-screen w-full overflow-x-hidden bg-background text-foreground lg:grid-cols-12">
      {/* Top-Right Theme Toggle (persistent across desktop split-screen & mobile) */}
      <div className="fixed right-4 top-4 z-30 sm:right-6 sm:top-5">
        <ThemeToggle showLabel />
      </div>

      {/* Left Panel: Authentication Form Column */}
      <div className="relative flex flex-col justify-between px-5 py-6 sm:px-10 sm:py-8 lg:col-span-5 xl:col-span-5">
        {/* Subtle Ambient Accent on Mobile/Light */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-24 h-64 w-64 rounded-full bg-primary/10 blur-3xl lg:hidden"
        />

        {/* Top Brand Identity */}
        <div className="relative z-10 flex items-center justify-between pr-24 lg:pr-0">
          <Link to="/login" className="inline-flex focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl">
            <BrandLogo showTagline />
          </Link>
        </div>

        {/* Centered Form Area */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: 'easeOut' }}
          className="relative z-10 mx-auto my-8 w-full max-w-[420px] space-y-6"
        >
          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-[28px]">
              {title}
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">{subtitle}</p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-6 shadow-soft sm:p-7">
            {children}
          </div>

          {footer && <div className="text-center">{footer}</div>}
        </motion.div>

        {/* Bottom Subtle Trust Strip */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-4 text-[11px] text-muted-foreground">
          <span>© {new Date().getFullYear()} InterviewPilot AI</span>
          <span>Prepare. Practice. Perform.</span>
        </div>
      </div>

      {/* Right Panel: Visual Experience (Desktop & Large Tablet Split) */}
      <div className="hidden border-l border-border lg:col-span-7 lg:block xl:col-span-7">
        <AuthShowcasePanel />
      </div>
    </div>
  );
}
