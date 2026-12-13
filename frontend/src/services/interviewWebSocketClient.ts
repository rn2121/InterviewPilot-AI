import { getApiBaseUrl, tokenStorage } from '@/services/apiClient';

export interface BackendTurnDirective {
  spokenText: string;
  intent: string;
  emotion: string;
  expression: string;
  interviewStage: string;
  followUpReason?: string;
  expectedResponseType?: string;
  evaluationMetadata?: Record<string, unknown>;
  engineMode?: string;
}

export interface BackendInterviewTurnResponse {
  interviewId: string;
  turnId: string;
  turnNumber: number;
  duplicateIgnored: boolean;
  directive: BackendTurnDirective;
}

interface PendingTurnRequest {
  resolve: (turn: BackendInterviewTurnResponse) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  onChunk?: (chunkText: string, chunkIndex: number) => void;
}

function resolveInterviewWsUrl(token: string): string {
  const apiBase = getApiBaseUrl();
  if (apiBase && /^https?:\/\//i.test(apiBase)) {
    const wsBase = apiBase.replace(/^http/i, 'ws').replace(/\/+$/, '');
    return `${wsBase}/ws/interviews?token=${encodeURIComponent(token)}`;
  }
  if (typeof window !== 'undefined' && window.location) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws/interviews?token=${encodeURIComponent(token)}`;
  }
  return `ws://localhost:8080/ws/interviews?token=${encodeURIComponent(token)}`;
}

/**
 * Real-time WebSocket client for Spring Boot `/ws/interviews`.
 * Authenticates via short-lived JWT access token, streams `turn.chunk` updates,
 * resolves `turn.completed`, and degrades cleanly to REST fallback if unavailable.
 */
export class InterviewWebSocketClient {
  private ws: WebSocket | null = null;
  private isReady = false;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pendingTurn: PendingTurnRequest | null = null;
  private disposed = false;

  get connected(): boolean {
    return this.isReady && this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  connect(): Promise<boolean> {
    if (this.disposed || typeof WebSocket === 'undefined') {
      return Promise.resolve(false);
    }
    const stored = tokenStorage.get();
    const accessToken = stored?.accessToken;
    if (!accessToken) {
      return Promise.resolve(false);
    }
    if (this.connected) {
      return Promise.resolve(true);
    }

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (!settled) {
          settled = true;
          resolve(ok);
        }
      };

      try {
        const ws = new WebSocket(resolveInterviewWsUrl(accessToken));
        this.ws = ws;

        const connectTimeout = setTimeout(() => {
          if (!settled) {
            finish(false);
          }
        }, 4000);

        ws.onopen = () => {
          this.isReady = true;
          clearTimeout(connectTimeout);
          this.startKeepalive();
          finish(true);
        };

        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(String(evt.data)) as {
              event?: string;
              text?: string;
              chunkIndex?: number;
              turn?: BackendInterviewTurnResponse;
            };
            if (msg.event === 'turn.chunk' && this.pendingTurn && typeof msg.text === 'string') {
              this.pendingTurn.onChunk?.(msg.text, msg.chunkIndex ?? 0);
            } else if (msg.event === 'turn.completed' && this.pendingTurn && msg.turn) {
              const req = this.pendingTurn;
              this.pendingTurn = null;
              clearTimeout(req.timer);
              req.resolve(msg.turn);
            }
          } catch {
            // Ignore malformed keepalive frames
          }
        };

        ws.onerror = () => {
          clearTimeout(connectTimeout);
          this.isReady = false;
          this.rejectPending(new Error('Interview WebSocket error'));
          finish(false);
        };

        ws.onclose = () => {
          clearTimeout(connectTimeout);
          this.isReady = false;
          this.stopKeepalive();
          this.rejectPending(new Error('Interview WebSocket closed'));
          finish(false);
        };
      } catch {
        finish(false);
      }
    });
  }

  submitTurn(params: {
    interviewId: string;
    candidateMessage: string;
    idempotencyKey?: string;
    codeSnippet?: string;
    onChunk?: (chunkText: string, chunkIndex: number) => void;
    timeoutMs?: number;
  }): Promise<BackendInterviewTurnResponse> {
    if (!this.connected || !this.ws) {
      return Promise.reject(new Error('WebSocket is not connected'));
    }
    if (this.pendingTurn) {
      return Promise.reject(new Error('A WebSocket turn is already in flight'));
    }

    return new Promise<BackendInterviewTurnResponse>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pendingTurn) {
          this.pendingTurn = null;
          reject(new Error('Interview WebSocket turn timed out'));
        }
      }, params.timeoutMs ?? 15000);

      this.pendingTurn = {
        resolve,
        reject,
        timer,
        onChunk: params.onChunk,
      };

      try {
        this.ws!.send(
          JSON.stringify({
            type: 'submit_turn',
            interviewId: params.interviewId,
            candidateMessage: params.candidateMessage,
            idempotencyKey: params.idempotencyKey,
            codeSnippet: params.codeSnippet,
          })
        );
      } catch (err) {
        clearTimeout(timer);
        this.pendingTurn = null;
        reject(err instanceof Error ? err : new Error('Failed to send WebSocket turn'));
      }
    });
  }

  disconnect(): void {
    this.disposed = true;
    this.isReady = false;
    this.stopKeepalive();
    this.rejectPending(new Error('WebSocket disconnected'));
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
  }

  private startKeepalive(): void {
    this.stopKeepalive();
    this.pingTimer = setInterval(() => {
      if (this.connected && this.ws) {
        try {
          this.ws.send(JSON.stringify({ type: 'ping' }));
        } catch {
          // Ignore keepalive failure
        }
      }
    }, 25000);
  }

  private stopKeepalive(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private rejectPending(err: Error): void {
    if (this.pendingTurn) {
      const req = this.pendingTurn;
      this.pendingTurn = null;
      clearTimeout(req.timer);
      req.reject(err);
    }
  }
}
