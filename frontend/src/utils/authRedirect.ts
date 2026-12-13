/**
 * Safe internal redirect helpers for dual-portal authentication routing
 * (Customer Portal `/login` -> `/dashboard` and Admin Portal `/admin/login` -> `/admin`).
 * Prevents open redirects, ignores auth-only paths, and enforces role-appropriate destinations.
 */

const AUTH_ONLY_PREFIXES = ['/login', '/admin/login', '/portal-select', '/signup', '/forgot-password', '/reset-password'];

export const ADMIN_PORTAL_ROLES = ['ADMIN', 'SUPER_ADMIN', 'CONTENT_MANAGER', 'SUPPORT'] as const;

export function isAdminPortalRole(roles?: string[] | null): boolean {
  if (!Array.isArray(roles) || roles.length === 0) return false;
  return roles.some((role) =>
    (ADMIN_PORTAL_ROLES as readonly string[]).includes(role.toUpperCase())
  );
}

export function hasDualPortalAccess(params: {
  availablePortals?: string[] | null;
  roles?: string[] | null;
}): boolean {
  if (Array.isArray(params.availablePortals) && params.availablePortals.length > 0) {
    const upper = params.availablePortals.map((p) => p.toUpperCase());
    return upper.includes('CUSTOMER') && upper.includes('ADMIN');
  }
  const roles = (params.roles ?? []).map((r) => r.toUpperCase());
  return roles.includes('ADMIN') || roles.includes('SUPER_ADMIN');
}

export function canAccessAdminPath(pathname: string, roles?: string[] | null): boolean {
  if (!isAdminPortalRole(roles)) return false;
  const normalizedRoles = (roles ?? []).map((r) => r.toUpperCase());
  const isFullAdmin =
    normalizedRoles.includes('ADMIN') || normalizedRoles.includes('SUPER_ADMIN');
  if (isFullAdmin) return true;

  const clean = pathname.split(/[?#]/)[0].replace(/\/+$/, '') || '/admin';
  if (clean === '/admin' || clean === '/admin/analytics') {
    return true;
  }
  if (clean === '/admin/content' || clean.startsWith('/admin/content/') || clean === '/admin/contests') {
    return normalizedRoles.includes('CONTENT_MANAGER');
  }
  if (clean === '/admin/users' || clean.startsWith('/admin/users/') || clean === '/admin/support') {
    return normalizedRoles.includes('SUPPORT');
  }
  return false;
}

export function getDefaultAdminLandingPath(roles?: string[] | null): string {
  const normalizedRoles = (roles ?? []).map((r) => r.toUpperCase());
  if (normalizedRoles.includes('ADMIN') || normalizedRoles.includes('SUPER_ADMIN')) {
    return '/admin';
  }
  if (normalizedRoles.includes('CONTENT_MANAGER')) {
    return '/admin/content';
  }
  if (normalizedRoles.includes('SUPPORT')) {
    return '/admin/support';
  }
  return '/dashboard';
}

export function sanitizeReturnPath(candidate: unknown): string | null {
  if (typeof candidate !== 'string') return null;
  const trimmed = candidate.trim();

  // Must be a strictly internal relative path starting with a single '/'
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;

  // Reject protocol injections or root '/' (which naturally maps to /dashboard or /admin)
  if (trimmed === '/' || trimmed.includes('://')) return null;

  const pathname = trimmed.split(/[?#]/)[0].toLowerCase();
  if (AUTH_ONLY_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return null;
  }

  return trimmed;
}

export function resolveAdminPostAuthDestination(params: {
  requestedFrom?: unknown;
  roles?: string[];
}): string {
  const roles = params.roles ?? [];
  if (!isAdminPortalRole(roles)) {
    return '/dashboard';
  }
  const safeRequested = sanitizeReturnPath(params.requestedFrom);
  if (
    safeRequested &&
    (safeRequested === '/admin' || safeRequested.startsWith('/admin/')) &&
    canAccessAdminPath(safeRequested, roles)
  ) {
    return safeRequested;
  }
  return getDefaultAdminLandingPath(roles);
}

export function resolvePostAuthDestination(params: {
  requestedFrom?: unknown;
  onboardingCompleted: boolean;
  roles?: string[];
  availablePortals?: string[];
}): string {
  const roles = params.roles ?? [];
  const isStaff = isAdminPortalRole(roles);
  const dualPortal = hasDualPortalAccess({
    availablePortals: params.availablePortals,
    roles,
  });

  const safeRequested = sanitizeReturnPath(params.requestedFrom);
  if (isStaff) {
    if (safeRequested && safeRequested !== '/dashboard') {
      if (safeRequested === '/admin' || safeRequested.startsWith('/admin/')) {
        return canAccessAdminPath(safeRequested, roles)
          ? safeRequested
          : getDefaultAdminLandingPath(roles);
      }
      return safeRequested;
    }
    if (dualPortal) {
      return '/portal-select';
    }
    return getDefaultAdminLandingPath(roles);
  }
  if (!params.onboardingCompleted) {
    return '/onboarding';
  }
  if (
    safeRequested &&
    (safeRequested === '/admin' ||
      safeRequested.startsWith('/admin/') ||
      safeRequested === '/portal-select')
  ) {
    return '/dashboard';
  }
  return safeRequested ?? '/dashboard';
}
