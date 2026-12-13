import type {
  BoundedInterviewPromptContext,
  CandidateAnswerAssessment,
  CodeExecutionResult,
  CodingAttemptRecord,
  IInterviewContextService,
  InterviewMemoryContext,
  SanitizedCodeExecutionContext,
  StructuredAIInterviewerResponse,
} from '@/services/interviewPlatformContracts';
import type { InterviewConfig, ProgrammingLanguage } from '@/types';

/**
 * Role- & Category-specific target assessment areas so the interviewer tracks
 * what has been thoroughly assessed vs. what still needs coverage.
 */
export function buildInitialAssessmentAreas(config: InterviewConfig): string[] {
  if (config.type === 'DSA') {
    return [
      'Problem Understanding',
      'Brute-Force & Optimization',
      'Code Implementation',
      'Edge Cases & Testing',
      'Complexity Analysis',
      'Follow-Up Optimization',
    ];
  }

  if (config.type === 'LLD') {
    return [
      'Requirements & Domain Entities',
      'OOP & SOLID Principles',
      'Design Patterns & Extensibility',
      'Concurrency & Thread Safety',
      'Edge Cases & Trade-offs',
    ];
  }

  if (config.type === 'HLD') {
    return [
      'Requirements & Capacity Estimation',
      'High-Level Architecture',
      'Data Modeling & Storage',
      'Scaling, Caching & Bottlenecks',
      'Reliability & Failure Modes',
    ];
  }

  switch (config.role) {
    case 'Java Developer':
      return [
        'Core Java & OOP',
        'Collections & HashMap Internals',
        'Multithreading & Concurrency',
        'JVM & Garbage Collection',
        'Java 8+ & Streams',
        'Exception Handling',
      ];
    case 'Backend Developer':
      return [
        'REST APIs & Idempotency',
        'Microservices & Communication',
        'Databases & Indexing',
        'Redis & Caching',
        'Message Queues & Async',
        'Authentication & API Gateway',
        'Distributed Systems',
      ];
    case 'Frontend Developer':
      return [
        'JavaScript & Event Loop',
        'TypeScript Type Safety',
        'React Rendering & Hooks',
        'State Management',
        'Web Performance & Browser Rendering',
        'Accessibility & API Integration',
      ];
    case 'Full Stack Developer':
      return [
        'React & Frontend Architecture',
        'REST APIs & Backend Services',
        'Database Design & Queries',
        'Authentication & Security',
        'Caching & System Scaling',
        'Problem Solving',
      ];
    case 'Software Engineer':
    default:
      return [
        'DSA & Problem Solving',
        'OOP & Clean Design',
        'DBMS & Indexing',
        'Operating Systems & Concurrency',
        'Computer Networks',
        'System Design (LLD/HLD)',
      ];
  }
}

export function normalizeQuestionKey(question: string): string {
  return question
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

function mergeUniqueStrings(existing: string[], incoming: string[], cap = 30): string[] {
  const seen = new Set(existing.map((s) => s.toLowerCase()));
  const next = [...existing];
  for (const item of incoming) {
    const clean = item.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      next.push(clean);
    }
  }
  return next.slice(0, cap);
}

/**
 * Strips all hidden test case details before passing execution output to any
 * interviewer orchestrator or LLM backend.
 *
 * Security invariant: NEVER leaks hidden test case inputs or expected answers to the LLM.
 */
