import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  BrainCircuit,
  Code2,
  Layers,
  Library,
  Lock,
  Search,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { APTITUDE_TESTS, APTITUDE_TOPICS } from '@/data/aptitudeData';
import { CORE_SUBJECTS } from '@/data/coreSubjectsData';
import { DSA_PROBLEMS } from '@/data/dsaData';
import { LEARNING_TRACKS } from '@/data/learningHubData';
import {
  HLD_PROBLEMS,
  HLD_TOPICS,
  LLD_PROBLEMS,
  LLD_TOPICS,
} from '@/data/systemDesignData';
import { useContentAccess } from '@/hooks/useContentAccess';
import { useDebounce } from '@/hooks/useDebounce';

interface SearchResult {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  href: string;
  icon: typeof Search;
}

interface GlobalSearchModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function GlobalSearchModal({ open, onOpenChange }: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const debounced = useDebounce(query, 120);
  const navigate = useNavigate();
  const { canAccessTest, getContentPrice } = useContentAccess();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  const baseIndex = useMemo<SearchResult[]>(() => {
    return [
      ...APTITUDE_TOPICS.map((t) => ({
        id: `apt-topic-${t.id}`,
        title: `${t.name} (20 Tests)`,
        subtitle: `2 Free · 18 Paid · ${t.description}`,
        category: 'Aptitude Topic',
        href: `/aptitude/${t.categoryId}/topics/${t.id}/tests`,
        icon: BrainCircuit,
      })),
      ...CORE_SUBJECTS.map((s) => ({
        id: `core-${s.id}`,
        title: `${s.name} (${s.shortName})`,
        subtitle: s.tagline,
        category: 'Core Subjects',
        href: `/core-subjects/${s.id}`,
        icon: Library,
      })),
      ...DSA_PROBLEMS.map((p) => ({
        id: `dsa-${p.id}`,
        title: `${p.number}. ${p.title}`,
        subtitle: `${p.difficulty} · ${p.topics.join(', ')}`,
        category: 'DSA Practice',
        href: `/dsa/${p.id}`,
        icon: Code2,
      })),
      ...LEARNING_TRACKS.flatMap((track) =>
        track.lessons.map((lesson) => ({
          id: `lh-${lesson.id}`,
          title: lesson.title,
          subtitle: `${track.title} · ${lesson.readMinutes} min read`,
          category: 'Learning Hub',
          href: `/learning-hub?track=${track.id}&lesson=${lesson.id}`,
          icon: BookOpen,
        }))
      ),
      ...LLD_TOPICS.map((t) => ({
        id: `lld-topic-${t.id}`,
        title: t.title,
        subtitle: `Low Level Design · ${t.shortDescription}`,
        category: 'LLD Topic',
        href: `/system-design/lld/topics/${t.id}`,
        icon: Layers,
      })),
      ...HLD_TOPICS.map((t) => ({
        id: `hld-topic-${t.id}`,
        title: t.title,
        subtitle: `High Level Design · ${t.shortDescription}`,
        category: 'HLD Topic',
        href: `/system-design/hld/topics/${t.id}`,
        icon: Layers,
      })),
      ...LLD_PROBLEMS.map((p) => ({
        id: `lld-prob-${p.id}`,
        title: `${p.title} (LLD)`,
        subtitle: `${p.difficulty} · ${p.subtitle}`,
        category: 'LLD Problem',
        href: `/system-design/lld/problems/${p.id}`,
        icon: Layers,
      })),
      ...HLD_PROBLEMS.map((p) => ({
        id: `hld-prob-${p.id}`,
        title: `${p.title} (HLD)`,
        subtitle: `${p.difficulty} · ${p.subtitle}`,
        category: 'HLD Problem',
        href: `/system-design/hld/problems/${p.id}`,
        icon: Layers,
      })),
    ];
  }, []);

  const filtered = useMemo(() => {
    const q = debounced.trim().toLowerCase();
    if (!q) return baseIndex.slice(0, 8);

    const topicAndCoreMatches = baseIndex.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    );

    const testMatches: SearchResult[] = APTITUDE_TESTS.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.topicName.toLowerCase().includes(q)
    )
      .slice(0, 4)
      .map((t) => {
        const unlocked = canAccessTest(t);
        const price = getContentPrice(t.id, t.priceInr);
        const statusLabel = t.isFree ? 'FREE' : unlocked ? 'PURCHASED' : `PAID · ₹${price}`;
        return {
          id: `apt-test-${t.id}`,
          title: t.title,
          subtitle: `${t.difficulty} · ${t.questionCount} Qs · ${statusLabel}`,
          category: unlocked ? 'Aptitude Test' : 'Locked Test',
          href: `/aptitude/test/${t.id}`,
          icon: unlocked ? BrainCircuit : Lock,
        };
      });

    return [...topicAndCoreMatches.slice(0, 7), ...testMatches].slice(0, 10);
  }, [debounced, baseIndex, canAccessTest, getContentPrice]);

  const handleSelect = (href: string) => {
    onOpenChange(false);
    setQuery('');
    navigate(href);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl gap-3 p-4">
        <DialogHeader className="sr-only">
          <DialogTitle>Search InterviewPilot AI</DialogTitle>
        </DialogHeader>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search 47 aptitude topics, 940 tests, DBMS, DSA, System Design..."
            className="h-11 pl-10 pr-4"
          />
        </div>

        <div className="max-h-80 space-y-1 overflow-y-auto pr-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              No results matching "{query}". Try searching "Percentage", "Clock", "DBMS", or "LRU".
            </div>
          ) : (
            filtered.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.href)}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-muted/70"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-[#A78BFA]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{item.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{item.subtitle}</p>
                  </div>
                  <Badge variant="outline" className="shrink-0">
                    {item.category}
                  </Badge>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                </button>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
