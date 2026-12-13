import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createContinuousVoiceController,
  type AutoSubmitTurnResult,
  type ContinuousVoiceConversationController,
  type ContinuousVoiceSnapshot,
} from '@/services/continuousVoiceController';
import type {
  StructuredAIExpressionDirective,
  VADConfig,
} from '@/services/interviewPlatformContracts';
import type { InterviewAvatarGender, MediaDevicePermissionState } from '@/types';

export interface UseContinuousInterviewVoiceOptions {
  avatarGender: InterviewAvatarGender;
  micStream: MediaStream | null;
  micEnabled: boolean;
  micPermission: MediaDevicePermissionState;
  isPaused: boolean;
  vadConfig?: VADConfig;
  onAutoSubmitAnswer: (
    transcript: string,
    meta: { source: 'voice' | 'text'; turnIdempotencyKey: string; wasInterruption: boolean }
  ) => Promise<AutoSubmitTurnResult | null>;
}

/**
 * React binding around `ContinuousVoiceConversationController`.
 *
 * Connects:
 * - Single-click hands-free voice conversation (AI speaks -> auto-listen -> VAD end-of-turn -> auto-submit -> AI responds)
 * - Natural barge-in interruption
 * - Real-time WebRTC avatar session manager + honest demo fallback
 * - Automatic network offline/online recovery
 * - Complete teardown on End Interview and component unmount
 */
export function useContinuousInterviewVoice({
  avatarGender,
  micStream,
  micEnabled,
  micPermission,
  isPaused,
  vadConfig,
  onAutoSubmitAnswer,
}: UseContinuousInterviewVoiceOptions) {
  const controllerRef = useRef<ContinuousVoiceConversationController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = createContinuousVoiceController();
  }

  const [snapshot, setSnapshot] = useState<ContinuousVoiceSnapshot>(() =>
    controllerRef.current!.getSnapshot()
  );
  const [isLobbyPreviewSpeaking, setIsLobbyPreviewSpeaking] = useState(false);

  const onAutoSubmitRef = useRef(onAutoSubmitAnswer);
  onAutoSubmitRef.current = onAutoSubmitAnswer;
  const vadConfigRef = useRef(vadConfig);
  vadConfigRef.current = vadConfig;

  // Subscribe to authoritative controller snapshot updates & clean up completely on unmount
  useEffect(() => {
    const ctrl = controllerRef.current!;
    const unsub = ctrl.subscribe((nextSnap) => {
      setSnapshot(nextSnap);
    });

    const onOnline = () => ctrl.handleNetworkStatusChange(true);
    const onOffline = () => ctrl.handleNetworkStatusChange(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      unsub();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      void ctrl.endSession();
    };
  }, []);

  // Keep avatar gender synced
  useEffect(() => {
    controllerRef.current?.setAvatarGender(avatarGender);
  }, [avatarGender]);

  // Keep mic hardware stream / mute state synced automatically
  useEffect(() => {
    void controllerRef.current?.updateMediaStream(micStream, micPermission, !micEnabled);
  }, [micStream, micPermission, micEnabled]);

  // Keep pause state synced cleanly
  useEffect(() => {
    void controllerRef.current?.setPaused(isPaused);
  }, [isPaused]);

  const startVoiceSession = useCallback(
    async (params: {
      sessionId: string;
      personaName: string;
      initialStream?: MediaStream | null;
      initialMicPermission?: MediaDevicePermissionState;
      initialMicEnabled?: boolean;
    }) => {
      const ctrl = controllerRef.current!;
      const activeStream = params.initialStream !== undefined ? params.initialStream : micStream;
      const activePerm =
        params.initialMicPermission !== undefined ? params.initialMicPermission : micPermission;
      const activeEnabled =
        params.initialMicEnabled !== undefined ? params.initialMicEnabled : micEnabled;

      await ctrl.startSession({
        sessionId: params.sessionId,
        avatarGender,
        personaName: params.personaName,
        micStream: activeStream,
        micPermission: activePerm,
        isMuted: !activeEnabled,
        vadConfig: vadConfigRef.current,
        onAutoSubmitAnswer: (transcript, meta) => onAutoSubmitRef.current(transcript, meta),
      });
    },
    [avatarGender, micEnabled, micPermission, micStream]
  );

  const speakResponse = useCallback(
    async (
      text: string,
      options?: {
        turnId?: string;
        voiceGender?: InterviewAvatarGender;
        expressionDirective?: StructuredAIExpressionDirective;
      }
    ) => {
      await controllerRef.current?.speakInterviewerResponse(text, options);
    },
    []
  );

  const submitTextFallback = useCallback(async (text: string) => {
    return (await controllerRef.current?.submitTextFallback(text)) ?? false;
  }, []);

  const interruptInterviewer = useCallback(async () => {
    await controllerRef.current?.interruptInterviewerSpeech();
  }, []);

  const toggleSpeaker = useCallback(() => {
    const ctrl = controllerRef.current!;
    ctrl.setSpeakerEnabled(!ctrl.getSnapshot().speakerEnabled);
  }, []);

  const attachAvatarVideoElement = useCallback((el: HTMLVideoElement | null) => {
    controllerRef.current?.attachAvatarVideoElement(el);
  }, []);

  const attachAvatarAudioElement = useCallback((el: HTMLAudioElement | null) => {
    controllerRef.current?.attachAvatarAudioElement(el);
  }, []);

  const reconnectAvatar = useCallback(async () => {
    await controllerRef.current?.avatarManager.reconnect();
  }, []);

  const previewLobbyVoice = useCallback(
    (text: string) => {
      const ctrl = controllerRef.current!;
      setIsLobbyPreviewSpeaking(true);
      void ctrl.tts
        .speak({
          text,
          turnId: `lobby_preview_${Date.now()}`,
          avatarGender,
        })
        .finally(() => {
          setIsLobbyPreviewSpeaking(false);
        });
    },
    [avatarGender]
  );

  const stopPreviewLobbyVoice = useCallback(() => {
    controllerRef.current?.tts.stop();
    setIsLobbyPreviewSpeaking(false);
  }, []);

  const endVoiceSession = useCallback(async () => {
    setIsLobbyPreviewSpeaking(false);
    await controllerRef.current?.endSession();
  }, []);

  const cleanupSpeech = useCallback(() => {
    setIsLobbyPreviewSpeaking(false);
    void controllerRef.current?.endSession();
  }, []);

  const clearVoiceError = useCallback(() => {
    controllerRef.current?.clearError();
  }, []);

  return {
    snapshot,
    isLobbyPreviewSpeaking,
    previewLobbyVoice,
    stopPreviewLobbyVoice,
    startVoiceSession,
    speakResponse,
    submitTextFallback,
    interruptInterviewer,
    toggleSpeaker,
    attachAvatarVideoElement,
    attachAvatarAudioElement,
    reconnectAvatar,
    endVoiceSession,
    cleanupSpeech,
    clearVoiceError,
  };
}
