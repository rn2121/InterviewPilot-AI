import { apiClient, getApiBaseUrl, tokenStorage, type BackendPageResponse } from './apiClient';

export interface PlatformOverviewStats {
  totalRegisteredUsers: number;
  activeUsers: number;
  newRegistrations: number;
  suspendedAccounts: number;
  collegeStudents: number;
  workingProfessionals: number;
  dailyActiveUsers: number;
  monthlyActiveUsers: number;
}

export interface RevenueOverviewStats {
  totalRevenueInr: number;
  periodRevenueInr: number;
  successfulTransactions: number;
  failedTransactions: number;
  activeSubscriptions: number;
  expiredSubscriptions: number;
  refundedTransactions: number;
  refundedAmountInr: number;
}

export interface LearningAnalyticsStats {
  totalDsaAttempts: number;
  problemsSolved: number;
  aptitudeAttempts: number;
  mockInterviewsCompleted: number;
  resumeAnalyses: number;
  contestParticipations: number;
  mostPopularSubjects: Array<{ topic: string; activityCount: number }>;
}

export interface PlatformHealthStats {
  applicationStatus: string;
  databaseConnected: boolean;
  aiProviderConfigured: boolean;
  aiActiveProvider: string;
  aiActiveModel: string;
  storageProvider: string;
  paymentProvider: string;
  adminBootstrapClosed: boolean;
  unreadAdminNotifications: number;
  recentSystemEvents: Array<{
    id: string;
    action: string;
    target_type: string;
    target_id: string;
    actor_email: string;
    created_at: string;
  }>;
}

export interface AdminDashboardResponse {
  range: string;
  from: string;
  to: string;
  platformOverview: PlatformOverviewStats;
  revenueOverview: RevenueOverviewStats;
  learningAnalytics: LearningAnalyticsStats;
  platformHealth: PlatformHealthStats;
}

