/**
 * Centralized Typed API Client for InterviewPilot AI Spring Boot Backend.
 *
 * Capabilities:
 * - Single source of truth for all backend REST & WebSocket communication.
 * - Automatic Bearer JWT attachment + single-flight refresh-token rotation on 401.
 * - X-Correlation-Id propagation for distributed tracing.
 * - Typed ApiClientError matching backend ApiResponse error envelope.
 * - AbortSignal cancellation, idempotent GET retry, and session expiration hook.
 */

export interface BackendApiEnvelope<T> {
  success: boolean;
  data: T | null;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  } | null;
  correlationId?: string;
  timestamp?: string;
}

export interface BackendPageResponse<T> {
  items: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly correlationId?: string;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    details?: unknown;
    correlationId?: string;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.status = params.status;
    this.code = params.code;
    this.details = params.details;
    this.correlationId = params.correlationId;
  }
}

export interface StoredAuthTokens {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: number; // epoch ms
  rememberMe: boolean;
}

const PERSISTENT_TOKENS_KEY = 'interviewpilot_v2_jwt_tokens';
const SESSION_TOKENS_KEY = 'interviewpilot_v2_session_jwt_tokens';

function getEnv(): Record<string, string | undefined> {
  return (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
}

export function getApiBaseUrl(): string {
  const env = getEnv();
  const explicit = (env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');
  return explicit; // Empty string uses same-origin `/api/v1/...` (proxied by Vite to :8080)
}

export function isBackendApiEnabled(): boolean {
  const env = getEnv();
  if (env.VITE_BACKEND_MODE === 'offline' || env.VITE_USE_BACKEND_API === 'false') {
    return false;
  }
  if (env.VITE_API_BASE_URL && env.VITE_API_BASE_URL.trim().length > 0) {
    return true;
  }
  // In browser runtime (Vite dev server or deployed SPA behind reverse proxy), use backend API
  return typeof window !== 'undefined' && typeof fetch === 'function';
}

export function getWebSocketBaseUrl(): string {
  const apiBase = getApiBaseUrl();
  if (apiBase.startsWith('https://')) return apiBase.replace('https://', 'wss://');
  if (apiBase.startsWith('http://')) return apiBase.replace('http://', 'ws://');
  if (typeof window !== 'undefined') {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}`;
  }
  return 'ws://127.0.0.1:8080';
}

export const tokenStorage = {
  get(): StoredAuthTokens | null {
    if (typeof window === 'undefined') return null;
    try {
      const fromSession = window.sessionStorage.getItem(SESSION_TOKENS_KEY);
      if (fromSession) {
        const parsed = JSON.parse(fromSession) as StoredAuthTokens;
        if (parsed?.accessToken && parsed?.refreshToken) return parsed;
      }
      const fromLocal = window.localStorage.getItem(PERSISTENT_TOKENS_KEY);
      if (fromLocal) {
        const parsed = JSON.parse(fromLocal) as StoredAuthTokens;
        if (parsed?.accessToken && parsed?.refreshToken) return parsed;
      }
    } catch {
      return null;
    }
    return null;
  },

  set(tokens: StoredAuthTokens): void {
    if (typeof window === 'undefined') return;
    try {
      if (tokens.rememberMe) {
        window.localStorage.setItem(PERSISTENT_TOKENS_KEY, JSON.stringify(tokens));
        window.sessionStorage.removeItem(SESSION_TOKENS_KEY);
      } else {
        window.sessionStorage.setItem(SESSION_TOKENS_KEY, JSON.stringify(tokens));
        window.localStorage.removeItem(PERSISTENT_TOKENS_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  },

  clear(): void {
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.removeItem(SESSION_TOKENS_KEY);
      window.localStorage.removeItem(PERSISTENT_TOKENS_KEY);
    } catch {
      // Ignore
    }
  },
};

let onSessionExpiredHandler: (() => void) | null = null;
let inFlightRefreshPromise: Promise<StoredAuthTokens | null> | null = null;

export function registerSessionExpiredHandler(handler: () => void): void {
  onSessionExpiredHandler = handler;
}

function generateCorrelationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `cid_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

async function performSingleFlightRefresh(): Promise<StoredAuthTokens | null> {
  if (inFlightRefreshPromise) {
    return inFlightRefreshPromise;
  }

  const current = tokenStorage.get();
  if (!current?.refreshToken) {
    return null;
  }

  inFlightRefreshPromise = (async () => {
    try {
      const resp = await fetch(`${getApiBaseUrl()}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Correlation-Id': generateCorrelationId(),
        },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });

      if (!resp.ok) {
        tokenStorage.clear();
        onSessionExpiredHandler?.();
        return null;
      }

      const envelope = (await resp.json()) as BackendApiEnvelope<{
        accessToken: string;
        refreshToken: string;
        expiresInSeconds: number;
      }>;

      if (!envelope.success || !envelope.data?.accessToken || !envelope.data?.refreshToken) {
        tokenStorage.clear();
        onSessionExpiredHandler?.();
        return null;
      }

      const rotated: StoredAuthTokens = {
        accessToken: envelope.data.accessToken,
        refreshToken: envelope.data.refreshToken,
        accessTokenExpiresAt: Date.now() + (envelope.data.expiresInSeconds ?? 900) * 1000,
        rememberMe: current.rememberMe,
      };
      tokenStorage.set(rotated);
      return rotated;
    } catch {
      return null;
    } finally {
      inFlightRefreshPromise = null;
    }
  })();

  return inFlightRefreshPromise;
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  skipAuth?: boolean;
  idempotencyKey?: string;
  retries?: number;
  timeoutMs?: number;
}

async function rawRequest<T>(path: string, options: ApiRequestOptions = {}, hasRetriedAuth = false): Promise<T> {
  const method = options.method ?? 'GET';
  const url = path.startsWith('http://') || path.startsWith('https://')
    ? path
    : `${getApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;

  const headers: Record<string, string> = {
    'X-Correlation-Id': generateCorrelationId(),
    ...(options.headers ?? {}),
  };

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (options.body !== undefined && !isFormData && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  if (!options.skipAuth) {
    let tokens = tokenStorage.get();
    // Proactively refresh access token if expiring within 20 seconds
    if (tokens && Date.now() >= tokens.accessTokenExpiresAt - 20_000) {
      tokens = await performSingleFlightRefresh();
    }
    if (tokens?.accessToken) {
      headers['Authorization'] = `Bearer ${tokens.accessToken}`;
    }
  }

  const timeoutMs = options.timeoutMs ?? 25_000;
  const timeoutController = new AbortController();
  const timerId = window.setTimeout(() => timeoutController.abort(), timeoutMs);
  const onCallerAbort = () => timeoutController.abort();
  options.signal?.addEventListener('abort', onCallerAbort, { once: true });

  let resp: Response;
  try {
    resp = await fetch(url, {
      method,
      headers,
      signal: timeoutController.signal,
      body:
        options.body === undefined
          ? undefined
          : isFormData
            ? (options.body as FormData)
            : JSON.stringify(options.body),
    });
  } catch (networkErr) {
    window.clearTimeout(timerId);
    options.signal?.removeEventListener('abort', onCallerAbort);
    const retries = options.retries ?? (method === 'GET' ? 1 : 0);
    if (retries > 0 && !options.signal?.aborted) {
      await new Promise((r) => setTimeout(r, 250));
      return rawRequest<T>(path, { ...options, retries: retries - 1 }, hasRetriedAuth);
    }
    const isTimeout = timeoutController.signal.aborted && !options.signal?.aborted;
    throw new ApiClientError({
      status: 0,
      code: isTimeout ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
      message: isTimeout
        ? 'The server took too long to respond. Please check your connection and try again.'
        : networkErr instanceof Error
          ? networkErr.message
          : 'Unable to reach InterviewPilot AI backend server.',
    });
  } finally {
    window.clearTimeout(timerId);
    options.signal?.removeEventListener('abort', onCallerAbort);
  }

  // Handle expired access token with single-flight refresh rotation
  if (resp.status === 401 && !options.skipAuth && !hasRetriedAuth && tokenStorage.get()?.refreshToken) {
    const rotated = await performSingleFlightRefresh();
    if (rotated) {
      return rawRequest<T>(path, options, true);
    }
  }

  const contentType = resp.headers.get('content-type') ?? '';
  let parsed: unknown = null;
  if (contentType.includes('application/json')) {
    try {
      parsed = await resp.json();
    } catch {
      parsed = null;
    }
  }

  if (!resp.ok) {
    const env = parsed as BackendApiEnvelope<unknown> | null;
    throw new ApiClientError({
      status: resp.status,
      code: env?.error?.code ?? `HTTP_${resp.status}`,
      message: env?.error?.message ?? resp.statusText ?? 'Request failed',
      details: env?.error?.details,
      correlationId: env?.correlationId ?? resp.headers.get('X-Correlation-Id') ?? undefined,
    });
  }

  if (resp.status !== 204 && !contentType.includes('application/json')) {
    throw new ApiClientError({
      status: resp.status,
      code: 'INVALID_RESPONSE_FORMAT',
      message: 'Backend returned a non-JSON response. Please ensure the API server is running and up to date.',
      correlationId: resp.headers.get('X-Correlation-Id') ?? undefined,
    });
  }

  if (parsed && typeof parsed === 'object' && 'success' in (parsed as Record<string, unknown>)) {
    const env = parsed as BackendApiEnvelope<T>;
    if (!env.success) {
      throw new ApiClientError({
        status: resp.status,
        code: env.error?.code ?? 'API_ERROR',
        message: env.error?.message ?? 'Backend returned unsuccessful response',
        details: env.error?.details,
        correlationId: env.correlationId,
      });
    }
    return env.data as T;
  }

  return parsed as T;
}

export const apiClient = {
  get: <T>(path: string, opts?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    rawRequest<T>(path, { ...opts, method: 'GET' }),
  post: <T>(path: string, body?: unknown, opts?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    rawRequest<T>(path, { ...opts, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, opts?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    rawRequest<T>(path, { ...opts, method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown, opts?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    rawRequest<T>(path, { ...opts, method: 'PATCH', body }),
  delete: <T>(path: string, opts?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    rawRequest<T>(path, { ...opts, method: 'DELETE' }),
  postFormData: <T>(path: string, formData: FormData, opts?: Omit<ApiRequestOptions, 'method' | 'body'>) =>
    rawRequest<T>(path, { ...opts, method: 'POST', body: formData }),
  postBinary: async (path: string, body: unknown): Promise<{ blob: Blob; provider: string; model: string }> => {
    const url = path.startsWith('http://') || path.startsWith('https://')
      ? path
      : `${getApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Correlation-Id': generateCorrelationId(),
    };
    const tokens = tokenStorage.get();
    if (tokens?.accessToken) {
      headers['Authorization'] = `Bearer ${tokens.accessToken}`;
    }
    const resp = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    if (!resp.ok) {
      const errJson = (await resp.json().catch(() => null)) as BackendApiEnvelope<unknown> | null;
      throw new ApiClientError({
        status: resp.status,
        code: errJson?.error?.code ?? `HTTP_${resp.status}`,
        message: errJson?.error?.message ?? resp.statusText ?? 'Binary request failed',
      });
    }
    return {
      blob: await resp.blob(),
      provider: resp.headers.get('X-Voice-Provider') ?? 'backend_voice',
      model: resp.headers.get('X-Voice-Model') ?? '',
    };
  },
  getAccessToken: () => tokenStorage.get()?.accessToken ?? null,
};
