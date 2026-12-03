import crypto from 'node:crypto';
import { z } from 'zod';

export interface AuthenticatedUser {
  userId: string;
  sessionId: string;
  authMode: 'signed_hmac_token' | 'dev_session_token';
}

export interface AuthVerificationOptions {
  authSecret?: string;
  allowDevSessionToken?: boolean;
}

export interface AuthVerificationResult {
  ok: boolean;
  user?: AuthenticatedUser;
  statusCode?: number;
  code?: string;
  message?: string;
}

export const createAvatarSessionRequestSchema = z
  .object({
    avatarGender: z.enum(['female', 'male']),
    personaName: z.string().trim().min(1).max(80),
    personaAvatarId: z.string().trim().min(1).max(120).optional(),
    language: z.string().trim().min(2).max(20).default('en-US'),
    conversationalContext: z.string().trim().max(1200).optional(),
  })
  .strict();

export type CreateAvatarSessionRequest = z.infer<typeof createAvatarSessionRequestSchema>;

const ALLOWED_TAVUS_WEBHOOK_EVENTS = [
  'system.replica_joined',
  'system.shutdown',
  'conversation.started_speaking',
  'conversation.stopped_speaking',
  'conversation.replica.started_speaking',
  'conversation.replica.stopped_speaking',
  'conversation.utterance',
  'conversation.perception_analysis',
  'application.transcription_ready',
] as const;

export const tavusWebhookEventSchema = z.object({
  event_type: z.enum(ALLOWED_TAVUS_WEBHOOK_EVENTS),
  conversation_id: z.string().trim().min(3).max(128),
  timestamp: z.string().trim().max(64).optional(),
  message_type: z.string().trim().max(40).optional(),
  properties: z.record(z.string(), z.unknown()).optional(),
});

export type TavusWebhookEventPayload = z.infer<typeof tavusWebhookEventSchema>;

/**
 * Issues a compact HMAC-SHA256 signed session bearer token (`payloadB64.signatureB64`).
 */
export function issueSignedAuthToken(
  userId: string,
  sessionId: string,
  secret: string,
  ttlSeconds = 3600
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: userId,
    sid: sessionId,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

/**
 * Verifies the `Authorization: Bearer <token>` header.
 *
 * Security Invariants:
 * - Always rejects missing/empty/malformed headers with 401.
 * - When `authSecret` is configured, ONLY valid non-expired HMAC-SHA256 tokens are accepted.
 * - `ip_sess:<userId>:<sessionId>` is accepted ONLY in explicit non-production dev mode when
 *   no `AVATAR_SERVER_AUTH_SECRET` is configured.
 */
export function verifyAuthHeader(
  authHeader: string | undefined,
  options: AuthVerificationOptions = {}
): AuthVerificationResult {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      statusCode: 401,
      code: 'AUTH_REQUIRED',
      message: 'Authentication required: provide a valid Authorization Bearer token.',
    };
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.length < 8) {
    return {
      ok: false,
      statusCode: 401,
      code: 'AUTH_INVALID_TOKEN',
      message: 'Invalid bearer token.',
    };
  }

  const authSecret = options.authSecret?.trim();
  if (authSecret) {
    const parts = token.split('.');
    if (parts.length !== 2) {
      return {
        ok: false,
        statusCode: 401,
        code: 'AUTH_INVALID_SIGNATURE',
        message: 'Bearer token must be a signed session token.',
      };
    }
    const [payloadB64, providedSig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', authSecret)
      .update(payloadB64)
      .digest('base64url');

    const providedBuf = Buffer.from(providedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return {
        ok: false,
        statusCode: 401,
        code: 'AUTH_INVALID_SIGNATURE',
        message: 'Bearer token signature verification failed.',
      };
    }

    try {
      const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
        sub?: string;
        sid?: string;
        exp?: number;
      };
      if (
        typeof decoded.sub !== 'string' ||
        !decoded.sub.trim() ||
        typeof decoded.sid !== 'string' ||
        decoded.sid.trim().length < 4
      ) {
        return {
          ok: false,
          statusCode: 401,
          code: 'AUTH_MALFORMED_CLAIMS',
          message: 'Bearer token claims are incomplete.',
        };
      }
      if (typeof decoded.exp === 'number' && Math.floor(Date.now() / 1000) >= decoded.exp) {
        return {
          ok: false,
          statusCode: 401,
          code: 'AUTH_TOKEN_EXPIRED',
          message: 'Bearer session token has expired.',
        };
      }

      return {
        ok: true,
        user: {
          userId: decoded.sub.trim(),
          sessionId: decoded.sid.trim(),
          authMode: 'signed_hmac_token',
        },
      };
    } catch {
      return {
        ok: false,
        statusCode: 401,
        code: 'AUTH_MALFORMED_PAYLOAD',
        message: 'Unable to parse signed session token payload.',
      };
    }
  }

  // Non-production dev mode fallback (still requires structured user + session identity)
  if (options.allowDevSessionToken) {
    const devMatch = /^ip_sess:([a-zA-Z0-9._@-]{2,80}):([a-zA-Z0-9._-]{8,120})$/.exec(token);
    if (devMatch) {
      return {
        ok: true,
        user: {
          userId: devMatch[1],
          sessionId: devMatch[2],
          authMode: 'dev_session_token',
        },
      };
    }
  }

  return {
    ok: false,
    statusCode: 401,
    code: 'AUTH_REJECTED',
    message: 'Unrecognized or unsigned session token.',
  };
}

