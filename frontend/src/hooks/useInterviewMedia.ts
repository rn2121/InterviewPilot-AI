import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AudioLevelMonitorHandle,
  MediaDeviceOption,
  MediaErrorCode,
} from '@/services/interviewPlatformContracts';
import { browserMediaDeviceService } from '@/services/mediaDeviceService';
import type { MediaDevicePermissionState } from '@/types';

export interface InterviewMediaState {
  isSupported: boolean;
  stream: MediaStream | null;
  cameraEnabled: boolean;
  micEnabled: boolean;
  cameraPermission: MediaDevicePermissionState;
  micPermission: MediaDevicePermissionState;
  audioLevel: number; // 0..100 live mic input level
  videoDevices: MediaDeviceOption[];
  audioInputDevices: MediaDeviceOption[];
  audioOutputDevices: MediaDeviceOption[];
  selectedVideoDeviceId: string;
  selectedAudioInputId: string;
  selectedAudioOutputId: string;
  mediaError: string | null;
  mediaErrorCode: MediaErrorCode | null;
}

/**
 * Real Local Webcam & Microphone Hook for the Pre-Interview Lobby and Video Interview Room.
 *
 * Strict Privacy & Hardware Rules:
 * - NEVER requests camera or microphone permissions automatically on mount.
 * - Permissions are requested ONLY when the candidate explicitly clicks a device
 *   enable/test/toggle action.
 * - Toggling camera OFF stops the hardware video track so the webcam LED turns off.
 * - Never fakes a webcam feed when camera is off, denied, or unavailable.
 * - Releases all MediaStreamTracks and Web Audio AudioContexts on End Interview and unmount.
 */
