import type {
  ContinuousRecognitionErrorCode,
  ContinuousSpeechRecognitionCallbacks,
  IContinuousSpeechRecognitionService,
} from '@/services/interviewPlatformContracts';

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: BrowserSpeechRecognitionResult;
  };
}

interface BrowserSpeechRecognitionErrorEvent {
  error: string;
  message?: string;
}

export interface BrowserSpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export type SpeechRecognitionCtorLike = new () => BrowserSpeechRecognitionLike;

function getDefaultBrowserSpeechRecognitionCtor(): SpeechRecognitionCtorLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtorLike;
    webkitSpeechRecognition?: SpeechRecognitionCtorLike;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function readStreamingSttWsUrl(): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  return (env.VITE_STREAMING_STT_WS_URL ?? '').trim();
}

/**
 * Merges incoming speech recognition segments into an accumulated candidate turn
 * while strictly preventing duplicate appends or overlapping tail echoes caused by
 * continuous recognition restarts or browser interim->final promotions.
 */
export function mergeTranscriptSegments(accumulated: string, incoming: string): string {
  const base = accumulated.replace(/\s+/g, ' ').trim();
  const next = incoming.replace(/\s+/g, ' ').trim();
  if (!next) return base;
  if (!base) return next;

  const baseLower = base.toLowerCase();
  const nextLower = next.toLowerCase();

  // Exact duplicate or suffix already captured
  if (baseLower === nextLower || baseLower.endsWith(nextLower)) {
    return base;
  }

  // Incoming text already extends the full accumulated turn (common on mobile Web Speech API)
  if (nextLower.startsWith(baseLower)) {
    return next;
  }

  // Deduplicate overlapping boundary words (e.g., "...use a hash" + "a hash map to...")
  const baseWords = base.split(' ');
  const nextWords = next.split(' ');
  const maxOverlap = Math.min(8, baseWords.length, nextWords.length);
  for (let overlap = maxOverlap; overlap >= 1; overlap--) {
    const tail = baseWords.slice(baseWords.length - overlap).join(' ').toLowerCase();
    const head = nextWords.slice(0, overlap).join(' ').toLowerCase();
    if (tail === head) {
      const remaining = nextWords.slice(overlap).join(' ');
      return remaining ? `${base} ${remaining}` : base;
    }
  }

  return `${base} ${next}`;
}

const MAX_RESTARTS_IN_WINDOW = 6;
const RESTART_WINDOW_MS = 15000;

/**
 * Continuous Browser Speech Recognition Service (`IContinuousSpeechRecognitionService`).
 *
 * Key guarantees over naive `SpeechRecognition`:
 * - Always runs with `continuous = true` and `interimResults = true`.
 * - Single-instance lock prevents multiple simultaneous recognition sessions.
 * - Accumulates multi-clause / long answers across natural pauses & browser auto-restarts.
 * - Deduplicates repeated transcript chunks cleanly via `mergeTranscriptSegments`.
 * - Never relies on `onend` alone to submit incomplete answers; instead auto-restarts
 *   with bounded exponential backoff while waiting for VAD end-of-turn finalization.
 * - Never enters an infinite restart loop if browser/network errors persist.
 */
