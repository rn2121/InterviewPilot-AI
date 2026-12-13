import { useEffect, useState } from 'react';
import { BookOpen, Code2, Compass, FileText, HelpCircle } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { enterpriseAdminService } from '@/services/enterpriseAdminService';
import { useToast } from '@/store/toastStore';

const DOMAINS = [
  { id: 'aptitude', label: 'Aptitude Tests', href: '/admin/content/aptitude', icon: HelpCircle },
  { id: 'subjects', label: 'Core Subjects', href: '/admin/content/subjects', icon: BookOpen },
  { id: 'dsa', label: 'DSA Problems', href: '/admin/content/dsa', icon: Code2 },
  { id: 'roadmaps', label: 'Career Roadmaps', href: '/admin/content/roadmaps', icon: Compass },
  { id: 'resume-templates', label: 'Resume Templates', href: '/admin/content/resume-templates', icon: FileText },
];

export default function AdminContentPage({ defaultDomain }: { defaultDomain?: string }) {
  const location = useLocation();
  const { toast } = useToast();

  const resolvedDomain =
    defaultDomain ??
    (location.pathname.includes('/subjects')
      ? 'subjects'
      : location.pathname.includes('/dsa')
        ? 'dsa'
        : location.pathname.includes('/roadmaps')
          ? 'roadmaps'
          : location.pathname.includes('/resume-templates')
            ? 'resume-templates'
            : 'aptitude');

  const [summary, setSummary] = useState<Record<string, number>>({});
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [sum, rows] = await Promise.all([
        enterpriseAdminService.getContentSummary(),
        enterpriseAdminService.listContent(resolvedDomain),
      ]);
      setSummary(sum);
      setItems(rows);
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Unable to load content catalog',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedDomain]);

  const handleStatusChange = async (itemId: string, status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED') => {
    try {
      await enterpriseAdminService.updateContentStatus(resolvedDomain, itemId, status);
      toast({ tone: 'success', title: `Updated status to ${status}` });
      await load();
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Status update failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
          Content Management Studio
        </h1>
        <p className="text-xs text-muted-foreground">
          Manage publishing lifecycle (DRAFT / PUBLISHED / ARCHIVED) across Aptitude, Core CS, DSA, Roadmaps, and Resume Templates.
        </p>
      </div>

      {/* Content Overview Counters */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-3.5">
          <p className="text-[11px] text-muted-foreground">Aptitude Tests</p>
          <p className="mt-1 text-xl font-extrabold text-foreground">{summary.aptitudeTests ?? 0}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-muted-foreground">Subject Topics</p>
          <p className="mt-1 text-xl font-extrabold text-foreground">{summary.subjectTopics ?? 0}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-muted-foreground">DSA Problems</p>
          <p className="mt-1 text-xl font-extrabold text-foreground">{summary.dsaProblems ?? 0}</p>
          <p className="text-[10px] text-muted-foreground">{summary.dsaHiddenTestCases ?? 0} confidential hidden cases</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-muted-foreground">Roadmap Stages</p>
          <p className="mt-1 text-xl font-extrabold text-foreground">{summary.roadmapStages ?? 0}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-muted-foreground">Resume Templates</p>
          <p className="mt-1 text-xl font-extrabold text-foreground">{summary.resumeTemplates ?? 0}</p>
        </Card>
      </div>

      {/* Domain Tabs */}
      <div className="flex flex-wrap gap-2">
        {DOMAINS.map((d) => {
          const Icon = d.icon;
          const active = resolvedDomain === d.id;
          return (
            <Button key={d.id} asChild size="sm" variant={active ? 'gradient' : 'outline'}>
              <Link to={d.href}>
                <Icon className="h-3.5 w-3.5" />
                {d.label}
              </Link>
            </Button>
          );
        })}
      </div>

      {loading ? (
        <PageSkeleton />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Item</th>
                  <th className="px-4 py-3">Category / Details</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Lifecycle Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {items.map((row) => {
                  const id = String(row.id ?? '');
                  const title = String(row.title ?? row.name ?? id);
                  const status = String(row.content_status ?? 'PUBLISHED');
                  return (
                    <tr key={id} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <p className="font-bold text-foreground">{title}</p>
                        <p className="font-mono text-[10px] text-muted-foreground">{id}</p>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {resolvedDomain === 'dsa' && (
                          <span>
                            {String(row.difficulty)} · {String(row.hidden_test_count ?? 0)} hidden test cases
                          </span>
                        )}
                        {resolvedDomain === 'aptitude' && (
                          <span>
                            {String(row.topic_name)} · {String(row.difficulty)} · {String(row.question_count)} Qs
                          </span>
                        )}
                        {resolvedDomain === 'subjects' && (
                          <span>
                            {String(row.subject_name ?? row.subject_id)} · {String(row.difficulty)}
                          </span>
                        )}
                        {resolvedDomain === 'roadmaps' && (
                          <span>
                            {String(row.roadmap_id)} · Stage #{String(row.stage_order)} · {String(row.estimated_weeks)}
                          </span>
                        )}
                        {resolvedDomain === 'resume-templates' && (
                          <span>
                            {String(row.category)} · ATS {String(row.ats_score_rating)}% ·{' '}
                            {row.is_premium ? 'PRO' : 'FREE'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            status === 'PUBLISHED'
                              ? 'success'
                              : status === 'DRAFT'
                                ? 'warning'
                                : 'secondary'
                          }
                        >
                          {status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {resolvedDomain !== 'roadmaps' && (
                          <div className="inline-flex gap-1">
                            {(['PUBLISHED', 'DRAFT', 'ARCHIVED'] as const).map((st) => (
                              <Button
                                key={st}
                                size="sm"
                                variant={status === st ? 'subtle' : 'ghost'}
                                className="h-7 px-2 text-[10px]"
                                onClick={() => void handleStatusChange(id, st)}
                              >
                                {st}
                              </Button>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
