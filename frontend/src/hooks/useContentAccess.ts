import { useCallback, useMemo } from 'react';
import {
  buildContentDescriptorForAssessment,
  canAccessContent as evalCanAccess,
  getContentAccessStatus as evalStatus,
  getContentPrice,
  initiateContentPurchase,
  type EntitlementContext,
  type PurchaseInitiationResult,
} from '@/services/contentAccessService';
import { useAppStore } from '@/store/appStore';
import { useAuthStore } from '@/store/authStore';
import type {
  ContentAccessDescriptor,
  ContentAccessStatus,
  PaymentRecord,
} from '@/types';

/**
 * Reactive React hook wrapping the centralized `contentAccessService`.
 * Any entitlement creation, failure, or revocation automatically triggers
 * immediate UI re-renders across every consuming component — no reload needed.
 */
export function useContentAccess() {
  const userId = useAuthStore((s) => s.user?.id ?? 'usr_starter_01');
  const entitlements = useAppStore((s) => s.entitlements);
  const isProSubscriber = useAppStore((s) => s.isProSubscriber);
  const interviewCredits = useAppStore((s) => s.interviewCredits);
  const markContentPaymentPending = useAppStore((s) => s.markContentPaymentPending);
  const recordConfirmedPurchase = useAppStore((s) => s.recordConfirmedPurchase);
  const recordFailedPurchase = useAppStore((s) => s.recordFailedPurchase);
  const refreshUserEntitlements = useAppStore((s) => s.refreshUserEntitlements);

  const context = useMemo<EntitlementContext>(() => {
    const proIds = new Set(['pro-monthly', 'pro-annual', 'plan-pro-monthly', 'plan-pro-annual']);
    const userHasPro = entitlements.some((e) => {
      if (
        e.userId !== userId ||
        !proIds.has(e.contentId) ||
        e.purchaseStatus !== 'completed' ||
        e.accessStatus !== 'purchased_unlocked'
      ) {
        return false;
      }
      if (!e.expiresAt) return true;
      const expMs = Date.parse(e.expiresAt);
      return Number.isNaN(expMs) || Date.now() < expMs;
    });
    return {
      userId,
      entitlements,
      isProSubscriber: userHasPro || Boolean(isProSubscriber),
      interviewCredits,
    };
  }, [userId, entitlements, isProSubscriber, interviewCredits]);

  const getStatus = useCallback(
    (content: ContentAccessDescriptor): ContentAccessStatus => evalStatus(content, context),
    [context]
  );

  const canAccess = useCallback(
    (content: ContentAccessDescriptor): boolean => evalCanAccess(content, context),
    [context]
  );

  const getTestStatus = useCallback(
    (test: { id: string; title?: string; isFree: boolean; priceInr: number }) =>
      evalStatus(buildContentDescriptorForAssessment(test), context),
    [context]
  );

  const canAccessTest = useCallback(
    (test: { id: string; title?: string; isFree: boolean; priceInr: number }) =>
      evalCanAccess(buildContentDescriptorForAssessment(test), context),
    [context]
  );

  const initiatePurchase = useCallback(
    async (params: {
      content: ContentAccessDescriptor;
      itemTitle: string;
      itemType: PaymentRecord['itemType'];
      paymentMethod: 'upi' | 'card' | 'netbanking';
      couponCode?: string;
      simulateOutcome?: 'success' | 'failure';
    }): Promise<PurchaseInitiationResult> => {
      markContentPaymentPending(params.content, userId);

      const result = await initiateContentPurchase(
        {
          userId,
          content: params.content,
          itemTitle: params.itemTitle,
          itemType: params.itemType,
          paymentMethod: params.paymentMethod,
          couponCode: params.couponCode,
          simulateOutcome: params.simulateOutcome,
        },
        context
      );

      if (result.ok) {
        recordConfirmedPurchase(result.payment, result.entitlement);
        await refreshUserEntitlements(userId);
      } else if (result.code === 'PAYMENT_FAILED' && result.failedPayment && result.failedEntitlement) {
        recordFailedPurchase(result.failedPayment, result.failedEntitlement);
      }

      return result;
    },
    [
      context,
      markContentPaymentPending,
      recordConfirmedPurchase,
      recordFailedPurchase,
      refreshUserEntitlements,
      userId,
    ]
  );

  return {
    userId,
    entitlements,
    isProSubscriber: context.isProSubscriber,
    interviewCredits,
    getContentAccessStatus: getStatus,
    canAccessContent: canAccess,
    getTestAccessStatus: getTestStatus,
    canAccessTest,
    getContentPrice,
    initiatePurchase,
    refreshEntitlements: () => refreshUserEntitlements(userId),
  };
}
