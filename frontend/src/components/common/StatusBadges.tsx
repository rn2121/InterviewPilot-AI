import { AlertCircle, CheckCircle2, Clock, Lock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { ContentAccessStatus, Difficulty } from '@/types';
import { formatCurrencyINR } from '@/utils/format';

export function DifficultyBadge({ difficulty }: { difficulty: Difficulty }) {
  const variant =
    difficulty === 'Easy' ? 'success' : difficulty === 'Medium' ? 'warning' : 'destructive';
  return <Badge variant={variant}>{difficulty}</Badge>;
}

export function AccessBadge({
  isFree,
  isUnlocked,
  priceInr,
  accessStatus,
}: {
  isFree: boolean;
  isUnlocked: boolean;
  priceInr: number;
  accessStatus?: ContentAccessStatus;
}) {
  const resolvedStatus: ContentAccessStatus =
    accessStatus ?? (isFree ? 'free' : isUnlocked ? 'purchased_unlocked' : 'paid_locked');

  switch (resolvedStatus) {
    case 'free':
      return <Badge variant="accent">FREE</Badge>;

    case 'purchased_unlocked':
      return (
        <Badge variant="success">
          <CheckCircle2 className="h-3 w-3" />
          PURCHASED
        </Badge>
      );

    case 'payment_pending':
      return (
        <Badge variant="warning">
          <Clock className="h-3 w-3" />
          PENDING
        </Badge>
      );

    case 'payment_failed':
      return (
        <Badge variant="destructive">
          <AlertCircle className="h-3 w-3" />
          PAYMENT FAILED · {formatCurrencyINR(priceInr)}
        </Badge>
      );

    case 'revoked':
      return (
        <Badge variant="destructive">
          <Lock className="h-3 w-3" />
          LOCKED · {formatCurrencyINR(priceInr)}
        </Badge>
      );

    case 'paid_locked':
    default:
      return (
        <Badge variant="default">
          <Lock className="h-3 w-3" />
          PAID · {formatCurrencyINR(priceInr)}
        </Badge>
      );
  }
}
