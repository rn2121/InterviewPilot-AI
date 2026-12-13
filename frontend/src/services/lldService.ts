import { apiClient, type BackendPageResponse } from './apiClient';

export interface RecommendedLldLesson {
  kind: 'CONCEPT' | 'EXAMPLE' | 'INTERVIEW_QUESTION' | 'PRACTICE';
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

export interface LldOverview {
  totalTopics: number;
  totalConcepts: number;
  completedConcepts: number;
  totalInterviewQuestions: number;
  practicedInterviewQuestions: number;
  totalDesignExamples: number;
  completedDesignExamples: number;
  totalPracticeExercises: number;
  completedPracticeExercises: number;
  averagePracticeScore: number;
  overallProgressPercent: number;
  bookmarkCount: number;
  recommendedNext: RecommendedLldLesson;
}

export interface LldConceptSummary {
  id: string;
  topicId: string;
  slug: string;
  categoryGroup?: string | null;
  title: string;
  difficulty: string;
  readMinutes: number;
  sortOrder: number;
  summary: string;
  completed: boolean;
  readingProgressPct: number;
  bookmarked: boolean;
}

export interface LldTopicWithConcepts {
  id: string;
  slug: string;
  moduleNumber: number;
  title: string;
  subtitle: string;
  description: string;
  estimatedMinutes: number;
  completedConcepts: number;
  totalConcepts: number;
  concepts: LldConceptSummary[];
}

export interface LldConceptContent {
  introduction: string;
  whatItMeans: string;
  whyImportant: string;
  howItWorks: string[];
  whenToUse: string[];
  whenNotToUse: string[];
  realWorldAnalogy?: string;
  realWorldExamples: string[];
  comparisonTable?: {
    title: string;
    headers: string[];
    rows: string[][];
  };
  diagrams?: Array<{ title: string; caption?: string; mermaid: string }>;
  codeExamples?: Array<{ title?: string; language?: string; filename?: string; code: string }>;
  advantages: string[];
  disadvantages: string[];
  commonMistakes: string[];
  interviewRelevance: string;
  keyTakeaways: string[];
  externalResources?: Array<{ title: string; url: string; source: string }>;
}

export interface LldConceptDetail {
  id: string;
  topicId: string;
  topicTitle: string;
  moduleNumber: number;
  slug: string;
  categoryGroup?: string | null;
  title: string;
  difficulty: string;
  readMinutes: number;
  summary: string;
  content: LldConceptContent;
  completed: boolean;
  readingProgressPct: number;
  notes?: string | null;
  bookmarked: boolean;
  previousConcept?: { id: string; slug: string; title: string; topicTitle: string } | null;
  nextConcept?: { id: string; slug: string; title: string; topicTitle: string } | null;
}

export interface LldInterviewQuestionSummary {
  id: string;
  category: string;
  topicSlug: string;
  difficulty: string;
  questionTitle: string;
  whatInterviewerExpects: string;
  hasDiagram: boolean;
  practiced: boolean;
  confidenceLevel: string;
  bookmarked: boolean;
}

export interface LldInterviewQuestionCatalog {
  items: LldInterviewQuestionSummary[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  categoryCounts: Record<string, number>;
  practicedCount: number;
  totalCount: number;
}

export interface LldInterviewQuestionDetail {
  id: string;
  category: string;
  topicSlug: string;
  difficulty: string;
  questionTitle: string;
  whatInterviewerExpects: string;
  detailedExplanation: string;
  stepByStepReasoning: string[];
  interviewReadyAnswer: string;
  practicalExample: string;
  diagramMermaid?: string | null;
  followUpQuestions: string[];
  commonMistakes: string[];
  practiced: boolean;
  confidenceLevel: string;
  notes?: string | null;
  bookmarked: boolean;
}

export interface LldDesignExampleSummary {
  id: string;
  problemId: string;
  slug: string;
  title: string;
  subtitle: string;
  difficulty: string;
  estimatedMinutes: number;
  conceptsCovered: string[];
  completed: boolean;
  currentStep: number;
  submissionCount: number;
  bookmarked: boolean;
}

export interface LldDesignExampleWalkthrough {
  step1Requirements: { functional: string[]; nonFunctional: string[]; assumptions: string[] };
  step2Entities: Array<{ name: string; kind: string; attributes: string[]; methods: string[]; responsibility: string }>;
  step3Relationships: Array<{ from: string; to: string; type: string; cardinality: string; note: string }>;
  step4Solid: Array<{ principle: string; application: string }>;
  step5Patterns: Array<{ pattern: string; why: string }>;
  step6ClassDiagram: string;
  step7SequenceDescription: string;
  step7SequenceDiagram: string;
  step8JavaCode: string;
  step9Tradeoffs: Array<{ decision: string; rationale: string }>;
  step10InterviewDiscussion: string[];
}

export interface LldDesignExampleDetail {
  id: string;
  problemId: string;
  slug: string;
  title: string;
  subtitle: string;
  difficulty: string;
  estimatedMinutes: number;
  conceptsCovered: string[];
  walkthrough: LldDesignExampleWalkthrough;
  completed: boolean;
  currentStep: number;
  notes?: string | null;
  bookmarked: boolean;
}

export interface LldPracticeExercise {
  id: string;
  exerciseType: string;
  topicSlug: string;
  difficulty: string;
  title: string;
  prompt: string;
  diagramMermaid?: string | null;
  options: string[];
  linkedProblemId?: string | null;
  attemptsCount: number;
  bestScore?: number | null;
  solved: boolean;
  bookmarked: boolean;
}

export interface LldPracticeSubmitResult {
  attemptId: string;
  exerciseId: string;
  exerciseType: string;
  correct: boolean;
  score: number;
  maxScore: number;
  correctOptionIndex?: number | null;
  modelAnswer: string;
  detailedExplanation: string;
  feedback: {
    evaluationType?: string;
    selectedOption?: string;
    correctOption?: string;
    matchedConcepts?: string[];
    suggestedConceptsToAdd?: string[];
    wordCount?: number;
    note?: string;
  };
  attemptedAt: string;
}

export interface LldPracticeHistoryItem {
  attemptId: string;
  exerciseId: string;
  exerciseTitle: string;
  exerciseType: string;
  topicSlug: string;
  correct: boolean;
  score: number;
  maxScore: number;
  attemptedAt: string;
}

export const lldService = {
  getOverview: () => apiClient.get<LldOverview>('/api/v1/lld/overview'),

  getCurriculum: () => apiClient.get<LldTopicWithConcepts[]>('/api/v1/lld/curriculum'),

  getConceptDetail: (conceptIdOrSlug: string) =>
    apiClient.get<LldConceptDetail>(`/api/v1/lld/concepts/${encodeURIComponent(conceptIdOrSlug)}`),

  saveConceptProgress: (
    conceptIdOrSlug: string,
    payload: { completed?: boolean; readingProgressPct?: number; notes?: string }
  ) => apiClient.post(`/api/v1/lld/concepts/${encodeURIComponent(conceptIdOrSlug)}/progress`, payload),

  listInterviewQuestions: (params: {
    category?: string;
    difficulty?: string;
    status?: string;
    bookmarked?: boolean;
    search?: string;
    page?: number;
    size?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.category && params.category !== 'All') qs.set('category', params.category);
    if (params.difficulty && params.difficulty !== 'All') qs.set('difficulty', params.difficulty);
    if (params.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params.bookmarked) qs.set('bookmarked', 'true');
    if (params.search?.trim()) qs.set('search', params.search.trim());
    qs.set('page', String(params.page ?? 0));
    qs.set('size', String(params.size ?? 50));
    return apiClient.get<LldInterviewQuestionCatalog>(`/api/v1/lld/interview-questions?${qs.toString()}`);
  },

  getInterviewQuestionDetail: (questionId: string) =>
    apiClient.get<LldInterviewQuestionDetail>(
      `/api/v1/lld/interview-questions/${encodeURIComponent(questionId)}`
    ),

  saveQuestionProgress: (
    questionId: string,
    payload: { practiced?: boolean; confidenceLevel?: string; notes?: string }
  ) =>
    apiClient.post(`/api/v1/lld/interview-questions/${encodeURIComponent(questionId)}/progress`, payload),

  listDesignExamples: () => apiClient.get<LldDesignExampleSummary[]>('/api/v1/lld/design-examples'),

  getDesignExampleDetail: (exampleIdOrSlug: string) =>
    apiClient.get<LldDesignExampleDetail>(
      `/api/v1/lld/design-examples/${encodeURIComponent(exampleIdOrSlug)}`
    ),

  saveExampleProgress: (
    exampleIdOrSlug: string,
    payload: { completed?: boolean; currentStep?: number; notes?: string }
  ) =>
    apiClient.post(`/api/v1/lld/design-examples/${encodeURIComponent(exampleIdOrSlug)}/progress`, payload),

  listPracticeExercises: (params: {
    type?: string;
    topic?: string;
    difficulty?: string;
    page?: number;
    size?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.type && params.type !== 'ALL') qs.set('type', params.type);
    if (params.topic && params.topic !== 'ALL') qs.set('topic', params.topic);
    if (params.difficulty && params.difficulty !== 'ALL') qs.set('difficulty', params.difficulty);
    qs.set('page', String(params.page ?? 0));
    qs.set('size', String(params.size ?? 50));
    return apiClient.get<BackendPageResponse<LldPracticeExercise>>(
      `/api/v1/lld/practice/exercises?${qs.toString()}`
    );
  },

  submitPractice: (
    exerciseId: string,
    payload: { selectedOptionIndex?: number; submittedText?: string }
  ) =>
    apiClient.post<LldPracticeSubmitResult>(
      `/api/v1/lld/practice/exercises/${encodeURIComponent(exerciseId)}/submit`,
      payload
    ),

  listPracticeHistory: () => apiClient.get<LldPracticeHistoryItem[]>('/api/v1/lld/practice/history'),

  toggleBookmark: (payload: { itemKey: string; title: string; subtitle?: string; href: string }) =>
    apiClient.post<{ itemKey: string; bookmarked: boolean }>('/api/v1/lld/bookmarks/toggle', payload),

  listBookmarks: () =>
    apiClient.get<Array<{ itemKey: string; title: string; subtitle?: string; href: string }>>(
      '/api/v1/lld/bookmarks'
    ),
};
