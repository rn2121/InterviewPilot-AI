import { z } from 'zod';
import type { StructuredAIInterviewerResponse } from '@/services/interviewPlatformContracts';

const FORBIDDEN_PRIVILEGED_PATTERN =
  /(<script\b|javascript:|eval\(|Function\(|setEntitlement|PAYMENT_SUCCESS|recordConfirmedPurchase)/i;

const safeText = (maxLen: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(maxLen)
    .transform((val) =>
      val.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '[redacted]').trim()
    );

export const candidateAnswerAssessmentSchema = z.object({
  verdict: z.enum(['strong', 'partial', 'unclear', 'incorrect', 'not_applicable']),
  technicalAccuracyNote: z.string().trim().max(500).default(''),
  conceptsDemonstrated: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
  missingOrMisunderstoodConcepts: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
  confidence: z.enum(['high', 'medium', 'low']).default('medium'),
});

export const interviewerExpressionEnumSchema = z.enum([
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

export const interviewerEmotionEnumSchema = z.enum([
  'warm',
  'curious',
  'surprised',
  'happy',
  'serious',
  'concerned',
  'encouraging',
  'neutral',
]);

export const structuredAIExpressionDirectiveSchema = z.object({
  spoken_text: safeText(1800),
  conversational_intent: z.enum([
    'greeting',
    'technical_follow_up',
    'clarification',
    'encouragement',
    'misconception_probe',
    'praise_and_escalate',
    'problem_reveal',
    'code_review',
    'complexity_probe',
    'farewell',
  ]),
  emotion: interviewerEmotionEnumSchema,
  expression: interviewerExpressionEnumSchema,
  speaking_style: z.enum([
    'warm_welcoming',
    'professional_and_natural',
    'analytical_focused',
    'supportive_reassuring',
    'calm_closing',
  ]),
  response_context: z.string().trim().max(400).default('Contextual interview turn'),
  next_interview_stage: safeText(100),
});

export const structuredAIInterviewerResponseSchema = z.object({
  interviewerMessage: safeText(1800),
  question: safeText(800),
  questionType: z.enum([
    'opening',
    'follow_up',
    'cross_question',
    'clarification',
    'challenge_misconception',
    'depth_escalation',
    'foundational_probe',
    'code_review',
    'complexity',
    'system_design',
    'wrap_up',
  ]),
  topic: safeText(120),
  difficulty: z.enum(['Easy', 'Medium', 'Hard']),
  expectedConcepts: z.array(z.string().trim().min(1).max(100)).max(10).default([]),
  followUpReason: z.string().trim().max(400).default('Contextual progression'),
  candidateAnswerAssessment: candidateAnswerAssessmentSchema,
  nextInterviewStage: safeText(100),
  requiresCandidateResponse: z.boolean(),
  conversationState: z.enum([
    'greeting',
    'probing',
    'deep_dive',
    'coding',
    'reviewing_code',
    'wrapping_up',
    'completed',
  ]),
  expressionDirective: structuredAIExpressionDirectiveSchema.optional(),
  coachHint: z.string().trim().max(500).optional(),
  isDemoMode: z.boolean().default(true),
});

export interface ValidationOutcome {
  ok: boolean;
  data: StructuredAIInterviewerResponse;
  validationErrors?: string[];
  sanitizedFallbackUsed?: boolean;
}

/**
 * Validates and sanitizes any raw LLM or contextual engine payload before UI rendering.
 *
 * Security Invariants:
 * - Strips unknown keys so LLM output cannot inject unexpected state or commands.
 * - Rejects script tags / privileged action instructions.
 * - Never crashes the interview room if a backend LLM returns malformed JSON.
 */
export function validateStructuredAIResponse(
  raw: unknown,
  fallbackContext: {
    topic: string;
    difficulty: 'Easy' | 'Medium' | 'Hard';
    stage: string;
    isDemoMode: boolean;
  }
): ValidationOutcome {
  // Check for obvious script/privileged injection strings in serialized payload
  try {
    const serialized = typeof raw === 'string' ? raw : JSON.stringify(raw ?? {});
    if (FORBIDDEN_PRIVILEGED_PATTERN.test(serialized)) {
      return {
        ok: false,
        sanitizedFallbackUsed: true,
        validationErrors: ['Blocked unsafe or privileged directive in interviewer output.'],
        data: buildSafeFallbackResponse(fallbackContext),
      };
    }
  } catch {
    return {
      ok: false,
      sanitizedFallbackUsed: true,
      validationErrors: ['Unserializable interviewer payload.'],
      data: buildSafeFallbackResponse(fallbackContext),
    };
  }

  const parsed = structuredAIInterviewerResponseSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      sanitizedFallbackUsed: true,
      validationErrors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      data: buildSafeFallbackResponse(fallbackContext),
    };
  }

  return {
    ok: true,
    data: parsed.data,
  };
}

function buildSafeFallbackResponse(ctx: {
  topic: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  stage: string;
  isDemoMode: boolean;
}): StructuredAIInterviewerResponse {
  const question = `Could you walk through a concrete engineering example for ${ctx.topic} and explain the key trade-offs involved?`;
  return {
    interviewerMessage: question,
    question,
    questionType: 'clarification',
    topic: ctx.topic,
    difficulty: ctx.difficulty,
    expectedConcepts: ['Practical trade-offs', 'Edge cases', 'Core mechanism'],
    followUpReason: 'Safe fallback after schema validation failure',
    candidateAnswerAssessment: {
      verdict: 'not_applicable',
      technicalAccuracyNote: 'Fallback response generated safely.',
      conceptsDemonstrated: [],
      missingOrMisunderstoodConcepts: [],
      confidence: 'low',
    },
    nextInterviewStage: ctx.stage,
    requiresCandidateResponse: true,
    conversationState: 'probing',
    coachHint: 'Focus on concrete design choices, constraints, and failure modes.',
    isDemoMode: ctx.isDemoMode,
  };
}