export function sanitizeCodeEventForInterviewer(params: {
  problemTitle: string;
  problemStatement: string;
  language: ProgrammingLanguage;
  sourceCode: string;
  action?: 'run' | 'submit' | 'snapshot';
  executionResult?: CodeExecutionResult | null;
}): SanitizedCodeExecutionContext {
  const exec = params.executionResult;

  return {
    problemTitle: params.problemTitle,
    problemStatement: params.problemStatement,
    language: params.language,
    // Keep code bounded so an oversized file cannot bloat LLM prompt context
    sourceCode: params.sourceCode.slice(0, 6000),
    action: params.action,
    executionSummary: exec
      ? {
          status: exec.status,
          compiled: exec.compiled,
          compilerMessage: exec.compilerMessage,
          errorLine: exec.errorLine,
          passedCount: exec.passedCount,
          totalCount: exec.totalCount,
          runtimeMs: exec.runtimeMs,
          // Strictly filter OUT hidden test cases and omit expected/actual answer values
          publicCaseOutcomes: exec.caseResults
            .filter((cr) => !cr.isHidden)
            .map((cr) => ({
              label: cr.label,
              input: cr.input,
              passed: cr.passed,
            })),
        }
      : null,
  };
}

/**
 * In-memory structured interview context service implementing `IInterviewContextService`.
 *
 * Tracks full structured memory across turns while exposing a bounded prompt window
 * (`buildBoundedPromptContext`) so LLMs receive distilled context rather than unbounded transcripts.
 */
export class InterviewContextService implements IInterviewContextService {
  private sessions = new Map<string, InterviewMemoryContext>();

  createSession(params: {
    sessionId: string;
    candidateName: string;
    interviewerName: string;
    avatarGender: InterviewMemoryContext['avatarGender'];
    config: InterviewConfig;
    problemContext?: InterviewMemoryContext['latestProblemContext'];
  }): InterviewMemoryContext {
    const areas = buildInitialAssessmentAreas(params.config);
    const customTopics = params.config.topics.filter(
      (t) => !areas.some((a) => a.toLowerCase().includes(t.toLowerCase()))
    );
    const initialAreas = mergeUniqueStrings(areas, customTopics, 12);

    const memory: InterviewMemoryContext = {
      sessionId: params.sessionId,
      candidateName: params.candidateName,
      interviewerName: params.interviewerName,
      avatarGender: params.avatarGender,
      config: params.config,
      currentStage: params.config.type === 'DSA' ? 'WELCOME' : 'Introduction',
      currentDifficulty: params.config.difficulty,
      conversationState: 'greeting',
      remainingMinutes: params.config.durationMinutes,
      turnCount: 0,
      consecutiveStruggles: 0,
      activeTopic: initialAreas[0] ?? 'Technical Background',
      activeChainId: null,
      activeChainStep: 0,
      questionsAsked: [],
      answersReceived: [],
      topicsCovered: [],
      conceptsUnderstood: [],
      conceptsMisunderstood: [],
      followUpQuestions: [],
      candidateStrengths: [],
      knowledgeGaps: [],
      codingAttempts: [],
      uncoveredAssessmentAreas: initialAreas,
      latestProblemContext: params.problemContext,
    };

    this.sessions.set(params.sessionId, memory);
    return this.cloneMemory(memory);
  }

  getContext(sessionId: string): InterviewMemoryContext | null {
    const found = this.sessions.get(sessionId);
    return found ? this.cloneMemory(found) : null;
  }

