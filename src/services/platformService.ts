import {
  APTITUDE_CATEGORIES,
  APTITUDE_TESTS,
  APTITUDE_TOPICS,
  getAptitudeTestById,
  getAptitudeTestsByCategory,
  getAptitudeTestsByTopic,
  getAptitudeTopicById,
} from '@/data/aptitudeData';
import { COLLEGE_DEGREES } from '@/data/collegePrepData';
import { CORE_SUBJECTS } from '@/data/coreSubjectsData';
import { DSA_PROBLEMS } from '@/data/dsaData';
import { LEARNING_TRACKS } from '@/data/learningHubData';
import { SYSTEM_DESIGN_CONCEPTS, SYSTEM_DESIGN_PROBLEMS } from '@/data/systemDesignData';
import { apiClient, isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import type {
  AptitudeCategoryId,
  AptitudeTest,
  CoreSubject,
  CoreSubjectId,
  CoreSubjectTopic,
  DSAProblem,
  LearningTrack,
} from '@/types';

/**
 * Unified Backend-Integrated Platform Service.
 * Routes authenticated requests to Spring Boot REST APIs while hydrating rich
 * frontend UI catalog views and keeping offline fallback strictly for non-backend unit tests.
 */

const simulateLatency = async <T,>(data: T, ms = 15): Promise<T> =>
  new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve(data);
    } else {
      window.setTimeout(() => resolve(data), ms);
    }
  });

function hasLiveBackendSession(): boolean {
  return isBackendApiEnabled() && Boolean(tokenStorage.get());
}

