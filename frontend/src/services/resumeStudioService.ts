import { apiClient, ApiClientError, getApiBaseUrl, tokenStorage } from './apiClient';

export interface PersonalInfo {
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
  portfolio: string;
}

export interface WorkExperienceItem {
  id: string;
  company: string;
  role: string;
  location: string;
  startDate: string;
  endDate: string;
  current: boolean;
  bullets: string[];
}

export interface EducationItem {
  id: string;
  institution: string;
  degree: string;
  fieldOfStudy: string;
  location: string;
  startDate: string;
  endDate: string;
  gpa: string;
  coursework: string[];
}

export interface SkillGroup {
  id: string;
  category: string;
  skills: string[];
}

export interface ProjectItem {
  id: string;
  name: string;
  role: string;
  techStack: string;
  link: string;
  startDate: string;
  endDate: string;
  bullets: string[];
}

export interface CertificationItem {
  id: string;
  name: string;
  issuer: string;
  issueDate: string;
  credentialUrl: string;
}

export interface AchievementItem {
  id: string;
  title: string;
  description: string;
  date: string;
}

export interface PublicationItem {
  id: string;
  title: string;
  venue: string;
  date: string;
  link: string;
}

export interface AdditionalInfoItem {
  id: string;
  label: string;
  value: string;
}

export interface ResumeStructuredData {
  personalInfo: PersonalInfo;
  professionalSummary: string;
  workExperience: WorkExperienceItem[];
  education: EducationItem[];
  technicalSkills: SkillGroup[];
  projects: ProjectItem[];
  certifications: CertificationItem[];
  achievements: AchievementItem[];
  publications: PublicationItem[];
  additionalInfo: AdditionalInfoItem[];
}

export interface ResumeStyleConfig {
  accentColor: string;
  fontFamily: string;
  fontSize: 'COMPACT' | 'STANDARD' | 'COMFORTABLE' | string;
  spacing: 'TIGHT' | 'BALANCED' | 'RELAXED' | string;
  showSectionDividers: boolean;
  compactHeader: boolean;
  pageBreakBeforeSections: string[];
}

export interface ResumeTemplateView {
  id: string;
  name: string;
  shortDescription: string;
  category: string;
  candidateLevel: string;
  layoutType: string;
  atsCompatibility: 'HIGH_ATS' | 'GOOD_ATS' | 'CREATIVE_ATS_WARNING' | string;
  atsScoreRating: number;
  atsNotes: string;
  filterTags: string[];
  defaultAccent: string;
  defaultFont: string;
  isPremium: boolean;
  unlocked: boolean;
  sortOrder: number;
}

