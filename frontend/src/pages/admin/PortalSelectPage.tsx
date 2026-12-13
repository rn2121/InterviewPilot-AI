import { ArrowRight, GraduationCap, LogOut, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandLogo';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuthStore } from '@/store/authStore';

/**
 * Role-Aware Dual-Portal Selection Experience (`/portal-select`).
 *
 * Protected by `AdminProtectedRoute` (`ADMIN` / `SUPER_ADMIN`).
 * Normal customers are never shown this screen and are immediately redirected to `/dashboard`.
 */
export default function PortalSelectPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const roles = useAuthStore((s) => s.roles);
  const logout = useAuthStore((s) => s.logout);
  const effectiveRoles = user?.roles ?? roles ?? [];

  return (
    <div className="relative flex min-h-screen flex-col justify-between bg-background text-foreground">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_top_right,rgba(124,58,237,0.12),transparent_42%),radial-gradient(circle_at_bottom_left,rgba(79,70,229,0.08),transparent_40%)] dark:bg-[radial-gradient(circle_at_top_right,rgba(139,92,246,0.18),transparent_45%),radial-gradient(circle_at_bottom_left,rgba(30,41,59,0.55),transparent_45%)]"
      />

      <header className="relative z-10 flex items-center justify-between border-b border-border/70 bg-background/85 px-5 py-4 backdrop-blur-md sm:px-8">
        <BrandLogo showTagline />
        <div className="flex items-center gap-2.5">
          <ThemeToggle showLabel />
          <Button
            variant="ghost"
            size="sm"
            className="text-rose-600 hover:text-rose-700 dark:text-rose-400"
            onClick={() => void logout().finally(() => navigate('/login', { replace: true }))}
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </Button>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-4 py-12 sm:px-6">
        <div className="mb-8 space-y-2 text-center">
          <Badge variant="default" className="px-3 py-1 text-[11px] font-bold uppercase tracking-wider">
            <ShieldCheck className="h-3.5 w-3.5" />
            Verified Founder / Administrator Access
          </Badge>
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
            Choose Your InterviewPilot Workspace
          </h1>
          <p className="text-sm text-muted-foreground">
            Signed in as <span className="font-semibold text-foreground">{user?.email}</span> · Roles:{' '}
            <span className="font-mono text-xs">{effectiveRoles.join(', ')}</span>
          </p>
        </div>

        <div className="grid w-full gap-5 md:grid-cols-2">
          <Card className="flex flex-col justify-between p-6 border-primary/30 bg-card/95 shadow-soft transition-all hover:border-primary/60">
            <div className="space-y-3">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/12 text-primary">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-bold text-foreground">Company / Admin Portal</h2>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Founder Control Center for platform-wide KPIs, user growth, verified revenue &amp; Razorpay payments,
                subscriptions, content &amp; contests, support desk, system health, MFA security, and immutable audit logs.
              </p>
            </div>
            <Button
              variant="gradient"
              className="mt-6 h-11 w-full rounded-xl font-semibold"
              onClick={() => navigate('/admin')}
            >
              Enter Company / Admin Portal
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Card>

          <Card className="flex flex-col justify-between p-6 border-border bg-card/95 shadow-soft transition-all hover:border-primary/40">
            <div className="space-y-3">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/12 text-sky-600 dark:text-cyan-400">
                <GraduationCap className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-bold text-foreground">Customer Portal</h2>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Experience the standard learner workspace including Career Roadmaps, Aptitude Engine, DSA Practice,
                System Design (LLD/HLD), AI Mock Interviews, Resume Studio, and Weekend Contests.
              </p>
            </div>
            <Button
              variant="outline"
              className="mt-6 h-11 w-full rounded-xl font-semibold"
              onClick={() => navigate('/dashboard')}
            >
              Enter Customer Portal
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Card>
        </div>
      </main>

      <footer className="relative z-10 border-t border-border/60 px-5 py-4 text-center text-[11px] text-muted-foreground">
        Portal access is enforced server-side via PostgreSQL RBAC and JWT verification.
      </footer>
    </div>
  );
}
