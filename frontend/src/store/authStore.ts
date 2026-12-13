import { create } from 'zustand';
import { DEFAULT_USER_PROFILE } from '@/data/userData';
import {
  apiClient,
  ApiClientError,
  isBackendApiEnabled,
  registerSessionExpiredHandler,
  tokenStorage,
} from '@/services/apiClient';
import type { GoogleAuthenticatedProfile } from '@/services/googleAuthService';
import type {
  ExperienceBand,
  ExperienceProfile,
  ProgrammingLanguage,
  UserProfile,
} from '@/types';
import { storage } from '@/utils/storage';

const PERSISTENT_SESSION_KEY = 'auth_session';
const SESSION_ONLY_KEY = 'interviewpilot_v2_session_auth';
const PROFILE_REGISTRY_KEY = 'auth_profiles_registry';
const LEGACY_AUTH_KEY = 'auth';

const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 7;

export type AuthSessionMode =
  | 'backend_jwt_verified'
  | 'google_oauth_verified'
  | 'frontend_simulated';

export interface AuthSessionRecord {
  sessionId: string;
  userId: string;
  email: string;
  authProvider: 'email' | 'google';
  mode: AuthSessionMode;
  issuedAt: string;
  expiresAt: string;
  user: UserProfile;
}

interface BackendAuthUserView {
  id: string;
  fullName: string;
  email: string;
  authProvider: string;
  emailVerified: boolean;
  onboardingCompleted: boolean;
  profileType?: string | null;
  experienceBand?: string | null;
  designation?: string | null;
  targetRole?: string | null;
  preferredLanguage?: string | null;
  collegeOrCompany?: string | null;
  dailyGoalMinutes?: number | null;
  interviewCredits?: number | null;
  avatarUrl?: string | null;
  roles?: string[];
  permissions?: string[];
  availablePortals?: string[];
  joinedAt?: string | null;
}

interface BackendAuthTokenResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresInSeconds: number;
  sessionId: string;
  isNewUser: boolean;
  user: BackendAuthUserView;
}

interface BackendActionStatusResponse {
  message: string;
  emailDeliveryMode?: string | null;
  devTokenHint?: string | null;
}

export interface AdminMfaEnrollmentSetup {
  secret: string;
  otpauthUri: string;
  issuer: string;
  accountName: string;
}

interface BackendAdminLoginResponse {
  mfaRequired: boolean;
  mfaSetupRequired: boolean;
  challengeToken?: string | null;
  challengeExpiresInSeconds?: number;
  enrollment?: AdminMfaEnrollmentSetup | null;
  auth?: BackendAuthTokenResponse | null;
  recoveryCodes?: string[];
}

export type AdminLoginResult =
  | {
      mfaRequired: true;
      mfaSetupRequired: boolean;
      challengeToken: string;
      challengeExpiresInSeconds: number;
      enrollment?: AdminMfaEnrollmentSetup | null;
    }
  | {
      mfaRequired: false;
      user: UserProfile;
      recoveryCodes: string[];
    };

let postAuthSyncCallback: (() => Promise<void>) | null = null;
let postLogoutResetCallback: (() => void) | null = null;

export function registerAuthLifecycleHooks(hooks: {
  onAuthenticated?: () => Promise<void>;
  onLoggedOut?: () => void;
}) {
  if (hooks.onAuthenticated) postAuthSyncCallback = hooks.onAuthenticated;
  if (hooks.onLoggedOut) postLogoutResetCallback = hooks.onLoggedOut;
}

function mapBackendUserToProfile(u: BackendAuthUserView): UserProfile {
  return {
    ...DEFAULT_USER_PROFILE,
    id: u.id,
    fullName: u.fullName || u.email.split('@')[0],
    email: u.email,
    avatarUrl: u.avatarUrl ?? undefined,
    authProvider: u.authProvider?.toLowerCase() === 'google' ? 'google' : 'email',
    profileType: (u.profileType as ExperienceProfile) || DEFAULT_USER_PROFILE.profileType,
    experienceBand: (u.experienceBand as ExperienceBand) || DEFAULT_USER_PROFILE.experienceBand,
    designation: u.designation || DEFAULT_USER_PROFILE.designation,
    preferredLanguage:
      (u.preferredLanguage as ProgrammingLanguage) || DEFAULT_USER_PROFILE.preferredLanguage,
    targetRole: u.targetRole || DEFAULT_USER_PROFILE.targetRole,
    collegeOrCompany: u.collegeOrCompany || DEFAULT_USER_PROFILE.collegeOrCompany,
    dailyGoalMinutes: u.dailyGoalMinutes ?? DEFAULT_USER_PROFILE.dailyGoalMinutes,
    onboardingCompleted: Boolean(u.onboardingCompleted),
    roles: Array.isArray(u.roles) && u.roles.length > 0 ? u.roles : ['USER'],
    joinedAt: u.joinedAt || new Date().toISOString(),
  };
}

