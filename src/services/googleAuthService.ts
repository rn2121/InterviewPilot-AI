/**
 * Dedicated, provider-replaceable Google Sign-In Service for InterviewPilot AI.
 *
 * Security & Integrity Guarantees:
 * - Zero hardcoded client IDs, client secrets, or OAuth tokens.
 * - Never fabricates or simulates a successful Google login.
 * - Never resolves `ok: true` unless Google Identity Services (or a configured
 *   backend OAuth exchange endpoint) returns a verified account profile.
 * - Easily swappable with Firebase Authentication, Supabase Auth, Auth0, or a
 *   custom backend OAuth2 / OIDC endpoint by implementing `IGoogleAuthProvider`.
 */

export interface GoogleAuthenticatedProfile {
  providerId: string;
  email: string;
  fullName: string;
  avatarUrl?: string;
  emailVerified: boolean;
}

export type GoogleAuthErrorCode =
  | 'NOT_CONFIGURED'
  | 'IN_PROGRESS'
  | 'SDK_LOAD_FAILED'
  | 'POPUP_CLOSED'
  | 'ACCESS_DENIED'
  | 'VERIFICATION_FAILED'
  | 'NETWORK_ERROR'
  | 'UNKNOWN_ERROR';

export type GoogleAuthResult =
  | {
      ok: true;
      profile: GoogleAuthenticatedProfile;
    }
  | {
      ok: false;
      code: GoogleAuthErrorCode;
      message: string;
      setupHint?: string;
    };

export interface GoogleAuthConfigStatus {
  configured: boolean;
  providerName: string;
  missingEnvVars: string[];
  hasBackendExchangeEndpoint: boolean;
}

export interface IGoogleAuthProvider {
  getConfigurationStatus(): GoogleAuthConfigStatus;
  signInWithGoogle(): Promise<GoogleAuthResult>;
}

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: GoogleTokenResponse) => void;
    error_callback?: (err: { type?: string; message?: string }) => void;
  }) => GoogleTokenClient;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleAccountsOAuth2;
      };
    };
  }
}

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

