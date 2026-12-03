import { useState } from 'react';
import {
  ArrowRight,
  Bot,
  Briefcase,
  CheckCircle2,
  Clock,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { PurchaseModal, type CheckoutItem } from '@/components/common/PurchaseModal';
import { StatCard } from '@/components/common/StatCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { INTERVIEW_ROLES, INTERVIEW_TYPES } from '@/data/mockInterviewData';
import { useAppStore } from '@/store/appStore';
import { formatDateShort } from '@/utils/format';

export default function MockInterviewDashboardPage() {
  const navigate = useNavigate();
  const interviewReports = useAppStore((s) => s.interviewReports);
  const interviewCredits = useAppStore((s) => s.interviewCredits);
  const isProSubscriber = useAppStore((s) => s.isProSubscriber);
  const [checkoutItem, setCheckoutItem] = useState<CheckoutItem | null>(null);

  const avgScore =
    interviewReports.length > 0
      ? Math.round(
          interviewReports.reduce((acc, r) => acc + r.overallScore, 0) / interviewReports.length
        )
      : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Mock Interview Studio"
        description="Simulate realistic 45- or 60-minute technical interview loops calibrated to your role, experience level, and preferred language — complete with a live coding workspace and hiring scorecard."
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'AI Mock Interview' },
        ]}
        badge={
          <Badge variant="accent">
            <Sparkles className="h-3 w-3" />
            Interactive Simulation
          </Badge>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {!isProSubscriber && (
              <Button
                variant="outline"
                onClick={() =>
                  setCheckoutItem({
                    itemId: 'interview-pack-5',
                    itemTitle: 'AI Mock Interview 5-Pack',
                    itemType: 'Interview Pack',
                    amountInr: 499,
                    description: 'Add 5 full-length simulated AI mock interview credits.',
                  })
                }
              >
                Buy 5-Pack (₹499)
              </Button>
            )}
            <Button asChild variant="gradient">
              <Link to="/mock-interview/configure">
                <Bot className="h-4 w-4" />
                Configure New Interview
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        }
      />

      {/* Top KPI Row */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Available Sessions"
          value={isProSubscriber ? 'Unlimited' : `${interviewCredits} Credits`}
          helper={isProSubscriber ? 'Pro Plan active' : '1 credit used per completed loop'}
          icon={<Bot className="h-5 w-5" />}
          accentClass="bg-primary/15 text-[#A78BFA]"
        />
        <StatCard
          label="Average Hiring Score"
          value={avgScore > 0 ? `${avgScore} / 100` : '—'}
          helper={`Across ${interviewReports.length} completed simulations`}
          icon={<Trophy className="h-5 w-5" />}
          accentClass="bg-[#22D3EE]/15 text-[#67E8F9]"
        />
        <StatCard
          label="Latest Verdict"
          value={interviewReports[0]?.verdict ?? 'Not Attempted'}
          helper={
            interviewReports[0]
              ? `${interviewReports[0].config.role} (${interviewReports[0].config.type})`
              : 'Launch your first round below'
          }
          icon={<CheckCircle2 className="h-5 w-5" />}
          accentClass="bg-emerald-500/15 text-emerald-400"
        />
      </div>

      {/* Category Selection Grid */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Choose an Interview Category
        </h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {INTERVIEW_TYPES.map((item) => {
            const isDSA = item.type === 'DSA';
            return (
              <Card
                key={item.type}
                className={
                  isDSA
                    ? 'flex flex-col justify-between border-primary/50 bg-gradient-to-b from-primary/10 to-card shadow-[0_0_24px_rgba(118,87,246,0.12)]'
                    : 'flex flex-col justify-between hover:border-primary/45'
                }
              >
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Badge variant={isDSA ? 'accent' : 'default'}>{item.type}</Badge>
                      {isDSA && <Badge variant="outline">Video + IDE</Badge>}
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      {isDSA ? '11 stages' : `${item.stages.length} stages`}
                    </span>
                  </div>
                  <CardTitle className="pt-2 text-base">
                    {isDSA ? 'DSA Live Coding Interview' : `${item.type} Round`}
                  </CardTitle>
                  <CardDescription className="text-xs">{item.summary}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-1">
                    {item.stages.map((st) => (
                      <Badge key={st} variant="outline" className="text-[10px]">
                        {st}
                      </Badge>
                    ))}
                  </div>
                  <Button
                    variant={isDSA ? 'gradient' : 'outline'}
                    size="sm"
                    className="w-full"
                    onClick={() =>
                      navigate(
                        isDSA
                          ? '/mock-interview/dsa/configure'
                          : `/mock-interview/configure?type=${encodeURIComponent(item.type)}`
                      )
                    }
                  >
                    {isDSA ? 'Configure DSA Interview' : 'Select & Configure'}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Role Tracks */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Briefcase className="h-4 w-4 text-[#22D3EE]" />
            Role-Calibrated Question Banks
          </CardTitle>
          <CardDescription>
            Jump directly into configuration pre-loaded for your target engineering role.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {INTERVIEW_ROLES.map((item) => (
            <button
              key={item.role}
              type="button"
              onClick={() =>
                navigate(`/mock-interview/configure?role=${encodeURIComponent(item.role)}`)
              }
              className="rounded-xl border border-border bg-muted/45 p-3.5 text-left transition-all hover:border-primary/45 hover:bg-muted/75"
            >
              <p className="text-sm font-semibold text-foreground">{item.role}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                {item.tagline}
              </p>
            </button>
          ))}
        </CardContent>
      </Card>

      {/* Past Interview Reports */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Completed Interview Scorecards</CardTitle>
          <CardDescription>
            Open any past simulation to review dimension scores, strengths, and improvement plans.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {interviewReports.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No completed interviews yet. Configure your first session above.
            </p>
          ) : (
            <div className="divide-y divide-border">
              {interviewReports.map((rep) => (
                <div
                  key={rep.id}
                  className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-foreground">
                        {rep.config.role} — {rep.config.type}
                      </p>
                      <Badge variant="outline">{rep.config.experience}</Badge>
                      <Badge variant="secondary">{rep.config.language}</Badge>
                    </div>
                    <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                      <span>{formatDateShort(rep.completedAt)}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {rep.durationSpentMinutes} min
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <Badge
                      variant={
                        rep.verdict === 'Strong Hire' || rep.verdict === 'Hire'
                          ? 'success'
                          : 'warning'
                      }
                    >
                      {rep.verdict}
                    </Badge>
                    <span className="font-mono text-base font-bold text-[#22D3EE]">
                      {rep.overallScore}/100
                    </span>
                    <Button asChild size="sm" variant="outline">
                      <Link to={`/mock-interview/report/${rep.id}`}>View Scorecard</Link>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <PurchaseModal
        item={checkoutItem}
        open={Boolean(checkoutItem)}
        onOpenChange={(open) => !open && setCheckoutItem(null)}
      />
    </div>
  );
}