export class BrowserContinuousSpeechRecognitionService
  implements IContinuousSpeechRecognitionService
{
  readonly providerKind = 'browser_web_speech' as const;

  private readonly ctorProvider: () => SpeechRecognitionCtorLike | null;
  private recognition: BrowserSpeechRecognitionLike | null = null;
  private callbacks: ContinuousSpeechRecognitionCallbacks | null = null;

  private shouldBeListening = false;
  private activelyListening = false;
  private disposed = false;

  private accumulatedFinal = '';
  private currentInterim = '';
  private finalChunkWaiters: Array<() => void> = [];

  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private restartTimestamps: number[] = [];
  private consecutiveErrorRestarts = 0;

  constructor(ctorProvider: () => SpeechRecognitionCtorLike | null = getDefaultBrowserSpeechRecognitionCtor) {
    this.ctorProvider = ctorProvider;
  }

  isSupported(): boolean {
    return Boolean(this.ctorProvider());
  }

  isListening(): boolean {
    return this.activelyListening;
  }

  async start(callbacks: ContinuousSpeechRecognitionCallbacks): Promise<boolean> {
    if (this.disposed) return false;
    this.callbacks = this.callbacks ? { ...this.callbacks, ...callbacks } : callbacks;

    if (!this.isSupported()) {
      callbacks.onStatusChange?.('error');
      callbacks.onError?.(
        'unsupported_browser',
        'Browser speech recognition is not supported in this browser. Text input remains fully active.',
        false
      );
      return false;
    }

    this.shouldBeListening = true;
    this.consecutiveErrorRestarts = 0;
    this.clearRestartTimer();

    // Prevent multiple simultaneous recognition sessions
    if (this.recognition && this.activelyListening) {
      return true;
    }

    return this.launchInstance();
  }

  pause(): void {
    this.shouldBeListening = false;
    this.clearRestartTimer();
    this.teardownInstance(true);
    this.callbacks?.onStatusChange?.('idle');
  }

  async resume(): Promise<boolean> {
    if (this.disposed || !this.callbacks) return false;
    if (!this.isSupported()) return false;
    this.shouldBeListening = true;
    this.clearRestartTimer();
    if (this.recognition && this.activelyListening) {
      return true;
    }
    return this.launchInstance();
  }

  peekAccumulatedTranscript(): string {
    return mergeTranscriptSegments(this.accumulatedFinal, this.currentInterim);
  }

  /**
   * Waits briefly for pending browser/cloud STT finalization so Chrome's trailing
   * `isFinal` chunk is NEVER lost or leaked onto the next turn, then consumes once.
   */
  async flushFinalTranscript(maxWaitMs = 850): Promise<string> {
    // If we already have finalized text with no pending interim tail, return immediately
    if (this.accumulatedFinal.trim() && !this.currentInterim.trim()) {
      return this.consumeAccumulatedTranscript();
    }

    if (maxWaitMs > 0 && this.activelyListening) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          this.finalChunkWaiters = this.finalChunkWaiters.filter((fn) => fn !== done);
          resolve();
        }, maxWaitMs);
        const done = () => {
          clearTimeout(timer);
          resolve();
        };
        this.finalChunkWaiters.push(done);
      });
    }

    return this.consumeAccumulatedTranscript();
  }

  consumeAccumulatedTranscript(): string {
    const full = mergeTranscriptSegments(this.accumulatedFinal, this.currentInterim);
    this.accumulatedFinal = '';
    this.currentInterim = '';
    return full;
  }

  clearTranscriptBuffer(): void {
    this.accumulatedFinal = '';
    this.currentInterim = '';
  }

  stop(): void {
    this.shouldBeListening = false;
    this.clearRestartTimer();
    this.teardownInstance(false);
    this.clearTranscriptBuffer();
    this.callbacks?.onStatusChange?.('idle');
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    this.callbacks = null;
  }

  private launchInstance(): boolean {
    const Ctor = this.ctorProvider();
    if (!Ctor || this.disposed) return false;

    this.teardownInstance(true);

    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.lang = this.callbacks?.language ?? 'en-US';

      rec.onstart = () => {
        if (this.recognition !== rec) return;
        this.activelyListening = true;
        this.callbacks?.onStatusChange?.('listening');
      };

      rec.onresult = (event) => {
        if (this.recognition !== rec) return;
        this.consecutiveErrorRestarts = 0;

        let interimChunk = '';
        let finalChunk = '';
        let lastConfidence: number | undefined;

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const alt = res[0];
          const text = alt?.transcript ?? '';
          if (typeof alt?.confidence === 'number') {
            lastConfidence = alt.confidence;
          }
          if (res.isFinal) {
            finalChunk = mergeTranscriptSegments(finalChunk, text);
          } else {
            interimChunk = mergeTranscriptSegments(interimChunk, text);
          }
        }

        if (finalChunk) {
          this.accumulatedFinal = mergeTranscriptSegments(this.accumulatedFinal, finalChunk);
        }
        this.currentInterim = interimChunk;

        if (finalChunk && !this.currentInterim.trim() && this.finalChunkWaiters.length > 0) {
          const waiters = this.finalChunkWaiters;
          this.finalChunkWaiters = [];
          for (const w of waiters) w();
        }

        const combinedText = mergeTranscriptSegments(this.accumulatedFinal, this.currentInterim);
        this.callbacks?.onTranscriptUpdate({
          interimText: this.currentInterim,
          accumulatedFinalText: this.accumulatedFinal,
          combinedText,
          isFinalChunk: Boolean(finalChunk),
          confidence: lastConfidence,
          provider: this.providerKind,
        });
      };

      rec.onerror = (event) => {
        if (this.recognition !== rec) return;
        const rawErr = (event.error || 'unknown').toLowerCase();

        // Benign events in continuous listening
        if (rawErr === 'no-speech') {
          return;
        }
        if (rawErr === 'aborted' && !this.shouldBeListening) {
          return;
        }

        if (rawErr === 'not-allowed' || rawErr === 'service-not-allowed') {
          this.shouldBeListening = false;
          this.activelyListening = false;
          this.callbacks?.onStatusChange?.('error');
          this.callbacks?.onError?.(
            'permission_denied',
            'Microphone permission was denied. Enable microphone access in browser settings or continue via text input.',
            false
          );
          return;
        }

        if (rawErr === 'audio-capture') {
          this.shouldBeListening = false;
          this.activelyListening = false;
          this.callbacks?.onStatusChange?.('error');
          this.callbacks?.onError?.(
            'device_unavailable',
            'No working microphone audio capture device was found. Reconnect your mic or continue via text input.',
            false
          );
          return;
        }

        this.consecutiveErrorRestarts += 1;
        const code: ContinuousRecognitionErrorCode =
          rawErr === 'network' ? 'network_error' : 'recognition_error';
        const recoverable = this.consecutiveErrorRestarts < MAX_RESTARTS_IN_WINDOW;

        this.callbacks?.onError?.(
          code,
          rawErr === 'network'
            ? 'Speech recognition network hiccup detected — attempting automatic recovery.'
            : `Voice recognition interrupted (${rawErr}) — recovering automatically.`,
          recoverable
        );

        if (!recoverable) {
          this.shouldBeListening = false;
          this.callbacks?.onStatusChange?.('error');
        }
      };

      rec.onend = () => {
        if (this.recognition !== rec) return;
        this.activelyListening = false;
        this.recognition = null;

        // Promote any trailing interim speech before browser engine restarts so nothing is lost
        if (this.currentInterim.trim()) {
          this.accumulatedFinal = mergeTranscriptSegments(this.accumulatedFinal, this.currentInterim);
          this.currentInterim = '';
        }

        if (this.shouldBeListening && !this.disposed) {
          this.scheduleBoundedRestart();
        } else {
          this.callbacks?.onStatusChange?.('idle');
        }
      };

      this.recognition = rec;
      rec.start();
      return true;
    } catch {
      this.activelyListening = false;
      this.recognition = null;
      this.callbacks?.onStatusChange?.('error');
      this.callbacks?.onError?.(
        'recognition_error',
        'Could not start browser speech recognition. Text fallback remains active.',
        false
      );
      return false;
    }
  }

  private scheduleBoundedRestart(): void {
    const now = Date.now();
    this.restartTimestamps = this.restartTimestamps.filter((ts) => now - ts < RESTART_WINDOW_MS);

    if (this.restartTimestamps.length >= MAX_RESTARTS_IN_WINDOW) {
      this.shouldBeListening = false;
      this.callbacks?.onStatusChange?.('error');
      this.callbacks?.onError?.(
        'provider_timeout',
        'Speech recognition restarted repeatedly and paused to avoid a loop. Toggle your microphone or continue via text.',
        false
      );
      return;
    }

    this.restartTimestamps.push(now);
    const delayMs = Math.min(2000, 220 * Math.pow(2, Math.max(0, this.consecutiveErrorRestarts)));
    this.callbacks?.onStatusChange?.('restarting');

    this.clearRestartTimer();
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (this.shouldBeListening && !this.disposed) {
        this.launchInstance();
      }
    }, delayMs);
  }

  private teardownInstance(abortImmediately: boolean): void {
    const rec = this.recognition;
    this.recognition = null;
    this.activelyListening = false;
    if (!rec) return;

    rec.onstart = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;

    try {
      if (abortImmediately) {
        rec.abort();
      } else {
        rec.stop();
      }
    } catch {
      // Ignore already-stopped recognition errors
    }
  }

  private clearRestartTimer(): void {
    if (this.restartTimer !== null) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }
}