/**
 * Generates an HMAC-SHA256 webhook signature (`sha256=<hex>`).
 */
export function signTavusWebhookPayload(rawBody: string, webhookSecret: string): string {
  const digest = crypto.createHmac('sha256', webhookSecret).update(rawBody, 'utf8').digest('hex');
  return `sha256=${digest}`;
}

/**
 * Verifies incoming Tavus webhook HMAC-SHA256 signature with constant-time comparison.
 */
export function verifyTavusWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  webhookSecret: string | undefined
): { ok: boolean; statusCode?: number; code?: string; message?: string } {
  const secret = webhookSecret?.trim();
  if (!secret) {
    return {
      ok: false,
      statusCode: 503,
      code: 'WEBHOOK_SECRET_NOT_CONFIGURED',
      message: 'Webhook verification secret (TAVUS_WEBHOOK_SECRET) is not configured on the server.',
    };
  }

  if (!signatureHeader || !signatureHeader.trim()) {
    return {
      ok: false,
      statusCode: 401,
      code: 'WEBHOOK_SIGNATURE_MISSING',
      message: 'Missing webhook HMAC signature header.',
    };
  }

  const normalizedProvided = signatureHeader.trim().replace(/^sha256=/i, '');
  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(rawBody, 'utf8')
    .digest('hex');

  const providedBuf = Buffer.from(normalizedProvided, 'utf8');
  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return {
      ok: false,
      statusCode: 401,
      code: 'INVALID_WEBHOOK_SIGNATURE',
      message: 'Webhook HMAC-SHA256 signature verification failed.',
    };
  }

  return { ok: true };
}

/**
 * Enforces strict per-interview user ownership so one authenticated user can NEVER
 * read, hijack, or terminate another user's live avatar session.
 */
export class InterviewOwnershipRegistry {
  private readonly owners = new Map<string, string>();

  claimOrVerify(interviewId: string, userId: string): { ok: boolean; ownerUserId: string } {
    const existing = this.owners.get(interviewId);
    if (!existing) {
      this.owners.set(interviewId, userId);
      return { ok: true, ownerUserId: userId };
    }
    return {
      ok: existing === userId,
      ownerUserId: existing,
    };
  }

  verifyExisting(interviewId: string, userId: string): boolean {
    const existing = this.owners.get(interviewId);
    if (!existing) return false;
    return existing === userId;
  }

  release(interviewId: string): void {
    this.owners.delete(interviewId);
  }
}

/**
 * Scrubs any configured secret values out of outbound error strings before sending or logging.
 */
export function sanitizeErrorMessage(message: string, secrets: Array<string | undefined>): string {
  let clean = message;
  for (const secret of secrets) {
    const trimmed = secret?.trim();
    if (trimmed && trimmed.length >= 6) {
      clean = clean.split(trimmed).join('[REDACTED]');
    }
  }
  return clean;
}
