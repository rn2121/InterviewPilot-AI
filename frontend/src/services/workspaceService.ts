import { apiClient } from '@/services/apiClient';

export type WorkspaceMode = 'STUDENT' | 'PROFESSIONAL';
export type StageStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'NEEDS_IMPROVEMENT';
export type HealthStatus = 'STRONG' | 'GOOD_PROGRESS' | 'NEEDS_IMPROVEMENT' | 'NOT_STARTED';
export type ModuleKey = 'HLD' | 'LLD' | 'CORE_SUBJECTS' | 'APTITUDE' | 'DSA';
export type TopicActionType = 'LEARN_PROGRESS' | 'LEARN_COMPLETE' | 'REVISION_COMPLETE' | 'TEST_RESULT';

export interface WorkspaceProfileSnapshot {
  fullName: string;
  email: string;
  profileType: string;
  experienceBand: string;
  designation: string;
  targetRole: string;
  collegeOrCompany: string;
  graduationYear: number | null;
  preferredLanguage: string;
  onboardingCompleted: boolean;
}

export interface PersonalizedStageView {
  id: string;
  stageNumber: number;
  title: string;
  description: string;
  learningObjectives: string[];
  estimatedDuration: string;
  completionPercent: number;
  status: StageStatus;
  statusReason: string | null;
  continueHref: string;
  continueLabel: string;
  checklist: string[];
  completedChecklist: string[];
  completedAt: string | null;
}

export interface PersonalizedRoadmapView {
  roadmapId: string;
  slug: string;
  title: string;
  subtitle: string;
  estimatedWeeks: number;
  totalStages: number;
  completedStages: number;
  remainingStages: number;
  progressPercent: number;
  resumeStageId: string | null;
  resumeStageTitle: string | null;
  resumeStageHref: string;
  stages: PersonalizedStageView[];
}

export interface ModuleHealthItem {
  moduleKey: ModuleKey | string;
  label: string;
  status: HealthStatus;
  progressPercent: number;
  accuracyPercent: number | null;
  completedCount: number;
  totalCount: number;
  summary: string;
  nextActionLabel: string;
  nextActionHref: string;
  hasEvidence: boolean;
}

export interface ImprovementSummaryView {
  overallCompletionPercent: number;
  completedStages: number;
  remainingStages: number;
  areas: ModuleHealthItem[];
  focusNextTitle: string;
  focusNextReason: string;
  focusNextHref: string;
  hasAssessmentHistory: boolean;
  dataTransparencyNote: string;
}

export interface AptitudeModuleMetrics {
  totalTopics: number;
  completedTopics: number;
  remainingTopics: number;
  totalTests: number;
  testsAttempted: number;
  testsRemaining: number;
  accuracyPercent: number | null;
  strongTopics: string[];
  weakTopics: string[];
  continueHref: string;
}

export interface CoreSubjectsModuleMetrics {
  totalSubjects: number;
  totalTopics: number;
  completedTopics: number;
  remainingTopics: number;
  progressPercent: number;
  progressBySubjectId: Record<string, number>;
  continueHref: string;
}

export interface DsaModuleMetrics {
  totalTopics: number;
  completedTopics: number;
  totalProblems: number;
  problemsSolved: number;
  problemsRemaining: number;
  totalSubmissions: number;
  acceptanceRatePercent: number | null;
  bookmarkedCount: number;
  solvedByDifficulty: Record<string, number>;
  totalByDifficulty: Record<string, number>;
  weakTopics: string[];
  continueHref: string;
}

export interface SystemDesignModuleMetrics {
  track: 'LLD' | 'HLD';
  totalTopics: number;
  completedTopics: number;
  totalConcepts: number;
  completedConcepts: number;
  practiceCompleted: number;
  totalPractice: number;
  revisionSessionsCount: number;
  progressPercent: number;
  continueHref: string;
}

export interface ModuleProgressBundle {
  aptitude: AptitudeModuleMetrics;
  coreSubjects: CoreSubjectsModuleMetrics;
  dsa: DsaModuleMetrics;
  lld: SystemDesignModuleMetrics;
  hld: SystemDesignModuleMetrics;
  mockInterviewsCompleted: number;
  mockInterviewAvgScore: number | null;
}

export interface ProfessionalHighlightsView {
  experienceTier: string;
  managerialEligible: boolean;
  hasUploadedResume: boolean;
  managerialInterviewsCompleted: number;
  latestManagerialScore: number | null;
  systemDesignCombinedPercent: number;
  interviewReadinessScore: number;
  nextHighImpactAction: string;
  nextHighImpactHref: string;
}

export interface ContinueLearningItem {
  id: string;
  moduleKey: ModuleKey | string;
  moduleLabel: string;
  title: string;
  progressPercent: number;
  status: string;
  lastActivityAt: string;
  href: string;
}

export interface WeeklyActivityDay {
  date: string;
  dayLabel: string;
  activitiesCount: number;
  topicsCompleted: number;
  assessmentsCount: number;
  practiceCount: number;
  minutesStudied: number;
}

export interface RecommendedStepItem {
  title: string;
  reason: string;
  moduleKey: string;
  actionKind: 'LEARN' | 'REVISION' | 'PRACTICE' | 'TEST' | 'INTERVIEW' | 'REPORTS' | string;
  ctaLabel: string;
  href: string;
}

