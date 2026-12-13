import {
  analyzeCandidateCodePatterns,
  CONVERSATIONAL_CONCEPT_CHAINS,
  NATURAL_ACKNOWLEDGEMENTS,
  TECHNICAL_MISCONCEPTIONS,
  type ConversationalConceptChain,
} from '@/data/interviewKnowledgeGraph';
import {
  DSA_INTERVIEW_STAGES,
  normalizeDSALanguage,
  simulatedDSAInterviewerService,
} from '@/data/dsaInterviewScripts';
import { resolveProtectedClarificationAnswer } from '@/services/dsaProblemBankService';
import { interviewContextService } from '@/services/interviewContextService';
import type {
  CandidateAnswerAssessment,
  CandidateTurnRequest,
  CodeReviewFollowUpRequest,
  DynamicInterviewerTurnRequest,
  ILLMInterviewerService,
  InterviewMemoryContext,
  InterviewerTurnResponse,
  StartInterviewSessionRequest,
  StructuredAIInterviewerResponse,
} from '@/services/interviewPlatformContracts';
import { validateStructuredAIResponse } from '@/services/interviewResponseValidator';
import type { Difficulty } from '@/types';

export interface InterviewerEngineStatus {
  isRealAIConfigured: boolean;
  modeLabel: string;
  shortBadge: string;
  providerSummary: string;
}

function readInterviewApiBaseUrl(): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  return (env.VITE_INTERVIEW_API_BASE_URL ?? '').trim().replace(/\/+$/, '');
}

/**
 * Transparently reports whether a real backend LLM interviewer service is configured
 * or whether the platform is operating in frontend DEMO MODE.
 *
 * Security Invariant: NEVER reads or embeds provider API keys in frontend code.
 */
export function getInterviewerEngineStatus(): InterviewerEngineStatus {
  const apiBase = readInterviewApiBaseUrl();
  if (apiBase) {
    return {
      isRealAIConfigured: true,
      modeLabel: 'Real AI Backend Connected',
      shortBadge: 'AI LIVE',
      providerSummary: `Connected to server-side LLM orchestrator (${apiBase})`,
    };
  }
  return {
    isRealAIConfigured: false,
    modeLabel: 'DEMO MODE — Contextual Rule-Based Simulation',
    shortBadge: 'DEMO MODE',
    providerSummary:
      'No backend LLM endpoint (`VITE_INTERVIEW_API_BASE_URL`) is configured. Running transparent frontend contextual simulation.',
  };
}

function stepDifficulty(current: Difficulty, delta: -1 | 0 | 1): Difficulty {
  const order: Difficulty[] = ['Easy', 'Medium', 'Hard'];
  const idx = order.indexOf(current);
  const next = Math.max(0, Math.min(order.length - 1, idx + delta));
  return order[next];
}

function pickAcknowledgement(
  bucket: keyof typeof NATURAL_ACKNOWLEDGEMENTS,
  turnIndex: number
): string {
  const list = NATURAL_ACKNOWLEDGEMENTS[bucket];
  return list[turnIndex % list.length];
}

const TECHNICAL_SIGNAL_TERMS = [
  'complexity',
  'o(n)',
  'o(1)',
  'o(log n)',
  'o(n log n)',
  'o(n^2)',
  'trade-off',
  'tradeoff',
  'latency',
  'throughput',
  'consistency',
  'idempoten',
  'partition',
  'offset',
  'rebalance',
  'dead-letter',
  'dlq',
  'backoff',
  'circuit breaker',
  'timeout',
  'cache',
  'redis',
  'eviction',
  'ttl',
  'index',
  'b+ tree',
  'b-tree',
  'mvcc',
  'isolation',
  'shard',
  'replica',
  'lock',
  'atomic',
  'volatile',
  'synchronized',
  'cas',
  'concurrenthashmap',
  'hashmap',
  'hashcode',
  'proxy',
  'aop',
  'hikari',
  'connection pool',
  'gc',
  'heap',
  'microtask',
  'event loop',
  'reconciliation',
  'memo',
  'profiler',
  'httponly',
  'csrf',
  'xss',
  'refresh token',
  'jwt',
  'oauth',
  'rate limit',
  'sliding window',
  'two pointer',
  'binary search',
  'dynamic programming',
  'queue',
  'deque',
  'stack',
  'heap',
  'kafka',
  'rabbitmq',
  'rest',
  'grpc',
  'microservices',
  'solid',
  'strategy',
  'composition',
  'tcp',
  'udp',
  'tls',
  'edge case',
  'empty',
  'null',
];

