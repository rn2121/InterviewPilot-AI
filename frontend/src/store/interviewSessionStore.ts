import { create } from 'zustand';
import type { VideoSessionSnapshot } from '@/services/interviewPlatformContracts';
import {
  assertValidInterviewTransition,
  canTransitionInterviewState,
} from '@/services/interviewSessionStateMachine';
import type {
  InterviewAvatarGender,
  InterviewRoomLayoutMode,
  InterviewSessionLifecycleState,
} from '@/types';

interface InterviewSessionStoreState {
  sessionId: string | null;
  lifecycleState: InterviewSessionLifecycleState;
  layoutMode: InterviewRoomLayoutMode;
  captionsEnabled: boolean;
  activeCaptionSpeaker: string | null;
  activeCaptionText: string | null;
  avatarGender: InterviewAvatarGender;
  videoSnapshot: VideoSessionSnapshot | null;
  failureReason: string | null;

  initializeLobby: (avatarGender?: InterviewAvatarGender) => void;
  setReadyToJoin: () => void;
  beginConnecting: (sessionId: string) => void;
  enterInProgress: (snapshot?: VideoSessionSnapshot) => void;
  togglePause: () => void;
  beginEnding: () => void;
  markCompleted: () => void;
  markFailed: (reason: string) => void;
  setLayoutMode: (mode: InterviewRoomLayoutMode) => void;
  toggleCaptions: () => void;
  setLiveCaption: (speaker: string | null, text: string | null) => void;
  setAvatarGender: (gender: InterviewAvatarGender) => void;
  setVideoSnapshot: (snapshot: VideoSessionSnapshot | null) => void;
  resetSession: () => void;
}

/**
 * Centralized Interview Session Store driving the 9-state interview lifecycle:
 * NOT_STARTED -> DEVICE_SETUP -> READY_TO_JOIN -> CONNECTING -> IN_PROGRESS
 *   <-> PAUSED -> ENDING -> COMPLETED (or FAILED)
 */
export const useInterviewSessionStore = create<InterviewSessionStoreState>((set, get) => ({
  sessionId: null,
  lifecycleState: 'NOT_STARTED',
  layoutMode: 'split',
  captionsEnabled: true,
  activeCaptionSpeaker: null,
  activeCaptionText: null,
  avatarGender: 'female',
  videoSnapshot: null,
  failureReason: null,

  initializeLobby: (avatarGender) => {
    set({
      sessionId: null,
      lifecycleState: 'DEVICE_SETUP',
      layoutMode: 'split',
      activeCaptionSpeaker: null,
      activeCaptionText: null,
      avatarGender: avatarGender ?? get().avatarGender,
      videoSnapshot: null,
      failureReason: null,
    });
  },

  setReadyToJoin: () => {
    const curr = get().lifecycleState;
    if (canTransitionInterviewState(curr, 'READY_TO_JOIN')) {
      set({ lifecycleState: 'READY_TO_JOIN', failureReason: null });
    }
  },

  beginConnecting: (sessionId) => {
    const curr = get().lifecycleState;
    if (curr === 'NOT_STARTED') {
      assertValidInterviewTransition('NOT_STARTED', 'READY_TO_JOIN');
      assertValidInterviewTransition('READY_TO_JOIN', 'CONNECTING');
    } else {
      assertValidInterviewTransition(curr, 'CONNECTING');
    }
    set({
      sessionId,
      lifecycleState: 'CONNECTING',
      failureReason: null,
    });
  },

  enterInProgress: (snapshot) => {
    const curr = get().lifecycleState;
    assertValidInterviewTransition(curr, 'IN_PROGRESS');
    set({
      lifecycleState: 'IN_PROGRESS',
      videoSnapshot: snapshot ?? get().videoSnapshot,
      failureReason: null,
    });
  },

  togglePause: () => {
    const curr = get().lifecycleState;
    if (curr === 'IN_PROGRESS') {
      assertValidInterviewTransition('IN_PROGRESS', 'PAUSED');
      set({ lifecycleState: 'PAUSED' });
    } else if (curr === 'PAUSED') {
      assertValidInterviewTransition('PAUSED', 'IN_PROGRESS');
      set({ lifecycleState: 'IN_PROGRESS' });
    }
  },

  beginEnding: () => {
    const curr = get().lifecycleState;
    if (canTransitionInterviewState(curr, 'ENDING')) {
      set({ lifecycleState: 'ENDING' });
    }
  },

  markCompleted: () => {
    const curr = get().lifecycleState;
    if (curr === 'IN_PROGRESS' || curr === 'PAUSED') {
      assertValidInterviewTransition(curr, 'ENDING');
    }
    set({
      lifecycleState: 'COMPLETED',
      activeCaptionSpeaker: null,
      activeCaptionText: null,
      videoSnapshot: null,
    });
  },

  markFailed: (reason) => {
    set({
      lifecycleState: 'FAILED',
      failureReason: reason,
    });
  },

  setLayoutMode: (mode) => set({ layoutMode: mode }),

  toggleCaptions: () => set((s) => ({ captionsEnabled: !s.captionsEnabled })),

  setLiveCaption: (speaker, text) =>
    set({
      activeCaptionSpeaker: speaker,
      activeCaptionText: text,
    }),

  setAvatarGender: (gender) => set({ avatarGender: gender }),

  setVideoSnapshot: (snapshot) => set({ videoSnapshot: snapshot }),

  resetSession: () =>
    set({
      sessionId: null,
      lifecycleState: 'NOT_STARTED',
      layoutMode: 'split',
      activeCaptionSpeaker: null,
      activeCaptionText: null,
      videoSnapshot: null,
      failureReason: null,
    }),
}));
