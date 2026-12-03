import crypto from 'node:crypto';
import http, { type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import {
  createAvatarSessionRequestSchema,
  InterviewOwnershipRegistry,
  sanitizeErrorMessage,
  tavusWebhookEventSchema,
  verifyAuthHeader,
  verifyTavusWebhookSignature,
  type TavusWebhookEventPayload,
} from './authAndSecurity.ts';
import { TavusProviderClient, type TavusProviderConfig } from './tavusProviderClient.ts';

export interface ActiveAvatarSessionRecord {
  sessionId: string;
  interviewId: string;
  ownerUserId: string;
  provider: 'tavus_cvi_webrtc';
  providerConversationId: string;
  conversationUrl: string;
  avatarGender: 'female' | 'male';
  personaName: string;
  avatarId: string;
  personaId: string;
  status: 'active' | 'speaking' | 'listening' | 'ended';
  createdAt: string;
  expiresAt: string;
  events: Array<{
    receivedAt: string;
    eventType: string;
    conversationId: string;
  }>;
}

export interface AvatarBackendServerOptions {
  port?: number;
  host?: string;
  authSecret?: string;
  allowDevSessionToken?: boolean;
  webhookSecret?: string;
  allowedOrigins?: string[];
  tavusConfig?: TavusProviderConfig;
  tavusClient?: TavusProviderClient;
}

const MAX_BODY_BYTES = 64 * 1024; // 64 KB cap against oversized payloads

const TAVUS_EXPRESSION_SUPPORT_SUMMARY = {
  GREETING: 'native_api_event',
  SPEAKING: 'native_api_event',
  LISTENING: 'native_api_event',
  THINKING: 'context_cue_only',
  CURIOUS: 'mapped_closest_emotion',
  SURPRISED: 'native_api_event',
  HAPPY: 'native_api_event',
  SERIOUS: 'native_api_event',
  DISAPPOINTED_OR_CONCERNED: 'mapped_closest_emotion',
  ENCOURAGING: 'mapped_closest_emotion',
  FAREWELL: 'mapped_closest_emotion',
} as const;

function readRawBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });

    req.on('error', (err) => {
      reject(err);
    });
  });
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: Record<string, unknown>,
  corsOrigin: string | null
): void {
  const payload = JSON.stringify(body);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  if (corsOrigin) {
    headers['Access-Control-Allow-Origin'] = corsOrigin;
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-Tavus-Signature';
    headers['Access-Control-Allow-Methods'] = 'GET, POST, DELETE, OPTIONS';
    headers['Vary'] = 'Origin';
  }
  res.writeHead(statusCode, headers);
  res.end(payload);
}

/**
 * Production-grade InterviewPilot AI Backend Avatar Session & Event Broker.
 *
 * Implements:
 * - POST   /api/interviews/:interviewId/avatar/session
 * - GET    /api/interviews/:interviewId/avatar/session/:sessionId
 * - POST   /api/interviews/:interviewId/avatar/events
 * - DELETE /api/interviews/:interviewId/avatar/session/:sessionId
 * - GET    /api/health
 */