export interface AdminUserRow {
  id: string;
  fullName: string;
  email: string;
  userType: string;
  roles: string[];
  status: 'ACTIVE' | 'SUSPENDED' | 'LOCKED' | 'DELETED' | string;
  subscriptionStatus: 'PRO' | 'FREE' | string;
  activePlanName: string;
  interviewCredits: number;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AdminUserDetailView {
  id: string;
  fullName: string;
  email: string;
  authProvider: string;
  status: string;
  emailVerified: boolean;
  roles: string[];
  permissions: string[];
  userType: string;
  education: string | null;
  collegeOrCompany: string | null;
  targetRole: string | null;
  experienceBand: string | null;
  preferredLanguage: string | null;
  interviewCredits: number;
  subscriptionStatus: string;
  activePlanName: string;
  subscriptionEndsAt: string | null;
  entitlements: Array<Record<string, unknown>>;
  dsaAttempts: number;
  dsaSolved: number;
  aptitudeAttempts: number;
  resumeDocumentsCount: number;
  latestResumeAtsScore: number | null;
  mockInterviewsCount: number;
  contestParticipationsCount: number;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface PermissionView {
  id: string;
  name: string;
  category: string;
  description: string;
}

export interface RoleWithPermissionsView {
  id: string;
  name: string;
  description: string;
  assignedUsersCount: number;
  permissions: string[];
}

export interface SupportNoteView {
  id: string;
  authorUserId: string | null;
  authorEmail: string | null;
  internalOnly: boolean;
  note: string;
  createdAt: string;
}

export interface SupportTicketView {
  id: string;
  userId: string | null;
  userEmail: string;
  userName: string | null;
  subject: string;
  category: string;
  priority: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'WAITING_FOR_USER' | 'RESOLVED' | 'CLOSED' | string;
  message: string;
  assignedToUserId: string | null;
  assignedToEmail: string | null;
  publicResponse: string | null;
  notes: SupportNoteView[];
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

export interface PlatformSettingView {
  key: string;
  value: string;
  category: string;
  description: string | null;
  updatedAt: string;
}

export interface AdminNotificationView {
  id: string;
  eventType: string;
  severity: string;
  title: string;
  message: string;
  targetType: string | null;
  targetId: string | null;
  read: boolean;
  createdAt: string;
}

export interface AdminAuditLogItem {
  id: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  ipAddress: string | null;
  correlationId: string | null;
  detailsJson: string | null;
  createdAt: string;
}

export interface AdminAnalyticsReportView {
  range: string;
  from: string;
  to: string;
  users: PlatformOverviewStats;
  revenue: RevenueOverviewStats;
  learning: LearningAnalyticsStats;
  registrationTrend: Array<{ label: string; count: number; amountInr: number }>;
  revenueTrend: Array<{ label: string; count: number; amountInr: number }>;
  couponPerformance: Array<Record<string, unknown>>;
}

export interface NamedCount {
  name: string;
  count: number;
  amountInr: number;
}

export interface BucketPoint {
  label: string;
  count: number;
  amountInr: number;
}

export interface FounderOverviewResponse {
  range: string;
  fromUtc: string;
  toUtc: string;
  displayTimezone: string;
  generatedAtUtc: string;
  totalRegisteredUsers: number;
  newUsersToday: number;
  newUsersThisWeek: number;
  newUsersThisMonth: number;
  dau: number;
  wau: number;
  mau: number;
  currentlyActiveUsers: number;
  activeWindowMinutes: number;
  totalPaidCustomers: number;
  totalFreeCustomers: number;
  activeSubscriptions: number;
  expiredSubscriptions: number;
  cancelledSubscriptions: number;
  successfulPayments: number;
  failedPayments: number;
  pendingPayments: number;
  refundedPayments: number;
  grossRevenueInr: number;
  refundedAmountInr: number;
  netRevenueInr: number;
  netRevenueDefinition: string;
  conversionRatePct: number;
}

export interface UserGrowthResponse {
  range: string;
  fromUtc: string;
  toUtc: string;
  totalUsers: number;
  activeAccounts: number;
  inactiveOrSuspendedAccounts: number;
  activeLast30Days: number;
  dormantUsers: number;
  paidCustomers: number;
  freeCustomers: number;
  retention7dPct: number;
  retention30dPct: number;
  registrationSources: NamedCount[];
  dailyRegistrations: BucketPoint[];
  weeklyRegistrations: BucketPoint[];
  monthlyRegistrations: BucketPoint[];
}

export interface RevenueAnalyticsResponse {
  range: string;
  fromUtc: string;
  toUtc: string;
  grossRevenueInr: number;
  periodGrossRevenueInr: number;
  refundedAmountInr: number;
  netRevenueInr: number;
  netRevenueDefinition: string;
  subscriptionRevenueInr: number;
  oneTimeRevenueInr: number;
  dailyRevenueTrend: BucketPoint[];
  paymentMethodDistribution: NamedCount[];
  reconciliationStatusCounts: NamedCount[];
  couponUsage: Array<Record<string, unknown>>;
}

export interface ProductEngagementResponse {
  range: string;
  fromUtc: string;
  toUtc: string;
  aptitudeStarted: number;
  aptitudeCompleted: number;
  coreSubjectProgressRecords: number;
  dsaProblemsAttempted: number;
  dsaSubmissionsTotal: number;
  dsaSubmissionsAccepted: number;
  mockInterviewsStarted: number;
  mockInterviewsCompleted: number;
  systemDesignSubmissions: number;
  resumeAnalysesCompleted: number;
  resumeBuilderDocuments: number;
  resumeExports: number;
  contestRegistrations: number;
  contestSubmissions: number;
  roadmapProgressRecords: number;
  mostUsedFeatures: NamedCount[];
  platformEventCounts: NamedCount[];
}

export interface PaymentSummaryResponse {
  successfulPayments: number;
  failedPayments: number;
  pendingPayments: number;
  refundedPayments: number;
  grossRevenueInr: number;
  refundedAmountInr: number;
  netRevenueInr: number;
  totalWebhookEvents: number;
  processedWebhookEvents: number;
  invalidOrFailedWebhookEvents: number;
  paymentMethodDistribution: NamedCount[];
  gatewayProviderDistribution: NamedCount[];
  recentTransactions: Array<Record<string, unknown>>;
}

export interface SystemHealthResponse {
  applicationStatus: string;
  generatedAtUtc: string;
  displayTimezone: string;
  database: {
    connected: boolean;
    databaseProduct: string;
    activeConnections: number;
    idleConnections: number;
    totalConnections: number;
    maxPoolSize: number;
    threadsAwaitingConnection: number;
  };
  httpTelemetry: {
    startedAt: string;
    uptimeSeconds: number;
    totalRequests: number;
    status2xxCount: number;
    status4xxCount: number;
    status5xxCount: number;
    errorRatePct: number;
    avgLatencyMs: number;
    p95LatencyMs: number;
    slowestEndpoints: Array<{
      endpoint: string;
      requestCount: number;
      errorCount: number;
      avgLatencyMs: number;
      maxLatencyMs: number;
    }>;
  };
  failedAuthLast24h: number;
  failedAuthLast7d: number;
  paymentWebhookFailuresLast7d: number;
  aiProviderConfigured: boolean;
  aiActiveProvider: string;
  storageProvider: string;
  paymentProvider: string;
  adminBootstrapClosed: boolean;
  scheduledJobs: Array<Record<string, unknown>>;
  externalMonitoringConfigured: boolean;
  externalMonitoringNote: string;
}

export const enterpriseAdminService = {
  getFounderOverview: (params?: { range?: string; from?: string; to?: string }) => {
    const qs = new URLSearchParams();
    if (params?.range) qs.set('range', params.range);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    return apiClient.get<FounderOverviewResponse>(`/api/v1/admin/dashboard/overview?${qs.toString()}`);
  },

  getFounderUserGrowth: (params?: { range?: string; from?: string; to?: string }) => {
    const qs = new URLSearchParams();
    if (params?.range) qs.set('range', params.range);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    return apiClient.get<UserGrowthResponse>(`/api/v1/admin/dashboard/user-growth?${qs.toString()}`);
  },

  getFounderRevenue: (params?: { range?: string; from?: string; to?: string }) => {
    const qs = new URLSearchParams();
    if (params?.range) qs.set('range', params.range);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    return apiClient.get<RevenueAnalyticsResponse>(`/api/v1/admin/dashboard/revenue?${qs.toString()}`);
  },

  getFounderEngagement: (params?: { range?: string; from?: string; to?: string }) => {
    const qs = new URLSearchParams();
    if (params?.range) qs.set('range', params.range);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    return apiClient.get<ProductEngagementResponse>(`/api/v1/admin/dashboard/engagement?${qs.toString()}`);
  },

  getFounderPaymentSummary: (limit = 60) =>
    apiClient.get<PaymentSummaryResponse>(`/api/v1/admin/dashboard/payment-summary?limit=${limit}`),

  getSystemHealth: () => apiClient.get<SystemHealthResponse>('/api/v1/admin/system-health'),

  downloadUsersCsv: async () => {
    const tokens = tokenStorage.get();
    const resp = await fetch(`${getApiBaseUrl()}/api/v1/admin/users/export.csv`, {
      headers: tokens?.accessToken ? { Authorization: `Bearer ${tokens.accessToken}` } : {},
    });
    if (!resp.ok) throw new Error('Unable to export users CSV');
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'interviewpilot-users.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  getDashboard: (params?: { range?: string; from?: string; to?: string }) => {
    const qs = new URLSearchParams();
    if (params?.range) qs.set('range', params.range);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    return apiClient.get<AdminDashboardResponse>(`/api/v1/admin/dashboard?${qs.toString()}`);
  },

  getAnalyticsReport: (params?: { range?: string; from?: string; to?: string }) => {
    const qs = new URLSearchParams();
    if (params?.range) qs.set('range', params.range);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    return apiClient.get<AdminAnalyticsReportView>(`/api/v1/admin/analytics/reports?${qs.toString()}`);
  },

  downloadAnalyticsCsv: async (range = '30d') => {
    const tokens = tokenStorage.get();
    const resp = await fetch(
      `${getApiBaseUrl()}/api/v1/admin/analytics/export.csv?range=${encodeURIComponent(range)}`,
      { headers: tokens?.accessToken ? { Authorization: `Bearer ${tokens.accessToken}` } : {} }
    );
    if (!resp.ok) throw new Error('Unable to export CSV report');
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `interviewpilot-analytics-${range}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  searchUsers: (params: {
    q?: string;
    role?: string;
    userType?: string;
    status?: string;
    subscription?: string;
    page?: number;
    size?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.role && params.role !== 'ALL') qs.set('role', params.role);
    if (params.userType && params.userType !== 'all') qs.set('userType', params.userType);
    if (params.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params.subscription && params.subscription !== 'ALL') qs.set('subscription', params.subscription);
    qs.set('page', String(params.page ?? 0));
    qs.set('size', String(params.size ?? 20));
    return apiClient.get<BackendPageResponse<AdminUserRow>>(`/api/v1/admin/users/search?${qs.toString()}`);
  },

  getUserDetail: (userId: string) =>
    apiClient.get<AdminUserDetailView>(`/api/v1/admin/users/${userId}`),

  updateUserStatus: (userId: string, status: 'ACTIVE' | 'SUSPENDED' | 'LOCKED') =>
    apiClient.patch(`/api/v1/admin/users/${userId}/status`, { status }),

  updateUserRoles: (userId: string, roles: string[]) =>
    apiClient.put(`/api/v1/admin/users/${userId}/roles`, { roles }),

  createStaffUser: (payload: {
    fullName: string;
    email: string;
    password: string;
    roles: string[];
  }) => apiClient.post<AdminUserRow>('/api/v1/admin/users/staff', payload),

  deleteUserWorkflow: (userId: string, payload: { reason: string; confirmed: boolean }) =>
    apiClient.post(`/api/v1/admin/users/${userId}/delete-workflow`, payload),

  listRoles: () => apiClient.get<RoleWithPermissionsView[]>('/api/v1/admin/roles'),

  listPermissions: () => apiClient.get<PermissionView[]>('/api/v1/admin/permissions'),

  updateRolePermissions: (roleId: string, permissionIds: string[]) =>
    apiClient.put<RoleWithPermissionsView>(`/api/v1/admin/roles/${roleId}/permissions`, {
      permissionIds,
    }),

  getContentSummary: () => apiClient.get<Record<string, number>>('/api/v1/admin/content/summary'),

  listContent: (domain: string) =>
    apiClient.get<Array<Record<string, unknown>>>(`/api/v1/admin/content/${domain}`),

  updateContentStatus: (domain: string, itemId: string, status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED') =>
    apiClient.patch(`/api/v1/admin/content/${domain}/${itemId}/status`, { status }),

  updateResumeTemplate: (templateId: string, payload: Record<string, unknown>) =>
    apiClient.patch(`/api/v1/admin/content/resume-templates/${templateId}`, payload),

  listContests: () => apiClient.get<Array<Record<string, unknown>>>('/api/v1/admin/contests/overview'),

  createContest: (payload: {
    title: string;
    description: string;
    startTimeIso: string;
    endTimeIso: string;
    difficultyMix?: string;
    problemIds?: string[];
    status?: string;
  }) => apiClient.post('/api/v1/admin/contests/schedule', payload),

  cancelContest: (contestId: string, reason: string) =>
    apiClient.post(`/api/v1/admin/contests/${contestId}/cancel`, { reason }),

  listPayments: (limit = 60) =>
    apiClient.get<Array<Record<string, unknown>>>(`/api/v1/admin/payments?limit=${limit}`),

  listSubscriptions: (limit = 60) =>
    apiClient.get<Array<Record<string, unknown>>>(`/api/v1/admin/subscriptions?limit=${limit}`),

  listPlans: () => apiClient.get<Array<Record<string, unknown>>>('/api/v1/admin/plans'),

  listCoupons: () => apiClient.get<Array<Record<string, unknown>>>('/api/v1/admin/coupons'),

  upsertCoupon: (payload: {
    code: string;
    description: string;
    discountType: 'PERCENTAGE' | 'FIXED';
    discountValue: number;
    minPurchaseAmount: number;
    maxDiscount?: number | null;
    maxRedemptions?: number | null;
    expiresAt: string;
    active: boolean;
  }) => apiClient.post('/api/v1/admin/coupons', payload),

  toggleCoupon: (couponId: string, active: boolean) =>
    apiClient.patch(`/api/v1/admin/coupons/${couponId}/toggle?active=${active}`),

  listSupportTickets: (status?: string) =>
    apiClient.get<SupportTicketView[]>(
      status && status !== 'ALL'
        ? `/api/v1/admin/support/tickets?status=${encodeURIComponent(status)}`
        : '/api/v1/admin/support/tickets'
    ),

  updateSupportTicket: (
    ticketId: string,
    payload: { status?: string; priority?: string; publicResponse?: string }
  ) => apiClient.patch<SupportTicketView>(`/api/v1/admin/support/tickets/${ticketId}`, payload),

  addSupportNote: (ticketId: string, payload: { note: string; internalOnly: boolean }) =>
    apiClient.post<SupportTicketView>(`/api/v1/admin/support/tickets/${ticketId}/notes`, payload),

  searchAuditLogs: (params?: { action?: string; targetType?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.action) qs.set('action', params.action);
    if (params?.targetType && params.targetType !== 'ALL') qs.set('targetType', params.targetType);
    qs.set('limit', String(params?.limit ?? 80));
    return apiClient.get<AdminAuditLogItem[]>(`/api/v1/admin/audit-logs/search?${qs.toString()}`);
  },

  listSettings: () => apiClient.get<PlatformSettingView[]>('/api/v1/admin/settings'),

  updateSetting: (key: string, value: string) =>
    apiClient.put<PlatformSettingView>(`/api/v1/admin/settings/${encodeURIComponent(key)}`, { value }),

  listNotifications: (limit = 20) =>
    apiClient.get<AdminNotificationView[]>(`/api/v1/admin/notifications?limit=${limit}`),

  markNotificationRead: (id: string) =>
    apiClient.patch(`/api/v1/admin/notifications/${id}/read`),

  getMfaStatus: () =>
    apiClient.get<{
      enabled: boolean;
      policyRequired: boolean;
      enrolledAt: string | null;
      remainingRecoveryCodes: number;
    }>('/api/v1/admin/auth/mfa/status'),

  beginMfaEnrollment: () =>
    apiClient.post<{
      secret: string;
      otpauthUri: string;
      issuer: string;
      accountName: string;
    }>('/api/v1/admin/auth/mfa/enroll'),

  confirmMfaEnrollment: (code: string) =>
    apiClient.post<{ recoveryCodes: string[] }>('/api/v1/admin/auth/mfa/confirm', { code }),

  disableMfa: (payload: { code?: string; recoveryCode?: string }) =>
    apiClient.post<{ message: string }>('/api/v1/admin/auth/mfa/disable', payload),

  regenerateMfaRecoveryCodes: (code: string) =>
    apiClient.post<{ recoveryCodes: string[] }>(
      '/api/v1/admin/auth/mfa/recovery-codes/regenerate',
      { code }
    ),
};
