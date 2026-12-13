import { create } from 'zustand';
import {
  apiClient,
  type BackendPageResponse,
  isBackendApiEnabled,
  tokenStorage,
} from '@/services/apiClient';
import {
  buildContentDescriptorForAssessment,
  canAccessContent as evaluateCanAccessContent,
  getContentAccessStatus as evaluateContentAccessStatus,
  mapItemTypeToContentType,
  refreshUserEntitlements as refreshEntitlementsService,
  type EntitlementContext,
} from '@/services/contentAccessService';
import { registerAuthLifecycleHooks, useAuthStore } from '@/store/authStore';
import { mapBackendInterviewReport } from '@/services/interviewOrchestrator';
import type {
  ActivityEvent,
  BookmarkItem,
  ContentAccessDescriptor,
  ContentAccessStatus,
  DSASubmission,
  InterviewReport,
  NotificationItem,
  PaymentRecord,
  ProgrammingLanguage,
  TestAttemptResult,
  UserEntitlementRecord,
} from '@/types';
import { storage } from '@/utils/storage';

export interface NotificationSettings {
  dailyStreakReminders: boolean;
  interviewReportAlerts: boolean;
  newTestReleases: boolean;
  weeklyProgressDigest: boolean;
}

interface PersistedAppData {
  theme: 'dark' | 'light';
  sidebarCollapsed: boolean;
  isProSubscriber: boolean;
  interviewCredits: number;
  unlockedItemIds: string[];
  entitlements: UserEntitlementRecord[];
  completedLessonIds: string[];
  completedCoreTopicIds: string[];
  completedSystemDesignIds: string[];
  testAttempts: TestAttemptResult[];
  dsaSubmissions: DSASubmission[];
  interviewReports: InterviewReport[];
  bookmarks: BookmarkItem[];
  notifications: NotificationItem[];
  payments: PaymentRecord[];
  activities: ActivityEvent[];
  notificationSettings: NotificationSettings;
}

/**
 * Clean initial state for a new user:
 * Zero fake scores, zero fake attempts, zero fake activity, zero pre-unlocked paid items.
 */
const DEFAULT_PERSISTED: PersistedAppData = {
  theme: 'light',
  sidebarCollapsed: false,
  isProSubscriber: false,
  interviewCredits: 1, // 1 complimentary starter AI Mock preview included on Starter Free plan
  unlockedItemIds: [],
  entitlements: [],
  completedLessonIds: [],
  completedCoreTopicIds: [],
  completedSystemDesignIds: [],
  testAttempts: [],
  dsaSubmissions: [],
  interviewReports: [],
  bookmarks: [],
  notifications: [],
  payments: [],
  activities: [],
  notificationSettings: {
    dailyStreakReminders: true,
    interviewReportAlerts: true,
    newTestReleases: true,
    weeklyProgressDigest: false,
  },
};