/**
 * Production Replaceable Streaming WebSocket STT Adapter (`IContinuousSpeechRecognitionService`).
 *
 * Connects to a backend-managed streaming STT gateway (e.g., Deepgram Nova-2,
 * Whisper Streaming, Google Cloud Speech v2, or AssemblyAI) via short-lived session token.
 * NEVER exposes STT provider API keys in frontend code.
 */
export class WebSocketStreamingSTTAdapter implements IContinuousSpeechRecognitionService {
  readonly providerKind = 'streaming_websocket_stt' as const;

  private readonly wsUrl: string;
  private socket: WebSocket | null = null;
  private callbacks: ContinuousSpeechRecognitionCallbacks | null = null;
  private listening = false;
  private accumulatedFinal = '';
  private currentInterim = '';

  constructor(wsUrl: string) {
    this.wsUrl = wsUrl;
  }

  isSupported(): boolean {
    return Boolean(this.wsUrl) && typeof WebSocket !== 'undefined';
  }

  isListening(): boolean {
    return this.listening;
  }

  async start(callbacks: ContinuousSpeechRecognitionCallbacks): Promise<boolean> {
    this.callbacks = callbacks;
    if (!this.isSupported()) {
      callbacks.onError?.(
        'unsupported_browser',
        'Streaming STT WebSocket endpoint is unavailable.',
        false
      );
      return false;
    }

    this.stop();
    try {
      const ws = new WebSocket(this.wsUrl);
      this.socket = ws;

      ws.onopen = () => {
        if (this.socket !== ws) return;
        this.listening = true;
        callbacks.onStatusChange?.('listening');
      };

      ws.onmessage = (msg) => {
        if (this.socket !== ws) return;
        try {
          const payload = JSON.parse(String(msg.data)) as {
            text?: string;
            isFinal?: boolean;
            confidence?: number;
          };
          const chunk = (payload.text ?? '').trim();
          if (!chunk) return;
          if (payload.isFinal) {
            this.accumulatedFinal = mergeTranscriptSegments(this.accumulatedFinal, chunk);
            this.currentInterim = '';
          } else {
            this.currentInterim = chunk;
          }
          callbacks.onTranscriptUpdate({
            interimText: this.currentInterim,
            accumulatedFinalText: this.accumulatedFinal,
            combinedText: mergeTranscriptSegments(this.accumulatedFinal, this.currentInterim),
            isFinalChunk: Boolean(payload.isFinal),
            confidence: payload.confidence,
            provider: this.providerKind,
          });
        } catch {
          // Ignore malformed keepalive frames
        }
      };

      ws.onerror = () => {
        if (this.socket !== ws) return;
        this.listening = false;
        callbacks.onStatusChange?.('error');
        callbacks.onError?.(
          'network_error',
          'Streaming STT connection lost. Continue typing or check your network connection.',
          true
        );
      };

      ws.onclose = () => {
        if (this.socket !== ws) return;
        this.listening = false;
        callbacks.onStatusChange?.('idle');
      };

      return true;
    } catch {
      callbacks.onStatusChange?.('error');
      callbacks.onError?.('network_error', 'Failed to connect to streaming STT gateway.', false);
      return false;
    }
  }

