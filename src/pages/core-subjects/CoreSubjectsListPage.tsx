import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Boxes,
  CheckCircle2,
  Coffee,
  Cpu,
  Database,
  Leaf,
  Network,
  Search,
  TableProperties,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { platformService } from '@/services/platformService';
import { useAppStore } from '@/store/appStore';

const SUBJECT_ICONS = {
  Database,
  Cpu,
  Network,
  Boxes,
  Coffee,
  TableProperties,
  Leaf,
};

export default function CoreSubjectsListPage() {
  const [search, setSearch] = useState('');
  const completedCoreTopicIds = useAppStore((s) => s.completedCoreTopicIds);
  const { data: subjects, isLoading } = useQuery({
    queryKey: ['core-subjects'],
    queryFn: platformService.getCoreSubjects,
  });

  if (isLoading || !subjects) return <PageSkeleton />;

  const filtered = subjects.filter(
    (s) =>
      !search.trim() ||
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.shortName.toLowerCase().includes(search.toLowerCase()) ||
      s.tagline.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Core Computer Science Subjects"
        description="Structured theory guides, topic-wise MCQ practice, and timed mock exams across DBMS, OS, Networks, OOPs, Java, SQL, and Spring Boot."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Core Subjects' }]}
        actions={
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search subjects..."
              className="pl-9"
            />
          </div>
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching subjects"
          description="Try a different keyword such as DBMS, Java, SQL, or Spring Boot."
          action={
            <Button variant="outline" size="sm" onClick={() => setSearch('')}>
              Clear Search
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((subject) => {
            const Icon =
              SUBJECT_ICONS[subject.icon as keyof typeof SUBJECT_ICONS] ?? Database;
            const completedCount = subject.topics.filter((t) =>
              completedCoreTopicIds.includes(t.id)
            ).length;
            const progress = Math.round(
              (completedCount / Math.max(1, subject.topics.length)) * 100
            );
            const totalMcqs = subject.topics.reduce((acc, t) => acc + t.mcqs.length, 0);

            return (
              <Card
                key={subject.id}
                className="flex flex-col justify-between hover:border-primary/45"
              >
                <CardHeader className="space-y-3">
                  <div className="flex items-start justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-[#0F172A] text-[#22D3EE]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <Badge variant="outline">{subject.shortName}</Badge>
                  </div>
                  <div>
                    <CardTitle className="text-base">{subject.name}</CardTitle>
                    <CardDescription className="mt-1 text-xs">{subject.tagline}</CardDescription>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="secondary">{subject.topics.length} Topics</Badge>
                    <Badge variant="outline">{totalMcqs} MCQs</Badge>
                    <Badge variant="outline">{subject.mockTests.length} Mock Tests</Badge>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1 text-muted-foreground">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        {completedCount}/{subject.topics.length} completed
                      </span>
                      <span className="font-mono font-semibold text-foreground">{progress}%</span>
                    </div>
                    <Progress value={progress} className="h-1.5" />
                  </div>

                  <Button asChild variant="default" size="sm" className="w-full">
                    <Link to={`/core-subjects/${subject.id}`}>
                      Open Subject Workspace
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
