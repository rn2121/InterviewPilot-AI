import type {
  AvatarProviderKind,
  InterviewerConversationalIntent,
  InterviewerEmotionId,
  InterviewerExpressionId,
  InterviewerSpeakingStyle,
  InterviewMemoryContext,
  ProviderExpressionMapping,
  StructuredAIExpressionDirective,
  StructuredAIInterviewerResponse,
  VoiceConversationState,
} from '@/services/interviewPlatformContracts';
import type { InterviewAvatarGender } from '@/types';

export interface ExpressionMetadata {
  id: InterviewerExpressionId;
  label: string;
  defaultEmotion: InterviewerEmotionId;
  speakingStyle: InterviewerSpeakingStyle;
  humanBehaviorSummary: string;
}

export const INTERVIEWER_EXPRESSION_CATALOG: Record<InterviewerExpressionId, ExpressionMetadata> = {
  GREETING: {
    id: 'GREETING',
    label: 'Greeting',
    defaultEmotion: 'warm',
    speakingStyle: 'warm_welcoming',
    humanBehaviorSummary: 'Friendly smile, warm eye contact, welcoming posture.',
  },
  SPEAKING: {
    id: 'SPEAKING',
    label: 'Speaking',
    defaultEmotion: 'neutral',
    speakingStyle: 'professional_and_natural',
    humanBehaviorSummary: 'Audio-synchronized lip movement with natural facial cadence.',
  },
  LISTENING: {
    id: 'LISTENING',
    label: 'Listening',
    defaultEmotion: 'neutral',
    speakingStyle: 'professional_and_natural',
    humanBehaviorSummary: 'Relaxed mouth, natural blinking, attentive eye contact, subtle nods.',
  },
  THINKING: {
    id: 'THINKING',
    label: 'Thinking',
    defaultEmotion: 'neutral',
    speakingStyle: 'analytical_focused',
    humanBehaviorSummary: 'Thoughtful pause and slight natural head tilt before responding.',
  },
  CURIOUS: {
    id: 'CURIOUS',
    label: 'Curious',
    defaultEmotion: 'curious',
    speakingStyle: 'professional_and_natural',
    humanBehaviorSummary: 'Interested gaze and slightly raised eyebrows when probing deeper.',
  },
  SURPRISED: {
    id: 'SURPRISED',
    label: 'Surprised',
    defaultEmotion: 'surprised',
    speakingStyle: 'professional_and_natural',
    humanBehaviorSummary: 'Subtle, realistic surprise to an unexpected insight or twist.',
  },
  HAPPY: {
    id: 'HAPPY',
    label: 'Happy',
    defaultEmotion: 'happy',
    speakingStyle: 'warm_welcoming',
    humanBehaviorSummary: 'Natural approving smile acknowledging a strong technical answer.',
  },
  SERIOUS: {
    id: 'SERIOUS',
    label: 'Focused & Serious',
    defaultEmotion: 'serious',
    speakingStyle: 'analytical_focused',
    humanBehaviorSummary: 'Calm, focused analytical expression for architecture and complexity.',
  },
  DISAPPOINTED_OR_CONCERNED: {
    id: 'DISAPPOINTED_OR_CONCERNED',
    label: 'Thoughtful Concern',
    defaultEmotion: 'concerned',
    speakingStyle: 'supportive_reassuring',
    humanBehaviorSummary: 'Subtle, respectful professional concern on an incomplete or inaccurate point.',
  },
  ENCOURAGING: {
    id: 'ENCOURAGING',
    label: 'Encouraging',
    defaultEmotion: 'encouraging',
    speakingStyle: 'supportive_reassuring',
    humanBehaviorSummary: 'Supportive smile and reassuring tone when the candidate hesitates.',
  },
  FAREWELL: {
    id: 'FAREWELL',
    label: 'Farewell',
    defaultEmotion: 'warm',
    speakingStyle: 'calm_closing',
    humanBehaviorSummary: 'Warm, appreciative closing expression at the end of the round.',
  },
};