function resolveSystemTheme(): 'dark' | 'light' {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function loadInitial(): PersistedAppData {
  const persistedApp = storage.get<Partial<PersistedAppData>>('app_state', {});
  const directTheme = storage.get<'dark' | 'light' | null>('theme', null);
  const resolvedTheme: 'dark' | 'light' =
    directTheme === 'light' || directTheme === 'dark'
      ? directTheme
      : persistedApp.theme === 'light' || persistedApp.theme === 'dark'
        ? persistedApp.theme
        : resolveSystemTheme();
  const merged: PersistedAppData = {
    ...DEFAULT_PERSISTED,
    ...persistedApp,
    theme: resolvedTheme,
    entitlements: Array.isArray(persistedApp.entitlements) ? persistedApp.entitlements : [],
  };

  // One-time migration of legacy unlockedItemIds into structured user-scoped entitlements
  if (merged.entitlements.length === 0 && merged.unlockedItemIds.length > 0) {
    const activeUserId = useAuthStore.getState().user?.id ?? 'usr_starter_01';
    const migratedAt = new Date().toISOString();
    merged.entitlements = merged.unlockedItemIds.map((contentId, idx) => ({
      id: `ent_migrated_${idx}_${contentId}`,
      userId: activeUserId,
      contentId,
      contentType: contentId === 'pro-monthly'
        ? 'subscription'
        : contentId === 'aptitude-all-pass'
          ? 'test_bundle'
          : contentId === 'interview-pack-5'
            ? 'interview_pack'
            : contentId.startsWith('core-')
              ? 'core_subject_mock'
              : 'aptitude_test',
      purchaseId: `legacy_${contentId}`,
      purchaseStatus: 'completed',
      purchasedAt: migratedAt,
      accessStatus: 'purchased_unlocked',
      isSimulated: true,
    }));
  }

  return merged;
}

function applyThemeToDocument(theme: 'dark' | 'light') {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', theme === 'dark');
  document.documentElement.classList.toggle('light', theme === 'light');
  document.documentElement.style.colorScheme = theme;
}

function saveState(data: PersistedAppData) {
  storage.set('app_state', data);
  storage.set('theme', data.theme);
}

let inFlightBackendSync: Promise<void> | null = null;
let lastBackendSyncAt = 0;
let lastBackendSyncUserId: string | null = null;
const BACKEND_SYNC_COOLDOWN_MS = 15_000;

interface AppStore extends PersistedAppData {
  setTheme: (theme: 'dark' | 'light') => void;
  toggleTheme: () => void;
  toggleSidebar: () => void;
  getContentAccessStatus: (content: ContentAccessDescriptor, userId?: string) => ContentAccessStatus;
  canAccessContent: (content: ContentAccessDescriptor, userId?: string) => boolean;
  canAccessTest: (test: { id: string; isFree: boolean; priceInr?: number; title?: string }) => boolean;
  markContentPaymentPending: (content: ContentAccessDescriptor, userId?: string) => void;
  recordConfirmedPurchase: (payment: PaymentRecord, entitlement: UserEntitlementRecord) => void;
  recordFailedPurchase: (payment: PaymentRecord, entitlement: UserEntitlementRecord) => void;
  revokeEntitlement: (contentId: string, userId?: string) => void;
  refreshUserEntitlements: (userId?: string) => Promise<UserEntitlementRecord[]>;
  recordPurchase: (payload: {
    itemId: string;
    itemTitle: string;
    itemType: PaymentRecord['itemType'];
    originalAmountInr: number;
    discountInr?: number;
    couponCode?: string;
    amountInr: number;
  }) => PaymentRecord;
  recordTestAttempt: (attempt: TestAttemptResult) => void;
  recordDSASubmission: (submission: DSASubmission) => void;
  recordInterviewReport: (report: InterviewReport) => void;
  toggleLessonComplete: (lessonId: string, lessonTitle: string, trackTitle: string) => void;
  toggleCoreTopicComplete: (topicId: string, topicTitle?: string, subjectName?: string) => void;
  toggleSystemDesignComplete: (problemId: string, problemTitle?: string) => void;
  toggleBookmark: (item: Omit<BookmarkItem, 'savedAt'>) => boolean;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  updateNotificationSettings: (patch: Partial<NotificationSettings>) => void;
  syncFromBackend: (force?: boolean) => Promise<void>;
  clearUserScopedState: () => void;
  resetDemoProgress: () => void;
}

const initial = loadInitial();

function extractPersisted(state: AppStore): PersistedAppData {
  return {
    theme: state.theme,
    sidebarCollapsed: state.sidebarCollapsed,
    isProSubscriber: state.isProSubscriber,
    interviewCredits: state.interviewCredits,
    unlockedItemIds: state.unlockedItemIds,
    entitlements: state.entitlements,
    completedLessonIds: state.completedLessonIds,
    completedCoreTopicIds: state.completedCoreTopicIds,
    completedSystemDesignIds: state.completedSystemDesignIds,
    testAttempts: state.testAttempts,
    dsaSubmissions: state.dsaSubmissions,
    interviewReports: state.interviewReports,
    bookmarks: state.bookmarks,
    notifications: state.notifications,
    payments: state.payments,
    activities: state.activities,
    notificationSettings: state.notificationSettings,
  };
}

export const useAppStore = create<AppStore>((set, get) => ({
  ...initial,

  setTheme: (theme) => {
    set({ theme });
    applyThemeToDocument(theme);
    saveState(extractPersisted(get()));
    if (isBackendApiEnabled() && tokenStorage.get()) {
      void apiClient.put('/api/v1/users/me/preferences', { theme }).catch(() => { });
    }
  },

  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },

  toggleSidebar: () => {
    set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed }));
    saveState(extractPersisted(get()));
  },

  getContentAccessStatus: (content, userId) => {
    const state = get();
    const activeUserId = userId ?? useAuthStore.getState().user?.id ?? 'usr_starter_01';
    const proIds = new Set(['pro-monthly', 'pro-annual', 'plan-pro-monthly', 'plan-pro-annual']);
    const userHasPro = state.entitlements.some(
      (e) =>
        e.userId === activeUserId &&
        proIds.has(e.contentId) &&
        e.purchaseStatus === 'completed' &&
        e.accessStatus === 'purchased_unlocked' &&
        (!e.expiresAt || Number.isNaN(Date.parse(e.expiresAt)) || Date.now() < Date.parse(e.expiresAt))
    );
    const context: EntitlementContext = {
      userId: activeUserId,
      entitlements: state.entitlements,
      isProSubscriber: userHasPro || Boolean(state.isProSubscriber),
      interviewCredits: state.interviewCredits,
    };
    return evaluateContentAccessStatus(content, context);
  },

  canAccessContent: (content, userId) => {
    const state = get();
    const activeUserId = userId ?? useAuthStore.getState().user?.id ?? 'usr_starter_01';
    const proIds = new Set(['pro-monthly', 'pro-annual', 'plan-pro-monthly', 'plan-pro-annual']);
    const userHasPro = state.entitlements.some(
      (e) =>
        e.userId === activeUserId &&
        proIds.has(e.contentId) &&
        e.purchaseStatus === 'completed' &&
        e.accessStatus === 'purchased_unlocked' &&
        (!e.expiresAt || Number.isNaN(Date.parse(e.expiresAt)) || Date.now() < Date.parse(e.expiresAt))
    );
    const context: EntitlementContext = {
      userId: activeUserId,
      entitlements: state.entitlements,
      isProSubscriber: userHasPro || Boolean(state.isProSubscriber),
      interviewCredits: state.interviewCredits,
    };
    return evaluateCanAccessContent(content, context);
  },

  /**
   * Centralized assessment access check backed by structured user-scoped entitlements.
   */
  canAccessTest: (test) => {
    const descriptor = buildContentDescriptorForAssessment({
      id: test.id,
      title: test.title,
      isFree: test.isFree,
      priceInr: test.priceInr ?? 0,
    });
    return get().canAccessContent(descriptor);
  },

  markContentPaymentPending: (content, userId) => {
    const activeUserId = userId ?? useAuthStore.getState().user?.id ?? 'usr_starter_01';
    const pendingRecord: UserEntitlementRecord = {
      id: `ent_pending_${Date.now()}`,
      userId: activeUserId,
      contentId: content.contentId,
      contentType: content.contentType,
      purchaseId: `pending_${Date.now()}`,
      purchaseStatus: 'pending',
      purchasedAt: new Date().toISOString(),
      accessStatus: 'payment_pending',
      isSimulated: true,
    };
    set((state) => ({
      entitlements: [
        pendingRecord,
        ...state.entitlements.filter(
          (e) =>
            !(
              e.userId === activeUserId &&
              e.contentId === content.contentId &&
              e.purchaseStatus === 'pending'
            )
        ),
      ],
    }));
  },

  recordConfirmedPurchase: (payment, entitlement) => {
    set((state) => {
      const cleanedEntitlements = state.entitlements.filter(
        (e) =>
          !(
            e.userId === entitlement.userId &&
            e.contentId === entitlement.contentId &&
            (e.purchaseStatus === 'pending' || e.purchaseStatus === 'failed')
          )
      );
      const nextEntitlements = [entitlement, ...cleanedEntitlements];
      const nextUnlocked = state.unlockedItemIds.includes(payment.itemId)
        ? state.unlockedItemIds
        : [...state.unlockedItemIds, payment.itemId];
      const nextPro = state.isProSubscriber || payment.itemId === 'pro-monthly';
      const nextCredits =
        payment.itemId === 'interview-pack-5'
          ? state.interviewCredits + 5
          : payment.itemId === 'pro-monthly'
            ? Math.max(state.interviewCredits, 99)
            : state.interviewCredits;

      const activityHref = payment.itemId.startsWith('apt-')
        ? `/aptitude/test/${payment.itemId}`
        : payment.itemId.startsWith('core-')
          ? `/aptitude/test/${payment.itemId}/instructions`
          : '/pricing';

      const activity: ActivityEvent = {
        id: `act_${Date.now()}`,
        type: 'purchase',
        title: `Unlocked ${payment.itemTitle}`,
        subtitle: `${payment.itemType} · Invoice ${payment.invoiceNumber}${payment.couponCode ? ` · Coupon ${payment.couponCode}` : ''}`,
        metric: `₹${payment.amountInr}`,
        timestamp: payment.paidAt,
        href: activityHref,
      };

      const notification: NotificationItem = {
        id: `notif_${Date.now()}`,
        title: payment.isSimulated ? 'Purchase Confirmed (Simulated)' : 'Purchase Confirmed',
        message: `${payment.itemTitle} is now unlocked in your account (${payment.invoiceNumber}).`,
        createdAt: payment.paidAt,
        read: false,
        category: 'billing',
        href: activityHref,
      };

      return {
        isProSubscriber: nextPro,
        interviewCredits: nextCredits,
        unlockedItemIds: nextUnlocked,
        entitlements: nextEntitlements,
        payments: [payment, ...state.payments],
        activities: [activity, ...state.activities],
        notifications: [notification, ...state.notifications],
      };
    });
    saveState(extractPersisted(get()));
  },

  recordFailedPurchase: (payment, entitlement) => {
    set((state) => {
      const cleanedEntitlements = state.entitlements.filter(
        (e) =>
          !(
            e.userId === entitlement.userId &&
            e.contentId === entitlement.contentId &&
            e.purchaseStatus === 'pending'
          )
      );
      return {
        entitlements: [entitlement, ...cleanedEntitlements],
        payments: [payment, ...state.payments],
      };
    });
    saveState(extractPersisted(get()));
  },

  revokeEntitlement: (contentId, userId) => {
    const activeUserId = userId ?? useAuthStore.getState().user?.id ?? 'usr_starter_01';
    const nowIso = new Date().toISOString();
    set((state) => {
      const existing = state.entitlements.find(
        (e) => e.userId === activeUserId && e.contentId === contentId
      );
      const revokedRecord: UserEntitlementRecord = {
        id: `ent_revoked_${Date.now()}`,
        userId: activeUserId,
        contentId,
        contentType: existing?.contentType ?? 'aptitude_test',
        purchaseId: existing?.purchaseId ?? `rev_${Date.now()}`,
        purchaseStatus: 'revoked',
        purchasedAt: existing?.purchasedAt ?? nowIso,
        revokedAt: nowIso,
        accessStatus: 'revoked',
        isSimulated: true,
      };
      return {
        entitlements: [revokedRecord, ...state.entitlements],
        unlockedItemIds: state.unlockedItemIds.filter((id) => id !== contentId),
        isProSubscriber: contentId === 'pro-monthly' ? false : state.isProSubscriber,
      };
    });
    saveState(extractPersisted(get()));
  },

  refreshUserEntitlements: async (userId) => {
    const activeUserId = userId ?? useAuthStore.getState().user?.id ?? 'usr_starter_01';
    if (isBackendApiEnabled() && tokenStorage.get()) {
      try {
        const [entRes, subRes, payRes] = await Promise.allSettled([
          apiClient.get<
            Array<{
              id: string;
              contentId: string;
              contentType: UserEntitlementRecord['contentType'];
              status: string;
              grantedAt: string;
              expiresAt?: string | null;
            }>
          >('/api/v1/entitlements'),
          apiClient.get<{
            isProSubscriber?: boolean;
            proSubscriber?: boolean;
            interviewCredits: number;
          }>('/api/v1/subscriptions/current'),
          apiClient.get<
            BackendPageResponse<{
              id?: string;
              orderId?: string;
              orderReference: string;
              userId: string;
              contentId: string;
              itemTitle: string;
              itemType: PaymentRecord['itemType'];
              paymentMethod: PaymentRecord['paymentMethod'];
              originalAmountInr: number;
              discountInr: number;
              finalPayableInr: number;
              couponCode?: string | null;
              status: string;
              invoiceNumber?: string | null;
              liveGatewayConfigured?: boolean;
              createdAt: string;
            }>
          >('/api/v1/payments?page=0&size=50'),
        ]);

        const patch: Partial<PersistedAppData> = {};
        let mapped: UserEntitlementRecord[] = get().entitlements;

        if (entRes.status === 'fulfilled' && Array.isArray(entRes.value)) {
          const nowMs = Date.now();
          mapped = entRes.value.map((e) => {
            const isExpired = Boolean(
              e.expiresAt && !Number.isNaN(Date.parse(e.expiresAt)) && nowMs >= Date.parse(e.expiresAt)
            );
            const isActive = e.status === 'ACTIVE' && !isExpired;
            return {
              id: e.id,
              userId: activeUserId,
              contentId: e.contentId,
              contentType: e.contentType,
              purchaseId: e.id,
              purchaseStatus: isActive ? 'completed' : 'revoked',
              purchasedAt: e.grantedAt,
              accessStatus: isActive ? 'purchased_unlocked' : 'revoked',
              expiresAt: e.expiresAt ?? undefined,
              isSimulated: false,
            };
          });
          patch.entitlements = mapped;
          patch.unlockedItemIds = mapped
            .filter((e) => e.accessStatus === 'purchased_unlocked')
            .map((e) => e.contentId);
        }

        if (subRes.status === 'fulfilled' && subRes.value) {
          patch.isProSubscriber = Boolean(subRes.value.proSubscriber ?? subRes.value.isProSubscriber);
          patch.interviewCredits = subRes.value.interviewCredits ?? get().interviewCredits;
        }

        if (payRes.status === 'fulfilled' && Array.isArray(payRes.value?.items)) {
          patch.payments = payRes.value.items.map((p) => {
            const resolvedId = p.orderId || p.id || p.orderReference;
            return {
              id: resolvedId,
              orderId: resolvedId,
              orderReference: p.orderReference,
              userId: p.userId,
              itemId: p.contentId,
              itemTitle: p.itemTitle,
              itemType: p.itemType,
              paymentMethod: p.paymentMethod,
              originalAmountInr: p.originalAmountInr,
              discountInr: p.discountInr,
              couponCode: p.couponCode ?? undefined,
              amountInr: p.finalPayableInr,
              status:
                p.status === 'SUCCESS'
                  ? 'Completed'
                  : p.status === 'FAILED'
                    ? 'Failed'
                    : p.status === 'CANCELLED'
                      ? 'Cancelled'
                      : p.status === 'EXPIRED'
                        ? 'Expired'
                        : 'Pending',
              paidAt: p.createdAt,
              invoiceNumber: p.invoiceNumber ?? p.orderReference,
              isSimulated: !p.liveGatewayConfigured,
            };
          });
        }

        if (Object.keys(patch).length > 0) {
          set(patch);
          saveState(extractPersisted(get()));
        }
        return mapped;
      } catch {
        // Return current verified state without ever escalating privileges
        return get().entitlements;
      }
    }
    const fresh = await refreshEntitlementsService(activeUserId, get().entitlements);
    return fresh;
  },

  recordPurchase: ({
    itemId,
    itemTitle,
    itemType,
    originalAmountInr,
    discountInr = 0,
    couponCode,
    amountInr,
  }) => {
    const activeUserId = useAuthStore.getState().user?.id ?? 'usr_starter_01';
    const safeFinalAmount = Math.max(0, amountInr);
    const nowIso = new Date().toISOString();
    const payment: PaymentRecord = {
      id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: activeUserId,
      itemId,
      itemTitle,
      itemType,
      originalAmountInr,
      discountInr,
      couponCode,
      amountInr: safeFinalAmount,
      status: 'Completed',
      paidAt: nowIso,
      invoiceNumber: `INV-IP-2026-${Math.floor(1000 + Math.random() * 9000)}`,
      isSimulated: true,
    };

    const entitlement: UserEntitlementRecord = {
      id: `ent_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: activeUserId,
      contentId: itemId,
      contentType: mapItemTypeToContentType(itemType),
      purchaseId: payment.id,
      purchaseStatus: 'completed',
      purchasedAt: nowIso,
      accessStatus: 'purchased_unlocked',
      isSimulated: true,
    };

    get().recordConfirmedPurchase(payment, entitlement);
    return payment;
  },

  recordTestAttempt: (attempt) => {
    set((state) => {
      const activity: ActivityEvent = {
        id: `act_${Date.now()}`,
        type: 'test',
        title: `Completed ${attempt.testTitle}`,
        subtitle: `${attempt.correct}/${attempt.totalQuestions} correct · Accuracy ${attempt.accuracy}%`,
        metric: `${attempt.score} / ${attempt.maxScore}`,
        timestamp: attempt.completedAt,
        href: `/aptitude/results/${attempt.id}`,
      };
      const notification: NotificationItem = {
        id: `notif_${Date.now()}`,
        title: 'Test Result Recorded',
        message: `Scored ${attempt.score}/${attempt.maxScore} (${attempt.accuracy}% accuracy) on ${attempt.testTitle}.`,
        createdAt: attempt.completedAt,
        read: false,
        category: 'test',
        href: `/aptitude/results/${attempt.id}`,
      };
      return {
        testAttempts: [attempt, ...state.testAttempts],
        activities: [activity, ...state.activities],
        notifications: [notification, ...state.notifications],
      };
    });
    saveState(extractPersisted(get()));
  },

  recordDSASubmission: (submission) => {
    set((state) => {
      const activity: ActivityEvent = {
        id: `act_${Date.now()}`,
        type: 'dsa',
        title: `${submission.status === 'Accepted' ? 'Solved' : 'Attempted'} ${submission.problemTitle} in ${submission.language}`,
        subtitle: `${submission.status} · ${submission.passedCases}/${submission.totalCases} cases`,
        metric: `${submission.runtimeMs} ms`,
        timestamp: submission.submittedAt,
        href: `/dsa/${submission.problemId}`,
      };
      return {
        dsaSubmissions: [submission, ...state.dsaSubmissions],
        activities: [activity, ...state.activities],
      };
    });
    saveState(extractPersisted(get()));
  },

  recordInterviewReport: (report) => {
    set((state) => {
      const activity: ActivityEvent = {
        id: `act_${Date.now()}`,
        type: 'interview',
        title: `Completed ${report.config.role} AI Mock (${report.config.type})`,
        subtitle: `Verdict: ${report.verdict} · ${report.durationSpentMinutes} min`,
        metric: `${report.overallScore}/100`,
        timestamp: report.completedAt,
        href: `/mock-interview/report/${report.id}`,
      };
      const notification: NotificationItem = {
        id: `notif_${Date.now()}`,
        title: 'AI Mock Scorecard Ready',
        message: `${report.config.role} (${report.config.type}) evaluated at ${report.overallScore}/100 (${report.verdict}).`,
        createdAt: report.completedAt,
        read: false,
        category: 'interview',
        href: `/mock-interview/report/${report.id}`,
      };
      const nextCredits = state.isProSubscriber
        ? state.interviewCredits
        : Math.max(0, state.interviewCredits - 1);
      return {
        interviewCredits: nextCredits,
        interviewReports: [report, ...state.interviewReports],
        activities: [activity, ...state.activities],
        notifications: [notification, ...state.notifications],
      };
    });
    saveState(extractPersisted(get()));
  },

  toggleLessonComplete: (lessonId, lessonTitle, trackTitle) => {
    const existed = get().completedLessonIds.includes(lessonId);
    set((state) => {
      const exists = state.completedLessonIds.includes(lessonId);
      const nextLessons = exists
        ? state.completedLessonIds.filter((id) => id !== lessonId)
        : [...state.completedLessonIds, lessonId];
      const nextActivities = exists
        ? state.activities
        : [
          {
            id: `act_${Date.now()}`,
            type: 'lesson' as const,
            title: `Completed "${lessonTitle}"`,
            subtitle: `${trackTitle} · Learning Hub`,
            metric: 'Done',
            timestamp: new Date().toISOString(),
            href: '/learning-hub',
          },
          ...state.activities,
        ];
      return { completedLessonIds: nextLessons, activities: nextActivities };
    });
    saveState(extractPersisted(get()));
    if (isBackendApiEnabled() && tokenStorage.get()) {
      void apiClient
        .post(`/api/v1/learning/lessons/${encodeURIComponent(lessonId)}/progress`, {
          completed: !existed,
        })
        .catch(() => { });
    }
  },

  toggleCoreTopicComplete: (topicId, topicTitle, subjectName) => {
    const existed = get().completedCoreTopicIds.includes(topicId);
    set((state) => {
      const exists = state.completedCoreTopicIds.includes(topicId);
      const nextCore = exists
        ? state.completedCoreTopicIds.filter((id) => id !== topicId)
        : [...state.completedCoreTopicIds, topicId];
      const nextActivities =
        exists || !topicTitle
          ? state.activities
          : [
            {
              id: `act_${Date.now()}`,
              type: 'lesson' as const,
              title: `Mastered ${topicTitle}`,
              subtitle: `${subjectName ?? 'Core Subjects'} · Theory Completed`,
              metric: 'Done',
              timestamp: new Date().toISOString(),
              href: '/core-subjects',
            },
            ...state.activities,
          ];
      return { completedCoreTopicIds: nextCore, activities: nextActivities };
    });
    saveState(extractPersisted(get()));
    if (isBackendApiEnabled() && tokenStorage.get()) {
      void apiClient
        .post(`/api/v1/subjects/topics/${encodeURIComponent(topicId)}/progress`, {
          completed: !existed,
        })
        .catch(() => { });
    }
  },

  toggleSystemDesignComplete: (problemId, problemTitle) => {
    const existed = get().completedSystemDesignIds.includes(problemId);
    const resolvedHref = problemId.startsWith('lld-prob-')
      ? `/system-design/lld/problems/${problemId}`
      : problemId.startsWith('hld-prob-')
        ? `/system-design/hld/problems/${problemId}`
        : problemId.startsWith('lld-')
          ? `/system-design/lld/topics/${problemId}`
          : problemId.startsWith('hld-')
            ? `/system-design/hld/topics/${problemId}`
            : '/system-design';

    set((state) => {
      const exists = state.completedSystemDesignIds.includes(problemId);
      const nextIds = exists
        ? state.completedSystemDesignIds.filter((id) => id !== problemId)
        : [...state.completedSystemDesignIds, problemId];
      const nextActivities =
        exists || !problemTitle
          ? state.activities
          : [
            {
              id: `act_${Date.now()}`,
              type: 'system-design' as const,
              title: `Completed ${problemTitle}`,
              subtitle: problemId.startsWith('lld')
                ? 'Low Level Design (LLD)'
                : problemId.startsWith('hld')
                  ? 'High Level Design (HLD)'
                  : 'System Design Studio',
              metric: 'Done',
              timestamp: new Date().toISOString(),
              href: resolvedHref,
            },
            ...state.activities,
          ];
      return { completedSystemDesignIds: nextIds, activities: nextActivities };
    });
    saveState(extractPersisted(get()));
    if (isBackendApiEnabled() && tokenStorage.get()) {
      const categoryId = problemId.startsWith('hld') ? 'HLD' : 'LLD';
      void apiClient
        .post(`/api/v1/system-design/items/${encodeURIComponent(problemId)}/progress`, {
          categoryId,
          completed: !existed,
        })
        .catch(() => { });
    }
  },

  toggleBookmark: (item) => {
    let added = false;
    set((state) => {
      const exists = state.bookmarks.some((b) => b.id === item.id);
      if (exists) {
        added = false;
        return { bookmarks: state.bookmarks.filter((b) => b.id !== item.id) };
      }
      added = true;
      return {
        bookmarks: [{ ...item, savedAt: new Date().toISOString() }, ...state.bookmarks],
      };
    });
    saveState(extractPersisted(get()));
    if (isBackendApiEnabled() && tokenStorage.get()) {
      if (added) {
        void apiClient
          .post('/api/v1/bookmarks', {
            itemKey: item.id,
            module: item.module,
            title: item.title,
            subtitle: item.subtitle,
            href: item.href,
          })
          .catch(() => { });
      } else {
        void apiClient.delete(`/api/v1/bookmarks/${encodeURIComponent(item.id)}`).catch(() => { });
      }
    }
    return added;
  },

  markNotificationRead: (id) => {
    set((state) => ({
      notifications: state.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
    saveState(extractPersisted(get()));
    if (isBackendApiEnabled() && tokenStorage.get()) {
      void apiClient.put(`/api/v1/notifications/${encodeURIComponent(id)}/read`).catch(() => { });
    }
  },

  markAllNotificationsRead: () => {
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, read: true })),
    }));
    saveState(extractPersisted(get()));
    if (isBackendApiEnabled() && tokenStorage.get()) {
      void apiClient.put('/api/v1/notifications/read-all').catch(() => { });
    }
  },

  updateNotificationSettings: (patch) => {
    set((state) => ({
      notificationSettings: { ...state.notificationSettings, ...patch },
    }));
    saveState(extractPersisted(get()));
    if (isBackendApiEnabled() && tokenStorage.get()) {
      void apiClient.put('/api/v1/users/me/preferences', patch).catch(() => { });
    }
  },

  syncFromBackend: async (force = false) => {
    if (!isBackendApiEnabled() || !tokenStorage.get()) return;
    const activeUserId = useAuthStore.getState().user?.id;
    if (!activeUserId) return;

    const now = Date.now();
    if (
      !force &&
      lastBackendSyncUserId === activeUserId &&
      now - lastBackendSyncAt < BACKEND_SYNC_COOLDOWN_MS
    ) {
      return;
    }
    if (inFlightBackendSync) {
      return inFlightBackendSync;
    }

    inFlightBackendSync = (async () => {
      try {
        const [
          overviewRes,
          entRes,
          bmRes,
          notifRes,
          payRes,
          prefRes,
          attemptsRes,
          dsaSubsRes,
          reportsRes,
        ] = await Promise.allSettled([
      apiClient.get<{
        subscription: {
          proSubscriber?: boolean;
          isProSubscriber?: boolean;
          interviewCredits: number;
          activeEntitlementIds: string[];
        };
        recentActivities: Array<{
          id: string;
          type: ActivityEvent['type'];
          title: string;
          subtitle: string;
          metric?: string;
          href: string;
          timestamp?: string;
          createdAt?: string;
        }>;
        completedLessonIds: string[];
        completedCoreTopicIds: string[];
        completedSystemDesignIds: string[];
      }>('/api/v1/dashboard/overview'),
      apiClient.get<
        Array<{
          id: string;
          contentId: string;
          contentType: UserEntitlementRecord['contentType'];
          status: string;
          grantedAt: string;
          expiresAt?: string | null;
        }>
      >('/api/v1/entitlements'),
      apiClient.get<
        BackendPageResponse<{
          id: string;
          itemKey: string;
          module: BookmarkItem['module'];
          title: string;
          subtitle: string;
          href: string;
          savedAt: string;
        }>
      >('/api/v1/bookmarks?page=0&size=100'),
      apiClient.get<
        BackendPageResponse<{
          id: string;
          category: NotificationItem['category'];
          title: string;
          message: string;
          href?: string;
          read: boolean;
          createdAt: string;
        }>
      >('/api/v1/notifications?page=0&size=50'),
      apiClient.get<
        BackendPageResponse<{
          id: string;
          orderReference: string;
          userId: string;
          contentId: string;
          itemTitle: string;
          itemType: PaymentRecord['itemType'];
          paymentMethod: PaymentRecord['paymentMethod'];
          status: string;
          originalAmountInr: number;
          discountInr: number;
          finalPayableInr: number;
          couponCode?: string | null;
          invoiceNumber?: string | null;
          createdAt: string;
          liveGatewayConfigured: boolean;
        }>
      >('/api/v1/payments/history?page=0&size=50'),
      apiClient.get<{
        theme?: string;
        dailyStreakReminders?: boolean;
        interviewReportAlerts?: boolean;
        newTestReleases?: boolean;
        weeklyProgressDigest?: boolean;
      }>('/api/v1/users/me/preferences'),
      apiClient.get<
        Array<{
          attemptId: string;
          testId: string;
          testTitle?: string;
          totalQuestions: number;
          attempted?: number;
          correct: number;
          incorrect?: number;
          unanswered?: number;
          score: number;
          maxScore: number;
          accuracyPercent: number;
          timeTakenSeconds: number;
          completedAt: string;
          topicBreakdown?: Array<{
            topic: string;
            correct: number;
            total: number;
            accuracy: number;
          }>;
        }>
      >('/api/v1/aptitude/attempts'),
      apiClient.get<
        BackendPageResponse<{
          id: string;
          problemId: string;
          problemTitle: string;
          mode: string;
          language: string;
          status: string;
          runtimeMs: number;
          memoryMb: number;
          passedCases: number;
          totalCases: number;
          submittedAt: string;
        }>
      >('/api/v1/dsa/submissions?page=0&size=100'),
      apiClient.get<Array<Record<string, unknown>>>('/api/v1/reports'),
    ]);

    const patch: Partial<PersistedAppData> = {};

    if (overviewRes.status === 'fulfilled' && overviewRes.value) {
      const ov = overviewRes.value;
      patch.isProSubscriber = Boolean(
        ov.subscription?.proSubscriber ?? ov.subscription?.isProSubscriber
      );
      patch.interviewCredits = ov.subscription?.interviewCredits ?? get().interviewCredits;
      patch.completedLessonIds = ov.completedLessonIds ?? [];
      patch.completedCoreTopicIds = ov.completedCoreTopicIds ?? [];
      patch.completedSystemDesignIds = ov.completedSystemDesignIds ?? [];
      if (Array.isArray(ov.recentActivities)) {
        patch.activities = ov.recentActivities.map((a) => ({
          id: a.id,
          type: a.type || 'test',
          title: a.title,
          subtitle: a.subtitle || '',
          metric: a.metric,
          timestamp: a.timestamp ?? a.createdAt ?? new Date().toISOString(),
          href: a.href || '/dashboard',
        }));
      }
    }

    if (attemptsRes.status === 'fulfilled' && Array.isArray(attemptsRes.value)) {
      const existingById = new Map(get().testAttempts.map((a) => [a.id, a]));
      patch.testAttempts = attemptsRes.value.map((a) => {
        const prev = existingById.get(a.attemptId);
        const total = Number(a.totalQuestions ?? 0);
        const correct = Number(a.correct ?? 0);
        const attempted = a.attempted !== undefined ? Number(a.attempted) : correct;
        const incorrect = a.incorrect !== undefined ? Number(a.incorrect) : Math.max(0, attempted - correct);
        const unanswered = a.unanswered !== undefined ? Number(a.unanswered) : Math.max(0, total - attempted);
        return {
          id: a.attemptId,
          testId: a.testId,
          testTitle: a.testTitle || prev?.testTitle || a.testId,
          topicId: prev?.topicId,
          categoryId: prev?.categoryId,
          module: a.testId.startsWith('core-') ? 'Core Subjects' : 'Aptitude',
          completedAt: a.completedAt || new Date().toISOString(),
          totalQuestions: total,
          attempted,
          correct,
          incorrect,
          unanswered,
          score: Number(a.score ?? 0),
          maxScore: Number(a.maxScore ?? total),
          accuracy: Number(a.accuracyPercent ?? 0),
          timeTakenSeconds: Number(a.timeTakenSeconds ?? 0),
          answers: prev?.answers ?? {},
          markedForReview: prev?.markedForReview ?? [],
          topicBreakdown:
            Array.isArray(a.topicBreakdown) && a.topicBreakdown.length > 0
              ? a.topicBreakdown
              : prev?.topicBreakdown ?? [],
          gradedReview: prev?.gradedReview,
        };
      });
    }

    if (dsaSubsRes.status === 'fulfilled' && Array.isArray(dsaSubsRes.value?.items)) {
      const normalizeLang = (lang: string): ProgrammingLanguage => {
        if (lang === 'Java' || lang === 'C++' || lang === 'Python' || lang === 'JavaScript' || lang === 'TypeScript') {
          return lang;
        }
        return 'Java';
      };
      patch.dsaSubmissions = dsaSubsRes.value.items
        .filter((s) => s.mode === 'SUBMIT' || s.status === 'Accepted')
        .map((s) => ({
          id: s.id,
          problemId: s.problemId,
          problemTitle: s.problemTitle,
          language: normalizeLang(s.language),
          status:
            s.status === 'Accepted'
              ? 'Accepted'
              : s.status === 'Time Limit Exceeded'
                ? 'Time Limit Exceeded'
                : 'Wrong Answer',
          runtimeMs: Number(s.runtimeMs ?? 0),
          memoryMb: Number(s.memoryMb ?? 0),
          passedCases: Number(s.passedCases ?? 0),
          totalCases: Number(s.totalCases ?? 0),
          code: '',
          submittedAt: s.submittedAt || new Date().toISOString(),
        }));
    }

    if (reportsRes.status === 'fulfilled' && Array.isArray(reportsRes.value)) {
      patch.interviewReports = reportsRes.value.map((r) => mapBackendInterviewReport(r));
    }

    if (entRes.status === 'fulfilled' && Array.isArray(entRes.value)) {
      const nowMs = Date.now();
      const mapped: UserEntitlementRecord[] = entRes.value.map((e) => {
        const isExpired = Boolean(e.expiresAt && !Number.isNaN(Date.parse(e.expiresAt)) && nowMs >= Date.parse(e.expiresAt));
        const isActive = e.status === 'ACTIVE' && !isExpired;
        return {
          id: e.id,
          userId: activeUserId,
          contentId: e.contentId,
          contentType: e.contentType,
          purchaseId: e.id,
          purchaseStatus: isActive ? 'completed' : 'revoked',
          purchasedAt: e.grantedAt,
          accessStatus: isActive ? 'purchased_unlocked' : 'revoked',
          expiresAt: e.expiresAt ?? undefined,
          isSimulated: false,
        };
      });
      patch.entitlements = mapped;
      patch.unlockedItemIds = mapped
        .filter((e) => e.accessStatus === 'purchased_unlocked')
        .map((e) => e.contentId);
    }

    if (bmRes.status === 'fulfilled' && Array.isArray(bmRes.value?.items)) {
      patch.bookmarks = bmRes.value.items.map((b) => ({
        id: b.itemKey,
        module: b.module,
        title: b.title,
        subtitle: b.subtitle || '',
        href: b.href,
        savedAt: b.savedAt,
      }));
    }

    if (notifRes.status === 'fulfilled' && Array.isArray(notifRes.value?.items)) {
      patch.notifications = notifRes.value.items.map((n) => ({
        id: n.id,
        category: n.category || 'system',
        title: n.title,
        message: n.message,
        href: n.href,
        read: Boolean(n.read),
        createdAt: n.createdAt,
      }));
    }

    if (payRes.status === 'fulfilled' && Array.isArray(payRes.value?.items)) {
      patch.payments = payRes.value.items.map((p) => {
        const raw = p as typeof p & { orderId?: string };
        const resolvedId = raw.orderId || p.id || p.orderReference;
        return {
          id: resolvedId,
          orderId: resolvedId,
          orderReference: p.orderReference,
          userId: p.userId,
          itemId: p.contentId,
          itemTitle: p.itemTitle,
          itemType: p.itemType,
          paymentMethod: p.paymentMethod,
          originalAmountInr: p.originalAmountInr,
          discountInr: p.discountInr,
          couponCode: p.couponCode ?? undefined,
          amountInr: p.finalPayableInr,
          status:
            p.status === 'SUCCESS'
              ? 'Completed'
              : p.status === 'FAILED'
                ? 'Failed'
                : p.status === 'CANCELLED'
                  ? 'Cancelled'
                  : p.status === 'EXPIRED'
                    ? 'Expired'
                    : 'Pending',
          paidAt: p.createdAt,
          invoiceNumber: p.invoiceNumber ?? p.orderReference,
          isSimulated: !p.liveGatewayConfigured,
        };
      });
    }

    if (prefRes.status === 'fulfilled' && prefRes.value) {
      const pr = prefRes.value;
      if (pr.theme === 'dark' || pr.theme === 'light') {
        patch.theme = pr.theme;
        applyThemeToDocument(pr.theme);
      }
      patch.notificationSettings = {
        dailyStreakReminders: pr.dailyStreakReminders ?? true,
        interviewReportAlerts: pr.interviewReportAlerts ?? true,
        newTestReleases: pr.newTestReleases ?? true,
        weeklyProgressDigest: pr.weeklyProgressDigest ?? false,
      };
    }

    set(patch);
    saveState(extractPersisted(get()));
    lastBackendSyncAt = Date.now();
    lastBackendSyncUserId = activeUserId;
      } finally {
        inFlightBackendSync = null;
      }
    })();

    return inFlightBackendSync;
  },

  clearUserScopedState: () => {
    lastBackendSyncAt = 0;
    lastBackendSyncUserId = null;
    inFlightBackendSync = null;
    const preservedTheme = get().theme;
    const preservedSidebar = get().sidebarCollapsed;
    const nextState: PersistedAppData = {
      ...DEFAULT_PERSISTED,
      theme: preservedTheme,
      sidebarCollapsed: preservedSidebar,
    };
    set(nextState);
    saveState(nextState);
  },

  resetDemoProgress: () => {
    const preservedTheme = get().theme;
    storage.remove('app_state');
    const nextState: PersistedAppData = { ...DEFAULT_PERSISTED, theme: preservedTheme };
    set(nextState);
    saveState(nextState);
  },
}));

registerAuthLifecycleHooks({
  onAuthenticated: async () => {
    await useAppStore.getState().syncFromBackend();
  },
  onLoggedOut: () => {
    useAppStore.getState().clearUserScopedState();
  },
});
