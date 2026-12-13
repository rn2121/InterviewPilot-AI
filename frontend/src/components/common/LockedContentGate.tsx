import * as React from 'react';
import { useState } from 'react';
import { ArrowLeft, Lock, ShieldAlert, Sparkles, Tag } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PurchaseModal, type CheckoutItem } from '@/components/common/PurchaseModal';
import { AccessBadge } from '@/components/common/StatusBadges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useContentAccess } from '@/hooks/useContentAccess';
import { mapContentTypeToItemType } from '@/services/contentAccessService';
import type { ContentAccessDescriptor } from '@/types';
import { formatCurrencyINR } from '@/utils/format';

interface LockedContentGateProps {
  content: ContentAccessDescriptor;
  title: string;
  description?: string;
  backHref: string;
  backLabel?: string;
  ctaLabel?: string;
  onUnlockedActionLabel?: string;
  onUnlockedAction?: () => void;
  /** Optional custom checkout target (e.g., 5-Interview Pack for Mock Interview sessions) */
  checkoutOverride?: CheckoutItem;
  /** Forces the lock screen even if stale local state thinks the user has access (e.g. backend 402) */
  forceLocked?: boolean;
  onUnlockedSuccess?: () => void;
  children: React.ReactNode;
}

/**
 * Reusable direct-URL route protection component.
 * Verifies user-scoped entitlements BEFORE rendering protected questions,
 * solutions, or live workspaces. Never mounts protected children while locked.
 * Automatically renders children the moment purchase succeeds — no reload needed.
 */
export function LockedContentGate({
  content,
  title,
  description,
  backHref,
  backLabel = 'Go Back',
  ctaLabel,
  onUnlockedActionLabel,
  onUnlockedAction,
  checkoutOverride,
  forceLocked = false,
  onUnlockedSuccess,
  children,
}: LockedContentGateProps) {
  const { canAccessContent, getContentAccessStatus, getContentPrice } = useContentAccess();
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  const hasAccess = !forceLocked && canAccessContent(content);
  const accessStatus = getContentAccessStatus(content);
  const authoritativePrice = getContentPrice(content.contentId, content.priceInr);

  if (hasAccess) {
    return <>{children}</>;
  }

  const checkoutItem: CheckoutItem = checkoutOverride ?? {
    itemId: content.contentId,
    itemTitle: title,
    itemType: mapContentTypeToItemType(content.contentType),
    contentType: content.contentType,
    amountInr: authoritativePrice,
    description:
      description ??
      `Unlock ${title} permanently in your account. Coupons can be applied at checkout.`,
    onStartActionLabel: onUnlockedActionLabel ?? 'Open Content',
    onStartAction: onUnlockedAction,
  };

  return (
    <div className="mx-auto max-w-2xl py-6">
      <Card className="overflow-hidden border-primary/35 shadow-soft">
        <div className="border-b border-border bg-muted/40 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-primary" />
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Protected Paid Content
            </span>
          </div>
          <AccessBadge
            isFree={false}
            isUnlocked={false}
            priceInr={checkoutItem.amountInr}
            accessStatus={accessStatus}
          />
        </div>

        <div className="space-y-6 p-6 text-center sm:p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/30 bg-primary/12 text-primary shadow-glow">
            <Lock className="h-6 w-6" />
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              {title}
            </h1>
            <p className="mx-auto max-w-lg text-sm leading-relaxed text-muted-foreground">
              {description ??
                'This paid assessment is locked until purchased. Complete checkout to unlock access immediately — no page refresh required.'}
            </p>
          </div>

          <div className="mx-auto max-w-sm rounded-xl border border-border bg-muted/50 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Configured Access Price</span>
              <Badge variant="outline">One-Time Unlock</Badge>
            </div>
            <div className="flex items-baseline justify-center gap-2">
              <span className="font-mono text-3xl font-extrabold text-foreground">
                {formatCurrencyINR(checkoutItem.amountInr)}
              </span>
            </div>
            <p className="inline-flex items-center justify-center gap-1.5 text-[11px] text-primary dark:text-[#C4B5FD]">
              <Tag className="h-3 w-3" />
              Valid coupon codes accepted at checkout
            </p>
          </div>

          <div className="flex flex-col items-center justify-center gap-2.5 sm:flex-row">
            <Button
              variant="gradient"
              size="lg"
              className="w-full sm:w-auto"
              onClick={() => setCheckoutOpen(true)}
            >
              <Lock className="h-4 w-4" />
              {accessStatus === 'payment_pending'
                ? 'Payment Pending — View Status'
                : accessStatus === 'payment_failed'
                  ? `Retry Payment · ${formatCurrencyINR(checkoutItem.amountInr)}`
                  : ctaLabel ?? `Unlock & Pay ${formatCurrencyINR(checkoutItem.amountInr)}`}
            </Button>

            <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
              <Link to="/pricing">
                <Sparkles className="h-4 w-4 text-accent" />
                View Bundles &amp; Pro
              </Link>
            </Button>
          </div>

          <div className="border-t border-border pt-4">
            <Button asChild variant="ghost" size="sm">
              <Link to={backHref}>
                <ArrowLeft className="h-3.5 w-3.5" />
                {backLabel}
              </Link>
            </Button>
          </div>
        </div>
      </Card>

      <PurchaseModal
        item={checkoutItem}
        open={checkoutOpen}
        onOpenChange={setCheckoutOpen}
        onSuccess={() => onUnlockedSuccess?.()}
      />
    </div>
  );
}

interface PaidLockTooltipProps {
  locked: boolean;
  priceInr: number;
  children: React.ReactElement;
}

/**
 * Subtle hover tooltip for locked PAID cards/buttons explaining that payment
 * is required. Hovering NEVER unlocks content or triggers checkout automatically.
 */
export function PaidLockTooltip({ locked, priceInr, children }: PaidLockTooltipProps) {
  if (!locked) return children;
  return (
    <Tooltip delayDuration={180}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="top" className="max-w-xs text-center">
        Paid content ({formatCurrencyINR(priceInr)}) — click to unlock &amp; purchase access.
      </TooltipContent>
    </Tooltip>
  );
}
