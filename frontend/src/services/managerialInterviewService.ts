import { apiClient, ApiClientError, getApiBaseUrl, tokenStorage } from '@/services/apiClient';
import type { UserProfile } from '@/types';

export interface ManagerialEligibility {
  eligible: boolean;
  profileType: string;
  experienceBand: string;
  normalizedExperienceTier: string | null;
  reason: string;
  liveAiConfigured: boolean;
  activeProvider: string;
  requireLiveProvider: boolean;
}

export interface ProfessionalProfile {
  currentRole: string;
  previousRoles: string[];
  totalExperience: string;
  companies: string[];
  jobTitles: string[];
  careerProgression: string;
}

export interface TechnicalBackground {
  languages: string[];
  frameworks: string[];
  databases: string[];
  cloudPlatforms: string[];
  infrastructure: string[];
  tools: string[];
}

export interface ProjectSummary {
  name: string;
  description: string;
  technicalContributions: string[];
  architectureDecisions: string[];
  challenges: string[];
  outcomes: string[];
}

export interface OwnershipLeadership {
  featuresOwned: string[];
  teamCollaboration: string[];
  mentorship: string[];
  crossFunctionalWork: string[];
  technicalDecisions: string[];
  conflictResolution: string[];
  productionResponsibility: string[];
  hasPeopleManagementSignals: boolean;
}

export interface AchievementItem {
  statement: string;
  category: string;
  metric: string;
  needsClarification: boolean;
}

export interface DiscussionArea {
  topic: string;
  reason: string;
  category: string;
}

export interface ResumeProfileData {
  professionalProfile: ProfessionalProfile;
  technicalBackground: TechnicalBackground;
  projects: ProjectSummary[];
  ownershipLeadership: OwnershipLeadership;
  achievements: AchievementItem[];
  potentialDiscussionAreas: DiscussionArea[];
  explicitFacts: string[];
  inferencesNeedingConfirmation: string[];
  missingInformation: string[];
}

export interface ResumeSummary {
  id: string;
  originalFilename: string;
  fileExtension: string;
  fileSizeBytes: number;
  status: string;
  confirmed: boolean;
  extractedCharCount: number;
  uploadedAt: string | null;
  confirmedAt: string | null;
  expiresAt: string | null;
  parsedProfile: ResumeProfileData;
  confirmedProfile: ResumeProfileData | null;
  analysisSource: string;
  privacyNotice: string;
}

export interface ManagerialMessage {
  turnIndex: number;
  sender: 'INTERVIEWER' | 'CANDIDATE' | string;
  stage: string;
  messageText: string;
  createdAt: string;
}

export interface ManagerialSession {
  interviewId: string;
  resumeId: string | null;
  status: string;
  difficulty: 'Moderate' | 'Advanced' | string;
  durationMinutes: number;
  targetRole: string;
  verifiedExperienceBand: string;
  resumeExperienceSummary: string;
  avatarGender: 'female' | 'male';
  interviewerName: string;
  currentCategory: string;
  questionsAsked: number;
  recommendedMaxQuestions: number;
  hasPeopleManagementSignals: boolean;
  engineMode: string;
  liveAiActive: boolean;
  providerNotice: string;
  startedAt: string | null;
  completedAt: string | null;
  currentQuestion: string;
  categoriesCovered: string[];
  transcript: ManagerialMessage[];
}

export interface ManagerialTurnResult {
  interviewId: string;
  turnIndex: number;
  previousCategory: string;
  currentCategory: string;
  question: string;
  interviewerReaction: string;
  probingMetricOrClaim: boolean;
  questionsAsked: number;
  recommendedMaxQuestions: number;
  readyToComplete: boolean;
  engineMode: string;
  liveAiActive: boolean;
}

