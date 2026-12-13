import { ArrowRight, CheckCircle2, Cpu, Layers, Network } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { HLD_PROBLEMS, HLD_TOPICS, LLD_PROBLEMS, LLD_TOPICS } from '@/data/systemDesignData';
import { useAppStore } from '@/store/appStore';

export default function SystemDesignHubPage() {
  const completedIds = useAppStore((s) => s.completedSystemDesignIds);

  const lldAllIds = [...LLD_TOPICS.map((t) => t.id), ...LLD_PROBLEMS.map((p) => p.id)];
  const hldAllIds = [...HLD_TOPICS.map((t) => t.id), ...HLD_PROBLEMS.map((p) => p.id)];

  const lldDone = lldAllIds.filter((id) => completedIds.includes(id)).length;
  const hldDone = hldAllIds.filter((id) => completedIds.includes(id)).length;
  const lldPct = Math.round((lldDone / Math.max(1, lldAllIds.length)) * 100);
  const hldPct = Math.round((hldDone / Math.max(1, hldAllIds.length)) * 100);

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Design Studio"
        description="Choose a dedicated track below. Both Low Level Design (LLD) and High Level Design (HLD) include structured 4-tab topic guides (Concepts, Questions, How to Explain, Expected Answers) and flagship interview problems."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'System Design' }]}
        badge={
          <Badge variant="accent">
            <Layers className="h-3 w-3" />2 Dedicated Tracks
          </Badge>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* LLD Card */}
        <Card className="flex flex-col justify-between hover:border-primary/45">
          <CardHeader className="space-y-3">
            <div className="flex items-start justify-between">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/15 text-[#A78BFA] border border-primary/25">
                <Cpu className="h-6 w-6" />
              </div>
              <Badge variant="default">
                {LLD_TOPICS.length} Topics · {LLD_PROBLEMS.length} Problems
              </Badge>
            </div>
            <div>
              <CardTitle className="text-xl">Low Level Design (LLD)</CardTitle>
              <CardDescription className="mt-1.5">
                Master OOP, SOLID, Design Patterns, Class & UML Diagrams, Object Relationships, and
                machine-coding problems like Parking Lot, Elevator, ATM, Splitwise, and BookMyShow.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap gap-1.5">
              {['OOP & SOLID', 'Design Patterns', 'UML & Classes', 'Parking Lot', 'Splitwise', 'Movie Booking'].map(
                (chip) => (
                  <Badge key={chip} variant="outline">
                    {chip}
                  </Badge>
                )
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1 text-muted-foreground">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  Your LLD Progress
                </span>
                <span className="font-mono font-semibold text-foreground">
                  {lldDone}/{lldAllIds.length} ({lldPct}%)
                </span>
              </div>
              <Progress value={lldPct} />
            </div>

            <Button asChild variant="gradient" className="w-full">
              <Link to="/system-design/lld">
                Open LLD Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        {/* HLD Card */}
        <Card className="flex flex-col justify-between hover:border-primary/45">
          <CardHeader className="space-y-3">
            <div className="flex items-start justify-between">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#22D3EE]/12 text-[#22D3EE] border border-[#22D3EE]/25">
                <Network className="h-6 w-6" />
              </div>
              <Badge variant="accent">
                {HLD_TOPICS.length} Topics · {HLD_PROBLEMS.length} Problems
              </Badge>
            </div>
            <div>
              <CardTitle className="text-xl">High Level Design (HLD)</CardTitle>
              <CardDescription className="mt-1.5">
                Master Scalability, Load Balancing, Caching, Sharding, Replication, Kafka Queues,
                CAP/PACELC, Rate Limiting, and real-world architectures like WhatsApp, YouTube,
                Instagram, Uber, and E-commerce.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap gap-1.5">
              {['Scalability', 'Caching & LB', 'Sharding', 'WhatsApp', 'YouTube', 'Uber'].map((chip) => (
                <Badge key={chip} variant="outline">
                  {chip}
                </Badge>
              ))}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1 text-muted-foreground">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  Your HLD Progress
                </span>
                <span className="font-mono font-semibold text-foreground">
                  {hldDone}/{hldAllIds.length} ({hldPct}%)
                </span>
              </div>
              <Progress value={hldPct} indicatorClassName="bg-gradient-to-r from-[#4F8CFF] to-[#22D3EE]" />
            </div>

            <Button asChild variant="gradient" className="w-full">
              <Link to="/system-design/hld">
                Open HLD Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
