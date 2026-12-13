import {
  APTITUDE_CATEGORIES,
  APTITUDE_TESTS,
  APTITUDE_TOPICS,
  getAptitudeTestById,
  getAptitudeTestsByCategory,
  getAptitudeTestsByTopic,
  getAptitudeTopicById,
} from '@/data/aptitudeData';
import { CORE_SUBJECTS } from '@/data/coreSubjectsData';
import { DSA_PROBLEMS } from '@/data/dsaData';
import { LEARNING_TRACKS } from '@/data/learningHubData';
import { SYSTEM_DESIGN_CONCEPTS, SYSTEM_DESIGN_PROBLEMS } from '@/data/systemDesignData';
import { ApiClientError, apiClient, isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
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
          const remoteTopicIds = new Set(tops.map((t) => t.id));
          const mergedTopics = [
            ...tops.map((t) => {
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
                  };
            }),
            ...APTITUDE_TOPICS.filter((lt) => !remoteTopicIds.has(lt.id)),
          ];
          const testMap = new Map(APTITUDE_TESTS.map((t) => [t.id, t]));
          const remoteTestIds = new Set(tests.map((t) => t.id));
          const mergedTests = [
            ...tests.map((t) => {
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
                pricingTier: existing?.pricingTier ?? (t.testNumber <= 8 ? 'standard' : t.testNumber <= 14 ? 'intermediate' : 'advanced'),
                tags: t.tags ?? [],
                instructions: t.instructions ?? [],
                questions: existing?.questions ?? [],
              } as AptitudeTest;
            }),
            ...APTITUDE_TESTS.filter((lt) => !remoteTestIds.has(lt.id)),
          ];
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
            isFree?: boolean;
            priceInr?: number;
            lessons?: Array<{
              id: string;
              courseId: string;
              moduleId: string;
              title: string;
              summary: string;
              readMinutes: number;
              difficulty: string;
              isFree?: boolean;
              priceInr?: number;
              completed?: boolean;
              accessStatus?: string;
              sections?: Array<{
                heading: string;
                content: string;
                diagram?: string;
                bullets?: string[];
                qa?: Array<{ question: string; answer: string }>;
                code?: { language: string; filename: string; snippet: string };
                callout?: string;
                quiz?: Array<{
                  id: string;
                  prompt: string;
                  options: string[];
                  correctIndex: number;
                  explanation: string;
                }>;
              }>;
              keyTakeaways?: string[];
            }>;
          }>
        >('/api/v1/learning/courses');
        if (Array.isArray(remote) && remote.length > 0) {
          const localById = new Map(LEARNING_TRACKS.map((t) => [t.id, t]));
          return remote.map((c): LearningTrack => {
            const local = localById.get(c.id);
            const remoteLessons = (c.lessons ?? []).map((l) => {
              const rawSections = Array.isArray(l.sections) ? l.sections : [];
              const embeddedQuiz = rawSections.flatMap((s) => (Array.isArray(s.quiz) ? s.quiz : []));
              const contentSections = rawSections.filter((s) => !(Array.isArray(s.quiz) && s.quiz.length > 0 && !s.diagram && !s.code && !s.qa?.length && !s.bullets?.length));
              return {
                id: l.id,
                trackId: c.id,
                moduleGroup: c.category || 'Core Module',
                title: l.title,
                summary: l.summary,
                readMinutes: l.readMinutes || 12,
                difficulty: (l.difficulty as 'Easy' | 'Medium' | 'Hard') || 'Medium',
                isFree: l.isFree ?? c.isFree ?? true,
                priceInr: l.priceInr ?? c.priceInr ?? 0,
                accessStatus: l.accessStatus,
                sections:
                  contentSections.length > 0
                    ? contentSections
                    : [{ heading: l.title, content: l.summary }],
                keyTakeaways:
                  Array.isArray(l.keyTakeaways) && l.keyTakeaways.length > 0
                    ? l.keyTakeaways
                    : [l.summary],
                relatedPractice: embeddedQuiz,
              };
            });
            const seenIds = new Set(remoteLessons.map((x) => x.id));
            const extraLocal = (local?.lessons ?? []).filter((x) => !seenIds.has(x.id));
            return {
              id: c.id,
              title: c.title,
              subtitle: c.subtitle,
              category: c.category,
              level: (c.level as 'Beginner' | 'Intermediate' | 'Advanced') || 'Intermediate',
              estimatedHours: c.estimatedHours || 10,
              lessons: [...remoteLessons, ...extraLocal],
            };
          });
        }
      } catch {
        // Offline fallback
      }
    }
    return simulateLatency(LEARNING_TRACKS);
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

  getDSAProblemById: async (
    problemId: string,
    options?: { revealEditorial?: boolean }
  ): Promise<DSAProblem | null> => {
    if (hasLiveBackendSession()) {
      try {
        const query = options?.revealEditorial ? '?revealEditorial=true' : '';
        const p = await apiClient.get<{
          id: string;
          problemNumber: number;
          title: string;
          slug: string;
          difficulty: string;
          topics: string[];
          subtopic?: string;
          companies: string[];
          acceptanceRate: number;
          estimatedMinutes?: number;
          timeComplexityHint?: string;
          spaceComplexityHint?: string;
          description: string;
          inputFormat?: string;
          outputFormat?: string;
          constraints: string[];
          examples: Array<{ input: string; output: string; explanation?: string }>;
          edgeCases?: string[];
          acceptanceCriteria?: string[];
          hints: string[];
          starterCode: Record<string, string>;
          approachSummary?: string | null;
          editorialMarkdown?: string | null;
          editorialUnlocked?: boolean;
          userStatus?: string;
          hiddenTestCaseCount?: number;
          sampleTestCases: Array<{ id: string; input: string; expectedOutput: string; explanation?: string }>;
          similarProblems?: Array<{
            id: string;
            problemNumber: number;
            title: string;
            difficulty: string;
            topics: string[];
          }>;
        }>(`/api/v1/dsa/problems/${encodeURIComponent(problemId)}${query}`);
        if (p?.id) {
          const local = DSA_PROBLEMS.find((x) => x.slug === p.slug);
          return {
            id: p.id,
            number: p.problemNumber,
            title: p.title,
            slug: p.slug,
            difficulty: (p.difficulty as 'Easy' | 'Medium' | 'Hard') || 'Medium',
            topics: p.topics ?? [],
            subtopic: p.subtopic,
            companies: p.companies ?? [],
            acceptanceRate: Number(p.acceptanceRate ?? 50),
            estimatedMinutes: p.estimatedMinutes ?? 25,
            timeComplexityHint: p.timeComplexityHint || local?.timeComplexityHint || 'O(N)',
            spaceComplexityHint: p.spaceComplexityHint || local?.spaceComplexityHint || 'O(N)',
            description: p.description,
            inputFormat: p.inputFormat ?? '',
            outputFormat: p.outputFormat ?? '',
            constraints: p.constraints ?? [],
            examples: (p.examples ?? []).map((ex) => ({
              input: ex.input,
              output: ex.output,
              explanation: ex.explanation ?? '',
            })),
            edgeCases: p.edgeCases ?? [],
            acceptanceCriteria: p.acceptanceCriteria ?? [],
            hints: p.hints ?? [],
            starterCode: {
              Java: p.starterCode?.Java ?? local?.starterCode.Java ?? 'class Solution {\n    public String solve(String input) {\n        return "";\n    }\n}',
              Python: p.starterCode?.Python ?? local?.starterCode.Python ?? 'def solve(data: str):\n    return ""',
              JavaScript: p.starterCode?.JavaScript ?? local?.starterCode.JavaScript ?? 'function solve(input) {\n  return "";\n}',
              'C++': p.starterCode?.['C++'] ?? local?.starterCode['C++'] ?? '#include <iostream>\n#include <vector>\n#include <string>\nusing namespace std;\n\nint main() {\n    return 0;\n}',
              TypeScript: p.starterCode?.TypeScript ?? p.starterCode?.JavaScript ?? local?.starterCode.TypeScript ?? 'function solve(input: string): string {\n  return "";\n}',
            },
            testCases: (p.sampleTestCases ?? []).map((tc) => ({
              id: tc.id,
              input: tc.input,
              expectedOutput: tc.expectedOutput,
              explanation: tc.explanation,
              isHidden: false,
            })),
            hiddenTestCaseCount: p.hiddenTestCaseCount ?? 0,
            userStatus: p.userStatus ?? 'UNATTEMPTED',
            approachSummary: p.approachSummary ?? '',
            editorialMarkdown: p.editorialMarkdown ?? '',
            editorialUnlocked: Boolean(p.editorialUnlocked),
            similarProblems: (p.similarProblems ?? []).map((sp) => ({
              id: sp.id,
              problemNumber: sp.problemNumber,
              title: sp.title,
              difficulty: (sp.difficulty as 'Easy' | 'Medium' | 'Hard') || 'Medium',
              topics: sp.topics ?? [],
            })),
          };
        }
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 402) {
          throw err;
        }
        // Fallback offline only when server unreachable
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

  runDSACode: (problemId: string, language: string, sourceCode: string, customInput?: string) =>
    apiClient.post<{
      submissionId: string;
      problemId: string;
      problemTitle: string;
      mode: string;
      language: string;
      status: string;
      compiled: boolean;
      compilerOutput: string;
      runtimeMs: number;
      memoryMb: number;
      passedCases: number;
      totalCases: number;
      executionEngine: string;
      liveExecutionConfigured: boolean;
      notice: string | null;
      caseResults: Array<{
        testCaseId: string;
        hidden: boolean;
        passed: boolean;
        input: string | null;
        expectedOutput: string | null;
        actualOutput: string | null;
        runtimeMs: number;
        statusLabel: string;
      }>;
      submittedAt: string;
    }>(
      `/api/v1/dsa/problems/${encodeURIComponent(problemId)}/run`,
      {
        language,
        sourceCode,
        customInput: customInput?.trim() ? customInput : undefined,
      },
      { timeoutMs: 45_000 }
    ),

  submitDSACode: (problemId: string, language: string, sourceCode: string) =>
    apiClient.post<{
      submissionId: string;
      problemId: string;
      problemTitle: string;
      mode: string;
      language: string;
      status: string;
      compiled: boolean;
      compilerOutput: string;
      runtimeMs: number;
      memoryMb: number;
      passedCases: number;
      totalCases: number;
      executionEngine: string;
      liveExecutionConfigured: boolean;
      notice: string | null;
      caseResults: Array<{
        testCaseId: string;
        hidden: boolean;
        passed: boolean;
        input: string | null;
        expectedOutput: string | null;
        actualOutput: string | null;
        runtimeMs: number;
        statusLabel: string;
      }>;
      submittedAt: string;
    }>(
      `/api/v1/dsa/problems/${encodeURIComponent(problemId)}/submit`,
      {
        language,
        sourceCode,
      },
      { timeoutMs: 45_000 }
    ),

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

  verifyAptitudeTestAccess: (testId: string) =>
    apiClient.get<{
      testId: string;
      isFree: boolean;
      priceInr: number;
      unlocked: boolean;
      accessStatus: string;
    }>(`/api/v1/aptitude/tests/${encodeURIComponent(testId)}/access`),

  // ===========================================================================
  // Career Roadmaps APIs
  // ===========================================================================
  listRoadmaps: () =>
    apiClient.get<
      Array<{
        id: string;
        slug: string;
        profileType: string;
        experienceLevel?: string | null;
        title: string;
        subtitle: string;
        description: string;
        estimatedWeeks: number;
        totalStages: number;
        completedStages: number;
        progressPercent: number;
        selected: boolean;
      }>
    >('/api/v1/roadmaps'),

  getRoadmapSelection: () =>
    apiClient.get<{
      profileType: string;
      experienceLevel?: string | null;
      roadmapId: string;
      roadmapTitle: string;
      completedStages: number;
      totalStages: number;
      progressPercent: number;
      nextStageId?: string | null;
      nextStageTitle?: string | null;
      updatedAt: string;
    } | null>('/api/v1/roadmaps/selection'),

  saveRoadmapSelection: (profileType: string, experienceLevel?: string | null) =>
    apiClient.put<{
      profileType: string;
      experienceLevel?: string | null;
      roadmapId: string;
      roadmapTitle: string;
      completedStages: number;
      totalStages: number;
      progressPercent: number;
      nextStageId?: string | null;
      nextStageTitle?: string | null;
      updatedAt: string;
    }>('/api/v1/roadmaps/selection', {
      profileType,
      experienceLevel: experienceLevel || null,
    }),

  getRoadmapDetail: (roadmapId: string) =>
    apiClient.get<{
      id: string;
      slug: string;
      profileType: string;
      experienceLevel?: string | null;
      title: string;
      subtitle: string;
      description: string;
      estimatedWeeks: number;
      totalStages: number;
      completedStages: number;
      progressPercent: number;
      totalTopics: number;
      completedTopics: number;
      topicProgressPercent: number;
      resumeStageId?: string | null;
      resumeStageTitle?: string | null;
      personalizedContext?: {
        designation: string;
        experienceBand: string;
        targetCompanies: string[];
        weeklyGoalSummary: string;
        topicsCompletedThisWeek: number;
        pendingTopicsCount: number;
        upcomingMilestones: string[];
        revisionReminders: string[];
        missedTargetsNotice?: string | null;
      };
      stages: Array<{
        id: string;
        stageNumber: number;
        title: string;
        learningObjective: string;
        whatToLearn: string;
        whyItMatters: string;
        prerequisites: string[];
        recommendedOrder: string[];
        estimatedDuration: string;
        dailyTarget: string;
        weeklyTarget: string;
        practiceTasks: string[];
        dsaQuestions: Array<{
          id: string;
          title: string;
          difficulty: string;
          solved: boolean;
        }>;
        miniProject?: {
          title: string;
          scope: string;
          deliverables: string[];
        } | null;
        revisionPlan: string;
        assessment?: {
          passingScorePercent: number;
          questions: Array<{
            id: string;
            prompt: string;
            options: string[];
          }>;
          lastScorePercent?: number | null;
          passed?: boolean | null;
          attemptsCount: number;
          lastCompletedAt?: string | null;
        } | null;
        completionCriteria: string[];
        expectedOutcome: string;
        nextStageRecommendation: string;
        topics: Array<{
          id: string;
          title: string;
          whatItIs: string;
          whyImportant: string;
          whatToUnderstand: string;
          subtopics: string[];
          whatToPractice: string;
          commonMistakes: string[];
          targetDepth: string;
          interviewQuestions: string[];
          completed: boolean;
          completedAt?: string | null;
        }>;
        completedTopicsCount: number;
        totalTopicsCount: number;
        checklist: string[];
        completedChecklist: string[];
        platformModules: Array<{ label: string; href: string }>;
        externalResources: Array<{
          id: string;
          title: string;
          sourceName: string;
          originalUrl: string;
          resourceType: string;
        }>;
        completed: boolean;
        state: 'COMPLETED' | 'ACTIVE' | 'UPCOMING';
        completedAt?: string | null;
      }>;
    }>(`/api/v1/roadmaps/${encodeURIComponent(roadmapId)}`),

  updateRoadmapStageProgress: (
    roadmapId: string,
    stageId: string,
    payload: { completed?: boolean; completedChecklist?: string[] }
  ) =>
    apiClient.post<{
      roadmapId: string;
      stageId: string;
      completed: boolean;
      completedChecklist: string[];
      completedStages: number;
      totalStages: number;
      progressPercent: number;
    }>(
      `/api/v1/roadmaps/${encodeURIComponent(roadmapId)}/stages/${encodeURIComponent(stageId)}/progress`,
      payload
    ),

  updateRoadmapTopicProgress: (roadmapId: string, stageId: string, topicId: string, completed: boolean) =>
    apiClient.post<{
      roadmapId: string;
      stageId: string;
      topicId: string;
      completed: boolean;
      completedTopicsInStage: number;
      totalTopicsInStage: number;
      totalRoadmapCompletedTopics: number;
      totalRoadmapTopics: number;
      topicProgressPercent: number;
    }>(
      `/api/v1/roadmaps/${encodeURIComponent(roadmapId)}/stages/${encodeURIComponent(stageId)}/topics/${encodeURIComponent(topicId)}`,
      { completed }
    ),

  submitRoadmapStageAssessment: (
    roadmapId: string,
    stageId: string,
    answers: Record<string, number>
  ) =>
    apiClient.post<{
      roadmapId: string;
      stageId: string;
      scorePercent: number;
      correctCount: number;
      totalQuestions: number;
      passingScorePercent: number;
      passed: boolean;
      attemptsCount: number;
      feedback: Array<{
        questionId: string;
        prompt: string;
        selectedIndex: number | null;
        correctIndex: number;
        correct: boolean;
        explanation: string;
      }>;
    }>(
      `/api/v1/roadmaps/${encodeURIComponent(roadmapId)}/stages/${encodeURIComponent(stageId)}/assessment`,
      { answers }
    ),

  // ===========================================================================
  // DSA 27-Topic Question Bank APIs
  // ===========================================================================
  getDSATopics: () =>
    apiClient.get<
      Array<{
        id: string;
        name: string;
        problemCount: number;
        solvedCount: number;
        easyCount: number;
        mediumCount: number;
        hardCount: number;
        completionPercent: number;
      }>
    >('/api/v1/dsa/topics'),

  getDSAProblemsPaged: (params: {
    topic?: string;
    difficulty?: string;
    status?: string;
    bookmarked?: boolean;
    search?: string;
    page?: number;
    size?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.topic && params.topic !== 'All') qs.set('topic', params.topic);
    if (params.difficulty && params.difficulty !== 'All') qs.set('difficulty', params.difficulty);
    if (params.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params.bookmarked) qs.set('bookmarked', 'true');
    if (params.search?.trim()) qs.set('search', params.search.trim());
    qs.set('page', String(params.page ?? 0));
    qs.set('size', String(params.size ?? 25));
    return apiClient.get<{
      items: Array<{
        id: string;
        problemNumber: number;
        title: string;
        slug: string;
        difficulty: 'Easy' | 'Medium' | 'Hard';
        topics: string[];
        subtopic?: string | null;
        companies: string[];
        acceptanceRate: number;
        externalUrl?: string | null;
        isFree: boolean;
        priceInr: number;
        unlocked: boolean;
        userStatus: string;
        attemptsCount: number;
        bestRuntimeMs?: number | null;
        bookmarked: boolean;
      }>;
      page: number;
      size: number;
      totalElements: number;
      totalPages: number;
      first: boolean;
      last: boolean;
    }>(`/api/v1/dsa/problems?${qs.toString()}`);
  },

  // ===========================================================================
  // Weekend Coding Contest APIs (Recurring Sat 7 PM IST / Sun 10 AM IST)
  // ===========================================================================
  listContests: () =>
    apiClient.get<
      Array<{
        id: string;
        slug: string;
        title: string;
        description: string;
        startAt: string;
        endAt: string;
        registrationOpenAt: string;
        timezone: string;
        status: 'UPCOMING' | 'REGISTRATION_OPEN' | 'LIVE' | 'COMPLETED';
        published: boolean;
        registered: boolean;
        participantCount: number;
        problemCount: number;
        secondsUntilStart: number;
        secondsRemaining: number;
        serverNow: string;
        recurringSlot?: string | null;
        slotKey?: string | null;
        preparationStatus?: string;
        preparationError?: string | null;
        violationPolicy?: {
          maxWarnings: number;
          requireFullscreenConsent: boolean;
          logFullscreenExit: boolean;
          logTabSwitch: boolean;
          logFocusLoss: boolean;
          penaltyAction: string;
          preserveSubmissionsOnExit: boolean;
        };
      }>
    >('/api/v1/contests'),

  getContestRecurringSchedule: () =>
    apiClient.get<{
      timezone: string;
      serverNow: string;
      saturdaySlot: {
        recurringSlot: string;
        label: string;
        recurrenceRule: string;
        timezone: string;
        contestId: string;
        contestTitle: string;
        status: 'UPCOMING' | 'REGISTRATION_OPEN' | 'LIVE' | 'COMPLETED';
        preparationStatus: string;
        startAt: string;
        endAt: string;
        durationMinutes: number;
        problemCount: number;
        difficultyDistribution: string[];
        registered: boolean;
        secondsUntilStart: number;
        secondsRemaining: number;
      };
      sundaySlot: {
        recurringSlot: string;
        label: string;
        recurrenceRule: string;
        timezone: string;
        contestId: string;
        contestTitle: string;
        status: 'UPCOMING' | 'REGISTRATION_OPEN' | 'LIVE' | 'COMPLETED';
        preparationStatus: string;
        startAt: string;
        endAt: string;
        durationMinutes: number;
        problemCount: number;
        difficultyDistribution: string[];
        registered: boolean;
        secondsUntilStart: number;
        secondsRemaining: number;
      };
    }>('/api/v1/contests/schedule'),

  getContestNotificationPreferences: () =>
    apiClient.get<{
      inAppEnabled: boolean;
      browserPushEnabled: boolean;
      emailEnabled: boolean;
      dayOfEnabled: boolean;
      remind30mEnabled: boolean;
      remind5mEnabled: boolean;
    }>('/api/v1/contests/notification-preferences'),

  updateContestNotificationPreferences: (payload: {
    inAppEnabled?: boolean;
    browserPushEnabled?: boolean;
    emailEnabled?: boolean;
    dayOfEnabled?: boolean;
    remind30mEnabled?: boolean;
    remind5mEnabled?: boolean;
  }) =>
    apiClient.put<{
      inAppEnabled: boolean;
      browserPushEnabled: boolean;
      emailEnabled: boolean;
      dayOfEnabled: boolean;
      remind30mEnabled: boolean;
      remind5mEnabled: boolean;
    }>('/api/v1/contests/notification-preferences', payload),

  recordContestIntegrityEvent: (contestId: string, eventType: string, details?: string) =>
    apiClient.post<{
      id: string;
      contestId: string;
      eventType: string;
      details: string;
      warningNumber: number;
      maxWarnings: number;
      thresholdExceeded: boolean;
      submissionsPreserved: boolean;
      occurredAt: string;
    }>(`/api/v1/contests/${encodeURIComponent(contestId)}/integrity-events`, {
      eventType,
      details: details ?? '',
    }),

  listContestIntegrityEvents: (contestId: string) =>
    apiClient.get<
      Array<{
        id: string;
        contestId: string;
        eventType: string;
        details: string;
        warningNumber: number;
        maxWarnings: number;
        thresholdExceeded: boolean;
        submissionsPreserved: boolean;
        occurredAt: string;
      }>
    >(`/api/v1/contests/${encodeURIComponent(contestId)}/integrity-events`),

  listContestDrafts: (contestId: string) =>
    apiClient.get<
      Array<{
        contestId: string;
        problemId: string;
        language: string;
        sourceCode: string;
        updatedAt: string;
      }>
    >(`/api/v1/contests/${encodeURIComponent(contestId)}/drafts`),

  saveContestDraft: (contestId: string, problemId: string, language: string, sourceCode: string) =>
    apiClient.put<{
      contestId: string;
      problemId: string;
      language: string;
      sourceCode: string;
      updatedAt: string;
    }>(`/api/v1/contests/${encodeURIComponent(contestId)}/drafts`, {
      problemId,
      language,
      sourceCode,
    }),

  listNotifications: () =>
    apiClient.get<{
      unreadCount: number;
      items: Array<{
        id: string;
        category: string;
        title: string;
        message: string;
        href?: string | null;
        read: boolean;
        createdAt: string;
      }>;
    }>('/api/v1/notifications'),

  markNotificationReadRemote: (notificationId: string) =>
    apiClient.patch<{ read: boolean }>(`/api/v1/notifications/${encodeURIComponent(notificationId)}/read`),

  markAllNotificationsReadRemote: () =>
    apiClient.patch<{ updated: number }>('/api/v1/notifications/read-all'),

  getContestDetail: (contestId: string) =>
    apiClient.get<{
      summary: {
        id: string;
        slug: string;
        title: string;
        description: string;
        startAt: string;
        endAt: string;
        registrationOpenAt: string;
        timezone: string;
        status: 'UPCOMING' | 'REGISTRATION_OPEN' | 'LIVE' | 'COMPLETED';
        published: boolean;
        registered: boolean;
        participantCount: number;
        problemCount: number;
        secondsUntilStart: number;
        secondsRemaining: number;
        serverNow: string;
        recurringSlot?: string | null;
        slotKey?: string | null;
        preparationStatus?: string;
        preparationError?: string | null;
        violationPolicy?: {
          maxWarnings: number;
          requireFullscreenConsent: boolean;
          logFullscreenExit: boolean;
          logTabSwitch: boolean;
          logFocusLoss: boolean;
          penaltyAction: string;
          preserveSubmissionsOnExit: boolean;
        };
      };
      scoringRulesSummary: string;
      problems: Array<{
        contestProblemId: string;
        problemOrder: number;
        problemId: string;
        title: string;
        difficultySlot: string;
        points: number;
        userStatus: string;
        pointsAwarded: number;
      }>;
    }>(`/api/v1/contests/${encodeURIComponent(contestId)}`),

  registerContest: (contestId: string) =>
    apiClient.post<{ registrationId: string; contestId: string; alreadyRegistered: boolean }>(
      `/api/v1/contests/${encodeURIComponent(contestId)}/register`
    ),

  runContestProblem: (
    contestId: string,
    problemOrder: number,
    language: string,
    sourceCode: string,
    customInput?: string
  ) =>
    apiClient.post<{
      submissionId?: string | null;
      problemId: string;
      problemTitle: string;
      mode: string;
      language: string;
      status: string;
      compiled: boolean;
      compilerOutput?: string | null;
      runtimeMs: number;
      memoryMb: number;
      passedCases: number;
      totalCases: number;
      executionEngine: string;
      liveExecutionConfigured: boolean;
      notice?: string | null;
      caseResults: Array<{
        testCaseId: string;
        hidden: boolean;
        passed: boolean;
        input?: string | null;
        expectedOutput?: string | null;
        actualOutput?: string | null;
        runtimeMs: number;
        statusLabel: string;
      }>;
    }>(
      `/api/v1/contests/${encodeURIComponent(contestId)}/problems/${problemOrder}/run`,
      { language, sourceCode, customInput: customInput ?? null },
      { timeoutMs: 45_000 }
    ),

  submitContestProblem: (contestId: string, problemOrder: number, language: string, sourceCode: string) =>
    apiClient.post<{
      submissionId: string;
      contestId: string;
      problemOrder: number;
      problemId: string;
      problemTitle: string;
      language: string;
      status: string;
      passedCases: number;
      totalCases: number;
      pointsAwarded: number;
      runtimeMs: number;
      memoryMb: number;
      executionEngine: string;
      submittedAt: string;
    }>(
      `/api/v1/contests/${encodeURIComponent(contestId)}/problems/${problemOrder}/submit`,
      { language, sourceCode },
      { timeoutMs: 45_000 }
    ),

  getContestSummary: (contestId: string) =>
    apiClient.get<{
      contestId: string;
      title: string;
      status: string;
      rank: number | null;
      totalParticipants: number;
      totalPoints: number;
      maxPossiblePoints: number;
      problemsSolved: number;
      totalProblems: number;
      totalPenaltyMinutes: number;
      editorialsAvailable: boolean;
      problemResults: Array<{
        problemOrder: number;
        problemId: string;
        title: string;
        difficultySlot: string;
        maxPoints: number;
        bestPointsAwarded: number;
        status: string;
        attempts: number;
        topics: string[];
        expectedTimeComplexity: string;
        expectedSpaceComplexity: string;
        editorial: string | null;
      }>;
      performanceInsights: string[];
      recommendedRevisionTopics: string[];
    }>(`/api/v1/contests/${encodeURIComponent(contestId)}/summary`),

  getMyContestHistory: () =>
    apiClient.get<
      Array<{
        contestId: string;
        title: string;
        status: string;
        startAt: string;
        endAt: string;
        rank: number | null;
        totalParticipants: number;
        totalPoints: number;
        problemsSolved: number;
        totalProblems: number;
        totalPenaltyMinutes: number;
      }>
    >('/api/v1/contests/my-history'),

  getContestLeaderboard: (contestId: string) =>
    apiClient.get<
      Array<{
        rank: number;
        userId: string;
        username: string;
        problemsSolved: number;
        totalPoints: number;
        totalPenaltyMinutes: number;
        lastAcceptedAt?: string | null;
        contestStatus: string;
      }>
    >(`/api/v1/contests/${encodeURIComponent(contestId)}/leaderboard`),

  getMyContestSubmissions: (contestId: string) =>
    apiClient.get<
      Array<{
        submissionId: string;
        contestId: string;
        problemOrder: number;
        problemId: string;
        problemTitle: string;
        language: string;
        status: string;
        passedCases: number;
        totalCases: number;
        pointsAwarded: number;
        runtimeMs: number;
        memoryMb: number;
        executionEngine: string;
        submittedAt: string;
      }>
    >(`/api/v1/contests/${encodeURIComponent(contestId)}/my-submissions`),

  adminListContests: () => apiClient.get<Array<Record<string, unknown>>>('/api/v1/admin/contests'),
  adminCreateContest: (payload: {
    title: string;
    description: string;
    startAt: string;
    endAt: string;
    registrationOpenAt?: string;
    timezone?: string;
    published?: boolean;
    problemIds: string[];
  }) => apiClient.post<Record<string, unknown>>('/api/v1/admin/contests', payload),
  adminToggleContestPublish: (contestId: string, published: boolean) =>
    apiClient.patch<Record<string, unknown>>(
      `/api/v1/admin/contests/${encodeURIComponent(contestId)}/publish?published=${published ? 'true' : 'false'}`
    ),
  adminListContestParticipants: (contestId: string) =>
    apiClient.get<Array<Record<string, unknown>>>(
      `/api/v1/admin/contests/${encodeURIComponent(contestId)}/participants`
    ),
};