export interface ResumeSummaryCard {
  id: string;
  title: string;
  targetRole: string;
  experienceMode: 'FRESHER' | 'EXPERIENCED' | string;
  templateId: string;
  templateName: string;
  sourceType: 'UPLOADED' | 'BUILDER' | 'DUPLICATED' | string;
  originalFileName: string | null;
  parsedConfirmed: boolean;
  latestAtsScore: number | null;
  pendingSuggestionsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AtsCriterionScore {
  key: string;
  label: string;
  score: number;
  maxScore: number;
  status: 'STRONG' | 'GOOD' | 'NEEDS_WORK' | string;
  explanation: string;
}

export interface SectionScoreItem {
  sectionKey: string;
  sectionLabel: string;
  score: number;
  status: 'STRONG' | 'GOOD' | 'NEEDS_WORK' | string;
  summary: string;
}

export interface KeywordAnalysisView {
  existingKeywords: string[];
  missingKeywordsToVerify: string[];
  overusedKeywords: string[];
  technicalSkillsDetected: string[];
  domainTermsDetected: string[];
  strongActionVerbsUsed: string[];
  weakPhrasesDetected: string[];
}

export interface SectionSuggestionView {
  id: string;
  sectionKey: string;
  sectionLabel: string;
  priority: 'HIGH' | 'MEDIUM' | 'LOW' | string;
  currentContent: string | null;
  detectedIssues: string[];
  explanation: string;
  suggestedImprovement: string;
  suggestedReplacement: string | null;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'EDITED' | string;
  appliedContent: string | null;
}

export interface ResumeAnalysisView {
  id: string;
  resumeId: string;
  analysisMode: 'AI_ENHANCED' | 'DETERMINISTIC_ONLY' | string;
  liveAiUsed: boolean;
  aiProvider: string | null;
  aiModel: string | null;
  atsScore: number;
  atsBreakdown: AtsCriterionScore[];
  sectionScores: SectionScoreItem[];
  strengths: string[];
  criticalIssues: string[];
  improvementOpportunities: string[];
  keywordAnalysis: KeywordAnalysisView;
  formattingIssues: string[];
  recommendedNextSteps: string[];
  executiveSummary: string;
  methodologyNote: string;
  providerNotice: string | null;
  suggestions: SectionSuggestionView[];
  createdAt: string;
}

export interface JdMatchView {
  id: string;
  resumeId: string;
  targetRole: string;
  jobDescriptionPreview: string;
  relevanceScore: number;
  keywordCoveragePercent: number;
  matchingSkills: string[];
  missingUnverifiedSkills: string[];
  relevantExperience: string[];
  experienceGaps: string[];
  recommendedImprovements: string[];
  analysisMode: 'AI_ENHANCED' | 'DETERMINISTIC_ONLY' | string;
  liveAiUsed: boolean;
  providerNotice: string | null;
  createdAt: string;
}

export interface ResumeDetailView {
  id: string;
  title: string;
  targetRole: string;
  experienceMode: 'FRESHER' | 'EXPERIENCED' | string;
  templateId: string;
  sourceType: string;
  originalFileName: string | null;
  originalFileSize: number | null;
  hasOriginalFile: boolean;
  parsedConfirmed: boolean;
  parsingWarnings: string[];
  structuredData: ResumeStructuredData;
  styleConfig: ResumeStyleConfig;
  sectionOrder: string[];
  latestAtsScore: number | null;
  latestAnalysisId: string | null;
  parentVersionId: string | null;
  createdAt: string;
  updatedAt: string;
  latestAnalysis: ResumeAnalysisView | null;
  recentJdMatches: JdMatchView[];
}

export interface ResumeUploadParseResponse {
  resume: ResumeDetailView;
  extractedCharCount: number;
  requiresConfirmation: boolean;
  confirmationNotice: string;
  parsingWarnings: string[];
}

export interface ResumeVersionComparisonView {
  left: ResumeSummaryCard;
  right: ResumeSummaryCard;
  atsScoreDelta: number | null;
  onlyInLeftSkills: string[];
  onlyInRightSkills: string[];
  sharedSkills: string[];
  leftExperienceCount: number;
  rightExperienceCount: number;
  leftProjectCount: number;
  rightProjectCount: number;
  sectionOrderDifferences: string[];
  keyDifferences: string[];
}

export interface AiRewriteRequest {
  sectionKey: string;
  action:
    | 'IMPROVE_WRITING'
    | 'REWRITE_PROFESSIONALLY'
    | 'MAKE_CONCISE'
    | 'IMPROVE_ACTION_VERBS'
    | 'IMPROVE_TECHNICAL'
    | 'HIGHLIGHT_ACHIEVEMENTS'
    | 'IMPROVE_KEYWORDS';
  originalText: string;
  targetRole?: string;
  contextKeywords?: string;
}

export interface AiRewriteResponse {
  sectionKey: string;
  action: string;
  originalText: string;
  suggestedText: string;
  liveAiUsed: boolean;
  providerStatus: string;
  providerNotice: string | null;
  metricsToConfirm: string[];
  factPreservationNote: string;
}

export interface AiProviderStatusBanner {
  liveAiConfigured: boolean;
  activeProvider: string;
  activeModel: string;
  statusMessage: string;
}

export interface PersonalizedRecommendation {
  id: string;
  severity: 'HIGH' | 'MEDIUM' | 'TIP' | string;
  title: string;
  description: string;
  resumeId: string | null;
  actionLabel: string;
  actionRoute: string;
}

export interface ResumeStudioDashboardView {
  totalSavedResumes: number;
  latestAtsScore: number | null;
  lastModifiedResumeTitle: string | null;
  lastModifiedResumeId: string | null;
  lastModifiedAt: string | null;
  totalPendingImprovements: number;
  targetJobRole: string;
  experienceMode: 'FRESHER' | 'EXPERIENCED' | string;
  isProSubscriber: boolean;
  aiStatus: AiProviderStatusBanner;
  recentResumes: ResumeSummaryCard[];
  recommendations: PersonalizedRecommendation[];
}

export const EMPTY_RESUME_DATA: ResumeStructuredData = {
  personalInfo: {
    fullName: '',
    headline: '',
    email: '',
    phone: '',
    location: '',
    linkedin: '',
    github: '',
    portfolio: '',
  },
  professionalSummary: '',
  workExperience: [],
  education: [],
  technicalSkills: [],
  projects: [],
  certifications: [],
  achievements: [],
  publications: [],
  additionalInfo: [],
};

export const DEFAULT_STYLE_CONFIG: ResumeStyleConfig = {
  accentColor: '#6D28D9',
  fontFamily: 'Inter',
  fontSize: 'STANDARD',
  spacing: 'BALANCED',
  showSectionDividers: true,
  compactHeader: false,
  pageBreakBeforeSections: [],
};

async function downloadExportFile(resumeId: string, format: 'pdf' | 'docx', fallbackName: string): Promise<void> {
  const tokens = tokenStorage.get();
  const url = `${getApiBaseUrl()}/api/v1/resume-studio/resumes/${resumeId}/export/${format}`;
  const headers: Record<string, string> = {};
  if (tokens?.accessToken) {
    headers['Authorization'] = `Bearer ${tokens.accessToken}`;
  }
  const resp = await fetch(url, { method: 'GET', headers });
  if (!resp.ok) {
    const errJson = (await resp.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    throw new ApiClientError({
      status: resp.status,
      code: errJson?.error?.code ?? `HTTP_${resp.status}`,
      message: errJson?.error?.message ?? `Failed to export ${format.toUpperCase()} file`,
    });
  }
  const blob = await resp.blob();
  const disposition = resp.headers.get('content-disposition') ?? '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] ?? `${fallbackName}.${format}`;

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export const resumeStudioService = {
  getDashboard: () => apiClient.get<ResumeStudioDashboardView>('/api/v1/resume-studio/dashboard'),

  listTemplates: (filter?: string) =>
    apiClient.get<ResumeTemplateView[]>(
      filter && filter !== 'All'
        ? `/api/v1/resume-studio/templates?filter=${encodeURIComponent(filter)}`
        : '/api/v1/resume-studio/templates'
    ),

  listResumes: () => apiClient.get<ResumeSummaryCard[]>('/api/v1/resume-studio/resumes'),

  createResume: (payload: {
    title: string;
    targetRole?: string;
    experienceMode?: string;
    templateId?: string;
    structuredData?: ResumeStructuredData;
    styleConfig?: ResumeStyleConfig;
    sectionOrder?: string[];
  }) => apiClient.post<ResumeDetailView>('/api/v1/resume-studio/resumes', payload),

  uploadResume: (file: File, targetRole?: string) => {
    const fd = new FormData();
    fd.append('file', file);
    const query = targetRole ? `?targetRole=${encodeURIComponent(targetRole)}` : '';
    return apiClient.postFormData<ResumeUploadParseResponse>(
      `/api/v1/resume-studio/resumes/upload${query}`,
      fd,
      { timeoutMs: 45_000 }
    );
  },

  getResume: (resumeId: string) =>
    apiClient.get<ResumeDetailView>(`/api/v1/resume-studio/resumes/${resumeId}`),

  updateResume: (
    resumeId: string,
    payload: {
      title?: string;
      targetRole?: string;
      experienceMode?: string;
      templateId?: string;
      parsedConfirmed?: boolean;
      structuredData?: ResumeStructuredData;
      styleConfig?: ResumeStyleConfig;
      sectionOrder?: string[];
    }
  ) => apiClient.put<ResumeDetailView>(`/api/v1/resume-studio/resumes/${resumeId}`, payload),

  duplicateResume: (
    resumeId: string,
    payload?: { title?: string; targetRole?: string; templateId?: string }
  ) => apiClient.post<ResumeDetailView>(`/api/v1/resume-studio/resumes/${resumeId}/duplicate`, payload ?? {}),

  deleteResume: (resumeId: string) =>
    apiClient.delete<{ deleted: boolean; resumeId: string }>(`/api/v1/resume-studio/resumes/${resumeId}`),

  compareResumes: (leftId: string, rightId: string) =>
    apiClient.get<ResumeVersionComparisonView>(
      `/api/v1/resume-studio/resumes/compare?leftId=${encodeURIComponent(leftId)}&rightId=${encodeURIComponent(rightId)}`
    ),

  analyzeResume: (resumeId: string) =>
    apiClient.post<ResumeAnalysisView>(`/api/v1/resume-studio/resumes/${resumeId}/analyze`, {}, { timeoutMs: 45_000 }),

  listAnalyses: (resumeId: string) =>
    apiClient.get<ResumeAnalysisView[]>(`/api/v1/resume-studio/resumes/${resumeId}/analyses`),

  updateSuggestion: (
    resumeId: string,
    suggestionId: string,
    payload: { action: 'ACCEPT' | 'REJECT' | 'EDIT'; editedContent?: string }
  ) =>
    apiClient.patch<SectionSuggestionView>(
      `/api/v1/resume-studio/resumes/${resumeId}/suggestions/${suggestionId}`,
      payload
    ),

  matchJobDescription: (resumeId: string, payload: { targetRole: string; jobDescription: string }) =>
    apiClient.post<JdMatchView>(`/api/v1/resume-studio/resumes/${resumeId}/jd-match`, payload, { timeoutMs: 45_000 }),

  listJdMatches: (resumeId: string) =>
    apiClient.get<JdMatchView[]>(`/api/v1/resume-studio/resumes/${resumeId}/jd-matches`),

  aiRewrite: (resumeId: string, payload: AiRewriteRequest) =>
    apiClient.post<AiRewriteResponse>(`/api/v1/resume-studio/resumes/${resumeId}/ai-rewrite`, payload, { timeoutMs: 45_000 }),

  exportPdf: (resumeId: string, fallbackName = 'resume') => downloadExportFile(resumeId, 'pdf', fallbackName),

  exportDocx: (resumeId: string, fallbackName = 'resume') => downloadExportFile(resumeId, 'docx', fallbackName),
};
