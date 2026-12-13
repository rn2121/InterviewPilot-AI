import { apiClient, getApiBaseUrl, tokenStorage } from '@/services/apiClient';
import type { ResumeSummary } from '@/services/managerialInterviewService';

export type InterviewRoundType = 'DSA' | 'LLD' | 'HLD' | 'MANAGERIAL';

export interface StandardizedRoundDefinition {
  id: InterviewRoundType;
  name: string;
  subtitle: string;
  description: string;
  defaultDurationMinutes: number;
  difficultyLabel: string;
  evaluatedSkills: string[];
  formatSummary: string;
  workspaceMode: 'DSA_IDE' | 'LLD_DESIGN' | 'HLD_ARCHITECTURE' | 'MANAGERIAL_BEHAVIORAL';
}

export interface RoundProblemSpec {
  id: string;
  roundType: InterviewRoundType;
  title: string;
  difficulty: string;
  statement: string;
  examples: Array<{ input: string; output: string; explanation: string }>;
  constraints: string[];
  requirements: string[];
  scaleTargets: string[];
  starterCode: Record<string, string>;
  testCases: Array<{ input: string; expected: string }>;
  focusHints: string[];
}

export interface ActiveSessionSummary {
  id: string;
  roundType: InterviewRoundType;
  roleTitle: string;
  lifecycleState: string;
  startedAt: string;
}

export interface InterviewProviderStatus {
  llmConfigured: boolean;
  llmEngineMode: string;
  llmProviderLabel: string;
  backendVoiceConfigured: boolean;
  avatarConfigured: boolean;
  avatarProviderLabel: string;
}

export interface UnifiedReportSummary {
  id: string;
  interviewId: string;
  roundType: string;
  completedAt: string;
  durationSpentMinutes: number;
  overallScore: number;
  verdict: string;
  overallConfidence: string;
  engineMode: string;
  isSimulated: boolean;
  aiGeneratedDisclaimer: string;
  transcriptCount: number;
  codeSubmitted: boolean;
  strengths: string[];
  weaknesses: string[];
  recommendedImprovements: string[];
  missedOpportunities: string[];
  suggestedTopics: string[];
  integritySummary: {
    violationCount?: number;
    maxViolations?: number;
    terminatedByPolicy?: boolean;
    terminationReason?: string | null;
    events?: Array<{
      event_type: string;
      severity: string;
      violation_number: number;
      action_taken: string;
      created_at: string;
    }>;
  };
  workspaceSnapshot: Record<string, unknown>;
  observedEvidence: Array<{
    dimension: string;
    topic: string;
    quote: string;
    observation: string;
    signal: string;
  }>;
  dimensionScores: Array<{
    key: string;
    label: string;
    score: number;
    confidence: string;
    evidenceNote: string;
  }>;
  aiAssessmentSummary: string;
  config: {
    role: string;
    experience: string;
    type: string;
    difficulty: string;
    durationMinutes: number;
    language: string;
    avatarGender: string;
    topics: string[];
  };
  transcript?: Array<{
    id: string;
    sender: 'AI' | 'CANDIDATE';
    stage: string;
    content: string;
    created_at: string;
  }>;
}

export interface UnifiedEntryState {
  entryStep: 'RESUME_PENDING' | 'RESUME_CONFIRMATION' | 'ROUND_SELECTION';
  profileType: string;
  experienceBand: string;
  targetRole: string;
  preferredLanguage: string;
  resume: ResumeSummary | null;
  resumeConfirmed: boolean;
  rounds: StandardizedRoundDefinition[];
  activeSession: ActiveSessionSummary | null;
  providerStatus: InterviewProviderStatus;
  recentReports: UnifiedReportSummary[];
}

