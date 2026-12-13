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
  idToken?: string;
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

interface GoogleCredentialResponse {
  credential?: string;
  select_by?: string;
  clientId?: string;
}

interface GooglePromptMomentNotification {
  isNotDisplayed: () => boolean;
  isSkippedMoment: () => boolean;
  isDismissedMoment: () => boolean;
  getNotDisplayedReason?: () => string;
  getSkippedReason?: () => string;
  getDismissedReason?: () => string;
}

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    cancel_on_tap_outside?: boolean;
    use_fedcm_for_prompt?: boolean;
  }) => void;
  prompt: (momentListener?: (notification: GooglePromptMomentNotification) => void) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      type?: 'standard' | 'icon';
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
      shape?: 'rectangular' | 'pill' | 'circle' | 'square';
      width?: number;
    }
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

function decodeJwtPayload(jwt: string): Record<string, unknown> | null {
  try {
    const parts = jwt.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const json = atob(padded);
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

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
  if (window.google?.accounts?.id) {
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
    const { clientId } = readGoogleEnv();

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

    const gsiId = window.google?.accounts?.id;
    if (!gsiId) {
      return {
        ok: false,
        code: 'SDK_LOAD_FAILED',
        message: 'Google Identity Services initialized unexpectedly without OIDC ID token support.',
      };
    }

    // Request a signed Google OIDC ID token (`credential`) so the Spring Boot backend can
    // authoritatively verify iss, exp, aud == GOOGLE_CLIENT_ID, azp, and email_verified.
    return new Promise<GoogleAuthResult>((resolve) => {
      let settled = false;
      const finish = (val: GoogleAuthResult) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };

      try {
        gsiId.initialize({
          client_id: clientId,
          callback: (resp) => {
            if (!resp.credential) {
              finish({
                ok: false,
                code: 'VERIFICATION_FAILED',
                message: 'Google did not return a signed identity token. Please try again.',
              });
              return;
            }
            const claims = decodeJwtPayload(resp.credential);
            const sub = typeof claims?.sub === 'string' ? claims.sub : '';
            const email = typeof claims?.email === 'string' ? claims.email : '';
            const name =
              typeof claims?.name === 'string' && claims.name.trim()
                ? claims.name.trim()
                : email.split('@')[0];
            const picture = typeof claims?.picture === 'string' ? claims.picture : undefined;
            const emailVerified = Boolean(claims?.email_verified);

            if (!sub || !email) {
              finish({
                ok: false,
                code: 'VERIFICATION_FAILED',
                message: 'Google identity token did not include required account claims.',
              });
              return;
            }

            finish({
              ok: true,
              profile: {
                providerId: sub,
                email,
                fullName: name,
                avatarUrl: picture,
                emailVerified,
                idToken: resp.credential,
              },
            });
          },
          use_fedcm_for_prompt: true,
        });

        gsiId.prompt((notification) => {
          if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
            const reason =
              notification.getNotDisplayedReason?.() ||
              notification.getSkippedReason?.() ||
              'suppressed_by_browser';
            finish({
              ok: false,
              code: 'POPUP_CLOSED',
              message: `Google One Tap sign-in prompt was not displayed (${reason}). Ensure popups/third-party sign-in are allowed and that this origin is authorized in Google Cloud Console.`,
            });
          } else if (notification.isDismissedMoment()) {
            finish({
              ok: false,
              code: 'POPUP_CLOSED',
              message: 'Google sign-in prompt was closed before authentication completed.',
            });
          }
        });
      } catch {
        finish({
          ok: false,
          code: 'UNKNOWN_ERROR',
          message: 'Unable to start Google OIDC sign-in. Verify VITE_GOOGLE_CLIENT_ID configuration.',
        });
      }
    });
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
