/**
 * Safe internal redirect helpers for authentication-first routing.
 * Prevents open redirects and ignores auth-only paths as post-login destinations.
 */

const AUTH_ONLY_PREFIXES = ['/login', '/signup', '/forgot-password', '/reset-password'];

export function sanitizeReturnPath(candidate: unknown): string | null {
  if (typeof candidate !== 'string') return null;
  const trimmed = candidate.trim();

  // Must be a strictly internal relative path starting with a single '/'
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;

  // Reject protocol injections or root '/' (which naturally maps to /dashboard)
  if (trimmed === '/' || trimmed.includes('://')) return null;

  const pathname = trimmed.split(/[?#]/)[0].toLowerCase();
  if (AUTH_ONLY_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return null;
  }

  return trimmed;
}

export function resolvePostAuthDestination(params: {
  requestedFrom?: unknown;
  onboardingCompleted: boolean;
}): string {
  if (!params.onboardingCompleted) {
    return '/onboarding';
  }
  return sanitizeReturnPath(params.requestedFrom) ?? '/dashboard';
}
