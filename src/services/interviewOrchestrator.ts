import { analyzeCandidateCodePatterns } from '@/data/interviewKnowledgeGraph';
import { isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import {
  createInterviewerService,
  getInterviewerEngineStatus,
} from '@/services/conversationalInterviewerService';
import { sharedFacialExpressionController } from '@/services/facialExpressionController';
import {
  interviewContextService,
  sanitizeCodeEventForInterviewer,
} from '@/services/interviewContextService';
import { evidenceBasedEvaluationService } from '@/services/interviewEvaluationService';
import type {
  CodeExecutionResult,
  IInterviewContextService,
  IInterviewOrchestrator,
  ILLMInterviewerService,
  InterviewMemoryContext,
  InterviewerEmotionId,
  InterviewerExpressionId,
  SanitizedCodeExecutionContext,
  StructuredAIInterviewerResponse,
} from '@/services/interviewPlatformContracts';
import { validateStructuredAIResponse } from '@/services/interviewResponseValidator';
import {
  InterviewWebSocketClient,
  type BackendInterviewTurnResponse,
  type BackendTurnDirective,
} from '@/services/interviewWebSocketClient';
import { platformService } from '@/services/platformService';
import type {
  Difficulty,
  EvaluationConfidenceLevel,
  InterviewConfig,
  InterviewDimensionScore,
  InterviewObservedEvidence,
  InterviewReport,
  ProgrammingLanguage,
} from '@/types';

const VALID_EXPRESSIONS = new Set<InterviewerExpressionId>([
  'GREETING',
  'SPEAKING',
  'LISTENING',
  'THINKING',
  'CURIOUS',
  'SURPRISED',
  'HAPPY',
  'SERIOUS',
  'DISAPPOINTED_OR_CONCERNED',
  'ENCOURAGING',
  'FAREWELL',
]);

const VALID_EMOTIONS = new Set<InterviewerEmotionId>([
  'warm',
  'neutral',
  'curious',
  'surprised',
  'happy',
  'serious',
  'concerned',
  'encouraging',
]);

function normalizeVerdict(raw: unknown): InterviewReport['verdict'] {
  if (
    raw === 'Strong Hire' ||
    raw === 'Hire' ||
    raw === 'Lean Hire' ||
    raw === 'Needs Improvement' ||
    raw === 'Insufficient Evidence'
  ) {
    return raw;
  }
  return 'Needs Improvement';
}

function normalizeConfidence(raw: unknown): EvaluationConfidenceLevel {
  if (raw === 'high' || raw === 'medium' || raw === 'low' || raw === 'insufficient_evidence') {
    return raw;
  }
  return 'medium';
}

/**
 * Authoritative mapper from Spring Boot `/api/v1/reports` & `/complete` response
 * into the frontend `InterviewReport` model.
 */
export function mapBackendInterviewReport(raw: Record<string, unknown>): InterviewReport {
  const cfg = (raw.config ?? {}) as Record<string, unknown>;
  const rawDur = Number(cfg.durationMinutes ?? 30);
  const durationMinutes: 30 | 45 | 60 = rawDur >= 60 ? 60 : rawDur >= 45 ? 45 : 30;
  const config: InterviewConfig = {
    role: String(cfg.role ?? 'Software Engineer') as InterviewConfig['role'],
    experience: String(cfg.experience ?? '2–4 years') as InterviewConfig['experience'],
    type: String(cfg.type ?? 'Technical') as InterviewConfig['type'],
    difficulty: String(cfg.difficulty ?? 'Medium') as Difficulty,
    durationMinutes,
    language: String(cfg.language ?? 'Java') as ProgrammingLanguage,
    topics: Array.isArray(cfg.topics) ? cfg.topics.map(String) : [],
    avatarGender: cfg.avatarGender === 'male' ? 'male' : 'female',
  };

  return {
    id: String(raw.id ?? `rep_${Date.now()}`),
    config,
    completedAt: String(raw.completedAt ?? new Date().toISOString()),
    durationSpentMinutes: Number(raw.durationSpentMinutes ?? 15),
    overallScore: Number(raw.overallScore ?? 0),
    technicalKnowledge: Number(raw.technicalKnowledge ?? 0),
    problemSolving: Number(raw.problemSolving ?? 0),
    codingQuality: Number(raw.codingQuality ?? 0),
    communication: Number(raw.communication ?? 0),
    verdict: normalizeVerdict(raw.verdict),
    overallConfidence: normalizeConfidence(raw.overallConfidence),
    engineMode:
      raw.engineMode === 'real_ai_backend' ? 'real_ai_backend' : 'demo_contextual_engine',
    isSimulated: Boolean(raw.isSimulated ?? raw.engineMode !== 'real_ai_backend'),
    transcriptCount: Number(raw.transcriptCount ?? 0),
    codeSubmitted: Boolean(raw.codeSubmitted),
    strengths: Array.isArray(raw.strengths) ? raw.strengths.map(String) : [],
    weaknesses: Array.isArray(raw.weaknesses) ? raw.weaknesses.map(String) : [],
    recommendedImprovements: Array.isArray(raw.recommendedImprovements)
      ? raw.recommendedImprovements.map(String)
      : [],
    observedEvidence: Array.isArray(raw.observedEvidence)
      ? (raw.observedEvidence as InterviewObservedEvidence[])
      : [],
    dimensionScores: Array.isArray(raw.dimensionScores)
      ? (raw.dimensionScores as InterviewDimensionScore[])
      : undefined,
    aiAssessmentSummary: String(
      raw.aiAssessmentSummary ?? 'Interview report persisted and evaluated by InterviewPilot AI backend.'
    ),
  };
}

function mapDirectiveToStructuredResponse(
  directive: BackendTurnDirective,
  memory: InterviewMemoryContext
): StructuredAIInterviewerResponse {
  const evalMeta = directive.evaluationMetadata ?? {};
  const rawVerdict = String(evalMeta.verdict ?? 'partial');
  const verdict: StructuredAIInterviewerResponse['candidateAnswerAssessment']['verdict'] =
    rawVerdict === 'strong'
      ? 'strong'
      : rawVerdict === 'incorrect'
        ? 'incorrect'
        : rawVerdict === 'unclear' || rawVerdict === 'vague' || rawVerdict === 'off_topic'
          ? 'unclear'
          : rawVerdict === 'opening'
            ? 'not_applicable'
            : 'partial';

  const techAcc =
    typeof evalMeta.technicalAccuracy === 'number' ? evalMeta.technicalAccuracy : 74;

  const rawExpr = String(directive.expression ?? 'CURIOUS').toUpperCase() as InterviewerExpressionId;
  const expression: InterviewerExpressionId = VALID_EXPRESSIONS.has(rawExpr)
    ? rawExpr
    : 'CURIOUS';

  const rawEmotion = String(directive.emotion ?? 'curious').toLowerCase() as InterviewerEmotionId;
  const emotion: InterviewerEmotionId = VALID_EMOTIONS.has(rawEmotion) ? rawEmotion : 'curious';

  const isRealAi = directive.engineMode === 'real_ai_backend';
  const nextStage = directive.interviewStage || memory.currentStage;
  const raw: StructuredAIInterviewerResponse = {
    interviewerMessage: directive.spokenText,
    question: directive.spokenText,
    topic: memory.activeTopic || memory.config.type,
    difficulty: memory.currentDifficulty,
    questionType:
      directive.intent === 'code_review'
        ? 'code_review'
        : directive.intent === 'greeting'
          ? 'opening'
          : directive.intent === 'farewell'
            ? 'wrap_up'
            : 'follow_up',
    expectedConcepts: [],
    nextInterviewStage: nextStage,
    requiresCandidateResponse: nextStage !== 'INTERVIEW_CLOSING',
    conversationState:
      directive.intent === 'greeting'
        ? 'greeting'
        : directive.intent === 'code_review'
          ? 'reviewing_code'
          : nextStage === 'INTERVIEW_CLOSING'
            ? 'wrapping_up'
            : 'probing',
    followUpReason: directive.followUpReason || 'Backend orchestrator structured follow-up.',
    candidateAnswerAssessment: {
      verdict,
      technicalAccuracyNote:
        directive.followUpReason || `Evaluated technical accuracy at ${techAcc}/100.`,
      conceptsDemonstrated: techAcc >= 78 ? ['Clear technical reasoning observed'] : [],
      missingOrMisunderstoodConcepts:
        techAcc < 60 ? ['Needs clearer explanation of fundamentals and edge cases'] : [],
      confidence: techAcc >= 80 ? 'high' : techAcc >= 55 ? 'medium' : 'low',
    },
    expressionDirective: {
      spoken_text: directive.spokenText,
      conversational_intent:
        directive.intent === 'greeting'
          ? 'greeting'
          : directive.intent === 'farewell'
            ? 'farewell'
            : directive.intent === 'code_review'
              ? 'code_review'
              : directive.intent === 'encouragement'
                ? 'encouragement'
                : 'technical_follow_up',
      emotion,
      expression,
      speaking_style: emotion === 'warm' || emotion === 'encouraging' ? 'warm_welcoming' : 'analytical_focused',
      response_context: directive.followUpReason || 'Structured backend emotion directive.',
      next_interview_stage: nextStage,
    },
    isDemoMode: !isRealAi,
  };

  return validateStructuredAIResponse(raw, {
    topic: memory.activeTopic,
    difficulty: memory.currentDifficulty,
    stage: memory.currentStage,
    isDemoMode: !isRealAi,
  }).data;
}

interface BackendSessionBinding {
  backendInterviewId: string;
  wsClient: InterviewWebSocketClient | null;
}

/**
 * Central Conversational Interview Orchestrator (`IInterviewOrchestrator`).
 *
 * When authenticated against the Spring Boot backend:
 *   - Persists sessions via `POST /api/v1/interviews`
 *   - Streams/persists turns via WebSocket `/ws/interviews` (falling back to `POST /api/v1/interviews/{id}/turns`)
 *   - Persists code events via `POST /api/v1/interviews/{id}/code-events`
 *   - Finalizes & generates persistent reports via `POST /api/v1/interviews/{id}/complete`
 *
 * When running offline / unit tests without a backend JWT, runs the deterministic local engine cleanly.
 */
export class InterviewOrchestrator implements IInterviewOrchestrator {
  private readonly lastTurnSignature = new Map<string, { sig: string; atMs: number }>();
  private readonly inFlightSessions = new Set<string>();
  private readonly backendSessions = new Map<string, BackendSessionBinding>();

  constructor(
    private readonly contextService: IInterviewContextService = interviewContextService,
    private readonly llmService: ILLMInterviewerService = createInterviewerService()
  ) {}

  get isRealAIConfigured(): boolean {
    return getInterviewerEngineStatus().isRealAIConfigured;
  }

  get engineModeLabel(): string {
    return getInterviewerEngineStatus().modeLabel;
  }

  getBackendInterviewId(sessionId: string): string | null {
    return this.backendSessions.get(sessionId)?.backendInterviewId ?? null;
  }

  private hasBackendAuth(): boolean {
    return isBackendApiEnabled() && Boolean(tokenStorage.get());
  }

  async startInterview(params: {
    sessionId: string;
    candidateName: string;
    interviewerName: string;
    avatarGender: InterviewMemoryContext['avatarGender'];
    config: InterviewConfig;
    problemContext?: InterviewMemoryContext['latestProblemContext'];
  }): Promise<{
    response: StructuredAIInterviewerResponse;
    memory: InterviewMemoryContext;
  }> {
    this.lastTurnSignature.delete(params.sessionId);
    const memory = this.contextService.createSession(params);

    // Authoritative backend interview creation + WebSocket session setup when signed in
    if (this.hasBackendAuth()) {
      try {
        const created = await platformService.createInterview({
          role: params.config.role,
          experience: params.config.experience,
          type: params.config.type,
          difficulty: params.config.difficulty,
          durationMinutes: Math.max(15, Math.min(90, params.config.durationMinutes)),
          language: params.config.language,
          topics: params.config.topics?.length ? params.config.topics : [params.config.type],
          avatarGender: params.avatarGender,
          problemId: params.problemContext?.problemId,
        });

        const backendInterviewId = String(created.interviewId ?? '');
        if (backendInterviewId) {
          const wsClient = new InterviewWebSocketClient();
          this.backendSessions.set(params.sessionId, { backendInterviewId, wsClient });
          // Open WebSocket asynchronously so initial greeting never stalls
          void wsClient.connect();

          const openingTurn = created.openingTurn as BackendInterviewTurnResponse | undefined;
          if (openingTurn?.directive?.spokenText) {
            const mapped = mapDirectiveToStructuredResponse(openingTurn.directive, memory);
            const updatedMemory = this.contextService.recordInterviewerResponse(
              params.sessionId,
              mapped
            );
            return { response: mapped, memory: updatedMemory };
          }
        }
      } catch {
        // If backend creation is unavailable in offline/unseeded mode, fall through gracefully
      }
    }

    const boundedContext = this.contextService.buildBoundedPromptContext(params.sessionId);
    const rawResponse = await this.invokeDynamicEngine({
      eventType: 'opening',
      memory,
      boundedContext,
    });

    const validated = validateStructuredAIResponse(rawResponse, {
      topic: memory.activeTopic,
      difficulty: memory.currentDifficulty,
      stage: memory.currentStage,
      isDemoMode: !this.isRealAIConfigured,
    }).data;

    const enriched: StructuredAIInterviewerResponse = {
      ...validated,
      expressionDirective:
        validated.expressionDirective ??
        sharedFacialExpressionController.deriveExpressionDirective({
          response: validated,
          memory,
          avatarGender: params.avatarGender,
        }),
    };

    const updatedMemory = this.contextService.recordInterviewerResponse(
      params.sessionId,
      enriched
    );

    return { response: enriched, memory: updatedMemory };
  }

  async submitCandidateAnswer(params: {
    sessionId: string;
    candidateMessage: string;
    remainingMinutes: number;
    codeContext?: SanitizedCodeExecutionContext;
    turnIdempotencyKey?: string;
  }): Promise<{
    duplicateIgnored?: boolean;
    response: StructuredAIInterviewerResponse | null;
    memory: InterviewMemoryContext | null;
  }> {
    const cleanText = params.candidateMessage.trim();
    if (!cleanText) {
      return { response: null, memory: this.contextService.getContext(params.sessionId) };
    }

    const sig = params.turnIdempotencyKey ?? cleanText.toLowerCase().replace(/\s+/g, ' ');
    const prev = this.lastTurnSignature.get(params.sessionId);
    const now = Date.now();
    if (
      this.inFlightSessions.has(params.sessionId) ||
      (prev && prev.sig === sig && now - prev.atMs < 4000)
    ) {
      return {
        duplicateIgnored: true,
        response: null,
        memory: this.contextService.getContext(params.sessionId),
      };
    }

    const memory = this.contextService.getContext(params.sessionId);
    if (!memory) {
      return { response: null, memory: null };
    }

    this.inFlightSessions.add(params.sessionId);
    this.lastTurnSignature.set(params.sessionId, { sig, atMs: now });

    try {
      this.contextService.updateRemainingMinutes(params.sessionId, params.remainingMinutes);
      const latestMem = this.contextService.getContext(params.sessionId) ?? memory;
      const binding = this.backendSessions.get(params.sessionId);

      // Authoritative backend turn execution: WebSocket `/ws/interviews` with REST `/turns` fallback
      if (binding && this.hasBackendAuth()) {
        const idempotencyKey =
          params.turnIdempotencyKey ?? `turn_${binding.backendInterviewId}_${now}`;
        const codeSnippet = params.codeContext?.sourceCode
          ? params.codeContext.sourceCode.slice(0, 32000)
          : undefined;

        let backendTurn: BackendInterviewTurnResponse | null = null;
        if (binding.wsClient?.connected) {
          try {
            backendTurn = await binding.wsClient.submitTurn({
              interviewId: binding.backendInterviewId,
              candidateMessage: cleanText,
              idempotencyKey,
              codeSnippet,
            });
          } catch {
            backendTurn = null;
          }
        }

        if (!backendTurn) {
          try {
            backendTurn = (await platformService.submitInterviewTurn(
              binding.backendInterviewId,
              {
                candidateMessage: cleanText,
                idempotencyKey,
                codeSnippet,
              }
            )) as unknown as BackendInterviewTurnResponse;
          } catch {
            backendTurn = null;
          }
        }

        if (backendTurn) {
          if (backendTurn.duplicateIgnored) {
            return {
              duplicateIgnored: true,
              response: null,
              memory: this.contextService.getContext(params.sessionId),
            };
          }
          const enriched = mapDirectiveToStructuredResponse(backendTurn.directive, latestMem);
          this.contextService.recordCandidateAnswer(
            params.sessionId,
            cleanText,
            enriched.candidateAnswerAssessment
          );
          const updatedMemory = this.contextService.recordInterviewerResponse(
            params.sessionId,
            enriched
          );
          return { response: enriched, memory: updatedMemory };
        }
      }

      const boundedContext = this.contextService.buildBoundedPromptContext(
        params.sessionId,
        params.codeContext
      );

      const rawResponse = await this.invokeDynamicEngine({
        eventType: 'candidate_answer',
        memory: latestMem,
        boundedContext,
        candidateMessage: cleanText,
        codeContext: params.codeContext,
      });

      const validated = validateStructuredAIResponse(rawResponse, {
        topic: latestMem.activeTopic,
        difficulty: latestMem.currentDifficulty,
        stage: latestMem.currentStage,
        isDemoMode: !this.isRealAIConfigured,
      }).data;

      const enriched: StructuredAIInterviewerResponse = {
        ...validated,
        expressionDirective:
          validated.expressionDirective ??
          sharedFacialExpressionController.deriveExpressionDirective({
            response: validated,
            memory: latestMem,
            candidateMessage: cleanText,
          }),
      };

      this.contextService.recordCandidateAnswer(
        params.sessionId,
        cleanText,
        enriched.candidateAnswerAssessment
      );

      const matchedChainId = this.inferActiveChainId(enriched.topic, latestMem.activeChainId);
      const nextStep =
        matchedChainId && matchedChainId === latestMem.activeChainId
          ? latestMem.activeChainStep + 1
          : 0;

      const updatedMemory = this.contextService.recordInterviewerResponse(
        params.sessionId,
        enriched,
        { chainId: matchedChainId, chainStep: nextStep }
      );

      return { response: enriched, memory: updatedMemory };
    } finally {
      this.inFlightSessions.delete(params.sessionId);
    }
  }

  async handleCodeEvent(params: {
    sessionId: string;
    problemTitle: string;
    problemStatement: string;
    language: ProgrammingLanguage;
    sourceCode: string;
    action: 'run' | 'submit' | 'snapshot';
    executionResult?: CodeExecutionResult | null;
    remainingMinutes: number;
  }): Promise<{
    response: StructuredAIInterviewerResponse | null;
    memory: InterviewMemoryContext | null;
  }> {
    const memory = this.contextService.getContext(params.sessionId);
    if (!memory) {
      return { response: null, memory: null };
    }

    this.contextService.updateRemainingMinutes(params.sessionId, params.remainingMinutes);

    const sanitizedCodeCtx = sanitizeCodeEventForInterviewer({
      problemTitle: params.problemTitle,
      problemStatement: params.problemStatement,
      language: params.language,
      sourceCode: params.sourceCode,
      action: params.action,
      executionResult: params.executionResult,
    });

    const detectedPatterns = analyzeCandidateCodePatterns(params.sourceCode, params.language).map(
      (p) => p.label
    );

    this.contextService.recordCodingAttempt(params.sessionId, {
      id: `code_${Date.now()}`,
      language: params.language,
      action: params.action,
      status: params.executionResult?.status ?? 'Idle',
      passedCount: params.executionResult?.passedCount ?? 0,
      totalCount: params.executionResult?.totalCount ?? 0,
      detectedPatterns,
      timestamp: new Date().toISOString(),
    });

    const latestMem = this.contextService.getContext(params.sessionId) ?? memory;
    const binding = this.backendSessions.get(params.sessionId);

    // Persist code snapshot/run/submit event and request backend interviewer code-review turn
    if (binding && this.hasBackendAuth()) {
      const normalizedAction = params.action.toUpperCase() as 'SNAPSHOT' | 'RUN' | 'SUBMIT';
      try {
        await platformService.recordInterviewCodeEvent(binding.backendInterviewId, {
          language: params.language,
          sourceCode: params.sourceCode.slice(0, 32000),
          action: normalizedAction,
          executionStatus: params.executionResult?.status ?? 'SNAPSHOT',
        });

        const summaryMsg =
          normalizedAction === 'SNAPSHOT'
            ? `I shared a ${params.language} code snapshot for ${params.problemTitle}.`
            : `I executed ${normalizedAction} in ${params.language} for ${params.problemTitle} (status: ${params.executionResult?.status ?? 'Unknown'}, passed ${params.executionResult?.passedCount ?? 0}/${params.executionResult?.totalCount ?? 0} cases).`;

        const backendTurn = (await platformService.submitInterviewTurn(
          binding.backendInterviewId,
          {
            candidateMessage: summaryMsg,
            idempotencyKey: `code_${binding.backendInterviewId}_${Date.now()}`,
            codeSnippet: params.sourceCode.slice(0, 32000),
          }
        )) as unknown as BackendInterviewTurnResponse;

        if (backendTurn?.directive?.spokenText) {
          const enriched = mapDirectiveToStructuredResponse(backendTurn.directive, latestMem);
          const updatedMemory = this.contextService.recordInterviewerResponse(
            params.sessionId,
            enriched
          );
          return { response: enriched, memory: updatedMemory };
        }
      } catch {
        // Fallback to local code review response if backend call fails
      }
    }

    const boundedContext = this.contextService.buildBoundedPromptContext(
      params.sessionId,
      sanitizedCodeCtx
    );

    const rawResponse = await this.invokeDynamicEngine({
      eventType: 'code_execution',
      memory: latestMem,
      boundedContext,
      codeContext: sanitizedCodeCtx,
    });

    const validated = validateStructuredAIResponse(rawResponse, {
      topic: 'Code Implementation',
      difficulty: latestMem.currentDifficulty,
      stage: latestMem.currentStage,
      isDemoMode: !this.isRealAIConfigured,
    }).data;

    const enriched: StructuredAIInterviewerResponse = {
      ...validated,
      expressionDirective:
        validated.expressionDirective ??
        sharedFacialExpressionController.deriveExpressionDirective({
          response: validated,
          memory: latestMem,
        }),
    };

    const updatedMemory = this.contextService.recordInterviewerResponse(
      params.sessionId,
      enriched
    );

    return { response: enriched, memory: updatedMemory };
  }

  getMemory(sessionId: string): InterviewMemoryContext | null {
    return this.contextService.getContext(sessionId);
  }

  async evaluateCompletedInterview(params: {
    sessionId: string;
    durationSpentMinutes: number;
    finalCode?: string;
    finalLanguage?: ProgrammingLanguage;
  }): Promise<InterviewReport> {
    const binding = this.backendSessions.get(params.sessionId);
    if (binding && this.hasBackendAuth()) {
      try {
        const persisted = await platformService.completeInterview(binding.backendInterviewId, {
          durationSpentMinutes: Math.max(1, params.durationSpentMinutes),
          finalLanguage: params.finalLanguage,
          finalCode: params.finalCode ? params.finalCode.slice(0, 32000) : undefined,
        });
        binding.wsClient?.disconnect();
        this.backendSessions.delete(params.sessionId);
        return mapBackendInterviewReport(persisted);
      } catch {
        // Fallback to local evaluation if network fails mid-completion
      }
    }

    const memory = this.contextService.getContext(params.sessionId);
    if (!memory) {
      throw new Error(`Cannot evaluate unknown interview session: ${params.sessionId}`);
    }
    return evidenceBasedEvaluationService.evaluateFromMemory({
      memory,
      durationSpentMinutes: params.durationSpentMinutes,
      finalCode: params.finalCode,
      finalLanguage: params.finalLanguage,
      isRealAIConfigured: this.isRealAIConfigured,
    });
  }

  disposeSession(sessionId: string): void {
    const binding = this.backendSessions.get(sessionId);
    if (binding) {
      binding.wsClient?.disconnect();
      this.backendSessions.delete(sessionId);
    }
    this.inFlightSessions.delete(sessionId);
    this.lastTurnSignature.delete(sessionId);
    this.contextService.clearSession(sessionId);
  }

  private async invokeDynamicEngine(
    request: Parameters<NonNullable<ILLMInterviewerService['generateDynamicTurn']>>[0]
  ): Promise<StructuredAIInterviewerResponse> {
    if (this.llmService.generateDynamicTurn) {
      return this.llmService.generateDynamicTurn(request);
    }
    throw new Error('Configured ILLMInterviewerService does not implement generateDynamicTurn.');
  }

  private inferActiveChainId(topic: string, fallback: string | null): string | null {
    const lower = topic.toLowerCase();
    if (lower.includes('microservice')) return 'microservices_comm';
    if (lower.includes('rest')) return 'rest_to_async_bridge';
    if (lower.includes('kafka') || lower.includes('queue')) return 'kafka_async_queues';
    if (lower.includes('spring')) return 'spring_boot_backend';
    if (lower.includes('collection') || lower.includes('core java')) return 'java_collections_core';
    if (lower.includes('jvm') || lower.includes('multithread')) return 'jvm_multithreading';
    if (lower.includes('database') || lower.includes('index')) return 'databases_indexing';
    if (lower.includes('redis') || lower.includes('cach')) return 'redis_caching';
    if (lower.includes('auth') || lower.includes('gateway')) return 'auth_security_gateway';
    if (lower.includes('react') || lower.includes('render')) return 'frontend_react_perf';
    if (lower.includes('javascript') || lower.includes('typescript')) return 'js_ts_event_loop';
    if (lower.includes('os') || lower.includes('network')) return 'os_networks_cs';
    if (lower.includes('lld') || lower.includes('solid')) return 'system_design_lld';
    if (lower.includes('hld') || lower.includes('high-level')) return 'system_design_hld';
    return fallback;
  }
}

export const interviewOrchestrator = new InterviewOrchestrator();
