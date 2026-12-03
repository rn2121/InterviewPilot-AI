import type { DSAInterviewStageId } from '@/services/interviewPlatformContracts';
import type { InterviewSessionLifecycleState } from '@/types';

/**
 * Strict Finite State Machine governing AI Mock Interview room lifecycle.
 *
 * Guarantees:
 * - Interview countdown timer runs ONLY in `IN_PROGRESS`.
 * - Candidate must pass through Pre-Interview Lobby (`DEVICE_SETUP` / `READY_TO_JOIN`)
 *   and `CONNECTING` before entering `IN_PROGRESS`.
 * - Leaving or ending transitions through `ENDING` -> `COMPLETED` (or `FAILED`),
 *   triggering guaranteed cleanup of webcam tracks, audio contexts, TTS, and STT.
 */
export const ALLOWED_INTERVIEW_SESSION_TRANSITIONS: Record<
  InterviewSessionLifecycleState,
  readonly InterviewSessionLifecycleState[]
> = {
  NOT_STARTED: ['DEVICE_SETUP', 'READY_TO_JOIN', 'FAILED'],
  DEVICE_SETUP: ['READY_TO_JOIN', 'CONNECTING', 'FAILED', 'NOT_STARTED'],
  READY_TO_JOIN: ['DEVICE_SETUP', 'CONNECTING', 'FAILED', 'NOT_STARTED'],
  CONNECTING: ['IN_PROGRESS', 'READY_TO_JOIN', 'FAILED', 'ENDING'],
  IN_PROGRESS: ['PAUSED', 'ENDING', 'FAILED'],
  PAUSED: ['IN_PROGRESS', 'ENDING', 'FAILED'],
  ENDING: ['COMPLETED', 'FAILED'],
  COMPLETED: ['NOT_STARTED', 'DEVICE_SETUP'],
  FAILED: ['DEVICE_SETUP', 'READY_TO_JOIN', 'NOT_STARTED'],
};

export function canTransitionInterviewState(
  from: InterviewSessionLifecycleState,
  to: InterviewSessionLifecycleState
): boolean {
  if (from === to) return true;
  return ALLOWED_INTERVIEW_SESSION_TRANSITIONS[from].includes(to);
}

export function assertValidInterviewTransition(
  from: InterviewSessionLifecycleState,
  to: InterviewSessionLifecycleState
): void {
  if (!canTransitionInterviewState(from, to)) {
    throw new Error(`Invalid interview session state transition: ${from} -> ${to}`);
  }
}

export function shouldRunInterviewTimer(state: InterviewSessionLifecycleState): boolean {
  return state === 'IN_PROGRESS';
}

const PRE_PROBLEM_REVEAL_STAGES: readonly DSAInterviewStageId[] = [
  'WELCOME',
  'INTRODUCTION',
  'BACKGROUND_CONVERSATION',
  'CODING_ROUND_INTRODUCTION',
];

/**
 * Returns true ONLY once the interviewer has naturally transitioned out of the
 * introductory conversation and revealed the story-based DSA problem.
 */
export function isDSAProblemRevealedStage(stage: DSAInterviewStageId): boolean {
  return !PRE_PROBLEM_REVEAL_STAGES.includes(stage);
}

/**
 * Coding timer starts strictly when the coding round begins (PROBLEM_REVEAL onward)
 * and runs ONLY while the overall session is IN_PROGRESS.
 */
export function shouldRunCodingRoundTimer(
  sessionState: InterviewSessionLifecycleState,
  stage: DSAInterviewStageId
): boolean {
  return sessionState === 'IN_PROGRESS' && isDSAProblemRevealedStage(stage);
}

export function isInterviewActiveRoom(state: InterviewSessionLifecycleState): boolean {
  return state === 'CONNECTING' || state === 'IN_PROGRESS' || state === 'PAUSED' || state === 'ENDING';
}

export function isInterviewLobbyState(state: InterviewSessionLifecycleState): boolean {
  return state === 'NOT_STARTED' || state === 'DEVICE_SETUP' || state === 'READY_TO_JOIN';
}

export function getInterviewSessionStateLabel(state: InterviewSessionLifecycleState): string {
  switch (state) {
    case 'NOT_STARTED':
      return 'Not Started';
    case 'DEVICE_SETUP':
      return 'Checking Devices';
    case 'READY_TO_JOIN':
      return 'Ready to Join';
    case 'CONNECTING':
      return 'Joining Room...';
    case 'IN_PROGRESS':
      return 'Live Session';
    case 'PAUSED':
      return 'Paused';
    case 'ENDING':
      return 'Ending & Evaluating...';
    case 'COMPLETED':
      return 'Completed';
    case 'FAILED':
      return 'Session Interrupted';
  }
}