/**
 * Honest Tavus CVI (Phoenix-3) Provider Expression Capability Map.
 *
 * Transparency Rule:
 * Never claim an expression is natively animated by an explicit API event if the
 * provider only supports mapping to a closest emotion or contextual rendering cue.
 */
const TAVUS_PHOENIX3_EXPRESSION_MAP: Record<
  InterviewerExpressionId,
  Omit<ProviderExpressionMapping, 'emotion'>
> = {
  GREETING: {
    expression: 'GREETING',
    providerEmotionValue: 'happy',
    providerContextCue: 'Warm welcoming smile with natural eye contact while greeting the candidate.',
    supportLevel: 'native_api_event',
    description: 'Tavus CVI `conversation.set_emotion("happy")` + Phoenix-3 natural greeting speech.',
  },
  SPEAKING: {
    expression: 'SPEAKING',
    providerEmotionValue: null,
    providerContextCue: 'Natural conversational delivery with full-face Phoenix-3 lip synchronization.',
    supportLevel: 'native_api_event',
    description: 'Tavus CVI Phoenix-3 native audio-synchronized full-face speaking & lip sync.',
  },
  LISTENING: {
    expression: 'LISTENING',
    providerEmotionValue: 'neutral',
    providerContextCue: 'Attentive listening with relaxed mouth, natural blinking, and subtle nods.',
    supportLevel: 'native_api_event',
    description: 'Tavus CVI Phoenix-3 native attentive listening idle state (no mouth movement).',
  },
  THINKING: {
    expression: 'THINKING',
    providerEmotionValue: 'neutral',
    providerContextCue: 'Brief thoughtful pause while evaluating the candidate response.',
    supportLevel: 'context_cue_only',
    description:
      'Tavus does not expose a dedicated "thinking" keyframe; holds calm neutral attentive posture while LLM prepares response.',
  },
  CURIOUS: {
    expression: 'CURIOUS',
    providerEmotionValue: 'curious',
    providerContextCue: 'Interested, inquisitive expression when asking a technical follow-up.',
    supportLevel: 'mapped_closest_emotion',
    description: 'Mapped to Tavus `conversation.set_emotion("curious")` with inquisitive vocal cadence.',
  },
  SURPRISED: {
    expression: 'SURPRISED',
    providerEmotionValue: 'surprised',
    providerContextCue: 'Subtle professional surprise at an unexpected candidate insight.',
    supportLevel: 'native_api_event',
    description: 'Tavus CVI `conversation.set_emotion("surprised")` (subtle non-exaggerated Phoenix-3 rendering).',
  },
  HAPPY: {
    expression: 'HAPPY',
    providerEmotionValue: 'happy',
    providerContextCue: 'Genuine approving smile acknowledging a strong answer.',
    supportLevel: 'native_api_event',
    description: 'Tavus CVI `conversation.set_emotion("happy")` with positive Phoenix-3 facial rendering.',
  },
  SERIOUS: {
    expression: 'SERIOUS',
    providerEmotionValue: 'neutral',
    providerContextCue: 'Composed, analytical focus for technical constraints, code review, or complexity.',
    supportLevel: 'native_api_event',
    description: 'Tavus CVI `conversation.set_emotion("neutral")` with focused analytical composure.',
  },
  DISAPPOINTED_OR_CONCERNED: {
    expression: 'DISAPPOINTED_OR_CONCERNED',
    providerEmotionValue: 'concerned',
    providerContextCue: 'Subtle, constructive professional concern without discouragement.',
    supportLevel: 'mapped_closest_emotion',
    description: 'Mapped to Tavus `conversation.set_emotion("concerned")` for gentle constructive probing.',
  },
  ENCOURAGING: {
    expression: 'ENCOURAGING',
    providerEmotionValue: 'empathy',
    providerContextCue: 'Warm, reassuring encouragement while helping the candidate work through a blocker.',
    supportLevel: 'mapped_closest_emotion',
    description: 'Mapped to Tavus `conversation.set_emotion("empathy")` with supportive vocal delivery.',
  },
  FAREWELL: {
    expression: 'FAREWELL',
    providerEmotionValue: 'happy',
    providerContextCue: 'Warm closing smile thanking the candidate at the end of the interview.',
    supportLevel: 'mapped_closest_emotion',
    description: 'Mapped to Tavus `conversation.set_emotion("happy")` for warm interview closing.',
  },
};

