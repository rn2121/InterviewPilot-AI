import type {
  AvatarConnectionState,
  AvatarExpressionState,
  VoiceConversationState,
} from '@/services/interviewPlatformContracts';

/**
 * Valid transitions for the centralized 9-state Real-Time Voice Conversation FSM.
 *
 * Explicit states:
 *   INITIALIZING -> AI_THINKING -> AI_SPEAKING -> WAITING_FOR_CANDIDATE
 *   -> CANDIDATE_SPEAKING -> PROCESSING_CANDIDATE_RESPONSE -> AI_THINKING
 *   -> AI_SPEAKING -> WAITING_FOR_CANDIDATE ... -> INTERVIEW_ENDED
 *   (with RECOVERING and ERROR recovery paths that NEVER restart/repeat greetings)
 *
 * Core Invariants:
 * 1. AI_SPEAKING transitions to WAITING_FOR_CANDIDATE ONLY after complete AI audio finishes playing (or explicit interrupt).
 * 2. WAITING_FOR_CANDIDATE automatically monitors the microphone (when unmuted & permitted).
 * 3. CANDIDATE_SPEAKING is never prematurely submitted during short natural thinking pauses.
 * 4. PROCESSING_CANDIDATE_RESPONSE / AI_THINKING strictly block overlapping submissions & duplicate LLM calls.
 * 5. A new AI response never starts while previous AI audio is still playing.
 */
export const VALID_VOICE_CONVERSATION_TRANSITIONS: Record<
  VoiceConversationState,
  readonly VoiceConversationState[]
> = {
  INITIALIZING: [
    'AI_THINKING',
    'AI_SPEAKING',
    'WAITING_FOR_CANDIDATE',
    'RECOVERING',
    'INTERVIEW_ENDED',
    'ERROR',
  ],
  AI_THINKING: [
    'AI_SPEAKING',
    'WAITING_FOR_CANDIDATE', // Only when speaker muted or recoverable TTS failure
    'RECOVERING',
    'INTERVIEW_ENDED',
    'ERROR',
  ],
  AI_SPEAKING: [
    'WAITING_FOR_CANDIDATE', // After complete audio playback finishes (or explicit interrupt)
    'CANDIDATE_SPEAKING', // Barge-in (strictly WebRTC-AEC or explicit user interrupt)
    'PROCESSING_CANDIDATE_RESPONSE', // Direct text fallback submission during AI playback
    'RECOVERING',
    'INTERVIEW_ENDED',
    'ERROR',
  ],
  WAITING_FOR_CANDIDATE: [
    'CANDIDATE_SPEAKING',
    'PROCESSING_CANDIDATE_RESPONSE', // Text fallback or immediate finalized utterance
    'AI_THINKING', // Proactive code execution review event
    'AI_SPEAKING', // Replay last AI message
    'RECOVERING',
    'INTERVIEW_ENDED',
    'ERROR',
  ],
  CANDIDATE_SPEAKING: [
    'WAITING_FOR_CANDIDATE', // Empty / cough false start — keep listening seamlessly
    'PROCESSING_CANDIDATE_RESPONSE',
    'RECOVERING',
    'INTERVIEW_ENDED',
    'ERROR',
  ],
  PROCESSING_CANDIDATE_RESPONSE: [
    'AI_THINKING',
    'WAITING_FOR_CANDIDATE', // Empty / duplicate rejected turn — resume listening
    'RECOVERING',
    'INTERVIEW_ENDED',
    'ERROR',
  ],
  RECOVERING: [
    'WAITING_FOR_CANDIDATE',
    'AI_THINKING',
    'AI_SPEAKING',
    'INTERVIEW_ENDED',
    'ERROR',
  ],
  INTERVIEW_ENDED: ['INITIALIZING'],
  ERROR: ['INITIALIZING', 'RECOVERING', 'WAITING_FOR_CANDIDATE', 'INTERVIEW_ENDED'],
};

export function canTransitionVoiceConversationState(
  from: VoiceConversationState,
  to: VoiceConversationState
): boolean {
  if (from === to) return true;
  return VALID_VOICE_CONVERSATION_TRANSITIONS[from].includes(to);
}

export function transitionVoiceConversationState(
  from: VoiceConversationState,
  to: VoiceConversationState
): { ok: boolean; state: VoiceConversationState; reason?: string } {
  if (from === to) {
    return { ok: true, state: to };
  }
  if (!canTransitionVoiceConversationState(from, to)) {
    return {
      ok: false,
      state: from,
      reason: `Blocked invalid conversation transition: ${from} -> ${to}`,
    };
  }
  return { ok: true, state: to };
}

/**
 * Prevents duplicate submissions and overlapping LLM invocations.
 */
export function canSubmitCandidateTurn(state: VoiceConversationState): boolean {
  return (
    state === 'WAITING_FOR_CANDIDATE' ||
    state === 'CANDIDATE_SPEAKING' ||
    state === 'AI_SPEAKING' ||
    state === 'RECOVERING'
  );
}