export interface UnifiedSessionOverview {
  id: string;
  role: string;
  experience: string;
  type: string;
  roundType: InterviewRoundType;
  difficulty: string;
  currentDifficulty: string;
  language: string;
  durationMinutes: number;
  avatarGender: 'female' | 'male';
  interviewerName: string;
  topics: string[];
  currentStage: string;
  status: string;
  lifecycleState: string;
  resumeId: string | null;
  violationCount: number;
  maxViolations: number;
  terminationReason: string | null;
  hintsRequested: number;
  codeExecutionsCount: number;
  preCheck: Record<string, unknown>;
  workspaceArtifact: Record<string, unknown>;
  activeProblem: RoundProblemSpec | null;
  startedAt: string;
  completedAt: string | null;
  messages: Array<{
    id: string;
    sender: 'AI' | 'CANDIDATE';
    stage: string;
    content: string;
    question_type?: string;
    topic?: string;
    difficulty?: string;
    created_at: string;
  }>;
}

export interface TurnDirectiveResponse {
  interviewId: string;
  turnId: string;
  turnNumber: number;
  duplicateIgnored: boolean;
  directive: {
    spokenText: string;
    intent: string;
    emotion: string;
    expression: string;
    interviewStage: string;
    followUpReason: string;
    expectedResponseType: string;
    evaluationMetadata: Record<string, unknown>;
    engineMode: string;
  };
}

export interface IntegrityEventResult {
  eventId?: string;
  interviewId: string;
  eventType: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  violationCount: number;
  maxViolations: number;
  remainingWarnings: number;
  actionTaken: 'LOGGED' | 'WARNING_ISSUED' | 'SESSION_TERMINATED' | 'SESSION_ALREADY_ENDED';
  sessionTerminated: boolean;
  terminationReason?: string;
  report?: UnifiedReportSummary;
}

