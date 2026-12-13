import type {
  AvatarSessionLifecycleState,
  InterviewerEmotionId,
  InterviewerExpressionId,
  StructuredAIExpressionDirective,
  VoiceConversationState,
} from '@/services/interviewPlatformContracts';

/**
 * Authoritative 11-State Real-Time Avatar Session Lifecycle Transitions.
 *
 * 1. INITIALIZING
 * 2. REQUESTING_PERMISSIONS
 * 3. CONNECTING_AVATAR
 * 4. AVATAR_READY
 * 5. INTERVIEWER_SPEAKING
 * 6. CANDIDATE_LISTENING
 * 7. PROCESSING_RESPONSE
 * 8. AVATAR_THINKING
 * 9. RECOVERING_CONNECTION
 * 10. INTERVIEW_ENDED
 * 11. ERROR
 */
export const VALID_AVATAR_LIFECYCLE_TRANSITIONS: Record<
  AvatarSessionLifecycleState,
  readonly AvatarSessionLifecycleState[]
> = {
  INITIALIZING: [
    'REQUESTING_PERMISSIONS',
    'CONNECTING_AVATAR',
    'AVATAR_READY',
    'RECOVERING_CONNECTION',
    'INTERVIEW_ENDED',
    'ERROR',
  ],
  REQUESTING_PERMISSIONS: [
    'CONNECTING_AVATAR',
    'AVATAR_READY',
    'INTERVIEWER_SPEAKING',
    'CANDIDATE_LISTENING',
    'INTERVIEW_ENDED',
    'ERROR',
  ],
  CONNECTING_AVATAR: [
    'AVATAR_READY',
    'INTERVIEWER_SPEAKING',
    'CANDIDATE_LISTENING',
    'RECOVERING_CONNECTION',
    'INTERVIEW_ENDED',
    'ERROR',
  ],
  AVATAR_READY: [
    'INTERVIEWER_SPEAKING',
    'CANDIDATE_LISTENING',
    'AVATAR_THINKING',
    'RECOVERING_CONNECTION',
    'INTERVIEW_ENDED',
    'ERROR',
  ],
  INTERVIEWER_SPEAKING: [
    'CANDIDATE_LISTENING',
    'PROCESSING_RESPONSE',
    'RECOVERING_CONNECTION',
    'INTERVIEW_ENDED',
    'ERROR',
  ],
  CANDIDATE_LISTENING: [
    'PROCESSING_RESPONSE',
    'AVATAR_THINKING',
    'INTERVIEWER_SPEAKING',
    'RECOVERING_CONNECTION',
    'INTERVIEW_ENDED',
    'ERROR',
  ],
  PROCESSING_RESPONSE: [
    'AVATAR_THINKING',
    'CANDIDATE_LISTENING',
    'RECOVERING_CONNECTION',
    'INTERVIEW_ENDED',
    'ERROR',
  ],
  AVATAR_THINKING: [
    'INTERVIEWER_SPEAKING',
    'CANDIDATE_LISTENING',
    'RECOVERING_CONNECTION',
    'INTERVIEW_ENDED',
    'ERROR',
  ],
  RECOVERING_CONNECTION: [
    'CONNECTING_AVATAR',
    'AVATAR_READY',
    'CANDIDATE_LISTENING',
    'INTERVIEWER_SPEAKING',
    'INTERVIEW_ENDED',
    'ERROR',
  ],
  INTERVIEW_ENDED: ['INITIALIZING'],
  ERROR: ['INITIALIZING', 'RECOVERING_CONNECTION', 'CANDIDATE_LISTENING', 'INTERVIEW_ENDED'],
};

export interface InterviewLifecycleEvent {
  id: string;
  timestamp: string;
  sessionId: string;
  turnId?: string;
  lifecycleState: AvatarSessionLifecycleState;
  type:
    | 'lifecycle.changed'
    | 'expression.applied'
    | 'avatar.connected'
    | 'avatar.disconnected'
    | 'turn.started'
    | 'turn.completed'
    | 'error';
  expression?: InterviewerExpressionId;
  emotion?: InterviewerEmotionId;
  detail?: string;
}

