import { useCallback, useEffect, useRef, useState } from 'react';
import {
  realtimeInterviewService,
  type IntegrityEventResult,
  type UnifiedReportSummary,
} from '@/services/realtimeInterviewService';

export interface IntegrityAlertBanner {
  id: string;
  eventType: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  message: string;
  timestamp: string;
}

export interface UseInterviewIntegrityOptions {
  interviewId: string | null;
  active: boolean;
  maxViolations: number;
  strictScreenShareTermination?: boolean;
  onTerminated?: (reason: string, report?: UnifiedReportSummary) => void;
}

/**
 * Transparent browser-supported interview integrity monitor.
 *
 * Strictly uses explicit user-permitted browser APIs:
 * - `navigator.mediaDevices.getDisplayMedia` (screen sharing + stop detection)
 * - Fullscreen API (`document.fullscreenElement`)
 * - Page Visibility API (`visibilitychange`) & `window.blur`
 * - Online / Offline network status events
 *
 * Never implements covert monitoring or hidden capture.
 */
export function useInterviewIntegrity({
  interviewId,
  active,
  maxViolations,
  strictScreenShareTermination = false,
  onTerminated,
}: UseInterviewIntegrityOptions) {
  const [screenShareActive, setScreenShareActive] = useState(false);
  const [screenShareError, setScreenShareError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [violationCount, setViolationCount] = useState(0);
  const [alerts, setAlerts] = useState<IntegrityAlertBanner[]>([]);
  const [terminatedReason, setTerminatedReason] = useState<string | null>(null);

  const screenStreamRef = useRef<MediaStream | null>(null);
  const onTerminatedRef = useRef(onTerminated);
  onTerminatedRef.current = onTerminated;
  const activeRef = useRef(active);
  activeRef.current = active;
  const interviewIdRef = useRef(interviewId);
  interviewIdRef.current = interviewId;
  const lastEventAtRef = useRef<Record<string, number>>({});

  const emitEvent = useCallback(
    async (
      eventType:
        | 'TAB_SWITCHED'
        | 'WINDOW_BLURRED'
        | 'FULLSCREEN_EXITED'
        | 'SCREEN_SHARE_STOPPED'
        | 'PERMISSION_LOST'
        | 'NETWORK_DISCONNECTED'
        | 'NETWORK_RECONNECTED',
      humanMessage: string,
      details?: Record<string, unknown>
    ) => {
      const id = interviewIdRef.current;
      if (!id || !activeRef.current) return;

      // Throttle rapid duplicate blur/visibility signals within 2 seconds
      const nowMs = Date.now();
      if (nowMs - (lastEventAtRef.current[eventType] ?? 0) < 2000) return;
      lastEventAtRef.current[eventType] = nowMs;

      try {
        const res: IntegrityEventResult = await realtimeInterviewService.recordIntegrityEvent(id, {
          eventType,
          details,
          strictScreenShareTermination,
        });
        setViolationCount(res.violationCount);
        setAlerts((prev) => [
          {
            id: res.eventId ?? `${eventType}-${nowMs}`,
            eventType,
            severity: res.severity,
            message: res.sessionTerminated
              ? res.terminationReason || humanMessage
              : `${humanMessage} (${res.violationCount}/${res.maxViolations} warnings)`,
            timestamp: new Date().toISOString(),
          },
          ...prev.slice(0, 7),
        ]);
        if (res.sessionTerminated) {
          const reason = res.terminationReason || humanMessage;
          setTerminatedReason(reason);
          onTerminatedRef.current?.(reason, res.report);
        }
      } catch {
        setAlerts((prev) => [
          {
            id: `local-${eventType}-${nowMs}`,
            eventType,
            severity: eventType.startsWith('NETWORK_') ? 'INFO' : 'WARNING',
            message: humanMessage,
            timestamp: new Date().toISOString(),
          },
          ...prev.slice(0, 7),
        ]);
      }
    },
    [strictScreenShareTermination]
  );

  const stopScreenShare = useCallback((intentional = true) => {
    const stream = screenStreamRef.current;
    if (stream) {
      stream.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      screenStreamRef.current = null;
    }
    setScreenShareActive(false);
    if (!intentional && activeRef.current) {
      void emitEvent(
        'SCREEN_SHARE_STOPPED',
        'Screen sharing was stopped during the active interview session.'
      );
    }
  }, [emitEvent]);

  const requestScreenShare = useCallback(async (): Promise<boolean> => {
    setScreenShareError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      setScreenShareError('Screen sharing is not supported in this browser.');
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: 'always' } as MediaTrackConstraints,
        audio: false,
      });
      screenStreamRef.current = stream;
      setScreenShareActive(true);
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          screenStreamRef.current = null;
          setScreenShareActive(false);
          if (activeRef.current) {
            void emitEvent(
              'SCREEN_SHARE_STOPPED',
              'Mandatory screen sharing ended during the interview.'
            );
          }
        };
      }
      return true;
    } catch (err) {
      setScreenShareError(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Screen sharing permission was denied. Please grant screen share access to continue.'
          : 'Unable to start screen sharing in this browser environment.'
      );
      return false;
    }
  }, [emitEvent]);

  const requestFullscreen = useCallback(async (): Promise<boolean> => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      setIsFullscreen(Boolean(document.fullscreenElement));
      return true;
    } catch {
      return false;
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Browser may block fullscreen outside user gesture
    }
  }, []);

  // Live integrity event listeners while interview is IN_PROGRESS
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden && activeRef.current) {
        void emitEvent(
          'TAB_SWITCHED',
          'Browser tab switch or hidden page detected during the active interview.'
        );
      }
    };

    const onWindowBlur = () => {
      if (activeRef.current && !document.hidden) {
        void emitEvent(
          'WINDOW_BLURRED',
          'Interview window lost focus during the active session.'
        );
      }
    };

    const onFullscreenChange = () => {
      const nowFull = Boolean(document.fullscreenElement);
      setIsFullscreen(nowFull);
      if (!nowFull && activeRef.current) {
        void emitEvent(
          'FULLSCREEN_EXITED',
          'Fullscreen mode was exited during the active interview.'
        );
      }
    };

    const onOnline = () => {
      setIsOnline(true);
      if (activeRef.current) {
        void emitEvent('NETWORK_RECONNECTED', 'Network connection restored.');
      }
    };

    const onOffline = () => {
      setIsOnline(false);
      if (activeRef.current) {
        void emitEvent(
          'NETWORK_DISCONNECTED',
          'Network connection interrupted. Your session state is preserved until reconnected.'
        );
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [emitEvent]);

  // Clean up screen stream on unmount
  useEffect(() => {
    return () => {
      stopScreenShare(true);
    };
  }, [stopScreenShare]);

  return {
    screenShareActive,
    screenShareError,
    isFullscreen,
    isOnline,
    violationCount,
    maxViolations,
    remainingWarnings: Math.max(0, maxViolations - violationCount),
    alerts,
    terminatedReason,
    requestScreenShare,
    stopScreenShare,
    requestFullscreen,
    toggleFullscreen,
    setInitialViolationCount: setViolationCount,
  };
}