export const realtimeInterviewService = {
  getEntryState: () => apiClient.get<UnifiedEntryState>('/api/v1/interviews/entry-state'),

  getCurrentResume: () => apiClient.get<ResumeSummary | null>('/api/v1/interviews/resume'),

  uploadResume: (file: File, onProgress?: (pct: number) => void): Promise<ResumeSummary> => {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      formData.append('file', file);
      const xhr = new XMLHttpRequest();
      const base = getApiBaseUrl();
      xhr.open('POST', `${base}/api/v1/interviews/resume`);
      const tokens = tokenStorage.get();
      if (tokens?.accessToken) {
        xhr.setRequestHeader('Authorization', `Bearer ${tokens.accessToken}`);
      }
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onProgress) {
          onProgress(Math.min(95, Math.round((ev.loaded / ev.total) * 100)));
        }
      };
      xhr.onload = () => {
        try {
          const parsed = JSON.parse(xhr.responseText);
          if (xhr.status >= 200 && xhr.status < 300 && parsed?.data) {
            onProgress?.(100);
            resolve(parsed.data as ResumeSummary);
          } else {
            reject(new Error(parsed?.error?.message || `Upload failed (HTTP ${xhr.status})`));
          }
        } catch {
          reject(new Error(`Unexpected response while uploading resume (HTTP ${xhr.status})`));
        }
      };
      xhr.onerror = () => reject(new Error('Network error while uploading resume.'));
      xhr.send(formData);
    });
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
    apiClient.put<ResumeSummary>(
      `/api/v1/interviews/resume/${encodeURIComponent(resumeId)}/confirm`,
      payload
    ),

  deleteResume: (resumeId: string) =>
    apiClient.delete<{ deleted: boolean }>(`/api/v1/interviews/resume/${encodeURIComponent(resumeId)}`),

  createSession: (payload: {
    roundType: InterviewRoundType;
    resumeId?: string;
    role?: string;
    difficulty?: string;
    durationMinutes?: number;
    language?: string;
    avatarGender?: 'female' | 'male';
    maxViolations?: number;
    abandonExisting?: boolean;
  }) =>
    apiClient.post<{
      interviewId: string;
      roundType: InterviewRoundType;
      lifecycleState: string;
      interviewerName: string;
      avatarGender: 'female' | 'male';
      durationMinutes: number;
      maxViolations: number;
      problem: RoundProblemSpec;
      resumeId: string;
    }>('/api/v1/interviews/sessions', payload),

  getSession: (interviewId: string) =>
    apiClient.get<UnifiedSessionOverview>(`/api/v1/interviews/${encodeURIComponent(interviewId)}`),

  startAfterPreCheck: (
    interviewId: string,
    payload: {
      rulesAcknowledged: boolean;
      screenShareActive: boolean;
      fullscreenActive: boolean;
      micPermission: string;
      cameraPermission: string;
      mandatoryScreenShare?: boolean;
    }
  ) =>
    apiClient.post<{
      interviewId: string;
      lifecycleState: string;
      alreadyStarted: boolean;
      openingTurn?: TurnDirectiveResponse;
      session: UnifiedSessionOverview;
    }>(`/api/v1/interviews/${encodeURIComponent(interviewId)}/start`, payload),

  submitTurn: (
    interviewId: string,
    payload: {
      candidateMessage: string;
      idempotencyKey?: string;
      codeSnippet?: string;
      workspaceArtifact?: Record<string, unknown>;
    }
  ) =>
    apiClient.post<TurnDirectiveResponse>(
      `/api/v1/interviews/${encodeURIComponent(interviewId)}/turns`,
      payload
    ),

  saveWorkspaceArtifact: (
    interviewId: string,
    payload: {
      language?: string;
      sourceCode?: string;
      designNotes?: string;
      nodes?: Array<Record<string, unknown>>;
      edges?: Array<Record<string, unknown>>;
      incrementHints?: boolean;
      incrementExecutions?: boolean;
    }
  ) =>
    apiClient.post<{ saved: boolean }>(
      `/api/v1/interviews/${encodeURIComponent(interviewId)}/workspace-artifact`,
      payload
    ),

  recordIntegrityEvent: (
    interviewId: string,
    payload: {
      eventType:
        | 'TAB_SWITCHED'
        | 'WINDOW_BLURRED'
        | 'FULLSCREEN_EXITED'
        | 'SCREEN_SHARE_STOPPED'
        | 'PERMISSION_LOST'
        | 'NETWORK_DISCONNECTED'
        | 'NETWORK_RECONNECTED';
      details?: Record<string, unknown>;
      strictScreenShareTermination?: boolean;
    }
  ) =>
    apiClient.post<IntegrityEventResult>(
      `/api/v1/interviews/${encodeURIComponent(interviewId)}/integrity-events`,
      payload
    ),

  pauseSession: (interviewId: string) =>
    apiClient.post<{ lifecycleState: string }>(`/api/v1/interviews/${encodeURIComponent(interviewId)}/pause`, {}),

  resumeSession: (interviewId: string) =>
    apiClient.post<{ lifecycleState: string }>(`/api/v1/interviews/${encodeURIComponent(interviewId)}/resume`, {}),

  abandonSession: (interviewId: string) =>
    apiClient.post<{ lifecycleState: string }>(`/api/v1/interviews/${encodeURIComponent(interviewId)}/abandon`, {}),

  completeSession: (
    interviewId: string,
    payload?: {
      durationSpentMinutes?: number;
      finalLanguage?: string;
      finalCode?: string;
      finalWorkspaceArtifact?: Record<string, unknown>;
    }
  ) =>
    apiClient.post<UnifiedReportSummary>(
      `/api/v1/interviews/${encodeURIComponent(interviewId)}/complete`,
      payload ?? {}
    ),

  getReportById: (reportId: string) =>
    apiClient.get<UnifiedReportSummary>(`/api/v1/interviews/reports/${encodeURIComponent(reportId)}`),

  getReportByInterviewId: (interviewId: string) =>
    apiClient.get<UnifiedReportSummary>(`/api/v1/interviews/${encodeURIComponent(interviewId)}/report`),
};