  recordInterviewerResponse(
    sessionId: string,
    response: StructuredAIInterviewerResponse,
    chainMeta?: { chainId: string | null; chainStep: number }
  ): InterviewMemoryContext {
    const mem = this.sessions.get(sessionId);
    if (!mem) {
      throw new Error(`Interview memory context not found for session ${sessionId}`);
    }

    const qRecord = {
      id: `q_${Date.now()}_${mem.questionsAsked.length + 1}`,
      question: response.question,
      normalizedKey: normalizeQuestionKey(response.question),
      topic: response.topic,
      questionType: response.questionType,
      difficulty: response.difficulty,
      stage: response.nextInterviewStage,
      expectedConcepts: response.expectedConcepts,
      askedAt: new Date().toISOString(),
    };

    mem.questionsAsked.push(qRecord);
    if (
      response.questionType === 'follow_up' ||
      response.questionType === 'cross_question' ||
      response.questionType === 'challenge_misconception' ||
      response.questionType === 'depth_escalation' ||
      response.questionType === 'foundational_probe'
    ) {
      mem.followUpQuestions.push(response.question);
    }

    mem.currentStage = response.nextInterviewStage;
    mem.currentDifficulty = response.difficulty;
    mem.conversationState = response.conversationState;
    mem.activeTopic = response.topic;
    if (chainMeta) {
      mem.activeChainId = chainMeta.chainId;
      mem.activeChainStep = chainMeta.chainStep;
    }

    if (response.questionType !== 'opening' && response.questionType !== 'wrap_up') {
      mem.topicsCovered = mergeUniqueStrings(mem.topicsCovered, [response.topic]);
      // Mark matching uncovered area as assessed
      const lowerTopic = response.topic.toLowerCase();
      mem.uncoveredAssessmentAreas = mem.uncoveredAssessmentAreas.filter((area) => {
        const la = area.toLowerCase();
        return !la.includes(lowerTopic) && !lowerTopic.includes(la.split(' ')[0]);
      });
    }

    return this.cloneMemory(mem);
  }

  recordCandidateAnswer(
    sessionId: string,
    answerText: string,
    assessment: CandidateAnswerAssessment
  ): InterviewMemoryContext {
    const mem = this.sessions.get(sessionId);
    if (!mem) {
      throw new Error(`Interview memory context not found for session ${sessionId}`);
    }

    const lastQ = mem.questionsAsked[mem.questionsAsked.length - 1] ?? null;
    mem.turnCount += 1;

    mem.answersReceived.push({
      id: `ans_${Date.now()}_${mem.answersReceived.length + 1}`,
      questionId: lastQ?.id ?? null,
      topic: lastQ?.topic ?? mem.activeTopic,
      stage: mem.currentStage,
      answerText: answerText.trim(),
      assessment,
      answeredAt: new Date().toISOString(),
    });

    if (assessment.conceptsDemonstrated.length > 0) {
      mem.conceptsUnderstood = mergeUniqueStrings(
        mem.conceptsUnderstood,
        assessment.conceptsDemonstrated
      );
    }

    if (assessment.missingOrMisunderstoodConcepts.length > 0) {
      if (assessment.verdict === 'incorrect') {
        mem.conceptsMisunderstood = mergeUniqueStrings(
          mem.conceptsMisunderstood,
          assessment.missingOrMisunderstoodConcepts
        );
      }
      mem.knowledgeGaps = mergeUniqueStrings(
        mem.knowledgeGaps,
        assessment.missingOrMisunderstoodConcepts
      );
    }

    if (assessment.verdict === 'strong') {
      mem.consecutiveStruggles = 0;
      const strengthNote = `Strong clarity on ${lastQ?.topic ?? mem.activeTopic}${
        assessment.conceptsDemonstrated.length > 0
          ? ` (${assessment.conceptsDemonstrated.slice(0, 2).join(', ')})`
          : ''
      }`;
      mem.candidateStrengths = mergeUniqueStrings(mem.candidateStrengths, [strengthNote]);
    } else if (assessment.verdict === 'incorrect' || assessment.verdict === 'unclear') {
      mem.consecutiveStruggles += 1;
    } else {
      mem.consecutiveStruggles = Math.max(0, mem.consecutiveStruggles - 1);
    }

    return this.cloneMemory(mem);
  }

  recordCodingAttempt(sessionId: string, attempt: CodingAttemptRecord): InterviewMemoryContext {
    const mem = this.sessions.get(sessionId);
    if (!mem) {
      throw new Error(`Interview memory context not found for session ${sessionId}`);
    }
    mem.codingAttempts.push(attempt);
    if (attempt.status === 'Accepted') {
      mem.candidateStrengths = mergeUniqueStrings(mem.candidateStrengths, [
        `Delivered working ${attempt.language} code passing ${attempt.passedCount}/${attempt.totalCount} verified cases.`,
      ]);
      mem.topicsCovered = mergeUniqueStrings(mem.topicsCovered, ['Code Implementation', 'Testing']);
    }
    return this.cloneMemory(mem);
  }

