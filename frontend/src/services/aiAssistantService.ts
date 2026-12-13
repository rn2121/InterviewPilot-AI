import { apiClient, getApiBaseUrl, tokenStorage } from '@/services/apiClient';
import type { DsaAssistMode } from '@/store/aiAssistantStore';

export interface AssistantStatusView {
  liveAiAvailable: boolean;
  provider: string;
  model: string;
  configuredProviders?: string[];
  configWarning?: string | null;
  hasUploadedResume: boolean;
  resumeFilename: string | null;
  hasPersonalizedRoadmap: boolean;
  profileType: string;
  targetRole: string;
  experienceBand: string;
  preferredLanguage: string;
}

export interface RecommendedLink {
  label: string;
  href: string;
  module: string;
}

export interface DsaHelpResponse {
  conversationId: string | null;
  mode: string;
  problemTitle: string;
  language: string;
  liveAiAvailable: boolean;
  providerStatus: string;
  disclaimer: string | null;
  explanation: string;
  hints: string[];
  edgeCases: string[];
  algorithmSteps: string[];
  codeSnippet: string | null;
  lineByLineNotes: string[];
  timeComplexity: string;
  spaceComplexity: string;
  debugDiagnosis: string | null;
  verificationDisclaimer: string;
}

export interface ExtractedResumeFacts {
  currentRole: string;
  totalExperience: string;
  companies: string[];
  languages: string[];
  frameworks: string[];
  databases: string[];
  cloudAndInfra: string[];
  tools: string[];
  projects: string[];
  achievements: string[];
  educationNote: string;
  missingDetails: string[];
}

export interface ResumeAnalysisReportView {
  resumeId: string;
  filename: string;
  status: string;
  uploadedAt: string;
  liveAiAvailable: boolean;
  providerStatus: string;
  disclaimer: string | null;
  extractedFacts: ExtractedResumeFacts;
  resumeSummary: string;
  strengths: string[];
  missingSkills: string[];
  improvementSuggestions: string[];
  projectImprovementSuggestions: string[];
  technicalSkillRecommendations: string[];
  experienceDescriptionImprovements: string[];
  suggestedTargetRoles: string[];
  interviewPrepRecommendations: string[];
  nextLinks: RecommendedLink[];
}

export interface ResumeInterviewQuestionItem {
  category: string;
  question: string;
  groundedFact: string;
  followUp: string;
}

export interface ResumeInterviewQuestionsResponse {
  resumeId: string;
  liveAiAvailable: boolean;
  providerStatus: string;
  disclaimer: string | null;
  questions: ResumeInterviewQuestionItem[];
}

export interface PersonalizedStageView {
  id: string;
  order: number;
  title: string;
  category: string;
  estimatedEffort: string;
  objective: string;
  topics: string[];
  practiceQuestions: string[];
  revisionMilestone: string;
  mockInterviewMilestone: string;
  recommendedProject: string;
  completionCriteria: string;
  actionHref: string;
  completed: boolean;
}

export interface PersonalizedRoadmapView {
  id: string;
  profileType: string;
  experienceLevel: string | null;
  targetRole: string;
  primaryLanguage: string;
  summary: string;
  usedResumeContext: boolean;
  liveAiAvailable: boolean;
  generationSource: string;
  disclaimer: string | null;
  completedStages: number;
  totalStages: number;
  progressPercent: number;
  stages: PersonalizedStageView[];
  recommendedNextSteps: string[];
  updatedAt: string;
}

export const aiAssistantService = {
  getStatus: () => apiClient.get<AssistantStatusView>('/api/v1/assistant/status'),

  dsaHelp: (payload: {
    mode: DsaAssistMode;
    problemId?: string;
    problemStatement?: string;
    language?: string;
    userCode?: string;
    customInput?: string;
    compilerOutput?: string;
    executionStatus?: string;
  }) => apiClient.post<DsaHelpResponse>('/api/v1/assistant/dsa-help', payload, { timeoutMs: 30_000 }),

  getResumeAnalysis: () =>
    apiClient.get<ResumeAnalysisReportView | null>('/api/v1/assistant/resume/analysis'),

  uploadResume: async (file: File): Promise<ResumeAnalysisReportView> => {
    const formData = new FormData();
    formData.append('file', file);
    const tokens = tokenStorage.get();
    const res = await fetch(`${getApiBaseUrl()}/api/v1/assistant/resume/upload`, {
      method: 'POST',
      headers: tokens?.accessToken ? { Authorization: `Bearer ${tokens.accessToken}` } : undefined,
      body: formData,
    });
    const json = await res.json();
    if (!res.ok || json.success === false) {
      throw new Error(json?.error?.message || json?.message || 'Resume upload failed');
    }
    return json.data as ResumeAnalysisReportView;
  },

  confirmResume: (
    resumeId: string,
    payload: {
      currentRole?: string;
      totalExperience?: string;
      companies?: string[];
      skills?: string[];
      projects?: string[];
      achievements?: string[];
      educationNote?: string;
    }
  ) =>
    apiClient.put<ResumeAnalysisReportView>(
      `/api/v1/assistant/resume/${encodeURIComponent(resumeId)}/confirm`,
      payload
    ),

  deleteResume: (resumeId: string) =>
    apiClient.delete<{ deleted: boolean }>(
      `/api/v1/assistant/resume/${encodeURIComponent(resumeId)}`
    ),

  generateResumeInterviewQuestions: (focusRound = 'MIXED') =>
    apiClient.post<ResumeInterviewQuestionsResponse>(
      '/api/v1/assistant/resume/interview-questions',
      { focusRound }
    ),

  getPersonalizedRoadmap: () =>
    apiClient.get<PersonalizedRoadmapView | null>('/api/v1/assistant/roadmap'),

  generatePersonalizedRoadmap: (payload?: {
    targetRole?: string;
    experienceLevel?: string;
    primaryLanguage?: string;
    focusGoals?: string[];
    weeklyHours?: number;
  }) =>
    apiClient.post<PersonalizedRoadmapView>(
      '/api/v1/assistant/roadmap/generate',
      payload ?? {},
      { timeoutMs: 30_000 }
    ),

  toggleRoadmapStage: (stageId: string, completed: boolean) =>
    apiClient.post<PersonalizedRoadmapView>(
      `/api/v1/assistant/roadmap/stages/${encodeURIComponent(stageId)}/toggle`,
      { completed }
    ),

  reorderRoadmapStages: (orderedStageIds: string[]) =>
    apiClient.put<PersonalizedRoadmapView>('/api/v1/assistant/roadmap/reorder', {
      orderedStageIds,
    }),
};
