import { useState } from 'react';
import { ArrowRight, Bookmark, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAppStore } from '@/store/appStore';
import { useToast } from '@/store/toastStore';
import { formatDateShort } from '@/utils/format';

export default function BookmarksPage() {
  const bookmarks = useAppStore((s) => s.bookmarks);
  const toggleBookmark = useAppStore((s) => s.toggleBookmark);
  const { toast } = useToast();
  const [filter, setFilter] = useState<string>('All');

  const modules = ['All', 'Aptitude', 'Core Subjects', 'Learning Hub', 'DSA', 'System Design'];
  const visible =
    filter === 'All' ? bookmarks : bookmarks.filter((b) => b.module === filter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bookmarks"
        description="Your saved DSA problems, core subject chapters, system design blueprints, and lessons for rapid revision."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Bookmarks' }]}
        badge={<Badge variant="accent">{bookmarks.length} Saved</Badge>}
      />

      <div className="flex flex-wrap gap-2">
        {modules.map((m) => (
          <Button
            key={m}
            size="sm"
            variant={filter === m ? 'default' : 'outline'}
            onClick={() => setFilter(m)}
          >
            {m}
          </Button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<Bookmark className="h-5 w-5" />}
          title="No bookmarks in this category"
          description="Use the Bookmark button across Aptitude, Core Subjects, DSA, System Design, or Learning Hub to save items here."
          action={
            <Button asChild variant="outline" size="sm">
              <Link to="/dsa">Explore DSA Practice</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visible.map((item) => (
            <Card key={item.id} className="flex flex-col justify-between p-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="secondary">{item.module}</Badge>
                  <span className="text-[11px] text-muted-foreground">
                    Saved {formatDateShort(item.savedAt)}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-foreground">{item.title}</h3>
                <p className="text-xs leading-relaxed text-muted-foreground">{item.subtitle}</p>
              </div>
              <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3">
                <Button asChild size="sm" variant="outline">
                  <Link to={item.href}>
                    Open
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Remove bookmark"
                  onClick={() => {
                    toggleBookmark(item);
                    toast({ title: 'Bookmark removed', description: item.title });
                  }}
                >
                  <Trash2 className="h-4 w-4 text-rose-400" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
