import { apiClient, type BackendPageResponse } from './apiClient';

export interface RecommendedHldLesson {
  kind: 'CONCEPT' | 'EXAMPLE' | 'INTERVIEW_QUESTION' | 'PRACTICE';
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

export interface RecentlyStudiedHldItem {
  kind: 'CONCEPT' | 'EXAMPLE' | 'INTERVIEW_QUESTION';
  id: string;
  title: string;
  subtitle: string;
  href: string;
  completed: boolean;
  progressPercent: number;
  studiedAt: string;
}

export interface HldOverview {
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
  recommendedNext: RecommendedHldLesson;
  recentlyStudied: RecentlyStudiedHldItem[];
}

export interface HldConceptSummary {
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

export interface HldTopicWithConcepts {
  id: string;
  slug: string;
  moduleNumber: number;
  title: string;
  subtitle: string;
  description: string;
  estimatedMinutes: number;
  completedConcepts: number;
  totalConcepts: number;
  concepts: HldConceptSummary[];
}

export interface HldDiagramSpec {
  title: string;
  caption?: string;
  mermaid: string;
  componentExplanations?: string[];
  stepByStepFlow?: string[];
}

export interface HldConceptContent {
  introduction: string;
  detailedTheory: string;
  whyItExists: string;
  howItWorks: string[];
  whenToUse: string[];
  whenNotToUse: string[];
  realWorldExamples: string[];
  comparisonTable?: {
    title: string;
    headers: string[];
    rows: string[][];
  };
  diagrams?: HldDiagramSpec[];
  codeExamples?: Array<{ title?: string; language?: string; filename?: string; code: string }>;
  advantages: string[];
  disadvantages: string[];
  tradeOffs: string[];
  commonMistakes: string[];
  interviewRelevance: string;
  keyTakeaways: string[];
}

export interface HldConceptDetail {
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
  content: HldConceptContent;
  completed: boolean;
  readingProgressPct: number;
  notes?: string | null;
  bookmarked: boolean;
  previousConcept?: { id: string; slug: string; title: string; topicTitle: string } | null;
  nextConcept?: { id: string; slug: string; title: string; topicTitle: string } | null;
}

export interface HldInterviewQuestionSummary {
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

export interface HldInterviewQuestionCatalog {
  items: HldInterviewQuestionSummary[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  categoryCounts: Record<string, number>;
  practicedCount: number;
  totalCount: number;
}

export interface HldInterviewQuestionDetail {
  id: string;
  category: string;
  topicSlug: string;
  difficulty: string;
  questionTitle: string;
  whatInterviewerExpects: string;
  detailedExplanation: string;
  stepByStepReasoning: string[];
  interviewReadyAnswer: string;
  realWorldExample: string;
  diagramMermaid?: string | null;
  tradeOffs: string[];
  followUpQuestions: string[];
  commonMistakes: string[];
  practiced: boolean;
  confidenceLevel: string;
  notes?: string | null;
  bookmarked: boolean;
}

export interface HldDesignExampleSummary {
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

export interface HldDesignWalkthrough {
  step1ProblemUnderstanding: {
    problemStatement: string;
    functionalRequirements: string[];
    nonFunctionalRequirements: string[];
    scopeAndAssumptions: string[];
  };
  step2CapacityEstimation: {
    assumptions: string[];
    metrics: Array<{ metric: string; calculation: string; value: string }>;
    summary: string;
  };
  step3ApiDesign: {
    authentication: string;
    idempotency: string;
    endpoints: Array<{
      method: string;
      path: string;
      purpose: string;
      requestExample: string;
      responseExample: string;
    }>;
  };
  step4DatabaseDesign: {
    selectionRationale: string;
    engines: Array<{ engine: string; role: string; why: string }>;
    schemaSql: string;
    indexes: string[];
    partitioningStrategy: string;
    replicationStrategy: string;
  };
  step5HighLevelArchitecture: {
    overview: string;
    components: Array<{ name: string; responsibility: string; communication: string }>;
    architectureDiagramMermaid: string;
  };
  step6DataFlow: {
    description: string;
    steps: string[];
    sequenceDiagramMermaid: string;
  };
  step7Scalability: {
    strategies: Array<{ dimension: string; approach: string; detail: string }>;
  };
  step8Reliability: {
    failureScenarios: Array<{ failure: string; detection: string; mitigation: string; recovery: string }>;
  };
  step9Tradeoffs: Array<{ decision: string; chosen: string; alternative: string; rationale: string }>;
  step10InterviewDiscussion: Array<{ question: string; strongAnswer: string }>;
}

export interface HldDesignExampleDetail {
  id: string;
  problemId: string;
  slug: string;
  title: string;
  subtitle: string;
  difficulty: string;
  estimatedMinutes: number;
  conceptsCovered: string[];
  walkthrough: HldDesignWalkthrough;
  completed: boolean;
  currentStep: number;
  notes?: string | null;
  bookmarked: boolean;
}

export interface HldDesignSubmission {
  id: string;
  exampleId: string;
  designNotes: string;
  diagramMermaid?: string | null;
  diagram?: Record<string, unknown>;
  diagramFileName?: string | null;
  diagramFileData?: string | null;
  evaluationRubric: {
    evaluationType?: string;
    wordCount?: number;
    hasDiagram?: boolean;
    pillarsCovered?: number;
    pillarsTotal?: number;
    score?: number;
    complete?: boolean;
    checks?: Array<{ pillar: string; covered: boolean }>;
    missingPillars?: string[];
    note?: string;
  };
  complete: boolean;
  score: number;
  submittedAt: string;
}

export interface HldPracticeExercise {
  id: string;
  exerciseType: string;
  topicSlug: string;
  difficulty: string;
  title: string;
  prompt: string;
  diagramMermaid?: string | null;
  options: string[];
  linkedExampleId?: string | null;
  attemptsCount: number;
  bestScore?: number | null;
  solved: boolean;
  bookmarked: boolean;
}

export interface HldPracticeSubmitResult {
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
    hasDiagram?: boolean;
    note?: string;
  };
  attemptedAt: string;
}

export interface HldPracticeHistoryItem {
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

export const hldService = {
  getOverview: () => apiClient.get<HldOverview>('/api/v1/hld/overview'),

  getCurriculum: () => apiClient.get<HldTopicWithConcepts[]>('/api/v1/hld/curriculum'),

  getConceptDetail: (conceptIdOrSlug: string) =>
    apiClient.get<HldConceptDetail>(`/api/v1/hld/concepts/${encodeURIComponent(conceptIdOrSlug)}`),

  saveConceptProgress: (
    conceptIdOrSlug: string,
    payload: { completed?: boolean; readingProgressPct?: number; notes?: string }
  ) => apiClient.post(`/api/v1/hld/concepts/${encodeURIComponent(conceptIdOrSlug)}/progress`, payload),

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
    qs.set('size', String(params.size ?? 60));
    return apiClient.get<HldInterviewQuestionCatalog>(`/api/v1/hld/interview-questions?${qs.toString()}`);
  },