const UNEXPECTED_INSIGHT_PATTERN =
  /\b(actually|surprisingly|instead of|custom lock-free|zero-copy|ring buffer|crdt|raft|bloom filter|skip list|simd|bitmask|morris traversal|fenwick|segment tree|unconventional|alternative approach)\b/i;

/**
 * Context-Aware AI Emotion & Facial Expression Controller (`FacialExpressionController`).
 *
 * Guarantees:
 * - Expressions are driven strictly by actual conversational turns, candidate answer verdicts,
 *   interview stages, and real-time voice states — NEVER randomly cycled on timers.
 * - Maps every expression honestly to the active provider's verified capabilities.
 * - Preserves consistent persona nuances for Ananya Verma (female) and Arjun Rao (male).
 */
export class FacialExpressionController {
  private currentExpression: InterviewerExpressionId = 'LISTENING';
  private currentEmotion: InterviewerEmotionId = 'neutral';
  private lastDirective: StructuredAIExpressionDirective | null = null;
  private listeners = new Set<
    (state: {
      expression: InterviewerExpressionId;
      emotion: InterviewerEmotionId;
      directive: StructuredAIExpressionDirective | null;
    }) => void
  >();

  getCurrentState(): {
    expression: InterviewerExpressionId;
    emotion: InterviewerEmotionId;
    directive: StructuredAIExpressionDirective | null;
  } {
    return {
      expression: this.currentExpression,
      emotion: this.currentEmotion,
      directive: this.lastDirective,
    };
  }