export interface OverallPerformanceMetrics {
  overallScore: number;
  communicationScore: number;
  observableConfidenceScore: number;
  clarityScore: number;
  structuredThinkingScore: number;
  ownershipScore: number;
  problemSolvingScore: number;
  leadershipCollaborationScore: number;
  decisionMakingScore: number;
  summary: string;
  evaluationBasisNote: string;
}

export interface CategoryEvaluation {
  category: string;
  score: number;
  covered: boolean;
  assessment: string;
  keyEvidence: string;
}

export interface StrengthItem {
  title: string;
  evidenceFromInterview: string;
  whyItMatters: string;
}

export interface ImprovementArea {
  area: string;
  issueType: string;
  observation: string;
  actionableAdvice: string;
}

export interface ResumeFinding {
  claimOrTopic: string;
  status: 'ADEQUATELY_EXPLAINED' | 'NEEDS_MORE_DETAIL' | 'CLARIFICATION_RECOMMENDED' | 'NOT_DISCUSSED' | string;
  discussionSummary: string;
  followUpRecommendation: string;
}

export interface SuggestedBetterAnswer {
  questionAsked: string;
  category: string;
  whatWasMissing: string;
  starStructureGuide: string;
  improvedSampleAnswer: string;
  additionalInfoToConsider: string[];
}

export interface FinalPreparationPlan {
  topicsToImprove: string[];
  recommendedPracticeQuestions: string[];
  suggestedFollowUpInterviews: string[];
  actionableNextSteps: string[];
}

export interface ManagerialReportPayload {
  overallPerformance: OverallPerformanceMetrics;
  categoryEvaluations: CategoryEvaluation[];
  strengths: StrengthItem[];
  areasOfImprovement: ImprovementArea[];
  resumeBasedFindings: ResumeFinding[];
  suggestedBetterAnswers: SuggestedBetterAnswer[];
  preparationPlan: FinalPreparationPlan;
}

export interface ManagerialReportResponse {
  reportId: string;
  interviewId: string;
  resumeId: string | null;
  targetRole: string;
  verifiedExperienceBand: string;
  difficulty: string;
  durationMinutes: number;
  overallScore: number;
  engineMode: string;
  liveAiActive: boolean;
  completedAt: string;
  createdAt: string;
  report: ManagerialReportPayload;
  transcript: ManagerialMessage[];
}

export interface ManagerialReportListItem {
  reportId: string;
  interviewId: string;
  targetRole: string;
  verifiedExperienceBand: string;
  difficulty: string;
  overallScore: number;
  summary: string;
  createdAt: string;
}

export const MANAGERIAL_CATEGORIES = [
  'Professional Introduction',
  'Project Deep Dive',
  'Ownership & Accountability',
  'Leadership & Collaboration',
  'Behavioral Scenarios',
  'Technical Management & Decision-Making',
  'Career Motivation',
] as const;

/**
 * Synchronous zero-flash frontend check used ONLY alongside authoritative backend
 * `/api/v1/interviews/managerial/eligibility` verification.
 * Ensures College Students NEVER see Managerial UI elements even while loading.
 */
export function isClientWorkingProfessional(user: UserProfile | null | undefined): boolean {
  if (!user) return false;
  const pt = (user.profileType ?? '').toLowerCase();
  const exp = (user.experienceBand ?? '').toLowerCase();
  if (pt.includes('college') || pt.includes('student') || pt === 'fresher') return false;
  if (exp === 'fresher' || exp.includes('student') || exp.includes('college')) return false;
  return pt.includes('working professional') || pt.includes('experienced');
}