export function useInterviewMedia() {
  const isSupported = browserMediaDeviceService.isSupported();

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [micEnabled, setMicEnabled] = useState(false);
  const [cameraPermission, setCameraPermission] = useState<MediaDevicePermissionState>(
    isSupported ? 'prompt' : 'unavailable'
  );
  const [micPermission, setMicPermission] = useState<MediaDevicePermissionState>(
    isSupported ? 'prompt' : 'unavailable'
  );
  const [audioLevel, setAudioLevel] = useState(0);

  const [videoDevices, setVideoDevices] = useState<MediaDeviceOption[]>([]);
  const [audioInputDevices, setAudioInputDevices] = useState<MediaDeviceOption[]>([]);
  const [audioOutputDevices, setAudioOutputDevices] = useState<MediaDeviceOption[]>([]);

  const [selectedVideoDeviceId, setSelectedVideoDeviceId] = useState('');
  const [selectedAudioInputId, setSelectedAudioInputId] = useState('');
  const [selectedAudioOutputId, setSelectedAudioOutputId] = useState('');

  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaErrorCode, setMediaErrorCode] = useState<MediaErrorCode | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioMonitorRef = useRef<AudioLevelMonitorHandle | null>(null);

  const syncAudioMonitor = useCallback((nextStream: MediaStream | null) => {
    audioMonitorRef.current?.stop();
    audioMonitorRef.current = null;
    if (!nextStream || nextStream.getAudioTracks().length === 0) {
      setAudioLevel(0);
      return;
    }
    audioMonitorRef.current = browserMediaDeviceService.startAudioLevelMonitor(
      nextStream,
      (level) => setAudioLevel(level)
    );
  }, []);

  const refreshDevices = useCallback(async () => {
    const all = await browserMediaDeviceService.enumerateDevices();
    const videos = all.filter((d) => d.kind === 'videoinput');
    const mics = all.filter((d) => d.kind === 'audioinput');
    const speakers = all.filter((d) => d.kind === 'audiooutput');

    setVideoDevices(videos);
    setAudioInputDevices(mics);
    setAudioOutputDevices(speakers);

    setSelectedVideoDeviceId((curr) =>
      curr && videos.some((v) => v.deviceId === curr) ? curr : (videos[0]?.deviceId ?? '')
    );
    setSelectedAudioInputId((curr) =>
      curr && mics.some((m) => m.deviceId === curr) ? curr : (mics[0]?.deviceId ?? '')
    );
    setSelectedAudioOutputId((curr) =>
      curr && speakers.some((s) => s.deviceId === curr) ? curr : (speakers[0]?.deviceId ?? '')
    );
  }, []);

  // Safely enumerate device kinds on mount & react to hot-plug/unplug (no permission prompt triggered)
  useEffect(() => {
    void refreshDevices();
    if (
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.addEventListener === 'function'
    ) {
      const handleDeviceChange = () => {
        void refreshDevices();
      };
      navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange);
      return () => {
        navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange);
      };
    }
    return undefined;
  }, [refreshDevices]);

  const replaceCompositeStream = useCallback(
    (videoTrack: MediaStreamTrack | null, audioTrack: MediaStreamTrack | null) => {
      const tracks: MediaStreamTrack[] = [];
      if (videoTrack) tracks.push(videoTrack);
      if (audioTrack) tracks.push(audioTrack);

      const nextStream = tracks.length > 0 ? new MediaStream(tracks) : null;
      streamRef.current = nextStream;
      setStream(nextStream);
      setCameraEnabled(Boolean(videoTrack && videoTrack.readyState === 'live' && videoTrack.enabled));
      setMicEnabled(Boolean(audioTrack && audioTrack.readyState === 'live' && audioTrack.enabled));
      syncAudioMonitor(nextStream);
      return nextStream;
    },
    [syncAudioMonitor]
  );

  /**
   * Explicit user action: request both Camera & Microphone in the Pre-Interview Lobby.
   * Gracefully falls back to Audio-only if no webcam is attached.
   */
  const enableCameraAndMic = useCallback(async () => {
    setMediaError(null);
    setMediaErrorCode(null);

    if (!isSupported) {
      setCameraPermission('unavailable');
      setMicPermission('unavailable');
      setMediaError(
        'Camera and microphone APIs are unavailable in this browser context. You can continue using text mode.'
      );
      setMediaErrorCode('unsupported_browser');
      return { cameraOk: false, micOk: false };
    }

    setCameraPermission('requesting');
    setMicPermission('requesting');

    // Stop any previous tracks before acquiring fresh devices
    browserMediaDeviceService.stopMediaStream(streamRef.current);
    streamRef.current = null;
    syncAudioMonitor(null);

    const videoConstraint: boolean | MediaTrackConstraints = selectedVideoDeviceId
      ? {
          deviceId: { ideal: selectedVideoDeviceId },
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user',
        }
      : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' };

    const audioConstraint: boolean | MediaTrackConstraints = selectedAudioInputId
      ? {
          deviceId: { ideal: selectedAudioInputId },
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        }
      : { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

    const combined = await browserMediaDeviceService.requestMediaStream({
      video: videoConstraint,
      audio: audioConstraint,
    });

    if (combined.ok && combined.stream) {
      const vTrack = combined.stream.getVideoTracks()[0] ?? null;
      const aTrack = combined.stream.getAudioTracks()[0] ?? null;
      setCameraPermission(vTrack ? 'granted' : 'unavailable');
      setMicPermission(aTrack ? 'granted' : 'unavailable');
      replaceCompositeStream(vTrack, aTrack);
      await refreshDevices();
      return { cameraOk: Boolean(vTrack), micOk: Boolean(aTrack) };
    }

    // If combined failed because camera wasn't found, try microphone-only gracefully
    if (combined.errorCode === 'device_not_found') {
      const audioOnly = await browserMediaDeviceService.requestMediaStream({
        video: false,
        audio: audioConstraint,
      });
      if (audioOnly.ok && audioOnly.stream) {
        const aTrack = audioOnly.stream.getAudioTracks()[0] ?? null;
        setCameraPermission('unavailable');
        setMicPermission(aTrack ? 'granted' : 'unavailable');
        replaceCompositeStream(null, aTrack);
        setMediaError(
          'No webcam detected — microphone is active and you can continue with Camera Off.'
        );
        setMediaErrorCode('device_not_found');
        await refreshDevices();
        return { cameraOk: false, micOk: Boolean(aTrack) };
      }
    }

    const mappedPerm: MediaDevicePermissionState =
      combined.errorCode === 'permission_denied'
        ? 'denied'
        : combined.errorCode === 'device_not_found' || combined.errorCode === 'unsupported_browser'
          ? 'unavailable'
          : 'error';

    setCameraPermission(mappedPerm);
    setMicPermission(mappedPerm);
    setCameraEnabled(false);
    setMicEnabled(false);
    setMediaError(combined.errorMessage ?? 'Unable to access camera or microphone.');
    setMediaErrorCode(combined.errorCode ?? 'unknown');
    return { cameraOk: false, micOk: false };
  }, [
    isSupported,
    refreshDevices,
    replaceCompositeStream,
    selectedAudioInputId,
    selectedVideoDeviceId,
    syncAudioMonitor,
  ]);

  /**
   * Explicit user action: Toggle camera ON (acquire video track) or OFF (stop video track so camera LED turns off).
   */
  const toggleCamera = useCallback(async () => {
    setMediaError(null);
    setMediaErrorCode(null);

    const existingVideo = streamRef.current?.getVideoTracks()[0] ?? null;
    const existingAudio = streamRef.current?.getAudioTracks()[0] ?? null;

    // Turn camera OFF and release hardware camera track cleanly
    if (cameraEnabled && existingVideo) {
      try {
        existingVideo.stop();
      } catch {
        // ignore
      }
      replaceCompositeStream(null, existingAudio);
      return false;
    }

    // Turn camera ON via explicit user interaction
    setCameraPermission('requesting');
    const videoConstraint: MediaTrackConstraints = selectedVideoDeviceId
      ? {
          deviceId: { ideal: selectedVideoDeviceId },
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user',
        }
      : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' };

    const res = await browserMediaDeviceService.requestMediaStream({
      video: videoConstraint,
      audio: false,
    });

    if (res.ok && res.stream) {
      const vTrack = res.stream.getVideoTracks()[0] ?? null;
      setCameraPermission(vTrack ? 'granted' : 'unavailable');
      replaceCompositeStream(vTrack, existingAudio);
      await refreshDevices();
      return Boolean(vTrack);
    }

    setCameraPermission(
      res.errorCode === 'permission_denied'
        ? 'denied'
        : res.errorCode === 'device_not_found' || res.errorCode === 'unsupported_browser'
          ? 'unavailable'
          : 'error'
    );
    setCameraEnabled(false);
    setMediaError(res.errorMessage ?? 'Could not turn on camera.');
    setMediaErrorCode(res.errorCode ?? 'unknown');
    return false;
  }, [cameraEnabled, refreshDevices, replaceCompositeStream, selectedVideoDeviceId]);

  /**
   * Explicit user action: Toggle microphone ON (acquire audio track or unmute) or OFF (mute track).
   */
  const toggleMic = useCallback(async () => {
    setMediaError(null);
    setMediaErrorCode(null);

    const existingVideo = streamRef.current?.getVideoTracks()[0] ?? null;
    const existingAudio = streamRef.current?.getAudioTracks()[0] ?? null;

    if (existingAudio && existingAudio.readyState === 'live') {
      const nextEnabled = !existingAudio.enabled;
      existingAudio.enabled = nextEnabled;
      setMicEnabled(nextEnabled);
      if (!nextEnabled) setAudioLevel(0);
      return nextEnabled;
    }

    // Acquire microphone track on explicit click
    setMicPermission('requesting');
    const audioConstraint: MediaTrackConstraints = selectedAudioInputId
      ? {
          deviceId: { ideal: selectedAudioInputId },
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        }
      : { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

    const res = await browserMediaDeviceService.requestMediaStream({
      video: false,
      audio: audioConstraint,
    });

    if (res.ok && res.stream) {
      const aTrack = res.stream.getAudioTracks()[0] ?? null;
      setMicPermission(aTrack ? 'granted' : 'unavailable');
      replaceCompositeStream(existingVideo, aTrack);
      await refreshDevices();
      return Boolean(aTrack);
    }

    setMicPermission(
      res.errorCode === 'permission_denied'
        ? 'denied'
        : res.errorCode === 'device_not_found' || res.errorCode === 'unsupported_browser'
          ? 'unavailable'
          : 'error'
    );
    setMicEnabled(false);
    setMediaError(res.errorMessage ?? 'Could not access microphone.');
    setMediaErrorCode(res.errorCode ?? 'unknown');
    return false;
  }, [refreshDevices, replaceCompositeStream, selectedAudioInputId]);

  /**
   * Called ONCE on explicit "Join Interview Now" user interaction so hands-free
   * voice conversation works immediately without asking the candidate to click Detect.
   * Never re-prompts if already granted or explicitly denied.
   */
  const ensureMicrophoneReadyForInterview = useCallback(async (): Promise<{
    stream: MediaStream | null;
    micPermission: MediaDevicePermissionState;
    micEnabled: boolean;
  }> => {
    const existingVideo = streamRef.current?.getVideoTracks()[0] ?? null;
    const existingAudio = streamRef.current?.getAudioTracks()[0] ?? null;

    if (existingAudio && existingAudio.readyState === 'live') {
      return {
        stream: streamRef.current,
        micPermission: 'granted',
        micEnabled: existingAudio.enabled,
      };
    }

    if (!isSupported) {
      return { stream: streamRef.current, micPermission: 'unavailable', micEnabled: false };
    }

    if (micPermission === 'denied') {
      return { stream: streamRef.current, micPermission: 'denied', micEnabled: false };
    }

    setMicPermission('requesting');
    const audioConstraint: MediaTrackConstraints = selectedAudioInputId
      ? {
          deviceId: { ideal: selectedAudioInputId },
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        }
      : { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

    const res = await browserMediaDeviceService.requestMediaStream({
      video: false,
      audio: audioConstraint,
    });

    if (res.ok && res.stream) {
      const aTrack = res.stream.getAudioTracks()[0] ?? null;
      const nextPerm: MediaDevicePermissionState = aTrack ? 'granted' : 'unavailable';
      setMicPermission(nextPerm);
      const composite = replaceCompositeStream(existingVideo, aTrack);
      await refreshDevices();
      return {
        stream: composite,
        micPermission: nextPerm,
        micEnabled: Boolean(aTrack && aTrack.enabled),
      };
    }

    const mappedPerm: MediaDevicePermissionState =
      res.errorCode === 'permission_denied'
        ? 'denied'
        : res.errorCode === 'device_not_found' || res.errorCode === 'unsupported_browser'
          ? 'unavailable'
          : 'error';
    setMicPermission(mappedPerm);
    setMicEnabled(false);
    setMediaError(res.errorMessage ?? 'Microphone access unavailable — text fallback is active.');
    setMediaErrorCode(res.errorCode ?? 'unknown');
    return { stream: streamRef.current, micPermission: mappedPerm, micEnabled: false };
  }, [isSupported, micPermission, refreshDevices, replaceCompositeStream, selectedAudioInputId]);

  const selectVideoDevice = useCallback(
    async (deviceId: string) => {
      setSelectedVideoDeviceId(deviceId);
      if (!cameraEnabled) return;

      const existingVideo = streamRef.current?.getVideoTracks()[0] ?? null;
      const existingAudio = streamRef.current?.getAudioTracks()[0] ?? null;
      if (existingVideo) {
        try {
          existingVideo.stop();
        } catch {
          // ignore
        }
      }

      const res = await browserMediaDeviceService.requestMediaStream({
        video: { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (res.ok && res.stream) {
        replaceCompositeStream(res.stream.getVideoTracks()[0] ?? null, existingAudio);
      } else {
        setMediaError(res.errorMessage ?? 'Could not switch camera device.');
        replaceCompositeStream(null, existingAudio);
      }
    },
    [cameraEnabled, replaceCompositeStream]
  );

  const selectAudioInputDevice = useCallback(
    async (deviceId: string) => {
      setSelectedAudioInputId(deviceId);
      const existingAudio = streamRef.current?.getAudioTracks()[0] ?? null;
      if (!existingAudio) return;

      const wasEnabled = existingAudio.enabled;
      const existingVideo = streamRef.current?.getVideoTracks()[0] ?? null;
      try {
        existingAudio.stop();
      } catch {
        // ignore
      }

      const res = await browserMediaDeviceService.requestMediaStream({
        video: false,
        audio: {
          deviceId: { exact: deviceId },
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      if (res.ok && res.stream) {
        const nextAudio = res.stream.getAudioTracks()[0] ?? null;
        if (nextAudio) nextAudio.enabled = wasEnabled;
        replaceCompositeStream(existingVideo, nextAudio);
      } else {
        setMediaError(res.errorMessage ?? 'Could not switch microphone device.');
        replaceCompositeStream(existingVideo, null);
      }
    },
    [replaceCompositeStream]
  );

  const selectAudioOutputDevice = useCallback((deviceId: string) => {
    setSelectedAudioOutputId(deviceId);
  }, []);

  /**
   * Stops ALL active camera and microphone tracks and closes Web Audio analyzers.
   * Called on End Interview, leaving the room, and component unmount.
   */
  const releaseAllMedia = useCallback(() => {
    audioMonitorRef.current?.stop();
    audioMonitorRef.current = null;
    browserMediaDeviceService.stopMediaStream(streamRef.current);
    streamRef.current = null;
    setStream(null);
    setCameraEnabled(false);
    setMicEnabled(false);
    setAudioLevel(0);
  }, []);

  // Guaranteed hardware cleanup on unmount
  useEffect(() => {
    return () => {
      audioMonitorRef.current?.stop();
      audioMonitorRef.current = null;
      browserMediaDeviceService.stopMediaStream(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  return {
    isSupported,
    stream,
    cameraEnabled,
    micEnabled,
    cameraPermission,
    micPermission,
    audioLevel,
    videoDevices,
    audioInputDevices,
    audioOutputDevices,
    selectedVideoDeviceId,
    selectedAudioInputId,
    selectedAudioOutputId,
    mediaError,
    mediaErrorCode,
    clearMediaError: () => {
      setMediaError(null);
      setMediaErrorCode(null);
    },
    enableCameraAndMic,
    ensureMicrophoneReadyForInterview,
    toggleCamera,
    toggleMic,
    selectVideoDevice,
    selectAudioInputDevice,
    selectAudioOutputDevice,
    refreshDevices,
    releaseAllMedia,
  };
}
