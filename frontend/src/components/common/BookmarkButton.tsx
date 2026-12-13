import { Bookmark } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAppStore } from '@/store/appStore';
import { useToast } from '@/store/toastStore';
import type { BookmarkItem } from '@/types';
import { cn } from '@/utils/cn';

interface BookmarkButtonProps {
  item: Omit<BookmarkItem, 'savedAt'>;
  size?: 'sm' | 'icon-sm';
}

export function BookmarkButton({ item, size = 'icon-sm' }: BookmarkButtonProps) {
  const isSaved = useAppStore((s) => s.bookmarks.some((b) => b.id === item.id));
  const toggleBookmark = useAppStore((s) => s.toggleBookmark);
  const { toast } = useToast();

  const handleClick = () => {
    const added = toggleBookmark(item);
    toast({
      tone: added ? 'success' : 'default',
      title: added ? 'Saved to Bookmarks' : 'Removed from Bookmarks',
      description: item.title,
    });
  };

  return (
    <Button
      type="button"
      variant="outline"
      size={size}
      aria-label={isSaved ? 'Remove bookmark' : 'Save bookmark'}
      onClick={handleClick}
      className={cn(isSaved && 'border-primary/40 bg-primary/15 text-[#B4A0FF]')}
    >
      <Bookmark className={cn('h-3.5 w-3.5', isSaved && 'fill-current')} />
      {size === 'sm' && <span>{isSaved ? 'Bookmarked' : 'Bookmark'}</span>}
    </Button>
  );
}