const UNCLEAR_PATTERNS =
  /^(idk|i don'?t know|not sure|maybe|yes|no|ok|okay|sure|it works|somehow|nothing much|skip|pass|hmm)\.?$/i;

/**
 * Evaluates a candidate's response in DEMO MODE against expected concepts, technical
 * vocabulary, depth, and known technical misconceptions.
 */
function analyzeCandidateAnswer(
  answerText: string,
  memory: InterviewMemoryContext
): {
  assessment: CandidateAnswerAssessment;
  misconception: (typeof TECHNICAL_MISCONCEPTIONS)[number] | null;
  matchedChains: ConversationalConceptChain[];
} {
  const clean = answerText.trim();
  const lower = clean.toLowerCase();
  const wordCount = clean.split(/\s+/).filter(Boolean).length;

  // 1. Check for technical misconceptions first
  const misconception = TECHNICAL_MISCONCEPTIONS.find((m) => m.pattern.test(clean)) ?? null;

  // 2. Match mentioned concepts/chains in candidate's latest answer
  const matchedChains = CONVERSATIONAL_CONCEPT_CHAINS.filter((chain) =>
    chain.triggers.some((re) => re.test(clean))
  );

  // 3. Extract demonstrated technical terms + expected concept overlap
  const lastQ = memory.questionsAsked[memory.questionsAsked.length - 1];
  const expected = lastQ?.expectedConcepts ?? [];

  const matchedExpected = expected.filter((exp) => {
    const tokens = exp
      .toLowerCase()
      .split(/[\s/()-]+/)
      .filter((t) => t.length >= 3);
    return tokens.some((tok) => lower.includes(tok));
  });

  const matchedSignals = TECHNICAL_SIGNAL_TERMS.filter((term) => lower.includes(term));
  const conceptsDemonstrated = Array.from(
    new Set([
      ...matchedExpected,
      ...matchedChains.map((c) => c.topic),
      ...matchedSignals.slice(0, 4),
    ])
  ).slice(0, 6);

  const missingExpected = expected.filter((e) => !matchedExpected.includes(e)).slice(0, 3);

  // 4. Determine honest verdict
  if (misconception) {
    return {
      assessment: {
        verdict: 'incorrect',
        technicalAccuracyNote: misconception.reason,
        conceptsDemonstrated: conceptsDemonstrated.slice(0, 2),
        missingOrMisunderstoodConcepts: [misconception.concept],
        confidence: 'high',
      },
      misconception,
      matchedChains,
    };
  }

  // Opening / introduction answer is contextual, not graded as wrong unless empty
  if (lastQ?.questionType === 'opening') {
    const verdict = wordCount < 4 || UNCLEAR_PATTERNS.test(clean) ? 'unclear' : 'partial';
    return {
      assessment: {
        verdict,
        technicalAccuracyNote:
          verdict === 'unclear'
            ? 'Very brief introduction — needs concrete technical context.'
            : 'Captured candidate background and mentioned technologies for targeted follow-ups.',
        conceptsDemonstrated,
        missingOrMisunderstoodConcepts: [],
        confidence: wordCount >= 10 ? 'high' : 'medium',
      },
      misconception: null,
      matchedChains,
    };
  }

  if (
    UNCLEAR_PATTERNS.test(clean) ||
    (wordCount < 5 && matchedChains.length === 0 && matchedSignals.length === 0)
  ) {
    return {
      assessment: {
        verdict: 'unclear',
        technicalAccuracyNote:
          'Response was too brief or vague to confirm underlying technical understanding.',
        conceptsDemonstrated,
        missingOrMisunderstoodConcepts:
          missingExpected.length > 0 ? missingExpected : [lastQ?.topic ?? memory.activeTopic],
        confidence: 'medium',
      },
      misconception: null,
      matchedChains,
    };
  }

  const hasStrongDepth =
    (wordCount >= 18 && (matchedExpected.length >= 2 || matchedSignals.length >= 3)) ||
    (wordCount >= 28 && conceptsDemonstrated.length >= 2);

  if (hasStrongDepth) {
    return {
      assessment: {
        verdict: 'strong',
        technicalAccuracyNote: `Demonstrated solid technical clarity across ${conceptsDemonstrated.slice(0, 3).join(', ')}.`,
        conceptsDemonstrated,
        missingOrMisunderstoodConcepts: missingExpected.slice(0, 1),
        confidence: 'high',
      },
      misconception: null,
      matchedChains,
    };
  }

  return {
    assessment: {
      verdict: 'partial',
      technicalAccuracyNote:
        missingExpected.length > 0
          ? `Covered initial direction; further depth needed on ${missingExpected[0]}.`
          : 'Partially explained core concept; needs concrete trade-offs or failure-mode detail.',
      conceptsDemonstrated,
      missingOrMisunderstoodConcepts: missingExpected,
      confidence: 'medium',
    },
    misconception: null,
    matchedChains,
  };
}

function findUnaskedChainForRole(
  memory: InterviewMemoryContext
): { chain: ConversationalConceptChain; stepIndex: number } | null {
  const roleTag = memory.config.type === 'LLD' || memory.config.type === 'HLD'
    ? memory.config.type
    : memory.config.role;

  // Prefer chains matching uncovered areas & role
  const preferred = CONVERSATIONAL_CONCEPT_CHAINS.filter((c) =>
    c.roles.includes(roleTag) || c.roles.includes(memory.config.type)
  );
  const pool = [...preferred, ...CONVERSATIONAL_CONCEPT_CHAINS];

  for (const chain of pool) {
    for (let i = 0; i < chain.steps.length; i++) {
      if (!interviewContextService.hasAskedSimilarQuestion(memory.sessionId, chain.steps[i].question)) {
        return { chain, stepIndex: i };
      }
    }
  }
  return null;
}

/**
 * Contextual Frontend Development / DEMO MODE Interviewer Service.
 *
 * Implements dynamic concept-branching, misconception probing, clarification,
 * adaptive difficulty, non-repeating memory checks, and DSA code-pattern awareness.
 * Explicitly sets `isDemoMode: true` on every response.
 */
export class ContextualDemoInterviewerService implements ILLMInterviewerService {
  // Legacy methods preserved for full backwards compatibility
  startSession(request: StartInterviewSessionRequest): Promise<InterviewerTurnResponse> {
    return simulatedDSAInterviewerService.startSession(request);
  }
  sendCandidateTurn(request: CandidateTurnRequest): Promise<InterviewerTurnResponse> {
    return simulatedDSAInterviewerService.sendCandidateTurn(request);
  }
  requestCodeReviewFollowUp(request: CodeReviewFollowUpRequest): Promise<InterviewerTurnResponse> {
    return simulatedDSAInterviewerService.requestCodeReviewFollowUp(request);
  }

  async generateDynamicTurn(
    request: DynamicInterviewerTurnRequest
  ): Promise<StructuredAIInterviewerResponse> {
    const { memory, eventType } = request;

    if (eventType === 'opening') {
      return this.buildOpeningTurn(memory);
    }

    if (eventType === 'code_execution' && request.codeContext) {
      return this.buildCodeEventTurn(memory, request.codeContext);
    }

    if (eventType === 'wrap_up' || memory.remainingMinutes <= 2) {
      return this.buildWrapUpTurn(memory);
    }

    if (memory.config.type === 'DSA') {
      return this.buildDSAConversationalTurn(memory, request.candidateMessage ?? '', request.codeContext);
    }

    return this.buildTechnicalConversationalTurn(memory, request.candidateMessage ?? '');
  }

  private buildOpeningTurn(memory: InterviewMemoryContext): StructuredAIInterviewerResponse {
    const firstName = memory.candidateName.split(' ')[0] || 'there';
    const interviewerFirst = memory.interviewerName.split(' ')[0] || memory.interviewerName;
    const isDSA = memory.config.type === 'DSA';
    const isDesign = memory.config.type === 'LLD' || memory.config.type === 'HLD';

    if (isDSA) {
      // Conversation-first DSA Stage 1 (WELCOME): Natural greeting only — ZERO problem disclosure!
      const greeting = `Hi ${firstName}! Welcome to your technical interview. I'm ${interviewerFirst}, and I'll be conducting your interview today. How are you doing?`;
      return {
        interviewerMessage: greeting,
        question: greeting,
        questionType: 'opening',
        topic: 'Welcome',
        difficulty: memory.config.difficulty,
        expectedConcepts: [],
        followUpReason: 'Natural human greeting before introductory conversation; coding problem remains hidden.',
        candidateAnswerAssessment: {
          verdict: 'not_applicable',
          technicalAccuracyNote: 'Interview greeting initiated.',
          conceptsDemonstrated: [],
          missingOrMisunderstoodConcepts: [],
          confidence: 'high',
        },
        nextInterviewStage: 'WELCOME',
        requiresCandidateResponse: true,
        conversationState: 'greeting',
        isDemoMode: true,
      };
    }

    const question = isDesign
      ? `Welcome ${firstName}! I’m ${memory.interviewerName}. Today we’ll run a ${memory.config.durationMinutes}-minute ${memory.config.type} session tailored for ${memory.config.role} (${memory.config.experience}). To start, could you introduce yourself and describe one system or component you recently designed?`
      : `Welcome ${firstName}! I’m ${memory.interviewerName}. Could you introduce yourself and describe your recent ${memory.config.role} experience — including the main technologies or systems you’ve worked with?`;

    return {
      interviewerMessage: question,
      question,
      questionType: 'opening',
      topic: 'Candidate Introduction',
      difficulty: memory.config.difficulty,
      expectedConcepts: ['Recent projects', 'Core tech stack', 'Engineering ownership'],
      followUpReason: 'Warm opening to calibrate conversation context around the candidate’s actual stack.',
      candidateAnswerAssessment: {
        verdict: 'not_applicable',
        technicalAccuracyNote: 'Interview session started.',
        conceptsDemonstrated: [],
        missingOrMisunderstoodConcepts: [],
        confidence: 'high',
      },
      nextInterviewStage: 'Introduction & Context',
      requiresCandidateResponse: true,
      conversationState: 'greeting',
      coachHint:
        'Mention the specific languages, frameworks, and architectural components you have actually built with — the interviewer will tailor follow-ups to what you mention.',
      isDemoMode: true,
    };
  }

  private buildTechnicalConversationalTurn(
    memory: InterviewMemoryContext,
    candidateMessage: string
  ): StructuredAIInterviewerResponse {
    const { assessment, misconception, matchedChains } = analyzeCandidateAnswer(
      candidateMessage,
      memory
    );
    const turnIdx = memory.turnCount;

    // Wrap up gracefully ONLY when time is almost up or after extensive 18+ turn coverage
    if (memory.turnCount >= 18 || memory.remainingMinutes <= 2) {
      return this.buildWrapUpTurn(memory, assessment);
    }

    // 1. ERROR DETECTION: Challenge technical misconception fairly without revealing the answer
    if (misconception) {
      const ack = pickAcknowledgement('incorrect', turnIdx);
      const nextDiff = stepDifficulty(memory.currentDifficulty, -1);

      // If candidate has struggled repeatedly, move smoothly without humiliating them
      if (memory.consecutiveStruggles >= 2) {
        const pivot = findUnaskedChainForRole(memory);
        const pivotQ =
          pivot?.chain.steps[pivot.stepIndex].question ??
          'Let’s switch gears to another important area: how do you approach debugging a sudden latency spike in production?';
        return {
          interviewerMessage: `No worries — let’s come back to ${misconception.concept} in feedback later and explore a fresh topic.\n\n${pivotQ}`,
          question: pivotQ,
          questionType: 'foundational_probe',
          topic: pivot?.chain.topic ?? 'Production Debugging',
          difficulty: nextDiff,
          expectedConcepts: pivot?.chain.steps[pivot.stepIndex].expectedConcepts ?? ['Root-cause isolation', 'Metrics & logs'],
          followUpReason: 'Respectful pivot after consecutive difficulties to keep the interview constructive.',
          candidateAnswerAssessment: assessment,
          nextInterviewStage: pivot?.chain.topic ?? 'Technical Deep-Dive',
          requiresCandidateResponse: true,
          conversationState: 'probing',
          coachHint: pivot?.chain.steps[pivot.stepIndex].coachHint,
          isDemoMode: true,
        };
      }

      return {
        interviewerMessage: `${ack} ${misconception.challengeQuestion}`,
        question: misconception.challengeQuestion,
        questionType: 'challenge_misconception',
        topic: misconception.concept,
        difficulty: nextDiff,
        expectedConcepts: [misconception.foundationalConcept],
        followUpReason: misconception.reason,
        candidateAnswerAssessment: assessment,
        nextInterviewStage: 'Technical Cross-Check',
        requiresCandidateResponse: true,
        conversationState: 'probing',
        coachHint: `Re-examine the core invariant behind ${misconception.foundationalConcept} step by step.`,
        isDemoMode: true,
      };
    }

    // 2. CLARIFICATION: Unclear or very short answer
    if (assessment.verdict === 'unclear') {
      const clarifyQuestion = `Could you explain that with a practical example from a system or feature you have worked on — specifically how ${memory.activeTopic} behaves under real inputs?`;
      if (!interviewContextService.hasAskedSimilarQuestion(memory.sessionId, clarifyQuestion)) {
        return {
          interviewerMessage: `${pickAcknowledgement('unclear', turnIdx)} ${clarifyQuestion}`,
          question: clarifyQuestion,
          questionType: 'clarification',
          topic: memory.activeTopic,
          difficulty: stepDifficulty(memory.currentDifficulty, -1),
          expectedConcepts: ['Concrete example', 'Core mechanism', 'Trade-offs'],
          followUpReason: 'Candidate answer was brief or ambiguous — requesting practical clarification.',
          candidateAnswerAssessment: assessment,
          nextInterviewStage: 'Clarification',
          requiresCandidateResponse: true,
          conversationState: 'probing',
          coachHint: 'Give a concrete 2–3 sentence scenario: problem, mechanism, and outcome.',
          isDemoMode: true,
        };
      }
    }

    // 3. CONTEXTUAL BRANCHING: Follow technologies/concepts explicitly mentioned in candidate's latest answer!
    const currentChain = memory.activeChainId
      ? CONVERSATIONAL_CONCEPT_CHAINS.find((c) => c.id === memory.activeChainId) ?? null
      : null;

    // 3a. Check if current chain step defines a direct contextual branch matching candidate's answer
    // (e.g., Microservices -> "Mostly through REST APIs" -> Async bridge -> "Kafka or RabbitMQ" -> Kafka delivery & consumer crash!)
    if (currentChain) {
      const lastStep = currentChain.steps[Math.min(memory.activeChainStep, currentChain.steps.length - 1)];
      if (lastStep?.branchHints) {
        for (const bh of lastStep.branchHints) {
          if (bh.pattern.test(candidateMessage)) {
            const targetChain = CONVERSATIONAL_CONCEPT_CHAINS.find((c) => c.id === bh.targetChainId);
            if (targetChain) {
              const targetStep = targetChain.steps.find(
                (st) => !interviewContextService.hasAskedSimilarQuestion(memory.sessionId, st.question)
              );
              if (targetStep) {
                const ack = pickAcknowledgement(
                  assessment.verdict === 'strong' ? 'strong' : 'partial',
                  turnIdx
                );
                const nextDiff =
                  assessment.verdict === 'strong'
                    ? stepDifficulty(memory.currentDifficulty, 1)
                    : targetStep.difficulty;
                return {
                  interviewerMessage: `${ack} ${targetStep.question}`,
                  question: targetStep.question,
                  questionType: 'follow_up',
                  topic: targetChain.topic,
                  difficulty: nextDiff,
                  expectedConcepts: targetStep.expectedConcepts,
                  followUpReason: `Branched naturally into ${targetChain.topic} based on candidate's latest mention.`,
                  candidateAnswerAssessment: assessment,
                  nextInterviewStage: targetChain.topic,
                  requiresCandidateResponse: true,
                  conversationState: 'deep_dive',
                  coachHint: targetStep.coachHint,
                  isDemoMode: true,
                };
              }
            }
          }
        }
      }
    }

    // 3b. Check if candidate mentioned a specific concept chain (e.g., "Java, Spring Boot, REST APIs and microservices")
    for (const chain of matchedChains) {
      for (const step of chain.steps) {
        if (!interviewContextService.hasAskedSimilarQuestion(memory.sessionId, step.question)) {
          const ack = pickAcknowledgement(
            assessment.verdict === 'strong' ? 'strong' : 'partial',
            turnIdx
          );
          const nextDiff =
            assessment.verdict === 'strong'
              ? stepDifficulty(memory.currentDifficulty, 1)
              : step.difficulty;
          return {
            interviewerMessage: `${ack} ${step.question}`,
            question: step.question,
            questionType: memory.turnCount === 0 ? 'follow_up' : 'cross_question',
            topic: chain.topic,
            difficulty: nextDiff,
            expectedConcepts: step.expectedConcepts,
            followUpReason: `Candidate directly referenced ${chain.topic}; probing depth in that domain.`,
            candidateAnswerAssessment: assessment,
            nextInterviewStage: chain.topic,
            requiresCandidateResponse: true,
            conversationState: 'deep_dive',
            coachHint: step.coachHint,
            isDemoMode: true,
          };
        }
      }
    }

    // 4. ADAPTIVE DIFFICULTY WITHIN ACTIVE CHAIN (escalate on strong, drill deeper on partial)
    if (currentChain) {
      if (
        assessment.verdict === 'strong' &&
        !interviewContextService.hasAskedSimilarQuestion(memory.sessionId, currentChain.escalationQuestion)
      ) {
        return {
          interviewerMessage: `${pickAcknowledgement('strong', turnIdx)} Let’s raise the bar on ${currentChain.topic}: ${currentChain.escalationQuestion}`,
          question: currentChain.escalationQuestion,
          questionType: 'depth_escalation',
          topic: currentChain.topic,
          difficulty: 'Hard',
          expectedConcepts: ['Scalability trade-offs', 'Failure handling', 'Production invariants'],
          followUpReason: 'Strong candidate answer triggered adaptive difficulty escalation.',
          candidateAnswerAssessment: assessment,
          nextInterviewStage: `${currentChain.topic} (Scale & Trade-offs)`,
          requiresCandidateResponse: true,
          conversationState: 'deep_dive',
          coachHint: 'Quantify bottlenecks, consistency guarantees, and edge cases at production scale.',
          isDemoMode: true,
        };
      }

      const nextStep = currentChain.steps.find(
        (st) => !interviewContextService.hasAskedSimilarQuestion(memory.sessionId, st.question)
      );
      if (nextStep) {
        return {
          interviewerMessage: `${pickAcknowledgement('partial', turnIdx)} ${nextStep.question}`,
          question: nextStep.question,
          questionType: 'follow_up',
          topic: currentChain.topic,
          difficulty: nextStep.difficulty,
          expectedConcepts: nextStep.expectedConcepts,
          followUpReason: 'Continuing deeper follow-up on the active technical thread.',
          candidateAnswerAssessment: assessment,
          nextInterviewStage: currentChain.topic,
          requiresCandidateResponse: true,
          conversationState: 'deep_dive',
          coachHint: nextStep.coachHint,
          isDemoMode: true,
        };
      }
    }

    // 5. ADVANCE TO NEXT UNCOVERED ROLE-SPECIFIC ASSESSMENT AREA (never repeat!)
    const nextUnasked = findUnaskedChainForRole(memory);
    if (nextUnasked) {
      const step = nextUnasked.chain.steps[nextUnasked.stepIndex];
      const nextDiff =
        assessment.verdict === 'strong'
          ? stepDifficulty(memory.currentDifficulty, 1)
          : step.difficulty;
      const transition =
        assessment.verdict === 'strong'
          ? `${pickAcknowledgement('strong', turnIdx)} Let’s move into ${nextUnasked.chain.topic} next.`
          : `${pickAcknowledgement('partial', turnIdx)} Let’s broaden our coverage into ${nextUnasked.chain.topic}.`;
      return {
        interviewerMessage: `${transition}\n\n${step.question}`,
        question: step.question,
        questionType: memory.config.type === 'HLD' || memory.config.type === 'LLD' ? 'system_design' : 'follow_up',
        topic: nextUnasked.chain.topic,
        difficulty: nextDiff,
        expectedConcepts: step.expectedConcepts,
        followUpReason: `Assessing uncovered ${memory.config.role} competency area: ${nextUnasked.chain.topic}.`,
        candidateAnswerAssessment: assessment,
        nextInterviewStage: nextUnasked.chain.topic,
        requiresCandidateResponse: true,
        conversationState: 'probing',
        coachHint: step.coachHint,
        isDemoMode: true,
      };
    }

    return this.buildWrapUpTurn(memory, assessment);
  }

  private buildDSAConversationalTurn(
    memory: InterviewMemoryContext,
    candidateMessage: string,
    codeContext?: DynamicInterviewerTurnRequest['codeContext']
  ): StructuredAIInterviewerResponse {
    const { assessment, misconception } = analyzeCandidateAnswer(candidateMessage, memory);
    const problem = memory.latestProblemContext;
    const scenarioTitle = problem?.scenarioTitle ?? problem?.title ?? 'our engineering scenario';
    const turnIdx = memory.turnCount;

    // Misconception detection works across all post-intro technical stages without leaking answers
    if (
      misconception &&
      memory.currentStage !== 'WELCOME' &&
      memory.currentStage !== 'INTRODUCTION' &&
      memory.currentStage !== 'BACKGROUND_CONVERSATION'
    ) {
      return {
        interviewerMessage: `${pickAcknowledgement('incorrect', turnIdx)} ${misconception.challengeQuestion}`,
        question: misconception.challengeQuestion,
        questionType: 'challenge_misconception',
        topic: misconception.concept,
        difficulty: stepDifficulty(memory.currentDifficulty, -1),
        expectedConcepts: [misconception.foundationalConcept],
        followUpReason: misconception.reason,
        candidateAnswerAssessment: assessment,
        nextInterviewStage: memory.currentStage,
        requiresCandidateResponse: true,
        conversationState: 'probing',
        isDemoMode: true,
      };
    }

    // Strict 11-Stage Conversation-First DSA Progression (ZERO premature problem/solution leakage)
    switch (memory.currentStage) {
      // STAGE 1 -> STAGE 2: Wait for greeting reply, then ask for introduction
      case 'WELCOME': {
        const introQ =
          'Glad to hear that! Before we begin, could you briefly introduce yourself and tell me about your software development experience?';
        return {
          interviewerMessage: introQ,
          question: introQ,
          questionType: 'follow_up',
          topic: 'Candidate Introduction',
          difficulty: memory.currentDifficulty,
          expectedConcepts: ['Background', 'Engineering experience'],
          followUpReason: 'Candidate responded to welcome greeting; moving naturally to candidate introduction.',
          candidateAnswerAssessment: {
            verdict: 'not_applicable',
            technicalAccuracyNote: 'Warm greeting exchanged.',
            conceptsDemonstrated: [],
            missingOrMisunderstoodConcepts: [],
            confidence: 'high',
          },
          nextInterviewStage: 'INTRODUCTION',
          requiresCandidateResponse: true,
          conversationState: 'greeting',
          isDemoMode: true,
        };
      }

      // STAGE 2 -> STAGE 3: Relevant conversational background question tailored to what candidate said
      case 'INTRODUCTION': {
        const mentionedLang = candidateMessage.match(
          /\b(java|c\+\+|python|javascript|typescript|go|kotlin|rust)\b/i
        )?.[1];
        const bgQ = mentionedLang
          ? `Thanks for sharing your background! You mentioned ${mentionedLang} — how frequently have you been practicing DSA lately, and what kinds of problem areas (like arrays, strings, trees, or graphs) have you worked on most recently?`
          : `Thanks for introducing yourself! Which programming language are you most comfortable using in coding interviews, and what kinds of DSA problems have you practiced recently?`;
        return {
          interviewerMessage: bgQ,
          question: bgQ,
          questionType: 'follow_up',
          topic: 'Technical Background',
          difficulty: memory.currentDifficulty,
          expectedConcepts: ['Preferred language', 'Recent DSA practice'],
          followUpReason: 'Tailoring conversational background question from candidate introduction before any coding prompt.',
          candidateAnswerAssessment: assessment,
          nextInterviewStage: 'BACKGROUND_CONVERSATION',
          requiresCandidateResponse: true,
          conversationState: 'probing',
          isDemoMode: true,
        };
      }

      // STAGE 3 -> STAGE 4: Natural transition into coding round (problem STILL hidden until confirmed!)
      case 'BACKGROUND_CONVERSATION': {
        const transitionQ =
          "Great! Thanks for sharing that. Let's move on to a practical problem-solving exercise. I'll describe a real-world scenario, and I'd like you to explain your approach before implementing your solution. Are you ready for me to share the scenario?";
        return {
          interviewerMessage: transitionQ,
          question: transitionQ,
          questionType: 'follow_up',
          topic: 'Coding Round Transition',
          difficulty: memory.currentDifficulty,
          expectedConcepts: [],
          followUpReason: 'Concluding introductory conversation with a natural human transition to the coding round.',
          candidateAnswerAssessment: assessment,
          nextInterviewStage: 'CODING_ROUND_INTRODUCTION',
          requiresCandidateResponse: true,
          conversationState: 'probing',
          isDemoMode: true,
        };
      }

      // STAGE 4 -> STAGE 5: REVEAL STORY-BASED DSA PROBLEM ONLY AFTER CANDIDATE RESPONDS!
      case 'CODING_ROUND_INTRODUCTION': {
        const storyIntro = problem?.realWorldBackground
          ? `${problem.realWorldBackground}\n\n`
          : '';
        const revealQ = `Great — I've shared the scenario on the right: "${scenarioTitle}".\n\n${storyIntro}Take your time to understand the requirements, constraints, and examples. Let me know once you've read through it or if you have any clarifying questions.`;
        return {
          interviewerMessage: revealQ,
          question: revealQ,
          questionType: 'follow_up',
          topic: 'Story Problem Reveal',
          difficulty: memory.currentDifficulty,
          expectedConcepts: ['Requirement comprehension', 'Edge-case clarification'],
          followUpReason: 'Candidate confirmed readiness; revealing story-based DSA problem and blank editor now.',
          candidateAnswerAssessment: {
            verdict: 'not_applicable',
            technicalAccuracyNote: 'Transitioned into coding round.',
            conceptsDemonstrated: [],
            missingOrMisunderstoodConcepts: [],
            confidence: 'high',
          },
          nextInterviewStage: 'PROBLEM_REVEAL',
          requiresCandidateResponse: true,
          conversationState: 'probing',
          isDemoMode: true,
        };
      }

      // STAGE 5 & STAGE 6: Answer clarifications (WITHOUT leaking algorithms!) or invite initial approach
      case 'PROBLEM_REVEAL':
      case 'PROBLEM_CLARIFICATION': {
        const isAskingClarification =
          candidateMessage.includes('?') ||
          /\b(clarif|sorted|negative|duplicate|empty|order|null|case|diagonal|capacity|modify|whitespace|tie|can\s+it|what\s+if|should\s+we)\b/i.test(
            candidateMessage
          );

        if (isAskingClarification) {
          const directAnswer = problem?.problemId
            ? resolveProtectedClarificationAnswer(problem.problemId, candidateMessage)
            : null;
          const reply = directAnswer
            ? `Good question — ${directAnswer} Do you have any other clarifying questions, or would you like to walk me through your initial approach?`
            : `Good thing to verify — stick strictly to the constraints and examples shown in the scenario, and make sure empty or boundary inputs are handled safely. Do you have any other clarifying questions, or are you ready to share your initial approach?`;

          return {
            interviewerMessage: reply,
            question: reply,
            questionType: 'clarification',
            topic: 'Problem Clarification',
            difficulty: memory.currentDifficulty,
            expectedConcepts: ['Input constraints', 'Edge-case awareness'],
            followUpReason: 'Answered candidate requirement clarification without revealing any algorithm or solution.',
            candidateAnswerAssessment: {
              verdict: 'strong',
              technicalAccuracyNote: 'Asked proactive requirement/constraint clarification questions.',
              conceptsDemonstrated: ['Requirement clarification'],
              missingOrMisunderstoodConcepts: [],
              confidence: 'high',
            },
            nextInterviewStage: 'PROBLEM_CLARIFICATION',
            requiresCandidateResponse: true,
            conversationState: 'probing',
            isDemoMode: true,
          };
        }

        // Candidate confirmed understanding -> ask for initial approach before coding!
        const approachQ =
          'Great. Before writing any code, could you walk me through your initial approach and explain why you chose it?';
        return {
          interviewerMessage: approachQ,
          question: approachQ,
          questionType: 'follow_up',
          topic: 'Approach Discussion',
          difficulty: memory.currentDifficulty,
          expectedConcepts: ['Algorithmic plan', 'Edge-case handling', 'Trade-offs'],
          followUpReason: 'Candidate confirmed understanding of the scenario; inviting initial approach.',
          candidateAnswerAssessment: assessment,
          nextInterviewStage: 'APPROACH_DISCUSSION',
          requiresCandidateResponse: true,
          conversationState: 'probing',
          isDemoMode: true,
        };
      }

      // STAGE 7: Discuss candidate's approach (guiding questions ONLY — NEVER reveal algorithm or Big-O!)
      case 'APPROACH_DISCUSSION': {
        if (assessment.verdict === 'unclear') {
          const clarifyPlanQ =
            'Could you walk me step-by-step through how your approach would process Example 1, and what information you plan to track as you go?';
          return {
            interviewerMessage: `${pickAcknowledgement('unclear', turnIdx)} ${clarifyPlanQ}`,
            question: clarifyPlanQ,
            questionType: 'clarification',
            topic: 'Approach Discussion',
            difficulty: memory.currentDifficulty,
            expectedConcepts: ['Concrete step-by-step plan', 'State tracking'],
            followUpReason: 'Candidate approach was brief; asking for a concrete walkthrough on Example 1.',
            candidateAnswerAssessment: assessment,
            nextInterviewStage: 'APPROACH_DISCUSSION',
            requiresCandidateResponse: true,
            conversationState: 'probing',
            isDemoMode: true,
          };
        }

        // If candidate proposed brute-force / nested scan only, ask a Socratic guiding question without naming the data structure!
        if (
          /\b(brute\s*force|nested\s*loop|check\s+all\s+pairs|compare\s+every|o\(n\^?2\))\b/i.test(
            candidateMessage
          ) &&
          !/\b(map|set|table|dict|window|pointer|stack|queue|heap|bucket|tree|linear|single\s*pass|one\s*pass)\b/i.test(
            candidateMessage
          )
        ) {
          const guidingQ =
            'That brute-force baseline is a clear starting point. Before coding, what happens if the dataset grows to tens of thousands of entries — can you think about what information you might remember while scanning each item so you avoid repeating earlier work?';
          if (!interviewContextService.hasAskedSimilarQuestion(memory.sessionId, guidingQ)) {
            return {
              interviewerMessage: `${pickAcknowledgement('partial', turnIdx)} ${guidingQ}`,
              question: guidingQ,
              questionType: 'follow_up',
              topic: 'Approach Discussion',
              difficulty: memory.currentDifficulty,
              expectedConcepts: ['Redundant work identification', 'Optimization trade-off'],
              followUpReason: 'Guiding candidate from brute-force toward optimization without naming the answer.',
              candidateAnswerAssessment: assessment,
              nextInterviewStage: 'APPROACH_DISCUSSION',
              requiresCandidateResponse: true,
              conversationState: 'probing',
              isDemoMode: true,
            };
          }
        }

        const startCodingQ = `That sounds like a clear direction. Go ahead and implement your solution in the ${normalizeDSALanguage(memory.config.language)} editor — keep boundary cases like empty inputs or duplicates in mind, and run the sample tests whenever you're ready.`;
        return {
          interviewerMessage: `${pickAcknowledgement(assessment.verdict === 'strong' ? 'strong' : 'partial', turnIdx)} ${startCodingQ}`,
          question: startCodingQ,
          questionType: 'code_review',
          topic: 'Live Implementation',
          difficulty: memory.currentDifficulty,
          expectedConcepts: ['Clean implementation', 'Boundary safety'],
          followUpReason: 'Candidate explained their initial approach; inviting live implementation in blank editor.',
          candidateAnswerAssessment: assessment,
          nextInterviewStage: 'CODING',
          requiresCandidateResponse: true,
          conversationState: 'coding',
          isDemoMode: true,
        };
      }

      // STAGE 8 & STAGE 9: Live coding + testing/debugging dynamic follow-ups
      case 'CODING':
      case 'TESTING_AND_DEBUGGING': {
        if (codeContext?.sourceCode) {
          const findings = analyzeCandidateCodePatterns(codeContext.sourceCode, codeContext.language);
          const unaskedFinding = findings.find(
            (f) => !interviewContextService.hasAskedSimilarQuestion(memory.sessionId, f.followUpQuestion)
          );
          if (unaskedFinding) {
            return {
              interviewerMessage: `${pickAcknowledgement('partial', turnIdx)} ${unaskedFinding.followUpQuestion}`,
              question: unaskedFinding.followUpQuestion,
              questionType: 'code_review',
              topic: 'Code Implementation',
              difficulty: memory.currentDifficulty,
              expectedConcepts: unaskedFinding.expectedConcepts,
              followUpReason: `Observed in candidate code: ${unaskedFinding.label}.`,
              candidateAnswerAssessment: assessment,
              nextInterviewStage: 'TESTING_AND_DEBUGGING',
              requiresCandidateResponse: true,
              conversationState: 'reviewing_code',
              isDemoMode: true,
            };
          }
        }

        const complexityQ =
          'Can you walk me through the time and space complexity of your implementation, and explain how it behaves with duplicate values or an empty/minimal input?';
        return {
          interviewerMessage: `${pickAcknowledgement(assessment.verdict === 'strong' ? 'strong' : 'partial', turnIdx)} ${complexityQ}`,
          question: complexityQ,
          questionType: 'complexity',
          topic: 'Complexity Analysis',
          difficulty: stepDifficulty(memory.currentDifficulty, 1),
          expectedConcepts: ['Time complexity reasoning', 'Auxiliary space reasoning', 'Edge cases'],
          followUpReason: 'Moving from implementation/testing into complexity & edge-case analysis.',
          candidateAnswerAssessment: assessment,
          nextInterviewStage: 'COMPLEXITY_DISCUSSION',
          requiresCandidateResponse: true,
          conversationState: 'deep_dive',
          isDemoMode: true,
        };
      }

      // STAGE 10: Complexity discussion -> follow-up optimization or closing
      case 'COMPLEXITY_DISCUSSION': {
        if (
          assessment.verdict === 'strong' &&
          !interviewContextService.hasAskedSimilarQuestion(
            memory.sessionId,
            'Is there a way to optimize this further if memory were strictly constrained or if the input arrived as a continuous stream?'
          )
        ) {
          const optFollowUp =
            'Nice analysis. Is there a way to optimize this further if memory were strictly constrained or if the input arrived as a continuous stream?';
          return {
            interviewerMessage: `${pickAcknowledgement('strong', turnIdx)} ${optFollowUp}`,
            question: optFollowUp,
            questionType: 'depth_escalation',
            topic: 'Follow-Up Optimization',
            difficulty: 'Hard',
            expectedConcepts: ['Memory-constrained trade-off', 'Streaming adaptation'],
            followUpReason: 'Strong complexity explanation — escalating to real-world scaling trade-off.',
            candidateAnswerAssessment: assessment,
            nextInterviewStage: 'COMPLEXITY_DISCUSSION',
            requiresCandidateResponse: true,
            conversationState: 'deep_dive',
            isDemoMode: true,
          };
        }

        return this.buildWrapUpTurn(memory, assessment);
      }

      case 'INTERVIEW_CLOSING':
      default:
        return this.buildWrapUpTurn(memory, assessment);
    }
  }

  /**
   * Code-aware DSA follow-up triggered by Run Code / Submit / Share Code events.
   * Strictly relies ONLY on sanitized public execution summaries — never exposes hidden test answers.
   */
  private buildCodeEventTurn(
    memory: InterviewMemoryContext,
    codeContext: NonNullable<DynamicInterviewerTurnRequest['codeContext']>
  ): StructuredAIInterviewerResponse {
    const exec = codeContext.executionSummary;
    const patterns = analyzeCandidateCodePatterns(codeContext.sourceCode, codeContext.language);

    // 1. Compilation error reported by execution service
    if (exec && !exec.compiled) {
      const q = `I noticed a compilation error near line ${exec.errorLine ?? 1} (${exec.compilerMessage ?? 'syntax issue'}). Walk me through what caused it and fix it before re-running.`;
      return {
        interviewerMessage: q,
        question: q,
        questionType: 'code_review',
        topic: 'Debugging & Syntax',
        difficulty: memory.currentDifficulty,
        expectedConcepts: ['Calm debugging', 'Syntax correctness'],
        followUpReason: 'Execution service reported a compilation error.',
        candidateAnswerAssessment: {
          verdict: 'partial',
          technicalAccuracyNote: 'Code failed syntax check; debugging in progress.',
          conceptsDemonstrated: [],
          missingOrMisunderstoodConcepts: ['Syntax accuracy'],
          confidence: 'high',
        },
        nextInterviewStage: 'TESTING_AND_DEBUGGING',
        requiresCandidateResponse: true,
        conversationState: 'reviewing_code',
        isDemoMode: true,
      };
    }

    // 2. Failing public test case reported by execution service (e.g. empty input or edge case)
    if (exec && exec.status !== 'Accepted') {
      const failedPublic = exec.publicCaseOutcomes.find((c) => !c.passed);
      const isEmptyCase = failedPublic && /(\[\]|""|\b0\b|empty)/i.test(failedPublic.input);
      const q = isEmptyCase
        ? `Your solution fails on a boundary case (${failedPublic.label}: input ${failedPublic.input}). How would you handle an empty or minimal input cleanly?`
        : failedPublic
          ? `Your code compiled, passing ${exec.passedCount}/${exec.totalCount} cases, but failed on ${failedPublic.label}. Can you trace your logic on that input to spot what happened?`
          : `Your code compiled and passed ${exec.passedCount}/${exec.totalCount} cases. Which boundary or edge case do you think could be causing the mismatch?`;

      return {
        interviewerMessage: q,
        question: q,
        questionType: 'code_review',
        topic: 'Edge Cases & Testing',
        difficulty: memory.currentDifficulty,
        expectedConcepts: ['Dry-run tracing', 'Boundary conditions', 'Invariant debugging'],
        followUpReason: 'Execution service reported partial test case failure.',
        candidateAnswerAssessment: {
          verdict: 'partial',
          technicalAccuracyNote: `Passed ${exec.passedCount}/${exec.totalCount} executed cases.`,
          conceptsDemonstrated: ['Compilable code'],
          missingOrMisunderstoodConcepts: ['Edge-case handling'],
          confidence: 'high',
        },
        nextInterviewStage: 'TESTING_AND_DEBUGGING',
        requiresCandidateResponse: true,
        conversationState: 'reviewing_code',
        isDemoMode: true,
      };
    }

    // 3. Code pattern observation (e.g., nested loops even if sample tests passed!)
    const nestedLoopFinding = patterns.find((p) => p.id === 'nested_loops');
    if (nestedLoopFinding) {
      const prefix = exec?.status === 'Accepted'
        ? `Your ${codeContext.language} solution passed ${exec.passedCount}/${exec.totalCount} cases. `
        : '';
      return {
        interviewerMessage: `${prefix}${nestedLoopFinding.followUpQuestion}`,
        question: nestedLoopFinding.followUpQuestion,
        questionType: 'complexity',
        topic: 'Complexity Analysis',
        difficulty: stepDifficulty(memory.currentDifficulty, 1),
        expectedConcepts: nestedLoopFinding.expectedConcepts,
        followUpReason: 'Detected nested loops in candidate code.',
        candidateAnswerAssessment: {
          verdict: 'partial',
          technicalAccuracyNote: 'Working brute-force / nested-loop pattern detected.',
          conceptsDemonstrated: ['Working baseline implementation'],
          missingOrMisunderstoodConcepts: ['Time complexity optimization'],
          confidence: 'high',
        },
        nextInterviewStage: 'COMPLEXITY_DISCUSSION',
        requiresCandidateResponse: true,
        conversationState: 'reviewing_code',
        isDemoMode: true,
      };
    }

    // 4. Accepted solution -> push on space complexity or edge-case optimization!
    if (exec && exec.status === 'Accepted') {
      const extraSpace = patterns.find((p) => p.id === 'extra_collection');
      const q = extraSpace
        ? `Your ${codeContext.language} solution passes all ${exec.passedCount}/${exec.totalCount} executed test cases (~${exec.runtimeMs} ms). Can you explain why you chose this approach, what its time and space complexity are, and whether there is a way to optimize space further?`
        : `Great job — your ${codeContext.language} solution passed ${exec.passedCount}/${exec.totalCount} cases (~${exec.runtimeMs} ms). Walk me through its exact time and space complexity, and how it behaves with duplicate values or empty inputs.`;

      return {
        interviewerMessage: q,
        question: q,
        questionType: 'depth_escalation',
        topic: 'Complexity Analysis',
        difficulty: stepDifficulty(memory.currentDifficulty, 1),
        expectedConcepts: ['Space complexity', 'Time complexity', 'Edge-case trade-offs'],
        followUpReason: 'Candidate solution passed executed cases — probing optimization & complexity.',
        candidateAnswerAssessment: {
          verdict: 'strong',
          technicalAccuracyNote: `Passed ${exec.passedCount}/${exec.totalCount} executed test cases cleanly.`,
          conceptsDemonstrated: ['Working code implementation', 'Test verification'],
          missingOrMisunderstoodConcepts: [],
          confidence: 'high',
        },
        nextInterviewStage: 'COMPLEXITY_DISCUSSION',
        requiresCandidateResponse: true,
        conversationState: 'deep_dive',
        isDemoMode: true,
      };
    }

    // 5. Code snapshot shared without execution results (never assume execution occurred!)
    const firstPattern = patterns[0];
    const snapshotQ =
      firstPattern?.followUpQuestion ??
      `Thanks for sharing your ${codeContext.language} snippet. Walk me through how you handle edge cases and what time/space complexity you expect before running tests.`;

    return {
      interviewerMessage: snapshotQ,
      question: snapshotQ,
      questionType: 'code_review',
      topic: 'Code Implementation',
      difficulty: memory.currentDifficulty,
      expectedConcepts: firstPattern?.expectedConcepts ?? ['Edge cases', 'Complexity analysis'],
      followUpReason: 'Reviewed candidate code snapshot without assuming unrun test execution.',
      candidateAnswerAssessment: {
        verdict: 'partial',
        technicalAccuracyNote: 'Code snapshot reviewed statically; no execution result provided yet.',
        conceptsDemonstrated: ['Code walkthrough'],
        missingOrMisunderstoodConcepts: [],
        confidence: 'medium',
      },
      nextInterviewStage:
        memory.config.type === 'DSA' ? 'CODING' : 'Code & Trade-off Review',
      requiresCandidateResponse: true,
      conversationState: 'reviewing_code',
      isDemoMode: true,
    };
  }

  private buildWrapUpTurn(
    memory: InterviewMemoryContext,
    latestAssessment?: CandidateAnswerAssessment
  ): StructuredAIInterviewerResponse {
    const coveredStr =
      memory.topicsCovered.length > 0
        ? memory.topicsCovered.slice(0, 3).join(', ')
        : memory.config.type;
    const closing = `Thank you, ${memory.candidateName.split(' ')[0]} — that brings us to the end of our ${memory.config.role} session covering ${coveredStr}. You can click "End Interview" in the bottom bar whenever you are ready to generate your evidence-based competency report.`;
    return {
      interviewerMessage: closing,
      question: closing,
      questionType: 'wrap_up',
      topic: 'Wrap-up',
      difficulty: memory.currentDifficulty,
      expectedConcepts: [],
      followUpReason: 'Interview stages/time window reached completion.',
      candidateAnswerAssessment: latestAssessment ?? {
        verdict: 'not_applicable',
        technicalAccuracyNote: 'Session concluded.',
        conceptsDemonstrated: [],
        missingOrMisunderstoodConcepts: [],
        confidence: 'high',
      },
      nextInterviewStage:
        memory.config.type === 'DSA'
          ? DSA_INTERVIEW_STAGES[DSA_INTERVIEW_STAGES.length - 1].id
          : 'Completed',
      requiresCandidateResponse: false,
      conversationState: 'wrapping_up',
      coachHint: 'Click End Interview to release media devices and view your detailed report.',
      isDemoMode: true,
    };
  }
}

/**
 * Production Backend LLM Interviewer Adapter.
 *
 * Calls server-side `${VITE_INTERVIEW_API_BASE_URL}/interviews/turn` using only the
 * bounded prompt context (NEVER embeds provider keys in frontend, NEVER sends hidden test answers),
 * and validates every returned payload with Zod before passing to UI.
 */
export class BackendLLMInterviewerService implements ILLMInterviewerService {
  private readonly fallbackDemo = new ContextualDemoInterviewerService();

  constructor(private readonly apiBaseUrl: string) { }

  startSession(request: StartInterviewSessionRequest): Promise<InterviewerTurnResponse> {
    return this.fallbackDemo.startSession(request);
  }
  sendCandidateTurn(request: CandidateTurnRequest): Promise<InterviewerTurnResponse> {
    return this.fallbackDemo.sendCandidateTurn(request);
  }
  requestCodeReviewFollowUp(request: CodeReviewFollowUpRequest): Promise<InterviewerTurnResponse> {
    return this.fallbackDemo.requestCodeReviewFollowUp(request);
  }

  async generateDynamicTurn(
    request: DynamicInterviewerTurnRequest
  ): Promise<StructuredAIInterviewerResponse> {
    try {
      const resp = await fetch(`${this.apiBaseUrl}/interviews/turn`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          eventType: request.eventType,
          boundedContext: request.boundedContext,
          candidateMessage: request.candidateMessage,
          codeContext: request.codeContext,
        }),
      });

      if (!resp.ok) {
        throw new Error(`Interview backend returned HTTP ${resp.status}`);
      }

      const raw: unknown = await resp.json();
      const validated = validateStructuredAIResponse(raw, {
        topic: request.memory.activeTopic,
        difficulty: request.memory.currentDifficulty,
        stage: request.memory.currentStage,
        isDemoMode: false,
      });

      return { ...validated.data, isDemoMode: false };
    } catch {
      // Graceful fallback to transparent DEMO MODE if backend endpoint is unreachable
      const demoFallback = await this.fallbackDemo.generateDynamicTurn(request);
      return { ...demoFallback, isDemoMode: true };
    }
  }
}

export function createInterviewerService(): ILLMInterviewerService {
  const apiBase = readInterviewApiBaseUrl();
  if (apiBase) {
    return new BackendLLMInterviewerService(apiBase);
  }
  return new ContextualDemoInterviewerService();
}