function isValidSessionRecord(candidate: unknown): candidate is AuthSessionRecord {
  if (!candidate || typeof candidate !== 'object') return false;
  const rec = candidate as Partial<AuthSessionRecord>;
  if (
    typeof rec.sessionId !== 'string' ||
    rec.sessionId.trim().length < 6 ||
    typeof rec.userId !== 'string' ||
    !rec.userId.trim() ||
    typeof rec.email !== 'string' ||
    !rec.email.includes('@') ||
    (rec.mode !== 'backend_jwt_verified' &&
      rec.mode !== 'frontend_simulated' &&
      rec.mode !== 'google_oauth_verified') ||
    typeof rec.issuedAt !== 'string' ||
    typeof rec.expiresAt !== 'string' ||
    !rec.user ||
    typeof rec.user !== 'object'
  ) {
    return false;
  }
  const user = rec.user as Partial<UserProfile>;
  if (
    typeof user.id !== 'string' ||
    user.id !== rec.userId ||
    typeof user.email !== 'string' ||
    user.email.toLowerCase() !== rec.email.toLowerCase()
  ) {
    return false;
  }
  const expMs = Date.parse(rec.expiresAt);
  return !Number.isNaN(expMs) && Date.now() < expMs;
}

function readSessionStorageRecord(): AuthSessionRecord | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_ONLY_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isValidSessionRecord(parsed)) {
      window.sessionStorage.removeItem(SESSION_ONLY_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function readPersistentStorageRecord(): AuthSessionRecord | null {
  const raw = storage.get<unknown>(PERSISTENT_SESSION_KEY, null);
  if (!isValidSessionRecord(raw)) {
    if (raw !== null) storage.remove(PERSISTENT_SESSION_KEY);
    return null;
  }
  return raw;
}

function writeSessionRecord(record: AuthSessionRecord, rememberMe: boolean) {
  storage.remove(LEGACY_AUTH_KEY);
  if (rememberMe) {
    storage.set(PERSISTENT_SESSION_KEY, record);
    try {
      window.sessionStorage.removeItem(SESSION_ONLY_KEY);
    } catch {
      // ignore
    }
  } else {
    storage.remove(PERSISTENT_SESSION_KEY);
    try {
      window.sessionStorage.setItem(SESSION_ONLY_KEY, JSON.stringify(record));
    } catch {
      // ignore
    }
  }
}

function clearAllAuthSessions() {
  tokenStorage.clear();
  storage.remove(PERSISTENT_SESSION_KEY);
  storage.remove(LEGACY_AUTH_KEY);
  storage.remove('active_interview_config');
  try {
    window.sessionStorage.removeItem(SESSION_ONLY_KEY);
  } catch {
    // ignore
  }
}

function readProfileRegistry(): Record<string, UserProfile> {
  return storage.get<Record<string, UserProfile>>(PROFILE_REGISTRY_KEY, {});
}

function saveProfileToRegistry(profile: UserProfile) {
  const key = profile.email.trim().toLowerCase();
  if (!key) return;
  const registry = readProfileRegistry();
  registry[key] = profile;
  storage.set(PROFILE_REGISTRY_KEY, registry);
}

function lookupRegisteredProfile(email: string): UserProfile | null {
  const key = email.trim().toLowerCase();
  return key ? readProfileRegistry()[key] ?? null : null;
}

function createSessionRecord(
  user: UserProfile,
  authProvider: 'email' | 'google',
  mode: AuthSessionMode,
  sessionId?: string
): AuthSessionRecord {
  const now = Date.now();
  return {
    sessionId: sessionId || `sess_${now}_${Math.random().toString(36).slice(2, 10)}`,
    userId: user.id,
    email: user.email,
    authProvider,
    mode,
    issuedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_DURATION_MS).toISOString(),
    user,
  };
}

interface AuthState {
  isAuthenticated: boolean;
  isAuthHydrating: boolean;
  user: UserProfile | null;
  session: AuthSessionRecord | null;
  roles: string[];
  permissions: string[];
  availablePortals: string[];
  hydrateSession: () => Promise<void>;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<UserProfile>;
  adminLogin: (email: string, password: string, rememberMe?: boolean) => Promise<AdminLoginResult>;
  verifyAdminMfa: (payload: {
    challengeToken: string;
    code?: string;
    recoveryCode?: string;
    rememberMe?: boolean;
  }) => Promise<{ user: UserProfile; recoveryCodes: string[] }>;
  authenticateWithGoogle: (
    profile: GoogleAuthenticatedProfile & { idToken?: string; accessToken?: string }
  ) => Promise<{ user: UserProfile; isNewUser: boolean }>;
  signup: (payload: { fullName: string; email: string; password: string }) => Promise<UserProfile>;
  requestPasswordReset: (email: string) => Promise<BackendActionStatusResponse>;
  resetPassword: (token: string, newPassword: string) => Promise<BackendActionStatusResponse>;
  verifyEmail: (token: string) => Promise<BackendActionStatusResponse>;
  completeOnboarding: (payload: {
    profileType: ExperienceProfile;
    experienceBand: ExperienceBand;
    designation: string;
    preferredLanguage: ProgrammingLanguage;
    targetRole: string;
    collegeOrCompany: string;
  }) => Promise<void>;
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  isAuthenticated: false,
  isAuthHydrating: true,
  user: null,
  session: null,
  roles: [],
  permissions: [],
  availablePortals: [],

  hydrateSession: async () => {
    storage.remove(LEGACY_AUTH_KEY);

    // 1. If backend JWT tokens exist, validate & refresh authoritatively via /api/v1/users/me
    const tokens = tokenStorage.get();
    if (tokens && isBackendApiEnabled()) {
      try {
        const profileResp = await apiClient.get<BackendAuthUserView>('/api/v1/users/me');
        const user = mapBackendUserToProfile(profileResp);
        const existingSession =
          (typeof window !== 'undefined' ? readSessionStorageRecord() : null) ??
          readPersistentStorageRecord();
        const session = createSessionRecord(
          user,
          user.authProvider ?? 'email',
          'backend_jwt_verified',
          existingSession?.sessionId
        );
        writeSessionRecord(session, tokens.rememberMe);
        set({
          isAuthenticated: true,
          isAuthHydrating: false,
          user,
          session,
          roles: profileResp.roles ?? ['USER'],
          permissions: profileResp.permissions ?? [],
          availablePortals: profileResp.availablePortals ?? ['CUSTOMER'],
        });
        await postAuthSyncCallback?.();
        return;
      } catch (err) {
        if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
          clearAllAuthSessions();
          set({
            isAuthenticated: false,
            isAuthHydrating: false,
            user: null,
            session: null,
            roles: [],
            permissions: [],
            availablePortals: [],
          });
          return;
        }
      }
    }

    // 2. Fallback strictly for offline/non-backend unit-test sessions
    if (!isBackendApiEnabled()) {
      const activeSession =
        (typeof window !== 'undefined' ? readSessionStorageRecord() : null) ??
        readPersistentStorageRecord();
      if (activeSession) {
        set({
          isAuthenticated: true,
          isAuthHydrating: false,
          user: activeSession.user,
          session: activeSession,
          roles: ['USER'],
        });
        return;
      }
    }

    set({
      isAuthenticated: false,
      isAuthHydrating: false,
      user: null,
      session: null,
      roles: [],
    });
  },

  login: async (email, password, rememberMe = true) => {
    const cleanEmail = email.trim();

    if (isBackendApiEnabled()) {
      const res = await apiClient.post<BackendAuthTokenResponse>(
        '/api/v1/auth/login',
        { email: cleanEmail, password, rememberMe },
        { skipAuth: true }
      );
      tokenStorage.set({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        accessTokenExpiresAt: Date.now() + (res.expiresInSeconds ?? 900) * 1000,
        rememberMe,
      });
      const nextUser = mapBackendUserToProfile(res.user);
      const session = createSessionRecord(nextUser, 'email', 'backend_jwt_verified', res.sessionId);
      writeSessionRecord(session, rememberMe);
      set({
        isAuthenticated: true,
        isAuthHydrating: false,
        user: nextUser,
        session,
        roles: res.user.roles ?? ['USER'],
        permissions: res.user.permissions ?? [],
        availablePortals: res.user.availablePortals ?? ['CUSTOMER'],
      });
      await postAuthSyncCallback?.();
      return nextUser;
    }

    // Offline unit-test fallback (never runs when backend API is active)
    const existingRegistered = lookupRegisteredProfile(cleanEmail);
    const nextUser: UserProfile = existingRegistered
      ? { ...existingRegistered, authProvider: 'email' }
      : {
          ...DEFAULT_USER_PROFILE,
          id: `usr_${Date.now()}`,
          email: cleanEmail,
          fullName: cleanEmail
            .split('@')[0]
            .replace(/[._-]+/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase()),
          authProvider: 'email',
          onboardingCompleted: true,
          joinedAt: new Date().toISOString(),
        };
    saveProfileToRegistry(nextUser);
    const session = createSessionRecord(nextUser, 'email', 'frontend_simulated');
    writeSessionRecord(session, rememberMe);
    set({
      isAuthenticated: true,
      isAuthHydrating: false,
      user: nextUser,
      session,
      roles: ['USER'],
    });
    return nextUser;
  },

  adminLogin: async (email, password, rememberMe = true) => {
    const cleanEmail = email.trim();
    if (!isBackendApiEnabled()) {
      throw new Error('Administrator authentication requires a live backend connection.');
    }

    const res = await apiClient.post<BackendAdminLoginResponse>(
      '/api/v1/admin/auth/login',
      { email: cleanEmail, password, rememberMe },
      { skipAuth: true }
    );

    if (res.mfaRequired) {
      if (!res.challengeToken) {
        throw new Error('MFA verification challenge was not issued by the server.');
      }
      return {
        mfaRequired: true,
        mfaSetupRequired: Boolean(res.mfaSetupRequired),
        challengeToken: res.challengeToken,
        challengeExpiresInSeconds: res.challengeExpiresInSeconds ?? 300,
        enrollment: res.enrollment ?? null,
      };
    }

    if (!res.auth) {
      throw new Error('Incomplete authentication response from Admin Portal.');
    }

    tokenStorage.set({
      accessToken: res.auth.accessToken,
      refreshToken: res.auth.refreshToken,
      accessTokenExpiresAt: Date.now() + (res.auth.expiresInSeconds ?? 900) * 1000,
      rememberMe,
    });
    const nextUser = mapBackendUserToProfile(res.auth.user);
    const session = createSessionRecord(nextUser, 'email', 'backend_jwt_verified', res.auth.sessionId);
    writeSessionRecord(session, rememberMe);
    set({
      isAuthenticated: true,
      isAuthHydrating: false,
      user: nextUser,
      session,
      roles: res.auth.user.roles ?? ['USER'],
      permissions: res.auth.user.permissions ?? [],
      availablePortals: res.auth.user.availablePortals ?? ['ADMIN'],
    });
    await postAuthSyncCallback?.();
    return {
      mfaRequired: false,
      user: nextUser,
      recoveryCodes: res.recoveryCodes ?? [],
    };
  },

  verifyAdminMfa: async ({ challengeToken, code, recoveryCode, rememberMe = true }) => {
    if (!isBackendApiEnabled()) {
      throw new Error('Administrator MFA verification requires a live backend connection.');
    }

    const res = await apiClient.post<BackendAdminLoginResponse>(
      '/api/v1/admin/auth/mfa/verify',
      {
        challengeToken: challengeToken.trim(),
        code: code?.trim() || undefined,
        recoveryCode: recoveryCode?.trim() || undefined,
      },
      { skipAuth: true }
    );

    if (!res.auth) {
      throw new Error('MFA verification did not return valid session credentials.');
    }

    tokenStorage.set({
      accessToken: res.auth.accessToken,
      refreshToken: res.auth.refreshToken,
      accessTokenExpiresAt: Date.now() + (res.auth.expiresInSeconds ?? 900) * 1000,
      rememberMe,
    });
    const nextUser = mapBackendUserToProfile(res.auth.user);
    const session = createSessionRecord(nextUser, 'email', 'backend_jwt_verified', res.auth.sessionId);
    writeSessionRecord(session, rememberMe);
    set({
      isAuthenticated: true,
      isAuthHydrating: false,
      user: nextUser,
      session,
      roles: res.auth.user.roles ?? ['USER'],
      permissions: res.auth.user.permissions ?? [],
      availablePortals: res.auth.user.availablePortals ?? ['ADMIN'],
    });
    await postAuthSyncCallback?.();
    return {
      user: nextUser,
      recoveryCodes: res.recoveryCodes ?? [],
    };
  },

  signup: async ({ fullName, email, password }) => {
    const cleanEmail = email.trim();
    const cleanName = fullName.trim();

    if (isBackendApiEnabled()) {
      const res = await apiClient.post<BackendAuthTokenResponse>(
        '/api/v1/auth/signup',
        { fullName: cleanName, email: cleanEmail, password },
        { skipAuth: true }
      );
      tokenStorage.set({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        accessTokenExpiresAt: Date.now() + (res.expiresInSeconds ?? 900) * 1000,
        rememberMe: true,
      });
      const nextUser = mapBackendUserToProfile(res.user);
      const session = createSessionRecord(nextUser, 'email', 'backend_jwt_verified', res.sessionId);
      writeSessionRecord(session, true);
      set({
        isAuthenticated: true,
        isAuthHydrating: false,
        user: nextUser,
        session,
        roles: res.user.roles ?? ['USER'],
        permissions: res.user.permissions ?? [],
        availablePortals: res.user.availablePortals ?? ['CUSTOMER'],
      });
      await postAuthSyncCallback?.();
      return nextUser;
    }

    const newUser: UserProfile = {
      ...DEFAULT_USER_PROFILE,
      id: `usr_${Date.now()}`,
      fullName: cleanName,
      email: cleanEmail,
      authProvider: 'email',
      onboardingCompleted: false,
      joinedAt: new Date().toISOString(),
    };
    saveProfileToRegistry(newUser);
    const session = createSessionRecord(newUser, 'email', 'frontend_simulated');
    writeSessionRecord(session, true);
    set({
      isAuthenticated: true,
      isAuthHydrating: false,
      user: newUser,
      session,
      roles: ['USER'],
    });
    return newUser;
  },

  authenticateWithGoogle: async (profile) => {
    if (isBackendApiEnabled()) {
      if (!profile.idToken) {
        throw new Error(
          'A signed Google OIDC ID token is required for backend authentication. Verify VITE_GOOGLE_CLIENT_ID and GOOGLE_CLIENT_ID.'
        );
      }
      const res = await apiClient.post<BackendAuthTokenResponse>(
        '/api/v1/auth/google',
        { idToken: profile.idToken },
        { skipAuth: true }
      );
      tokenStorage.set({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        accessTokenExpiresAt: Date.now() + (res.expiresInSeconds ?? 900) * 1000,
        rememberMe: true,
      });
      const nextUser = mapBackendUserToProfile(res.user);
      const session = createSessionRecord(nextUser, 'google', 'backend_jwt_verified', res.sessionId);
      writeSessionRecord(session, true);
      set({
        isAuthenticated: true,
        isAuthHydrating: false,
        user: nextUser,
        session,
        roles: res.user.roles ?? ['USER'],
        permissions: res.user.permissions ?? [],
        availablePortals: res.user.availablePortals ?? ['CUSTOMER'],
      });
      await postAuthSyncCallback?.();
      return { user: nextUser, isNewUser: res.isNewUser || !nextUser.onboardingCompleted };
    }

    const existingRegistered = lookupRegisteredProfile(profile.email);
    const nextUser: UserProfile = existingRegistered
      ? {
          ...existingRegistered,
          fullName: profile.fullName || existingRegistered.fullName,
          avatarUrl: profile.avatarUrl ?? existingRegistered.avatarUrl,
          authProvider: 'google',
        }
      : {
          ...DEFAULT_USER_PROFILE,
          id: `google_${profile.providerId}`,
          fullName: profile.fullName,
          email: profile.email,
          avatarUrl: profile.avatarUrl,
          authProvider: 'google',
          onboardingCompleted: false,
          joinedAt: new Date().toISOString(),
        };
    saveProfileToRegistry(nextUser);
    const session = createSessionRecord(nextUser, 'google', 'google_oauth_verified');
    writeSessionRecord(session, true);
    set({
      isAuthenticated: true,
      isAuthHydrating: false,
      user: nextUser,
      session,
      roles: ['USER'],
    });
    return { user: nextUser, isNewUser: !nextUser.onboardingCompleted };
  },

  requestPasswordReset: async (email) => {
    if (isBackendApiEnabled()) {
      return apiClient.post<BackendActionStatusResponse>(
        '/api/v1/auth/forgot-password',
        { email: email.trim() },
        { skipAuth: true }
      );
    }
    return {
      message: 'If an account exists for that email, a password recovery token has been generated.',
    };
  },

  resetPassword: async (token, newPassword) => {
    if (isBackendApiEnabled()) {
      return apiClient.post<BackendActionStatusResponse>(
        '/api/v1/auth/reset-password',
        { token: token.trim(), newPassword },
        { skipAuth: true }
      );
    }
    return { message: 'Password updated.' };
  },

  verifyEmail: async (token) => {
    if (isBackendApiEnabled()) {
      return apiClient.post<BackendActionStatusResponse>(
        '/api/v1/auth/verify-email',
        { token: token.trim() },
        { skipAuth: true }
      );
    }
    return { message: 'Email verified.' };
  },

  completeOnboarding: async (payload) => {
    const current = get().user;
    const currentSession = get().session;
    if (!current || !currentSession) return;

    let updated: UserProfile = {
      ...current,
      ...payload,
      onboardingCompleted: true,
    };

    if (isBackendApiEnabled() && tokenStorage.get()) {
      const resp = await apiClient.post<BackendAuthUserView>('/api/v1/onboarding', payload);
      updated = mapBackendUserToProfile(resp);
    }

    saveProfileToRegistry(updated);
    const updatedSession: AuthSessionRecord = { ...currentSession, user: updated };
    const usedSessionOnly = Boolean(readSessionStorageRecord());
    writeSessionRecord(updatedSession, !usedSessionOnly);
    set({
      isAuthenticated: true,
      user: updated,
      session: updatedSession,
      roles: updated.roles ?? get().roles,
    });
    await postAuthSyncCallback?.();
  },

  updateProfile: async (patch) => {
    const current = get().user;
    const currentSession = get().session;
    if (!current || !currentSession) return;

    let updated: UserProfile = { ...current, ...patch };
    if (isBackendApiEnabled() && tokenStorage.get()) {
      const resp = await apiClient.put<BackendAuthUserView>('/api/v1/users/me', {
        fullName: patch.fullName,
        profileType: patch.profileType,
        experienceBand: patch.experienceBand,
        designation: patch.designation,
        targetRole: patch.targetRole,
        preferredLanguage: patch.preferredLanguage,
        collegeOrCompany: patch.collegeOrCompany,
        dailyGoalMinutes: patch.dailyGoalMinutes,
      });
      updated = mapBackendUserToProfile(resp);
    }

    saveProfileToRegistry(updated);
    const updatedSession: AuthSessionRecord = {
      ...currentSession,
      email: updated.email,
      user: updated,
    };
    const usedSessionOnly = Boolean(readSessionStorageRecord());
    writeSessionRecord(updatedSession, !usedSessionOnly);
    set({
      user: updated,
      session: updatedSession,
      roles: updated.roles ?? get().roles,
    });
  },

  logout: async () => {
    const tokens = tokenStorage.get();
    if (isBackendApiEnabled() && tokens?.refreshToken) {
      try {
        await apiClient.post('/api/v1/auth/logout', { refreshToken: tokens.refreshToken });
      } catch {
        // Proceed with local cleanup even if token was already revoked
      }
    }
    clearAllAuthSessions();
    postLogoutResetCallback?.();
    set({
      isAuthenticated: false,
      isAuthHydrating: false,
      user: null,
      session: null,
      roles: [],
      permissions: [],
      availablePortals: [],
    });
  },
}));

registerSessionExpiredHandler(() => {
  clearAllAuthSessions();
  postLogoutResetCallback?.();
  useAuthStore.setState({
    isAuthenticated: false,
    isAuthHydrating: false,
    user: null,
    session: null,
    roles: [],
    permissions: [],
    availablePortals: [],
  });
});