function readGoogleEnv() {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const rawClientId = (env.VITE_GOOGLE_CLIENT_ID ?? '').trim();
  const backendApiBaseUrl = (env.VITE_AUTH_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

  const isPlaceholder =
    !rawClientId ||
    rawClientId.startsWith('your_') ||
    rawClientId.includes('YOUR_GOOGLE_CLIENT_ID') ||
    rawClientId === 'changeme';

  return {
    clientId: isPlaceholder ? '' : rawClientId,
    backendApiBaseUrl,
  };
}

let gisScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Browser environment required for Google Sign-In.'));
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gisScriptPromise = null;
          reject(new Error('Failed to load Google Identity Services script.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptPromise = null;
      reject(new Error('Failed to load Google Identity Services script.'));
    };
    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

/**
 * Default Google Identity Services (OAuth 2.0) browser provider.
 * Replaceable with Firebase Auth or a backend OIDC flow via `setGoogleAuthProvider`.
 */
export class GoogleIdentityAuthProvider implements IGoogleAuthProvider {
  private pendingPromise: Promise<GoogleAuthResult> | null = null;

  getConfigurationStatus(): GoogleAuthConfigStatus {
    const { clientId, backendApiBaseUrl } = readGoogleEnv();
    return {
      configured: Boolean(clientId),
      providerName: backendApiBaseUrl
        ? 'Google Identity Services + Backend Token Verification'
        : 'Google Identity Services (OAuth 2.0)',
      missingEnvVars: clientId ? [] : ['VITE_GOOGLE_CLIENT_ID'],
      hasBackendExchangeEndpoint: Boolean(backendApiBaseUrl),
    };
  }

  async signInWithGoogle(): Promise<GoogleAuthResult> {
    if (this.pendingPromise) {
      return {
        ok: false,
        code: 'IN_PROGRESS',
        message: 'A Google sign-in attempt is already in progress. Please complete or close the Google window.',
      };
    }

    const status = this.getConfigurationStatus();
    if (!status.configured) {
      return {
        ok: false,
        code: 'NOT_CONFIGURED',
        message: 'Google Sign-In is not configured for this environment yet.',
        setupHint:
          'Add your Google OAuth 2.0 Web Client ID as VITE_GOOGLE_CLIENT_ID in .env.local (see .env.example) and restart the dev server.',
      };
    }

    this.pendingPromise = this.executeOAuthFlow();
    try {
      return await this.pendingPromise;
    } finally {
      this.pendingPromise = null;
    }
  }

  private async executeOAuthFlow(): Promise<GoogleAuthResult> {
    const { clientId, backendApiBaseUrl } = readGoogleEnv();

    try {
      await loadGoogleIdentityScript();
    } catch {
      return {
        ok: false,
        code: 'SDK_LOAD_FAILED',
        message:
          'Unable to load Google Sign-In services. Check your internet connection or browser content blockers and try again.',
      };
    }

    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) {
      return {
        ok: false,
        code: 'SDK_LOAD_FAILED',
        message: 'Google Identity Services initialized unexpectedly without OAuth2 support.',
      };
    }

    const tokenResult = await new Promise<
      { ok: true; accessToken: string } | { ok: false; code: GoogleAuthErrorCode; message: string }
    >((resolve) => {
      let settled = false;
      const finish = (
        val:
          | { ok: true; accessToken: string }
          | { ok: false; code: GoogleAuthErrorCode; message: string }
      ) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };

      try {
        const client = oauth2.initTokenClient({
          client_id: clientId,
          scope: 'openid email profile',
          callback: (resp) => {
            if (resp.error) {
              if (resp.error === 'access_denied') {
                finish({
                  ok: false,
                  code: 'ACCESS_DENIED',
                  message: 'Google sign-in permission was declined. Please approve access to continue.',
                });
              } else {
                finish({
                  ok: false,
                  code: 'VERIFICATION_FAILED',
                  message: resp.error_description || `Google authentication error: ${resp.error}`,
                });
              }
              return;
            }
            if (!resp.access_token) {
              finish({
                ok: false,
                code: 'VERIFICATION_FAILED',
                message: 'Google did not return an authorization token. Please try again.',
              });
              return;
            }
            finish({ ok: true, accessToken: resp.access_token });
          },
          error_callback: (err) => {
            if (err.type === 'popup_closed') {
              finish({
                ok: false,
                code: 'POPUP_CLOSED',
                message: 'Google sign-in window was closed before authentication completed.',
              });
              return;
            }
            finish({
              ok: false,
              code: 'SDK_LOAD_FAILED',
              message:
                err.message ||
                'Could not open the Google sign-in popup. Ensure popups are allowed for this site.',
            });
          },
        });

        client.requestAccessToken({ prompt: 'select_account' });
      } catch {
        finish({
          ok: false,
          code: 'UNKNOWN_ERROR',
          message: 'Unable to start Google OAuth request. Verify VITE_GOOGLE_CLIENT_ID configuration.',
        });
      }
    });

    if (!tokenResult.ok) {
      return tokenResult;
    }

    try {
      // Optional backend verification endpoint for production JWT/cookie issuance
      if (backendApiBaseUrl) {
        const backendResp = await fetch(`${backendApiBaseUrl}/auth/google`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ accessToken: tokenResult.accessToken }),
        });
        if (!backendResp.ok) {
          return {
            ok: false,
            code: 'VERIFICATION_FAILED',
            message: 'Google token verification failed on the authentication server.',
          };
        }
        const data = (await backendResp.json()) as Partial<GoogleAuthenticatedProfile>;
        if (!data.email || !data.providerId) {
          return {
            ok: false,
            code: 'VERIFICATION_FAILED',
            message: 'Authentication server returned an incomplete user profile.',
          };
        }
        return {
          ok: true,
          profile: {
            providerId: data.providerId,
            email: data.email,
            fullName: data.fullName || data.email.split('@')[0],
            avatarUrl: data.avatarUrl,
            emailVerified: Boolean(data.emailVerified ?? true),
          },
        };
      }

      // Direct verified OIDC userinfo lookup using the short-lived OAuth access token
      const userInfoResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${tokenResult.accessToken}` },
      });

      if (!userInfoResp.ok) {
        return {
          ok: false,
          code: 'VERIFICATION_FAILED',
          message: 'Could not verify your Google account profile. Please try again.',
        };
      }

      const payload = (await userInfoResp.json()) as {
        sub?: string;
        email?: string;
        name?: string;
        picture?: string;
        email_verified?: boolean;
      };

      if (!payload.sub || !payload.email) {
        return {
          ok: false,
          code: 'VERIFICATION_FAILED',
          message: 'Google account did not return a verified email address.',
        };
      }

      return {
        ok: true,
        profile: {
          providerId: payload.sub,
          email: payload.email,
          fullName: payload.name || payload.email.split('@')[0],
          avatarUrl: payload.picture,
          emailVerified: Boolean(payload.email_verified),
        },
      };
    } catch {
      return {
        ok: false,
        code: 'NETWORK_ERROR',
        message: 'Network error while verifying your Google account. Please retry.',
      };
    }
  }
}

let activeGoogleAuthProvider: IGoogleAuthProvider = new GoogleIdentityAuthProvider();

export function setGoogleAuthProvider(provider: IGoogleAuthProvider): void {
  activeGoogleAuthProvider = provider;
}

export const googleAuthService: IGoogleAuthProvider = {
  getConfigurationStatus: () => activeGoogleAuthProvider.getConfigurationStatus(),
  signInWithGoogle: () => activeGoogleAuthProvider.signInWithGoogle(),
};