export const platformService = {
  getDashboardOverview: async () => {
    if (!hasLiveBackendSession()) return null;
    return apiClient.get<Record<string, unknown>>('/api/v1/dashboard/overview');
  },

  getAptitudeOverview: async () => {
    if (hasLiveBackendSession()) {
      try {
        const [cats, tops, tests] = await Promise.all([
          apiClient.get<Array<{ id: string; name: string; shortName: string; description: string; icon: string; accentColor: string }>>('/api/v1/aptitude/categories'),
          apiClient.get<Array<{ id: string; categoryId: string; name: string; description: string; estimatedMinutes: number; difficulty: string; focusSkills: string[] }>>('/api/v1/aptitude/topics'),
          apiClient.get<Array<{ id: string; categoryId: string; topicId: string; testNumber: number; title: string; description: string; questionCount: number; durationMinutes: number; marksPerQuestion: number; negativeMarking: number; totalMarks: number; difficulty: string; isFree: boolean; priceInr: number; tags: string[]; instructions: string[] }>>('/api/v1/aptitude/tests'),
        ]);
        if (Array.isArray(cats) && cats.length > 0 && Array.isArray(tests) && tests.length > 0) {
          const catMap = new Map(APTITUDE_CATEGORIES.map((c) => [c.id, c]));
          const mergedCats = cats.map((c) => {
            const existing = catMap.get(c.id as AptitudeCategoryId);
            return existing
              ? { ...existing, name: c.name, shortName: c.shortName, description: c.description }
              : {
                  id: c.id as AptitudeCategoryId,
                  name: c.name,
                  shortName: c.shortName,
                  description: c.description,
                  icon: c.icon || 'BrainCircuit',
                  accentColor: c.accentColor || '#7657F6',
                  topicsCount: tops.filter((t) => t.categoryId === c.id).length,
                };
          });
          const topMap = new Map(APTITUDE_TOPICS.map((t) => [t.id, t]));
          const mergedTopics = tops.map((t) => {
            const existing = topMap.get(t.id);
            return existing
              ? { ...existing, name: t.name, description: t.description }
              : {
                  id: t.id,
                  categoryId: t.categoryId as AptitudeCategoryId,
                  name: t.name,
                  description: t.description,
                  estimatedMinutes: t.estimatedMinutes || 15,
                  difficulty: (t.difficulty as 'Easy' | 'Medium' | 'Hard') || 'Medium',
                  focusSkills: t.focusSkills ?? [],
                  testCount: tests.filter((ts) => ts.topicId === t.id).length,
                  freeTestCount: tests.filter((ts) => ts.topicId === t.id && ts.isFree).length,
                };
          });
          const testMap = new Map(APTITUDE_TESTS.map((t) => [t.id, t]));
          const mergedTests = tests.map((t) => {
            const existing = testMap.get(t.id);
            const topicName = mergedTopics.find((tp) => tp.id === t.topicId)?.name ?? t.topicId;
            return {
              ...(existing ?? {}),
              id: t.id,
              categoryId: t.categoryId as AptitudeCategoryId,
              topicId: t.topicId,
              topicName,
              testNumber: t.testNumber,
              title: t.title,
              description: t.description,
              questionCount: t.questionCount,
              durationMinutes: t.durationMinutes,
              marksPerQuestion: Number(t.marksPerQuestion),
              negativeMarking: Number(t.negativeMarking),
              totalMarks: Number(t.totalMarks),
              difficulty: (t.difficulty as 'Easy' | 'Medium' | 'Hard') || 'Medium',
              isFree: Boolean(t.isFree),
              priceInr: Number(t.priceInr ?? 0),
              pricingTier: existing?.pricingTier ?? 'standard',
              tags: t.tags ?? [],
              instructions: t.instructions ?? [],
              questions: existing?.questions ?? [],
            } as AptitudeTest;
          });
          return { categories: mergedCats, topics: mergedTopics, tests: mergedTests };
        }
      } catch {
        // Offline / non-backend fallback
      }
    }
    return simulateLatency({
      categories: APTITUDE_CATEGORIES,
      topics: APTITUDE_TOPICS,
      tests: APTITUDE_TESTS,
    });
  },

  getAptitudeCategoryBundle: async (categoryId: AptitudeCategoryId) => {
    const overview = await platformService.getAptitudeOverview();
    const category = overview.categories.find((c) => c.id === categoryId) ?? null;
    const topics = overview.topics.filter((t) => t.categoryId === categoryId);
    const tests = overview.tests.filter((t) => t.categoryId === categoryId);
    if (category) {
      return { category, topics, tests };
    }
    return simulateLatency({
      category: APTITUDE_CATEGORIES.find((c) => c.id === categoryId) ?? null,
      topics: APTITUDE_TOPICS.filter((t) => t.categoryId === categoryId),
      tests: getAptitudeTestsByCategory(categoryId),
    });
  },

  getAptitudeTopicBundle: async (categoryId: AptitudeCategoryId, topicId: string) => {
    const overview = await platformService.getAptitudeOverview();
    const category = overview.categories.find((c) => c.id === categoryId) ?? null;
    const topic = overview.topics.find((t) => t.id === topicId) ?? getAptitudeTopicById(topicId);
    const tests = overview.tests.filter((t) => t.topicId === topicId);
    if (topic && tests.length > 0) {
      return { category, topic, tests };
    }
    return simulateLatency({
      category: APTITUDE_CATEGORIES.find((c) => c.id === categoryId) ?? null,
      topic: getAptitudeTopicById(topicId),
      tests: getAptitudeTestsByTopic(topicId),
    });
  },

  getAptitudeTestById: async (testId: string) => {
    if (hasLiveBackendSession()) {
      try {
        const remote = await apiClient.get<{
          id: string;
          categoryId: string;
          topicId: string;
          testNumber: number;
          title: string;
          description: string;
          questionCount: number;
          durationMinutes: number;
          marksPerQuestion: number;
          negativeMarking: number;
          totalMarks: number;
          difficulty: string;
          isFree: boolean;
          priceInr: number;
          tags: string[];
          instructions: string[];
        }>(`/api/v1/aptitude/tests/${encodeURIComponent(testId)}`);
        if (remote?.id) {
          const local = getAptitudeTestById(testId);
          return {
            ...(local ?? {}),
            id: remote.id,
            categoryId: remote.categoryId as AptitudeCategoryId,
            topicId: remote.topicId,
            topicName: local?.topicName ?? remote.topicId,
            testNumber: remote.testNumber,
            title: remote.title,
            description: remote.description,
            questionCount: remote.questionCount,
            durationMinutes: remote.durationMinutes,
            marksPerQuestion: Number(remote.marksPerQuestion),
            negativeMarking: Number(remote.negativeMarking),
            totalMarks: Number(remote.totalMarks),
            difficulty: (remote.difficulty as 'Easy' | 'Medium' | 'Hard') || 'Medium',
            isFree: Boolean(remote.isFree),
            priceInr: Number(remote.priceInr ?? 0),
            pricingTier: local?.pricingTier ?? 'standard',
            tags: remote.tags ?? local?.tags ?? [],
            instructions: remote.instructions ?? local?.instructions ?? [],
            questions: local?.questions ?? [],
          } as AptitudeTest;
        }
      } catch {
        // Fallback to local test metadata if offline
      }
    }
    return simulateLatency(getAptitudeTestById(testId));
  },

  startAptitudeAttempt: (testId: string) =>
    apiClient.post<{
      attemptId: string;
      testId: string;
      testTitle: string;
      status: string;
      startedAt: string;
      expiresAt: string;
      remainingSeconds: number;
      questions: Array<{
        id: string;
        topicName: string;
        question: string;
        options: string[];
        difficulty: string;
        selectedIndex: number | null;
        markedForReview: boolean;
      }>;
    }>(`/api/v1/aptitude/tests/${encodeURIComponent(testId)}/attempts`),

  saveAptitudeAnswer: (
    attemptId: string,
    payload: { questionId: string; selectedIndex: number | null; markedForReview?: boolean }
  ) =>
    apiClient.put<Record<string, unknown>>(
      `/api/v1/aptitude/attempts/${encodeURIComponent(attemptId)}/answers`,
      payload
    ),

  submitAptitudeAttempt: (
    attemptId: string,
    payload?: { answers?: Record<string, number>; markedForReview?: string[] }
  ) =>
    apiClient.post<{
      attemptId: string;
      testId: string;
      testTitle: string;
      status: string;
      totalQuestions: number;
      attempted: number;
      correct: number;
      incorrect: number;
      unanswered: number;
      score: number;
      maxScore: number;
      accuracyPercent: number;
      timeTakenSeconds: number;
      completedAt: string;
      topicBreakdown: Array<{
        topic: string;
        correct: number;
        total: number;
        accuracy: number;
      }>;
      review: Array<{
        id: string;
        topicName: string;
        question: string;
        options: string[];
        selectedIndex: number | null;
        correctIndex: number;
        correct: boolean;
        markedForReview: boolean;
        explanation: string;
        shortcutTip?: string | null;
      }>;
    }>(`/api/v1/aptitude/attempts/${encodeURIComponent(attemptId)}/submit`, payload ?? {}),

  getAptitudeAttemptResult: (attemptId: string) =>
    apiClient.get<{
      attemptId: string;
      testId: string;
      testTitle: string;
      status: string;
      totalQuestions: number;
      attempted: number;
      correct: number;
      incorrect: number;
      unanswered: number;
      score: number;
      maxScore: number;
      accuracyPercent: number;
      timeTakenSeconds: number;
      completedAt: string;
      topicBreakdown: Array<{
        topic: string;
        correct: number;
        total: number;
        accuracy: number;
      }>;
      review: Array<{
        id: string;
        topicName: string;
        question: string;
        options: string[];
        selectedIndex: number | null;
        correctIndex: number;
        correct: boolean;
        markedForReview: boolean;
        explanation: string;
        shortcutTip?: string | null;
      }>;
    }>(`/api/v1/aptitude/attempts/${encodeURIComponent(attemptId)}`),

  listAptitudeAttempts: () =>
    apiClient.get<
      Array<{
        attemptId: string;
        testId: string;
        testTitle: string;
        status: string;
        totalQuestions: number;
        attempted: number;
        correct: number;
        incorrect: number;
        unanswered: number;
        score: number;
        maxScore: number;
        accuracyPercent: number;
        timeTakenSeconds: number;
        completedAt: string;
      }>
    >('/api/v1/aptitude/attempts'),

  getCoreSubjects: async () => {
    if (hasLiveBackendSession()) {
      try {
        const remote = await apiClient.get<
          Array<{
            id: string;
            name: string;
            shortName: string;
            tagline: string;
            description: string;
            icon: string;
            topicCount: number;
          }>
        >('/api/v1/subjects');
        if (Array.isArray(remote) && remote.length > 0) {
          const localMap = new Map(CORE_SUBJECTS.map((s) => [s.id, s]));
          return remote.map((r) => {
            const local = localMap.get(r.id as CoreSubjectId);
            return local
              ? { ...local, name: r.name, shortName: r.shortName, tagline: r.tagline, description: r.description }
              : {
                  id: r.id as CoreSubjectId,
                  name: r.name,
                  shortName: r.shortName,
                  tagline: r.tagline,
                  description: r.description,
                  icon: r.icon || 'BookOpen',
                  topics: [],
                  mockTests: [],
                };
          });
        }
      } catch {
        // Offline fallback
      }
    }
    return simulateLatency(CORE_SUBJECTS);
  },

  getCoreSubjectById: async (subjectId: CoreSubjectId): Promise<CoreSubject | null> => {
    if (hasLiveBackendSession()) {
      try {
        const remote = await apiClient.get<{
          id: string;
          name: string;
          shortName: string;
          tagline: string;
          description: string;
          icon: string;
          topics: Array<{
            id: string;
            title: string;
            summary: string;
            readMinutes: number;
            difficulty: string;
            theorySections?: CoreSubjectTopic['theorySections'];
            interviewQuestions?: Array<{ question: string; answer: string }>;
          }>;
        }>(`/api/v1/subjects/${encodeURIComponent(subjectId)}`);
        if (remote?.id) {
          const local = CORE_SUBJECTS.find((s) => s.id === subjectId);
          const localTopicMap = new Map((local?.topics ?? []).map((t) => [t.id, t]));
          const mergedTopics: CoreSubjectTopic[] = (remote.topics ?? []).map((t) => {
            const lt = localTopicMap.get(t.id);
            return {
              id: t.id,
              subjectId: remote.id as CoreSubjectId,
              title: t.title,
              summary: t.summary,
              readMinutes: t.readMinutes || 12,
              difficulty: (t.difficulty as 'Easy' | 'Medium' | 'Hard') || 'Medium',
              theorySections:
                Array.isArray(t.theorySections) && t.theorySections.length > 0
                  ? t.theorySections
                  : (lt?.theorySections ?? []),
              interviewQuestions:
                Array.isArray(t.interviewQuestions) && t.interviewQuestions.length > 0
                  ? t.interviewQuestions
                  : (lt?.interviewQuestions ?? []),
              mcqs: lt?.mcqs ?? [],
            };
          });
          return {
            id: remote.id as CoreSubjectId,
            name: remote.name,
            shortName: remote.shortName,
            tagline: remote.tagline,
            description: remote.description,
            icon: remote.icon || local?.icon || 'BookOpen',
            topics: mergedTopics.length > 0 ? mergedTopics : (local?.topics ?? []),
            mockTests: local?.mockTests ?? [],
          };
        }
      } catch {
        // Offline fallback
      }
    }
    return simulateLatency(CORE_SUBJECTS.find((s) => s.id === subjectId) ?? null);
  },

  getLearningTracks: async (): Promise<LearningTrack[]> => {
    if (hasLiveBackendSession()) {
      try {
        const remote = await apiClient.get<
          Array<{
            id: string;
            title: string;
            subtitle: string;
            category: string;
            level: string;
            estimatedHours: number;
            modules: Array<{
              id: string;
              title: string;
              lessons: Array<{
                id: string;
                title: string;
                summary: string;
                readMinutes: number;
                difficulty: string;
              }>;
            }>;
          }>
        >('/api/v1/learning/courses');
        if (Array.isArray(remote) && remote.length > 0) {
          const localById = new Map(LEARNING_TRACKS.map((t) => [t.id, t]));
          return remote.map((c): LearningTrack => {
            const local = localById.get(c.id);
            if (local) return { ...local, title: c.title, subtitle: c.subtitle };
            const lessons = (c.modules ?? []).flatMap((m) =>
              (m.lessons ?? []).map((l) => ({
                id: l.id,
                trackId: c.id,
                moduleGroup: m.title,
                title: l.title,
                summary: l.summary,
                readMinutes: l.readMinutes || 15,
                difficulty: (l.difficulty as 'Easy' | 'Medium' | 'Hard') || 'Medium',
                sections: [{ heading: l.title, content: l.summary }],
                keyTakeaways: [l.summary],
                relatedPractice: [],
              }))
            );
            return {
              id: c.id,
              title: c.title,
              subtitle: c.subtitle,
              category: c.category,
              level: (c.level as 'Beginner' | 'Intermediate' | 'Advanced') || 'Intermediate',
              estimatedHours: c.estimatedHours || 10,
              lessons,
            };
          });
        }
      } catch {
        // Offline fallback
      }
    }
    return simulateLatency(LEARNING_TRACKS);
  },

  getCollegeDegrees: async () => {
    if (hasLiveBackendSession()) {
      try {
        const remote = await apiClient.get<
          Array<{
            id: string;
            name: string;
            fullName: string;
            durationYears: number;
            branches: Array<{
              id: string;
              name: string;
              shortName: string;
              semesters: Array<{
                id: string;
                number: number;
                label: string;
                subjects: Array<{
                  id: string;
                  code: string;
                  name: string;
                  credits: number;
                  units: Array<{
                    id: string;
                    unitNumber: number;
                    title: string;
                  }>;
                }>;
              }>;
            }>;
          }>
        >('/api/v1/college/degrees');
        if (Array.isArray(remote) && remote.length > 0) {
          const localMap = new Map(COLLEGE_DEGREES.map((d) => [d.id, d]));
          return remote
            .filter((d) => d.branches && d.branches.length > 0)
            .map((d) => {
              const local = localMap.get(d.id);
              if (local) return local;
              return {
                id: d.id,
                name: d.name,
                fullName: d.fullName,
                durationYears: d.durationYears || 3,
                branches: d.branches
                  .filter((b) => b.semesters && b.semesters.length > 0)
                  .map((b) => ({
                    id: b.id,
                    name: b.name,
                    shortName: b.shortName,
                    semesters: b.semesters
                      .filter((s) => s.subjects && s.subjects.length > 0)
                      .map((s) => ({
                        id: s.id,
                        number: s.number,
                        label: s.label,
                        subjects: s.subjects
                          .filter((sub) => sub.units && sub.units.length > 0)
                          .map((sub) => ({
                            id: sub.id,
                            code: sub.code,
                            name: sub.name,
                            credits: sub.credits || 4,
                            units: sub.units.map((u) => ({
                              id: u.id,
                              unitNumber: u.unitNumber,
                              title: u.title,
                              syllabusTopics: [u.title],
                              notes: [{ heading: u.title, content: `Structured curriculum unit for ${sub.name}.` }],
                              importantQuestions: [],
                              mcqs: [],
                              practicals: [],
                              vivaQuestions: [],
                              previousYearPapers: [],
                            })),
                          })),
                      })),
                  })),
              };
            })
            .filter((d) => d.branches.length > 0);
        }
      } catch {
        // Offline fallback
      }
    }
    return simulateLatency(COLLEGE_DEGREES);
  },

  getDSAProblems: async (): Promise<DSAProblem[]> => {
    if (hasLiveBackendSession()) {
      try {
        const res = await apiClient.get<{
          items: Array<{
            id: string;
            problemNumber: number;
            title: string;
            slug: string;
            difficulty: string;
            topics: string[];
            companies: string[];
            acceptanceRate: number;
            isFree: boolean;
            priceInr: number;
          }>;
        }>('/api/v1/dsa/problems?page=0&size=100');
        if (Array.isArray(res?.items) && res.items.length > 0) {
          const localById = new Map(DSA_PROBLEMS.map((p) => [p.id, p]));
          return res.items.map((p) => {
            const local = localById.get(p.id);
            return {
              id: p.id,
              number: p.problemNumber,
              title: p.title,
              slug: p.slug,
              difficulty: (p.difficulty as 'Easy' | 'Medium' | 'Hard') || 'Medium',
              topics: p.topics ?? [],
              companies: p.companies ?? [],
              acceptanceRate: Number(p.acceptanceRate ?? 50),
              timeComplexityHint: local?.timeComplexityHint ?? 'O(N)',
              spaceComplexityHint: local?.spaceComplexityHint ?? 'O(N)',
              description: local?.description ?? '',
              constraints: local?.constraints ?? [],
              examples: local?.examples ?? [],
              starterCode: local?.starterCode ?? {
                Java: 'class Solution {}',
                Python: 'def solve():\n    pass',
                JavaScript: 'function solve() {}',
                'C++': 'int solve() { return 0; }',
                TypeScript: 'function solve(): void {}',
              },
              testCases: local?.testCases ?? [],
              approachSummary: local?.approachSummary ?? '',
            };
          });
        }
      } catch {
        // Fallback offline
      }
    }
    return simulateLatency(DSA_PROBLEMS);
  },

  getDSAProblemById: async (problemId: string): Promise<DSAProblem | null> => {
    if (hasLiveBackendSession()) {
      try {
        const p = await apiClient.get<{
          id: string;
          problemNumber: number;
          title: string;
          slug: string;
          difficulty: string;
          topics: string[];
          companies: string[];
          acceptanceRate: number;
          timeComplexityHint?: string;
          spaceComplexityHint?: string;
          description: string;
          constraints: string[];
          examples: Array<{ input: string; output: string; explanation?: string }>;
          hints: string[];
          starterCode: Record<string, string>;
          approachSummary?: string | null;
          sampleTestCases: Array<{ id: string; input: string; expectedOutput: string; explanation?: string }>;
        }>(`/api/v1/dsa/problems/${encodeURIComponent(problemId)}`);
        if (p?.id) {
          const local = DSA_PROBLEMS.find((x) => x.id === problemId);
          return {
            id: p.id,
            number: p.problemNumber,
            title: p.title,
            slug: p.slug,
            difficulty: (p.difficulty as 'Easy' | 'Medium' | 'Hard') || 'Medium',
            topics: p.topics ?? [],
            companies: p.companies ?? [],
            acceptanceRate: Number(p.acceptanceRate ?? 50),
            timeComplexityHint: p.timeComplexityHint || local?.timeComplexityHint || 'O(N)',
            spaceComplexityHint: p.spaceComplexityHint || local?.spaceComplexityHint || 'O(N)',
            description: p.description,
            constraints: p.constraints ?? [],
            examples: (p.examples ?? []).map((ex) => ({
              input: ex.input,
              output: ex.output,
              explanation: ex.explanation ?? '',
            })),
            starterCode: {
              Java: p.starterCode?.Java ?? local?.starterCode.Java ?? 'class Solution {}',
              Python: p.starterCode?.Python ?? local?.starterCode.Python ?? 'def solve():\n    pass',
              JavaScript: p.starterCode?.JavaScript ?? local?.starterCode.JavaScript ?? 'function solve() {}',
              'C++': p.starterCode?.['C++'] ?? local?.starterCode['C++'] ?? 'int solve() { return 0; }',
              TypeScript: p.starterCode?.TypeScript ?? p.starterCode?.JavaScript ?? local?.starterCode.TypeScript ?? 'function solve(): void {}',
            },
            testCases: (p.sampleTestCases ?? []).map((tc) => ({
              id: tc.id,
              input: tc.input,
              expectedOutput: tc.expectedOutput,
              isHidden: false,
            })),
            approachSummary: p.approachSummary ?? local?.approachSummary ?? '',
          };
        }
      } catch {
        // Fallback offline or locked
      }
    }
    return simulateLatency(DSA_PROBLEMS.find((p) => p.id === problemId) ?? null);
  },

  listDSASnapshots: (problemId: string) =>
    apiClient.get<
      Array<{
        id: string;
        problemId: string;
        language: string;
        sourceCode: string;
        savedAt: string;
      }>
    >(`/api/v1/dsa/problems/${encodeURIComponent(problemId)}/snapshots`),

  saveDSASnapshot: (problemId: string, language: string, sourceCode: string) =>
    apiClient.post<{
      id: string;
      problemId: string;
      language: string;
      sourceCode: string;
      savedAt: string;
    }>(`/api/v1/dsa/problems/${encodeURIComponent(problemId)}/snapshots`, {
      language,
      sourceCode,
    }),

  updateCollegeUnitProgress: (unitId: string, completed: boolean) =>
    apiClient.post<{ moduleId: string; completed: boolean }>(
      `/api/v1/college/units/${encodeURIComponent(unitId)}/progress`,
      { completed }
    ),

  listSystemDesignSubmissions: (problemId: string) =>
    apiClient.get<
      Array<{
        id: string;
        problemId: string;
        designNotes: string;
        diagram: Record<string, unknown>;
        rubricChecklist: {
          evaluationType?: string;
          wordCount?: number;
          hasDiagram?: boolean;
          pillarsCovered?: number;
          pillarsTotal?: number;
          checks?: Array<{ pillar: string; covered: boolean }>;
          problemCriteria?: string[];
          disclaimer?: string;
        };
        submittedAt: string;
      }>
    >(`/api/v1/system-design/problems/${encodeURIComponent(problemId)}/submissions`),

  // Account & Security APIs
  uploadAvatar: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiClient.postFormData<Record<string, unknown>>('/api/v1/users/me/avatar', fd);
  },

  changePassword: (currentPassword: string, newPassword: string) =>
    apiClient.put<{ passwordChanged: boolean; message: string }>('/api/v1/users/me/password', {
      currentPassword,
      newPassword,
    }),

  listUserSessions: () =>
    apiClient.get<
      Array<{
        id: string;
        userAgent: string;
        ipAddress: string;
        revoked: boolean;
        lastActiveAt: string;
        expiresAt: string;
        createdAt: string;
      }>
    >('/api/v1/users/me/sessions'),

  revokeUserSession: (sessionId: string) =>
    apiClient.delete<{ revoked: boolean; sessionId: string }>(
      `/api/v1/users/me/sessions/${encodeURIComponent(sessionId)}`
    ),

  revokeOtherSessions: (keepSessionId?: string) =>
    apiClient.delete<{ revokedCount: number }>(
      keepSessionId
        ? `/api/v1/users/me/sessions/others?keepSessionId=${encodeURIComponent(keepSessionId)}`
        : '/api/v1/users/me/sessions/others'
    ),

  // Subscription Lifecycle APIs
  getSubscriptionPlans: () =>
    apiClient.get<
      Array<{
        id: string;
        entitlementId: string;
        name: string;
        badge?: string | null;
        kind: string;
        billingCycle: string;
        durationDays?: number | null;
        interviewPackCredits: number;
        priceInr: number;
        description: string;
        features: string[];
        highlighted: boolean;
      }>
    >('/api/v1/subscriptions/plans'),

  getSubscriptionHistory: () =>
    apiClient.get<
      Array<{
        id: string;
        subscriptionId: string;
        eventType: string;
        previousStatus?: string | null;
        newStatus: string;
        note?: string | null;
        createdAt: string;
      }>
    >('/api/v1/subscriptions/history'),

  cancelSubscription: (immediate = false) =>
    apiClient.post<Record<string, unknown>>(
      `/api/v1/subscriptions/cancel?immediate=${immediate ? 'true' : 'false'}`
    ),

  changeSubscriptionPlan: (targetPlanId: string) =>
    apiClient.post<Record<string, unknown>>('/api/v1/subscriptions/change-plan', { targetPlanId }),

  // Backend AI Voice (STT/TTS) APIs
  getVoiceStatus: () =>
    apiClient.get<{
      sttConfigured: boolean;
      sttProvider: string;
      ttsConfigured: boolean;
      ttsProvider: string;
      maxAudioBytes: number;
      maxTtsChars: number;
      fallbackMode: string;
    }>('/api/v1/voice/status'),

  transcribeAudioBackend: (audioBlob: Blob, language = 'en') => {
    const fd = new FormData();
    fd.append('file', audioBlob, 'recording.webm');
    return apiClient.postFormData<{
      transcript: string;
      provider: string;
      model: string;
      language: string;
      latencyMs: number;
    }>(`/api/v1/voice/transcribe?language=${encodeURIComponent(language)}`, fd);
  },

  synthesizeSpeechBackend: (text: string, voiceGender: 'female' | 'male' = 'female') =>
    apiClient.postBinary('/api/v1/voice/synthesize', { text, voiceGender }),

  // Admin APIs (strictly RBAC-protected on backend)
  adminGetOverview: () => apiClient.get<Record<string, number>>('/api/v1/admin/analytics/overview'),
  adminListUsers: (page = 0, size = 25) =>
    apiClient.get<{
      items: Array<{
        id: string;
        email: string;
        fullName: string;
        status: string;
        emailVerified: boolean;
        interviewCredits: number;
        roles: string[];
        lastLoginAt?: string | null;
        createdAt: string;
      }>;
      totalElements: number;
    }>(`/api/v1/admin/users?page=${page}&size=${size}`),
  adminUpdateUserStatus: (userId: string, status: string) =>
    apiClient.patch<Record<string, unknown>>(
      `/api/v1/admin/users/${encodeURIComponent(userId)}/status`,
      { status }
    ),
  adminUpdateUserRoles: (userId: string, roles: string[]) =>
    apiClient.put<Record<string, unknown>>(
      `/api/v1/admin/users/${encodeURIComponent(userId)}/roles`,
      { roles }
    ),
  adminListPayments: (limit = 50) =>
    apiClient.get<Array<Record<string, unknown>>>(`/api/v1/admin/payments?limit=${limit}`),
  adminListSubscriptions: (limit = 50) =>
    apiClient.get<Array<Record<string, unknown>>>(`/api/v1/admin/subscriptions?limit=${limit}`),
  adminListAuditLogs: (limit = 50) =>
    apiClient.get<
      Array<{
        id: string;
        actorUserId?: string | null;
        action: string;
        targetType: string;
        targetId: string;
        ipAddress?: string | null;
        correlationId?: string | null;
        detailsJson?: string | null;
        createdAt: string;
      }>
    >(`/api/v1/admin/audit-logs?limit=${limit}`),
  adminBulkImport: (domain: string, items: Array<Record<string, unknown>>) =>
    apiClient.post<{
      jobId: string;
      domain: string;
      status: string;
      itemsProcessed: number;
      itemsImported: number;
      itemsSkipped: number;
      itemsFailed: number;
      summary: string;
      errors: Array<{ rowIndex: number; id: string; error: string }>;
    }>('/api/v1/admin/content/import', { domain, items }),
  adminBulkImportFile: (domain: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiClient.postFormData<{
      jobId: string;
      domain: string;
      status: string;
      itemsProcessed: number;
      itemsImported: number;
      itemsSkipped: number;
      itemsFailed: number;
      summary: string;
      errors: Array<{ rowIndex: number; id: string; error: string }>;
    }>(`/api/v1/admin/content/import/file?domain=${encodeURIComponent(domain)}`, fd);
  },
  adminListImportJobs: (limit = 25) =>
    apiClient.get<Array<Record<string, unknown>>>(`/api/v1/admin/content/imports?limit=${limit}`),

  runDSACode: (problemId: string, language: string, sourceCode: string) =>
    apiClient.post(`/api/v1/dsa/problems/${encodeURIComponent(problemId)}/run`, {
      language,
      sourceCode,
    }),

  submitDSACode: (problemId: string, language: string, sourceCode: string) =>
    apiClient.post(`/api/v1/dsa/problems/${encodeURIComponent(problemId)}/submit`, {
      language,
      sourceCode,
    }),

  getDSASubmissions: (problemId?: string, page = 0, size = 50) => {
    const query = problemId
      ? `/api/v1/dsa/submissions?problemId=${encodeURIComponent(problemId)}&page=${page}&size=${size}`
      : `/api/v1/dsa/submissions?page=${page}&size=${size}`;
    return apiClient.get<{
      items: Array<{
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
        executionEngine: string;
        submittedAt: string;
      }>;
      totalElements: number;
    }>(query);
  },

  getSystemDesignCatalog: async () => {
    if (hasLiveBackendSession()) {
      try {
        const [topics, problems] = await Promise.all([
          apiClient.get<Array<Record<string, unknown>>>('/api/v1/system-design/topics'),
          apiClient.get<Array<Record<string, unknown>>>('/api/v1/system-design/problems'),
        ]);
        if (Array.isArray(topics) && Array.isArray(problems) && problems.length > 0) {
          return {
            concepts: SYSTEM_DESIGN_CONCEPTS,
            problems: SYSTEM_DESIGN_PROBLEMS,
            remoteTopicCount: topics.length,
            remoteProblemCount: problems.length,
          };
        }
      } catch {
        // Offline fallback
      }
    }
    return simulateLatency({
      concepts: SYSTEM_DESIGN_CONCEPTS,
      problems: SYSTEM_DESIGN_PROBLEMS,
    });
  },

  saveSystemDesignSubmission: (problemId: string, designNotes: string, diagramJson?: string) => {
    let diagram: Record<string, unknown> | undefined;
    if (diagramJson && diagramJson.trim()) {
      try {
        diagram = JSON.parse(diagramJson.trim()) as Record<string, unknown>;
      } catch {
        diagram = undefined;
      }
    }
    return apiClient.post(`/api/v1/system-design/problems/${encodeURIComponent(problemId)}/submissions`, {
      designNotes,
      diagram,
    });
  },

  createInterview: (payload: {
    role: string;
    experience: string;
    type: string;
    difficulty: string;
    durationMinutes: number;
    language: string;
    topics?: string[];
    avatarGender?: string;
    problemId?: string;
  }) => apiClient.post<Record<string, unknown>>('/api/v1/interviews', payload),

  submitInterviewTurn: (
    interviewId: string,
    payload: { candidateMessage: string; idempotencyKey?: string; codeSnippet?: string }
  ) =>
    apiClient.post<Record<string, unknown>>(
      `/api/v1/interviews/${encodeURIComponent(interviewId)}/turns`,
      payload
    ),

  recordInterviewCodeEvent: (
    interviewId: string,
    payload: { language: string; sourceCode: string; action: 'SNAPSHOT' | 'RUN' | 'SUBMIT'; executionStatus?: string }
  ) =>
    apiClient.post(
      `/api/v1/interviews/${encodeURIComponent(interviewId)}/code-events`,
      payload
    ),

  completeInterview: (
    interviewId: string,
    payload: { durationSpentMinutes?: number; finalLanguage?: string; finalCode?: string }
  ) =>
    apiClient.post<Record<string, unknown>>(
      `/api/v1/interviews/${encodeURIComponent(interviewId)}/complete`,
      payload
    ),

  getReports: () => apiClient.get<Array<Record<string, unknown>>>('/api/v1/reports'),

  getReportById: (reportId: string) =>
    apiClient.get<Record<string, unknown>>(`/api/v1/reports/${encodeURIComponent(reportId)}`),

  getReportSummary: () => apiClient.get<Record<string, unknown>>('/api/v1/reports/summary'),
};