export function createAvatarBackendServer(options: AvatarBackendServerOptions = {}): {
  server: Server;
  handleRequest: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  closeAllSessions: () => Promise<void>;
  getActiveSessionCount: () => number;
} {
  const authSecret = (options.authSecret ?? process.env.AVATAR_SERVER_AUTH_SECRET ?? '').trim();
  const allowDevSessionToken =
    options.allowDevSessionToken ?? (!authSecret && process.env.NODE_ENV !== 'production');
  const webhookSecret = (options.webhookSecret ?? process.env.TAVUS_WEBHOOK_SECRET ?? '').trim();
  const allowedOrigins = options.allowedOrigins ??
    (process.env.AVATAR_ALLOWED_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const tavusClient = options.tavusClient ?? new TavusProviderClient(options.tavusConfig);
  const ownershipRegistry = new InterviewOwnershipRegistry();

  // Active sessions indexed by sessionId AND one-active-session-per-interview index
  const sessionsById = new Map<string, ActiveAvatarSessionRecord>();
  const activeSessionByInterview = new Map<string, string>();

  function resolveCorsOrigin(req: IncomingMessage): string | null {
    const origin = req.headers.origin;
    if (!origin) return null;
    if (allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
      return origin;
    }
    return null;
  }

  const handleRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const corsOrigin = resolveCorsOrigin(req);
    const method = (req.method ?? 'GET').toUpperCase();
    const urlObj = new URL(req.url ?? '/', 'http://localhost');
    const pathname = urlObj.pathname.replace(/\/+$/, '') || '/';

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        ...(corsOrigin
          ? {
              'Access-Control-Allow-Origin': corsOrigin,
              'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Tavus-Signature',
              'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
            }
          : {}),
      });
      res.end();
      return;
    }

    // 1. Health check (never leaks secrets)
    if (method === 'GET' && pathname === '/api/health') {
      const femaleCfg = tavusClient.getConfigurationStatus('female');
      const maleCfg = tavusClient.getConfigurationStatus('male');
      const missingEnvVars = Array.from(
        new Set([...femaleCfg.missingEnvVars, ...maleCfg.missingEnvVars])
      );
      sendJson(
        res,
        200,
        {
          status: 'ok',
          provider: 'tavus_cvi_webrtc',
          tavusConfigured: femaleCfg.configured || maleCfg.configured,
          femalePersonaConfigured: femaleCfg.configured,
          malePersonaConfigured: maleCfg.configured,
          missingEnvVars,
          activeSessions: activeSessionByInterview.size,
        },
        corsOrigin
      );
      return;
    }

    // 2. POST /api/interviews/:interviewId/avatar/session
    const createMatch = /^\/api\/interviews\/([^/]+)\/avatar\/session$/.exec(pathname);
    if (method === 'POST' && createMatch) {
      const interviewId = decodeURIComponent(createMatch[1]);
      const auth = verifyAuthHeader(req.headers.authorization, {
        authSecret,
        allowDevSessionToken,
      });
      if (!auth.ok || !auth.user) {
        sendJson(
          res,
          auth.statusCode ?? 401,
          { code: auth.code ?? 'AUTH_REQUIRED', message: auth.message ?? 'Unauthorized' },
          corsOrigin
        );
        return;
      }

      const ownership = ownershipRegistry.claimOrVerify(interviewId, auth.user.userId);
      if (!ownership.ok) {
        sendJson(
          res,
          403,
          {
            code: 'INTERVIEW_OWNERSHIP_MISMATCH',
            message: 'Authenticated user does not own this interview session.',
          },
          corsOrigin
        );
        return;
      }

      let rawBody: string;
      try {
        rawBody = await readRawBody(req);
      } catch (err) {
        const isTooLarge = err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE';
        sendJson(
          res,
          isTooLarge ? 413 : 400,
          { code: isTooLarge ? 'PAYLOAD_TOO_LARGE' : 'BAD_BODY', message: 'Invalid request body.' },
          corsOrigin
        );
        return;
      }

      let jsonBody: unknown;
      try {
        jsonBody = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        sendJson(res, 400, { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' }, corsOrigin);
        return;
      }

      const parsed = createAvatarSessionRequestSchema.safeParse(jsonBody);
      if (!parsed.success) {
        sendJson(
          res,
          400,
          {
            code: 'VALIDATION_ERROR',
            message: 'Invalid avatar session request payload.',
            issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
          },
          corsOrigin
        );
        return;
      }

      // Duplicate-session prevention: reuse existing live session for this interview & gender
      const existingSessionId = activeSessionByInterview.get(interviewId);
      if (existingSessionId) {
        const existing = sessionsById.get(existingSessionId);
        if (existing && existing.status !== 'ended' && existing.avatarGender === parsed.data.avatarGender) {
          sendJson(
            res,
            200,
            {
              provider: existing.provider,
              interviewId: existing.interviewId,
              sessionId: existing.sessionId,
              providerConversationId: existing.providerConversationId,
              conversationUrl: existing.conversationUrl,
              avatarId: existing.avatarId,
              personaId: existing.personaId,
              expiresAt: existing.expiresAt,
              supportedExpressions: TAVUS_EXPRESSION_SUPPORT_SUMMARY,
              reused: true,
            },
            corsOrigin
          );
          return;
        }
        // Persona gender changed -> terminate old Tavus conversation cleanly before starting new one
        if (existing && existing.status !== 'ended') {
          existing.status = 'ended';
          await tavusClient.endConversation(existing.providerConversationId);
          activeSessionByInterview.delete(interviewId);
        }
      }

      // Honest unconfigured provider check -> 503 (never fabricate a fake stream URL!)
      const cfgStatus = tavusClient.getConfigurationStatus(parsed.data.avatarGender);
      if (!cfgStatus.configured) {
        sendJson(
          res,
          503,
          {
            code: 'AVATAR_PROVIDER_NOT_CONFIGURED',
            message: `Real-time digital human provider (Tavus CVI) is not configured on the backend. Missing: ${cfgStatus.missingEnvVars.join(', ')}. Falling back to honest Voice + Portrait Demo Mode.`,
            missingEnvVars: cfgStatus.missingEnvVars,
          },
          corsOrigin
        );
        return;
      }

      try {
        const created = await tavusClient.createConversation({
          interviewId,
          avatarGender: parsed.data.avatarGender,
          personaName: parsed.data.personaName,
          language: parsed.data.language,
          conversationalContext: parsed.data.conversationalContext,
        });

        const sessionId = `av_sess_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
        const now = new Date();
        const expiresAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();

        const record: ActiveAvatarSessionRecord = {
          sessionId,
          interviewId,
          ownerUserId: auth.user.userId,
          provider: 'tavus_cvi_webrtc',
          providerConversationId: created.conversationId,
          conversationUrl: created.conversationUrl,
          avatarGender: parsed.data.avatarGender,
          personaName: parsed.data.personaName,
          avatarId: created.replicaId,
          personaId: created.personaId,
          status: 'active',
          createdAt: now.toISOString(),
          expiresAt,
          events: [],
        };

        sessionsById.set(sessionId, record);
        activeSessionByInterview.set(interviewId, sessionId);

        sendJson(
          res,
          201,
          {
            provider: record.provider,
            interviewId: record.interviewId,
            sessionId: record.sessionId,
            providerConversationId: record.providerConversationId,
            conversationUrl: record.conversationUrl,
            avatarId: record.avatarId,
            personaId: record.personaId,
            expiresAt: record.expiresAt,
            supportedExpressions: TAVUS_EXPRESSION_SUPPORT_SUMMARY,
            reused: false,
          },
          corsOrigin
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to start Tavus avatar session.';
        sendJson(
          res,
          502,
          {
            code: 'AVATAR_PROVIDER_ERROR',
            message: sanitizeErrorMessage(msg, [
              process.env.TAVUS_API_KEY,
              options.tavusConfig?.apiKey,
            ]),
          },
          corsOrigin
        );
      }
      return;
    }

    // 3. GET / DELETE /api/interviews/:interviewId/avatar/session/:sessionId
    const sessionItemMatch = /^\/api\/interviews\/([^/]+)\/avatar\/session\/([^/]+)$/.exec(pathname);
    if (sessionItemMatch && (method === 'GET' || method === 'DELETE')) {
      const interviewId = decodeURIComponent(sessionItemMatch[1]);
      const sessionId = decodeURIComponent(sessionItemMatch[2]);

      const auth = verifyAuthHeader(req.headers.authorization, {
        authSecret,
        allowDevSessionToken,
      });
      if (!auth.ok || !auth.user) {
        sendJson(
          res,
          auth.statusCode ?? 401,
          { code: auth.code ?? 'AUTH_REQUIRED', message: auth.message ?? 'Unauthorized' },
          corsOrigin
        );
        return;
      }

      const record = sessionsById.get(sessionId);
      if (!record || record.interviewId !== interviewId) {
        sendJson(res, 404, { code: 'SESSION_NOT_FOUND', message: 'Avatar session not found.' }, corsOrigin);
        return;
      }

      if (record.ownerUserId !== auth.user.userId || !ownershipRegistry.verifyExisting(interviewId, auth.user.userId)) {
        sendJson(
          res,
          403,
          {
            code: 'INTERVIEW_OWNERSHIP_MISMATCH',
            message: 'Authenticated user does not own this avatar session.',
          },
          corsOrigin
        );
        return;
      }

      if (method === 'GET') {
        sendJson(
          res,
          200,
          {
            sessionId: record.sessionId,
            interviewId: record.interviewId,
            provider: record.provider,
            providerConversationId: record.providerConversationId,
            avatarGender: record.avatarGender,
            personaName: record.personaName,
            status: record.status,
            createdAt: record.createdAt,
            expiresAt: record.expiresAt,
            recentEvents: record.events.slice(-20),
          },
          corsOrigin
        );
        return;
      }

      // DELETE: terminate Tavus conversation & clean up registry
      let providerTerminated = false;
      if (record.status !== 'ended') {
        providerTerminated = await tavusClient.endConversation(record.providerConversationId);
        record.status = 'ended';
      }
      if (activeSessionByInterview.get(interviewId) === sessionId) {
        activeSessionByInterview.delete(interviewId);
      }

      sendJson(
        res,
        200,
        {
          deleted: true,
          sessionId: record.sessionId,
          interviewId: record.interviewId,
          providerTerminated,
        },
        corsOrigin
      );
      return;
    }

    // 4. POST /api/interviews/:interviewId/avatar/events (Signed Tavus Webhook Receiver)
    const eventsMatch = /^\/api\/interviews\/([^/]+)\/avatar\/events$/.exec(pathname);
    if (method === 'POST' && eventsMatch) {
      const interviewId = decodeURIComponent(eventsMatch[1]);
      let rawBody: string;
      try {
        rawBody = await readRawBody(req);
      } catch (err) {
        const isTooLarge = err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE';
        sendJson(
          res,
          isTooLarge ? 413 : 400,
          { code: isTooLarge ? 'PAYLOAD_TOO_LARGE' : 'BAD_BODY', message: 'Invalid webhook payload.' },
          corsOrigin
        );
        return;
      }

      const sigHeader =
        (req.headers['x-tavus-signature'] as string | undefined) ??
        (req.headers['x-webhook-signature'] as string | undefined);
      const sigCheck = verifyTavusWebhookSignature(rawBody, sigHeader, webhookSecret);
      if (!sigCheck.ok) {
        sendJson(
          res,
          sigCheck.statusCode ?? 401,
          { code: sigCheck.code ?? 'INVALID_WEBHOOK_SIGNATURE', message: sigCheck.message ?? 'Invalid webhook signature.' },
          corsOrigin
        );
        return;
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawBody);
      } catch {
        sendJson(res, 400, { code: 'INVALID_JSON', message: 'Webhook body must be valid JSON.' }, corsOrigin);
        return;
      }

      const parsedEvent = tavusWebhookEventSchema.safeParse(parsedJson);
      if (!parsedEvent.success) {
        sendJson(
          res,
          400,
          {
            code: 'INVALID_WEBHOOK_EVENT',
            message: 'Webhook event failed schema validation.',
            issues: parsedEvent.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
          },
          corsOrigin
        );
        return;
      }

      const event: TavusWebhookEventPayload = parsedEvent.data;
      const activeId = activeSessionByInterview.get(interviewId);
      const record = activeId ? sessionsById.get(activeId) : undefined;
      if (record && record.providerConversationId === event.conversation_id) {
        record.events.push({
          receivedAt: new Date().toISOString(),
          eventType: event.event_type,
          conversationId: event.conversation_id,
        });
        if (
          event.event_type === 'conversation.started_speaking' ||
          event.event_type === 'conversation.replica.started_speaking'
        ) {
          record.status = 'speaking';
        } else if (
          event.event_type === 'conversation.stopped_speaking' ||
          event.event_type === 'conversation.replica.stopped_speaking'
        ) {
          record.status = 'listening';
        } else if (event.event_type === 'system.shutdown') {
          record.status = 'ended';
          activeSessionByInterview.delete(interviewId);
        }
      }

      sendJson(
        res,
        202,
        {
          accepted: true,
          interviewId,
          eventType: event.event_type,
          correlatedSessionId: record?.sessionId ?? null,
        },
        corsOrigin
      );
      return;
    }

    sendJson(res, 404, { code: 'NOT_FOUND', message: `Route ${method} ${pathname} not found.` }, corsOrigin);
  };

  const server = http.createServer((req, res) => {
    void handleRequest(req, res);
  });

  async function closeAllSessions(): Promise<void> {
    const activeEntries = Array.from(activeSessionByInterview.entries());
    for (const [interviewId, sessionId] of activeEntries) {
      const record = sessionsById.get(sessionId);
      if (record && record.status !== 'ended') {
        record.status = 'ended';
        await tavusClient.endConversation(record.providerConversationId);
      }
      activeSessionByInterview.delete(interviewId);
    }
  }

  return {
    server,
    handleRequest,
    closeAllSessions,
    getActiveSessionCount: () => activeSessionByInterview.size,
  };
}

// Standalone CLI entry point (`npm run server:avatar`)
const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const port = Number(process.env.AVATAR_SERVER_PORT ?? 8787);
  const host = process.env.AVATAR_SERVER_HOST ?? '127.0.0.1';
  const { server, closeAllSessions } = createAvatarBackendServer({ port, host });

  server.listen(port, host, () => {
    const tavus = new TavusProviderClient();
    const female = tavus.getConfigurationStatus('female');
    const male = tavus.getConfigurationStatus('male');
    console.log(
      `[InterviewPilot Avatar Server] Listening on http://${host}:${port} | Tavus female=${female.configured} male=${male.configured}`
    );
    if (!female.configured || !male.configured) {
      const missing = Array.from(new Set([...female.missingEnvVars, ...male.missingEnvVars]));
      console.log(
        `[InterviewPilot Avatar Server] Tavus CVI not fully configured (missing: ${missing.join(', ')}). Frontend will gracefully run in honest Demo Fallback mode.`
      );
    }
  });

  const shutdown = async () => {
    await closeAllSessions();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}