export interface TopicNoteView {
  id: string;
  moduleKey: ModuleKey | string;
  topicKey: string;
  topicTitle: string;
  content: string;
  updatedAt: string;
}

export interface PersonalizedWorkspaceResponse {
  workspaceMode: WorkspaceMode;
  profile: WorkspaceProfileSnapshot;
  managerialEligible: boolean;
  roadmap: PersonalizedRoadmapView;
  improvementSummary: ImprovementSummaryView;
  modules: ModuleProgressBundle;
  professionalHighlights: ProfessionalHighlightsView | null;
  streakDays: number;
  totalPracticeMinutes: number;
  totalRevisionsCount: number;
  totalTopicsCompleted: number;
  totalTestsAttempted: number;
  overallPreparationPercent: number;
  continueLearning: ContinueLearningItem[];
  weeklyActivity: WeeklyActivityDay[];
  recommendedNextSteps: RecommendedStepItem[];
}

export interface TopicLearningProgressView {
  moduleKey: ModuleKey | string;
  topicKey: string;
  topicTitle: string;
  learnStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  revisionStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  revisionCount: number;
  testAttempts: number;
  bestTestScore: number | null;
  lastTestScore: number | null;
  completionStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'NEEDS_IMPROVEMENT' | 'COMPLETED';
  lastActivityAt: string;
}

export interface ModuleDetailProgressResponse {
  moduleKey: string;
  summary: ModuleHealthItem;
  aptitude: AptitudeModuleMetrics | null;
  coreSubjects: CoreSubjectsModuleMetrics | null;
  dsa: DsaModuleMetrics | null;
  systemDesign: SystemDesignModuleMetrics | null;
  topicProgress: TopicLearningProgressView[];
}

export interface TrendPoint {
  dateLabel: string;
  accuracyPercent: number | null;
  activityCount: number;
  minutesStudied: number;
}

export interface RecentActivityItem {
  id: string;
  type: string;
  title: string;
  subtitle: string;
  metric: string | null;
  href: string | null;
  createdAt: string;
}

export interface PersonalizedReportResponse {
  workspaceMode: WorkspaceMode;
  profile: WorkspaceProfileSnapshot;
  roadmap: PersonalizedRoadmapView;
  modules: ModuleProgressBundle;
  moduleHealth: ModuleHealthItem[];
  streakDays: number;
  totalPracticeMinutes: number;
  totalRevisionsCount: number;
  totalAssessmentsSubmitted: number;
  overallAssessmentAccuracy: number | null;
  strongTopics: string[];
  weakTopics: string[];
  improvementTrends: TrendPoint[];
  recentActivity: RecentActivityItem[];
  recommendedNextSteps: string[];
  hasSufficientHistory: boolean;
  honestyNote: string;
}

export const workspaceService = {
  getPersonalizedDashboard: () =>
    apiClient.get<PersonalizedWorkspaceResponse>('/api/v1/workspace/dashboard'),

  getModuleProgress: (moduleKey: ModuleKey) =>
    apiClient.get<ModuleDetailProgressResponse>(
      `/api/v1/workspace/modules/${encodeURIComponent(moduleKey)}/progress`
    ),

  listTopicProgress: (moduleKey?: ModuleKey) =>
    apiClient.get<TopicLearningProgressView[]>(
      moduleKey
        ? `/api/v1/workspace/topics/progress?moduleKey=${encodeURIComponent(moduleKey)}`
        : '/api/v1/workspace/topics/progress'
    ),

  recordTopicAction: (payload: {
    moduleKey: ModuleKey;
    topicKey: string;
    topicTitle?: string;
    actionType: TopicActionType;
    scorePercent?: number;
    notesReviewed?: string;
    durationSeconds?: number;
  }) => apiClient.post<TopicLearningProgressView>('/api/v1/workspace/topics/action', payload),

  getPersonalizedReport: () =>
    apiClient.get<PersonalizedReportResponse>('/api/v1/workspace/reports'),

  listNotes: (moduleKey?: ModuleKey, topicKey?: string) => {
    const params = new URLSearchParams();
    if (moduleKey) params.set('moduleKey', moduleKey);
    if (topicKey) params.set('topicKey', topicKey);
    const qs = params.toString();
    return apiClient.get<TopicNoteView[]>(
      qs ? `/api/v1/workspace/notes?${qs}` : '/api/v1/workspace/notes'
    );
  },

  saveNote: (payload: {
    moduleKey: ModuleKey;
    topicKey: string;
    topicTitle?: string;
    content: string;
  }) => apiClient.put<TopicNoteView>('/api/v1/workspace/notes', payload),

  deleteNote: (moduleKey: ModuleKey, topicKey: string) =>
    apiClient.delete<{ deleted: boolean }>(
      `/api/v1/workspace/notes?moduleKey=${encodeURIComponent(moduleKey)}&topicKey=${encodeURIComponent(topicKey)}`
    ),

  askLearningCompanion: (prompt: string) =>
    apiClient.post<{
      liveAiAvailable: boolean;
      providerStatus: string;
      prompt: string;
      answer: string;
      actionLabel: string;
      actionHref: string;
      disclaimer: string | null;
    }>('/api/v1/workspace/companion', { prompt }),
};