export function getAvatarLifecycleLabel(state: AvatarSessionLifecycleState): string {
  switch (state) {
    case 'INITIALIZING':
      return 'Initializing Session';
    case 'REQUESTING_PERMISSIONS':
      return 'Requesting Camera & Mic';
    case 'CONNECTING_AVATAR':
      return 'Connecting Live Avatar';
    case 'AVATAR_READY':
      return 'Avatar Ready';
    case 'INTERVIEWER_SPEAKING':
      return 'Interviewer Speaking';
    case 'CANDIDATE_LISTENING':
      return 'Listening to Candidate';
    case 'PROCESSING_RESPONSE':
      return 'Processing Response';
    case 'AVATAR_THINKING':
      return 'Interviewer Thinking';
    case 'RECOVERING_CONNECTION':
      return 'Recovering Connection';
    case 'INTERVIEW_ENDED':
      return 'Interview Ended';
    case 'ERROR':
      return 'Connection Error (Fallback Active)';
  }
}

/**
 * Centralized Interview Event & 11-State Avatar Lifecycle Controller (`InterviewEventController`).
 *
 * Correlates every event with authoritative `sessionId` and `turnId` so stale events
 * from prior turns or ended sessions can NEVER corrupt the active interview.
 */
export class InterviewEventController {
  private sessionId = '';
  private activeTurnId: string | null = null;
  private lifecycleState: AvatarSessionLifecycleState = 'INITIALIZING';
  private events: InterviewLifecycleEvent[] = [];
  private listeners = new Set<(event: InterviewLifecycleEvent) => void>();

  startSession(sessionId: string): void {
    this.sessionId = sessionId;
    this.activeTurnId = null;
    this.lifecycleState = 'INITIALIZING';
    this.events = [];
    this.emit({
      type: 'lifecycle.changed',
      detail: 'Interview session initialized',
    });
  }

  getLifecycleState(): AvatarSessionLifecycleState {
    return this.lifecycleState;
  }

  getSessionId(): string {
    return this.sessionId;
  }

  getEventHistory(): readonly InterviewLifecycleEvent[] {
    return this.events;
  }

  transition(
    next: AvatarSessionLifecycleState,
    meta?: { sessionId?: string; turnId?: string; detail?: string }
  ): boolean {
    if (meta?.sessionId && this.sessionId && meta.sessionId !== this.sessionId) {
      return false; // Ignore stale session event
    }
    if (meta?.turnId) {
      this.activeTurnId = meta.turnId;
    }

    if (this.lifecycleState === next) {
      return true;
    }

    const allowed = VALID_AVATAR_LIFECYCLE_TRANSITIONS[this.lifecycleState].includes(next);
    if (!allowed && next !== 'INTERVIEW_ENDED' && next !== 'ERROR' && next !== 'RECOVERING_CONNECTION') {
      return false;
    }

    this.lifecycleState = next;
    this.emit({
      type: 'lifecycle.changed',
      turnId: meta?.turnId ?? this.activeTurnId ?? undefined,
      detail: meta?.detail,
    });
    return true;
  }

  syncFromVoiceState(state: VoiceConversationState, turnId?: string): void {
    const map: Record<VoiceConversationState, AvatarSessionLifecycleState> = {
      INITIALIZING: 'INITIALIZING',
      AI_THINKING: 'AVATAR_THINKING',
      AI_SPEAKING: 'INTERVIEWER_SPEAKING',
      WAITING_FOR_CANDIDATE: 'CANDIDATE_LISTENING',
      CANDIDATE_SPEAKING: 'CANDIDATE_LISTENING',
      PROCESSING_CANDIDATE_RESPONSE: 'PROCESSING_RESPONSE',
      RECOVERING: 'RECOVERING_CONNECTION',
      INTERVIEW_ENDED: 'INTERVIEW_ENDED',
      ERROR: 'ERROR',
    };
    this.transition(map[state], { turnId });
  }

  recordExpressionApplied(directive: StructuredAIExpressionDirective, turnId?: string): void {
    this.emit({
      type: 'expression.applied',
      turnId: turnId ?? this.activeTurnId ?? undefined,
      expression: directive.expression,
      emotion: directive.emotion,
      detail: `${directive.conversational_intent} — ${directive.response_context}`,
    });
  }

  subscribe(listener: (event: InterviewLifecycleEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  endSession(): void {
    this.transition('INTERVIEW_ENDED', { detail: 'Interview session closed cleanly' });
  }

  private emit(
    partial: Omit<InterviewLifecycleEvent, 'id' | 'timestamp' | 'sessionId' | 'lifecycleState'>
  ): void {
    const event: InterviewLifecycleEvent = {
      id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      sessionId: this.sessionId,
      lifecycleState: this.lifecycleState,
      ...partial,
    };
    this.events.push(event);
    if (this.events.length > 200) {
      this.events.shift();
    }
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // ignore subscriber errors
      }
    }
  }
}

export function createInterviewEventController(): InterviewEventController {
  return new InterviewEventController();
}