  getInterviewQuestionDetail: (questionId: string) =>
    apiClient.get<HldInterviewQuestionDetail>(
      `/api/v1/hld/interview-questions/${encodeURIComponent(questionId)}`
    ),

  saveQuestionProgress: (
    questionId: string,
    payload: { practiced?: boolean; confidenceLevel?: string; notes?: string }
  ) =>
    apiClient.post(`/api/v1/hld/interview-questions/${encodeURIComponent(questionId)}/progress`, payload),

  listDesignExamples: () => apiClient.get<HldDesignExampleSummary[]>('/api/v1/hld/design-examples'),

  getDesignExampleDetail: (exampleIdOrSlug: string) =>
    apiClient.get<HldDesignExampleDetail>(
      `/api/v1/hld/design-examples/${encodeURIComponent(exampleIdOrSlug)}`
    ),

  saveExampleProgress: (
    exampleIdOrSlug: string,
    payload: { completed?: boolean; currentStep?: number; notes?: string }
  ) =>
    apiClient.post(`/api/v1/hld/design-examples/${encodeURIComponent(exampleIdOrSlug)}/progress`, payload),

  listDesignSubmissions: (exampleIdOrSlug: string) =>
    apiClient.get<HldDesignSubmission[]>(
      `/api/v1/hld/design-examples/${encodeURIComponent(exampleIdOrSlug)}/submissions`
    ),

  submitDesignAssignment: (
    exampleIdOrSlug: string,
    payload: {
      designNotes: string;
      diagramMermaid?: string;
      diagram?: Record<string, unknown>;
      diagramFileName?: string;
      diagramFileData?: string;
    }
  ) =>
    apiClient.post<HldDesignSubmission>(
      `/api/v1/hld/design-examples/${encodeURIComponent(exampleIdOrSlug)}/submissions`,
      payload
    ),

  listPracticeExercises: (params: {
    type?: string;
    topic?: string;
    difficulty?: string;
    search?: string;
    page?: number;
    size?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.type && params.type !== 'ALL') qs.set('type', params.type);
    if (params.topic && params.topic !== 'ALL') qs.set('topic', params.topic);
    if (params.difficulty && params.difficulty !== 'ALL') qs.set('difficulty', params.difficulty);
    if (params.search?.trim()) qs.set('search', params.search.trim());
    qs.set('page', String(params.page ?? 0));
    qs.set('size', String(params.size ?? 60));
    return apiClient.get<BackendPageResponse<HldPracticeExercise>>(
      `/api/v1/hld/practice/exercises?${qs.toString()}`
    );
  },

  submitPractice: (
    exerciseId: string,
    payload: { selectedOptionIndex?: number; submittedText?: string; diagramMermaid?: string }
  ) =>
    apiClient.post<HldPracticeSubmitResult>(
      `/api/v1/hld/practice/exercises/${encodeURIComponent(exerciseId)}/submit`,
      payload
    ),

  listPracticeHistory: () => apiClient.get<HldPracticeHistoryItem[]>('/api/v1/hld/practice/history'),

  toggleBookmark: (payload: { itemKey: string; title: string; subtitle?: string; href: string }) =>
    apiClient.post<{ itemKey: string; bookmarked: boolean }>('/api/v1/hld/bookmarks/toggle', payload),

  listBookmarks: () =>
    apiClient.get<Array<{ itemKey: string; title: string; subtitle?: string; href: string }>>(
      '/api/v1/hld/bookmarks'
    ),
};