/**
 * Continuous STT should capture candidate answers ONLY during candidate turn states.
 */
export function shouldCaptureSpeechRecognition(state: VoiceConversationState): boolean {
  return state === 'WAITING_FOR_CANDIDATE' || state === 'CANDIDATE_SPEAKING';
}

/**
 * Natural barge-in interruption is valid ONLY while AI_SPEAKING.
 */
export function canTriggerBargeIn(state: VoiceConversationState): boolean {
  return state === 'AI_SPEAKING';
}

/**
 * Authoritative mapping from 9-state conversation machine to avatar expression.
 * Ensures the interviewer NEVER appears to listen while speaking or thinking.
 */
export function mapConversationToAvatarExpression(
  state: VoiceConversationState
): AvatarExpressionState {
  switch (state) {
    case 'AI_SPEAKING':
      return 'speaking';
    case 'CANDIDATE_SPEAKING':
      return 'candidate_speaking';
    case 'WAITING_FOR_CANDIDATE':
      return 'listening';
    case 'PROCESSING_CANDIDATE_RESPONSE':
      return 'thinking';
    case 'AI_THINKING':
      return 'generating';
    default:
      return 'idle';
  }
}

export function getVoiceConversationStateLabel(state: VoiceConversationState): string {
  switch (state) {
    case 'INITIALIZING':
      return 'Initializing Voice';
    case 'AI_THINKING':
      return 'AI is thinking...';
    case 'AI_SPEAKING':
      return 'AI is speaking';
    case 'WAITING_FOR_CANDIDATE':
      return 'Listening to candidate';
    case 'CANDIDATE_SPEAKING':
      return 'Candidate is speaking';
    case 'PROCESSING_CANDIDATE_RESPONSE':
      return 'Processing response...';
    case 'RECOVERING':
      return 'Reconnecting...';
    case 'INTERVIEW_ENDED':
      return 'Interview ended';
    case 'ERROR':
      return 'Voice recovery needed (Text active)';
  }
}

/* -------------------------------------------------------------------------- */
/* 9-State Real-Time Avatar Connection Finite State Machine                   */
/* -------------------------------------------------------------------------- */

export const VALID_AVATAR_CONNECTION_TRANSITIONS: Record<
  AvatarConnectionState,
  readonly AvatarConnectionState[]
> = {
  INITIALIZING: ['CONNECTING', 'DISCONNECTED', 'FAILED'],
  CONNECTING: ['CONNECTED', 'RECONNECTING', 'DISCONNECTED', 'FAILED'],
  CONNECTED: ['SPEAKING', 'LISTENING', 'THINKING', 'RECONNECTING', 'DISCONNECTED', 'FAILED'],
  SPEAKING: ['LISTENING', 'THINKING', 'CONNECTED', 'RECONNECTING', 'DISCONNECTED', 'FAILED'],
  LISTENING: ['SPEAKING', 'THINKING', 'CONNECTED', 'RECONNECTING', 'DISCONNECTED', 'FAILED'],
  THINKING: ['SPEAKING', 'LISTENING', 'CONNECTED', 'RECONNECTING', 'DISCONNECTED', 'FAILED'],
  RECONNECTING: ['CONNECTED', 'CONNECTING', 'DISCONNECTED', 'FAILED'],
  DISCONNECTED: ['INITIALIZING', 'CONNECTING'],
  FAILED: ['INITIALIZING', 'CONNECTING', 'RECONNECTING', 'DISCONNECTED'],
};

export function canTransitionAvatarConnectionState(
  from: AvatarConnectionState,
  to: AvatarConnectionState
): boolean {
  if (from === to) return true;
  return VALID_AVATAR_CONNECTION_TRANSITIONS[from].includes(to);
}

export function isAvatarLiveConnectedState(state: AvatarConnectionState): boolean {
  return (
    state === 'CONNECTED' ||
    state === 'SPEAKING' ||
    state === 'LISTENING' ||
    state === 'THINKING'
  );
}

export function getAvatarConnectionStateLabel(
  state: AvatarConnectionState,
  isLiveProvider: boolean
): string {
  if (!isLiveProvider) {
    if (state === 'FAILED') return 'Demo Fallback (Provider Unavailable)';
    if (state === 'CONNECTING' || state === 'INITIALIZING') return 'Initializing Audio Fallback';
    return 'Demo Fallback · No Live Video Provider';
  }
  switch (state) {
    case 'INITIALIZING':
      return 'Initializing Avatar';
    case 'CONNECTING':
      return 'Connecting Avatar Stream...';
    case 'CONNECTED':
      return 'Live Avatar Video Connected';
    case 'SPEAKING':
      return 'Live Avatar · Speaking';
    case 'LISTENING':
      return 'Live Avatar · Listening';
    case 'THINKING':
      return 'Live Avatar · Thinking';
    case 'RECONNECTING':
      return 'Reconnecting Avatar Stream...';
    case 'DISCONNECTED':
      return 'Avatar Disconnected';
    case 'FAILED':
      return 'Avatar Stream Failed (Audio/Text Fallback)';
  }
}