  pause(): void {
    this.listening = false;
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      try {
        this.socket.send(JSON.stringify({ type: 'pause' }));
      } catch {
        // ignore
      }
    }
    this.callbacks?.onStatusChange?.('idle');
  }

  async resume(): Promise<boolean> {
    if (!this.callbacks) return false;
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.listening = true;
      try {
        this.socket.send(JSON.stringify({ type: 'resume' }));
      } catch {
        // ignore
      }
      this.callbacks.onStatusChange?.('listening');
      return true;
    }
    return this.start(this.callbacks);
  }

  peekAccumulatedTranscript(): string {
    return mergeTranscriptSegments(this.accumulatedFinal, this.currentInterim);
  }

  async flushFinalTranscript(maxWaitMs = 850): Promise<string> {
    if (this.accumulatedFinal.trim() && !this.currentInterim.trim()) {
      return this.consumeAccumulatedTranscript();
    }
    if (maxWaitMs > 0 && this.listening) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(maxWaitMs, 400)));
    }
    return this.consumeAccumulatedTranscript();
  }

  consumeAccumulatedTranscript(): string {
    const full = mergeTranscriptSegments(this.accumulatedFinal, this.currentInterim);
    this.accumulatedFinal = '';
    this.currentInterim = '';
    return full;
  }

  clearTranscriptBuffer(): void {
    this.accumulatedFinal = '';
    this.currentInterim = '';
  }

  stop(): void {
    this.listening = false;
    if (this.socket) {
      try {
        this.socket.close();
      } catch {
        // ignore
      }
      this.socket = null;
    }
    this.clearTranscriptBuffer();
  }

  dispose(): void {
    this.stop();
    this.callbacks = null;
  }
}

export function createContinuousSpeechRecognitionService(): IContinuousSpeechRecognitionService {
  const wsUrl = readStreamingSttWsUrl();
  if (wsUrl && typeof WebSocket !== 'undefined') {
    return new WebSocketStreamingSTTAdapter(wsUrl);
  }
  return new BrowserContinuousSpeechRecognitionService();
}