  subscribe(
    listener: (state: {
      expression: InterviewerExpressionId;
      emotion: InterviewerEmotionId;
      directive: StructuredAIExpressionDirective | null;
    }) => void
  ): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Derives a structured, schema-valid emotion & facial expression directive from
   * an actual interviewer response and interview memory context.
   */
  deriveExpressionDirective(params: {
    response: StructuredAIInterviewerResponse;
    memory?: InterviewMemoryContext | null;
    candidateMessage?: string;
    avatarGender?: InterviewAvatarGender;
  }): StructuredAIExpressionDirective {
    const { response, memory, candidateMessage = '', avatarGender } = params;
    const verdict = response.candidateAnswerAssessment.verdict;
    const qType = response.questionType;
    const stage = response.nextInterviewStage;
    const gender = avatarGender ?? memory?.avatarGender ?? 'female';
    const struggles = memory?.consecutiveStruggles ?? 0;

    let expression: InterviewerExpressionId = 'SPEAKING';
    let emotion: InterviewerEmotionId = 'neutral';
    let intent: InterviewerConversationalIntent = 'technical_follow_up';
    let speakingStyle: InterviewerSpeakingStyle = 'professional_and_natural';
    let responseContext = response.followUpReason || 'Natural conversational progression.';

    // 1. Opening greeting
    if (qType === 'opening' || stage === 'WELCOME' || response.conversationState === 'greeting') {
      expression = 'GREETING';
      emotion = 'warm';
      intent = 'greeting';
      speakingStyle = 'warm_welcoming';
      responseContext = 'Opening interview greeting with warm professional welcome.';
    }
    // 2. Closing / farewell
    else if (
      qType === 'wrap_up' ||
      stage === 'INTERVIEW_CLOSING' ||
      response.conversationState === 'wrapping_up' ||
      response.conversationState === 'completed'
    ) {
      expression = 'FAREWELL';
      emotion = 'warm';
      intent = 'farewell';
      speakingStyle = 'calm_closing';
      responseContext = 'Closing the interview with a warm, professional farewell.';
    }
    // 3. Candidate struggling repeatedly or gave an unsure/brief reply -> encouraging
    else if (
      struggles >= 1 ||
      (verdict === 'unclear' && /\b(not sure|don't know|forgot|stuck|confused|unsure)\b/i.test(candidateMessage))
    ) {
      expression = 'ENCOURAGING';
      emotion = 'encouraging';
      intent = 'encouragement';
      speakingStyle = 'supportive_reassuring';
      responseContext = 'Candidate hesitated or struggled — responding with calm reassurance.';
    }
    // 4. Technical misconception / incorrect statement -> subtle professional concern
    else if (qType === 'challenge_misconception' || verdict === 'incorrect') {
      expression = 'DISAPPOINTED_OR_CONCERNED';
      emotion = 'concerned';
      intent = 'misconception_probe';
      speakingStyle = 'supportive_reassuring';
      responseContext = 'Detected an inaccuracy or misconception — gently probing without discouraging.';
    }
    // 5. Unexpected / creative advanced insight -> subtle surprise
    else if (verdict === 'strong' && UNEXPECTED_INSIGHT_PATTERN.test(candidateMessage)) {
      expression = 'SURPRISED';
      emotion = 'surprised';
      intent = 'praise_and_escalate';
      speakingStyle = 'professional_and_natural';
      responseContext = 'Candidate raised an unexpected advanced optimization or trade-off.';
    }
    // 6. Strong accurate answer -> genuine approving smile (HAPPY)
    else if (verdict === 'strong' && (qType === 'depth_escalation' || qType === 'follow_up')) {
      expression = 'HAPPY';
      emotion = 'happy';
      intent = 'praise_and_escalate';
      speakingStyle = gender === 'female' ? 'warm_welcoming' : 'professional_and_natural';
      responseContext = 'Acknowledging a clear, strong answer before advancing deeper.';
    }
    // 7. Code review, complexity analysis, or problem reveal -> focused serious demeanor
    else if (
      qType === 'code_review' ||
      qType === 'complexity' ||
      stage === 'PROBLEM_REVEAL' ||
      stage === 'TESTING_AND_DEBUGGING' ||
      stage === 'COMPLEXITY_DISCUSSION'
    ) {
      expression = 'SERIOUS';
      emotion = 'serious';
      intent =
        stage === 'PROBLEM_REVEAL'
          ? 'problem_reveal'
          : qType === 'complexity'
            ? 'complexity_probe'
            : 'code_review';
      speakingStyle = 'analytical_focused';
      responseContext = 'Focused analytical discussion of problem constraints, code, or complexity.';
    }
    // 8. Clarification / cross-question / why-did-you-choose follow-up -> curious
    else if (
      qType === 'clarification' ||
      qType === 'cross_question' ||
      qType === 'follow_up' ||
      qType === 'system_design'
    ) {
      expression = 'CURIOUS';
      emotion = 'curious';
      intent = qType === 'clarification' ? 'clarification' : 'technical_follow_up';
      speakingStyle =
        gender === 'male' && qType === 'system_design'
          ? 'analytical_focused'
          : 'professional_and_natural';
      responseContext = 'Asking an engaged follow-up to understand the candidate’s reasoning.';
    }
    // 9. Foundational probe on partial understanding
    else if (qType === 'foundational_probe' || verdict === 'partial') {
      expression = 'ENCOURAGING';
      emotion = 'encouraging';
      intent = 'encouragement';
      speakingStyle = 'supportive_reassuring';
      responseContext = 'Partial answer received — guiding the candidate toward missing depth.';
    }

    return {
      spoken_text: response.interviewerMessage,
      conversational_intent: intent,
      emotion,
      expression,
      speaking_style: speakingStyle,
      response_context: responseContext,
      next_interview_stage: stage,
    };
  }

  /**
   * Updates the active expression state from a validated LLM directive.
   */
  applyValidatedDirective(directive: StructuredAIExpressionDirective): void {
    this.lastDirective = directive;
    this.setExpression(directive.expression, directive.emotion);
  }

  /**
   * Synchronizes expression cleanly with real-time conversation lifecycle states.
   * When AI is speaking, preserves the turn's validated contextual expression (e.g., GREETING,
   * CURIOUS, HAPPY, SERIOUS) instead of overwriting it with generic SPEAKING.
   */
  syncFromConversationState(state: VoiceConversationState): void {
    switch (state) {
      case 'WAITING_FOR_CANDIDATE':
      case 'CANDIDATE_SPEAKING':
        this.setExpression('LISTENING', 'neutral');
        break;
      case 'PROCESSING_CANDIDATE_RESPONSE':
      case 'AI_THINKING':
        this.setExpression('THINKING', 'neutral');
        break;
      case 'AI_SPEAKING': {
        const activeDir = this.lastDirective;
        if (activeDir) {
          this.setExpression(activeDir.expression, activeDir.emotion);
        } else {
          this.setExpression('SPEAKING', 'neutral');
        }
        break;
      }
      case 'INTERVIEW_ENDED':
        this.setExpression('FAREWELL', 'warm');
        break;
      default:
        break;
    }
  }

  /**
   * Maps any of the 11 official InterviewPilot expressions to the selected avatar
   * provider's actual supported control mechanism — strictly honest about support level.
   */
  mapToProviderCapabilities(
    provider: AvatarProviderKind,
    expression: InterviewerExpressionId = this.currentExpression,
    emotion: InterviewerEmotionId = this.currentEmotion
  ): ProviderExpressionMapping {
    if (provider === 'tavus_cvi_webrtc') {
      const mapped = TAVUS_PHOENIX3_EXPRESSION_MAP[expression];
      return {
        ...mapped,
        emotion,
      };
    }

    if (provider === 'heygen_liveavatar_webrtc') {
      // HeyGen LiveAvatar does not offer per-turn facial keyframe API; supports speaking/listening states + voice tone
      const isIdleOrTalk = expression === 'SPEAKING' || expression === 'LISTENING';
      return {
        expression,
        emotion,
        providerEmotionValue: null,
        providerContextCue: INTERVIEWER_EXPRESSION_CATALOG[expression].humanBehaviorSummary,
        supportLevel: isIdleOrTalk ? 'native_api_event' : 'context_cue_only',
        description: isIdleOrTalk
          ? 'HeyGen LiveAvatar supports native speaking & attentive listening stream states.'
          : 'HeyGen LiveAvatar does not expose a per-turn facial expression API; expression falls back to vocal cadence.',
      };
    }

    // Demo fallback / unconfigured provider — NEVER claim live facial animation!
    return {
      expression,
      emotion,
      providerEmotionValue: null,
      providerContextCue: INTERVIEWER_EXPRESSION_CATALOG[expression].humanBehaviorSummary,
      supportLevel: 'unsupported_fallback',
      description:
        'No live digital human provider connected — displaying contextual expression state indicator only (not live video animation).',
    };
  }

  private setExpression(
    expression: InterviewerExpressionId,
    emotion: InterviewerEmotionId
  ): void {
    if (this.currentExpression === expression && this.currentEmotion === emotion) {
      return;
    }
    this.currentExpression = expression;
    this.currentEmotion = emotion;
    const state = this.getCurrentState();
    for (const listener of this.listeners) {
      try {
        listener(state);
      } catch {
        // ignore subscriber errors
      }
    }
  }
}

export function createFacialExpressionController(): FacialExpressionController {
  return new FacialExpressionController();
}

export const sharedFacialExpressionController = new FacialExpressionController();