  updateRemainingMinutes(sessionId: string, remainingMinutes: number): void {
    const mem = this.sessions.get(sessionId);
    if (!mem) return;
    mem.remainingMinutes = Math.max(0, remainingMinutes);
  }

  hasAskedSimilarQuestion(sessionId: string, question: string): boolean {
    const mem = this.sessions.get(sessionId);
    if (!mem) return false;
    const candidateKey = normalizeQuestionKey(question);
    if (!candidateKey) return false;

    const candidateWords = new Set(candidateKey.split(' ').filter((w) => w.length > 3));

    for (const prev of mem.questionsAsked) {
      if (prev.normalizedKey === candidateKey) return true;
      const prevWords = new Set(prev.normalizedKey.split(' ').filter((w) => w.length > 3));
      if (candidateWords.size === 0 || prevWords.size === 0) continue;
      let overlap = 0;
      for (const w of candidateWords) {
        if (prevWords.has(w)) overlap += 1;
      }
      const similarity = overlap / Math.min(candidateWords.size, prevWords.size);
      if (similarity >= 0.78) return true;
    }

    return false;
  }

  buildBoundedPromptContext(
    sessionId: string,
    codeContext?: SanitizedCodeExecutionContext,
    maxRecentTurns = 6
  ): BoundedInterviewPromptContext {
    const mem = this.sessions.get(sessionId);
    if (!mem) {
      throw new Error(`Interview memory context not found for session ${sessionId}`);
    }

    const recentAnswers = mem.answersReceived.slice(-maxRecentTurns);
    const recentTurns = recentAnswers.map((ans) => {
      const matchedQ = mem.questionsAsked.find((q) => q.id === ans.questionId);
      return {
        question: (matchedQ?.question ?? '').slice(0, 320),
        answer: ans.answerText.slice(0, 600),
        verdict: ans.assessment.verdict,
        topic: ans.topic,
      };
    });

    return {
      sessionId: mem.sessionId,
      candidateName: mem.candidateName,
      interviewerName: mem.interviewerName,
      role: mem.config.role,
      experience: mem.config.experience,
      category: mem.config.type,
      currentStage: mem.currentStage,
      currentDifficulty: mem.currentDifficulty,
      remainingMinutes: mem.remainingMinutes,
      activeTopic: mem.activeTopic,
      topicsCovered: [...mem.topicsCovered],
      uncoveredAssessmentAreas: [...mem.uncoveredAssessmentAreas],
      conceptsUnderstood: [...mem.conceptsUnderstood],
      conceptsMisunderstood: [...mem.conceptsMisunderstood],
      candidateStrengths: [...mem.candidateStrengths],
      knowledgeGaps: [...mem.knowledgeGaps],
      recentTurns,
      askedQuestionKeys: mem.questionsAsked.map((q) => q.normalizedKey),
      codeContext,
    };
  }

  clearSession(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  private cloneMemory(mem: InterviewMemoryContext): InterviewMemoryContext {
    return {
      ...mem,
      questionsAsked: [...mem.questionsAsked],
      answersReceived: [...mem.answersReceived],
      topicsCovered: [...mem.topicsCovered],
      conceptsUnderstood: [...mem.conceptsUnderstood],
      conceptsMisunderstood: [...mem.conceptsMisunderstood],
      followUpQuestions: [...mem.followUpQuestions],
      candidateStrengths: [...mem.candidateStrengths],
      knowledgeGaps: [...mem.knowledgeGaps],
      codingAttempts: [...mem.codingAttempts],
      uncoveredAssessmentAreas: [...mem.uncoveredAssessmentAreas],
    };
  }
}

export const interviewContextService = new InterviewContextService();