export const managerialInterviewService = {
  getEligibility(): Promise<ManagerialEligibility> {
    return apiClient.get<ManagerialEligibility>('/api/v1/interviews/managerial/eligibility');
  },

  getCurrentResume(): Promise<ResumeSummary | null> {
    return apiClient.get<ResumeSummary | null>('/api/v1/interviews/managerial/resumes/current');
  },

  /**
   * Uploads PDF/DOCX resume directly to backend private storage with real XHR progress tracking.
   * NEVER stores resume bytes or parsed content in localStorage.
   */
  uploadResume(file: File, onProgress?: (pct: number) => void): Promise<ResumeSummary> {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      formData.append('file', file);

      const xhr = new XMLHttpRequest();
      const baseUrl = getApiBaseUrl();
      xhr.open('POST', `${baseUrl}/api/v1/interviews/managerial/resumes`, true);

      const tokens = tokenStorage.get();
      if (tokens?.accessToken) {
        xhr.setRequestHeader('Authorization', `Bearer ${tokens.accessToken}`);
      }

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && onProgress) {
          onProgress(Math.min(95, Math.round((evt.loaded / evt.total) * 100)));
        }
      };

      xhr.onload = () => {
        if (onProgress) onProgress(100);
        try {
          const parsed = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300 && parsed.success && parsed.data) {
            resolve(parsed.data as ResumeSummary);
            return;
          }
          reject(
            new ApiClientError({
              status: xhr.status,
              code: parsed?.error?.code ?? 'UPLOAD_FAILED',
              message:
                parsed?.error?.message ??
                'Unable to upload and analyze resume. Please verify the file is a readable PDF or DOCX.',
            })
          );
        } catch {
          reject(
            new ApiClientError({
              status: xhr.status,
              code: 'UPLOAD_FAILED',
              message: 'Unexpected server response while uploading resume.',
            })
          );
        }
      };

      xhr.onerror = () => {
        reject(
          new ApiClientError({
            status: 0,
            code: 'NETWORK_ERROR',
            message: 'Network error while uploading resume. Please try again.',
          })
        );
      };

      xhr.send(formData);
    });
  },

  confirmResume(resumeId: string, confirmedProfile: ResumeProfileData): Promise<ResumeSummary> {
    return apiClient.put<ResumeSummary>(
      `/api/v1/interviews/managerial/resumes/${encodeURIComponent(resumeId)}/confirm`,
      { confirmedProfile }
    );
  },

  deleteResume(resumeId: string): Promise<{ resumeId: string; deleted: boolean }> {
    return apiClient.delete<{ resumeId: string; deleted: boolean }>(
      `/api/v1/interviews/managerial/resumes/${encodeURIComponent(resumeId)}`
    );
  },

  startSession(payload: {
    resumeId: string;
    difficulty: 'Moderate' | 'Advanced';
    durationMinutes: 20 | 30 | 45;
    targetRole: string;
    avatarGender: 'female' | 'male';
    interviewerName?: string;
  }): Promise<ManagerialSession> {
    return apiClient.post<ManagerialSession>('/api/v1/interviews/managerial/sessions', payload);
  },

  getSession(interviewId: string): Promise<ManagerialSession> {
    return apiClient.get<ManagerialSession>(
      `/api/v1/interviews/managerial/sessions/${encodeURIComponent(interviewId)}`
    );
  },

  submitTurn(interviewId: string, answer: string): Promise<ManagerialTurnResult> {
    return apiClient.post<ManagerialTurnResult>(
      `/api/v1/interviews/managerial/sessions/${encodeURIComponent(interviewId)}/turns`,
      { answer }
    );
  },

  completeSession(interviewId: string): Promise<ManagerialReportResponse> {
    return apiClient.post<ManagerialReportResponse>(
      `/api/v1/interviews/managerial/sessions/${encodeURIComponent(interviewId)}/complete`,
      {}
    );
  },

  listReports(): Promise<ManagerialReportListItem[]> {
    return apiClient.get<ManagerialReportListItem[]>('/api/v1/interviews/managerial/reports');
  },

  getReport(reportId: string): Promise<ManagerialReportResponse> {
    return apiClient.get<ManagerialReportResponse>(
      `/api/v1/interviews/managerial/reports/${encodeURIComponent(reportId)}`
    );
  },
};
