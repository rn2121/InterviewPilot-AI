import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { BrandLogo } from '@/components/common/BrandLogo';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/features/auth/PasswordInput';
import { ApiClientError } from '@/services/apiClient';
import { type AdminMfaEnrollmentSetup, useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/toastStore';
import {
  isAdminPortalRole,
  resolveAdminPostAuthDestination,
  sanitizeReturnPath,
} from '@/utils/authRedirect';
import { cn } from '@/utils/cn';

const adminLoginSchema = z.object({
  email: z.string().trim().email('Enter a valid administrator email address'),
  password: z.string().min(6, 'Enter your password'),
  rememberMe: z.boolean().default(true),
});

type AdminLoginValues = z.infer<typeof adminLoginSchema>;

interface PendingMfaState {
  challengeToken: string;
  mfaSetupRequired: boolean;
  expiresInSeconds: number;
  rememberMe: boolean;
  enrollment?: AdminMfaEnrollmentSetup | null;
}

/**
 * Dedicated Enterprise Administrator Login Experience (`/admin/login`).
 *
 * Security & Separation Guarantees:
 * - Strictly separated from customer `/login` and `/signup`.
 * - No public account creation or customer Google registration controls.
 * - Authenticates exclusively via `POST /api/v1/admin/auth/login` and verifies
 *   database-authoritative admin roles (`ADMIN`, `SUPER_ADMIN`, `CONTENT_MANAGER`, `SUPPORT`).
 * - Supports backend-enforced RFC 6238 TOTP MFA verification, mandatory enrollment,
 *   and single-use recovery codes.
 */
export default function AdminLoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const currentUser = useAuthStore((s) => s.user);
  const currentRoles = useAuthStore((s) => s.roles);
  const adminLogin = useAuthStore((s) => s.adminLogin);
  const verifyAdminMfa = useAuthStore((s) => s.verifyAdminMfa);
  const logout = useAuthStore((s) => s.logout);
  const { toast } = useToast();

  const requestedFrom = sanitizeReturnPath(
    (location.state as { from?: string } | null)?.from
  );

  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingMfa, setPendingMfa] = useState<PendingMfaState | null>(null);
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [verifyingMfa, setVerifyingMfa] = useState(false);
  const [issuedRecoveryCodes, setIssuedRecoveryCodes] = useState<string[] | null>(null);
  const [postEnrollmentDestination, setPostEnrollmentDestination] = useState<string>('/admin');
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AdminLoginValues>({
    resolver: zodResolver(adminLoginSchema),
    defaultValues: {
      email: '',
      password: '',
      rememberMe: true,
    },
  });

  const activeRoles = currentUser?.roles ?? currentRoles ?? [];
  const isSignedInAsCustomerOnly =
    isAuthenticated && Boolean(currentUser) && !isAdminPortalRole(activeRoles);

  const onSubmitCredentials = async (values: AdminLoginValues) => {
    setAuthError(null);
    try {
      const res = await adminLogin(values.email, values.password, values.rememberMe);
      if (res.mfaRequired) {
        setPendingMfa({
          challengeToken: res.challengeToken,
          mfaSetupRequired: res.mfaSetupRequired,
          expiresInSeconds: res.challengeExpiresInSeconds,
          rememberMe: values.rememberMe,
          enrollment: res.enrollment ?? null,
        });
        setUseRecoveryCode(false);
        setOtpCode('');
        setRecoveryCode('');
        return;
      }

      const destination = resolveAdminPostAuthDestination({
        requestedFrom,
        roles: res.user.roles,
      });
      toast({
        tone: 'success',
        title: 'Administrator session verified',
        description: 'Signed in to the InterviewPilot Admin Portal.',
      });
      navigate(destination, { replace: true });
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Administrator sign-in failed. Verify your credentials and role permissions.';
      setAuthError(message);
    }
  };

  const onSubmitMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingMfa) return;
    setAuthError(null);

    if (!useRecoveryCode && !/^\d{6}$/.test(otpCode.replace(/[\s-]+/g, ''))) {
      setAuthError('Enter the 6-digit verification code from your authenticator app.');
      return;
    }
    if (useRecoveryCode && recoveryCode.trim().length < 8) {
      setAuthError('Enter a valid single-use recovery code.');
      return;
    }

    setVerifyingMfa(true);
    try {
      const result = await verifyAdminMfa({
        challengeToken: pendingMfa.challengeToken,
        code: useRecoveryCode ? undefined : otpCode,
        recoveryCode: useRecoveryCode ? recoveryCode : undefined,
        rememberMe: pendingMfa.rememberMe,
      });

      const destination = resolveAdminPostAuthDestination({
        requestedFrom,
        roles: result.user.roles,
      });

      if (result.recoveryCodes.length > 0) {
        setIssuedRecoveryCodes(result.recoveryCodes);
        setPostEnrollmentDestination(destination);
        toast({
          tone: 'success',
          title: 'Two-factor authentication enabled',
          description: 'Save your recovery codes before continuing to the Admin Portal.',
        });
        return;
      }

      toast({
        tone: 'success',
        title: 'MFA verified',
        description: 'Signed in to the InterviewPilot Admin Portal.',
      });
      navigate(destination, { replace: true });
    } catch (err) {
      const message =
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Verification code rejected. Please try again.';
      setAuthError(message);
    } finally {
      setVerifyingMfa(false);
    }
  };

  const handleCopy = async (text: string, target: 'secret' | 'recovery') => {
    try {
      await navigator.clipboard.writeText(text);
      if (target === 'secret') {
        setCopiedSecret(true);
        window.setTimeout(() => setCopiedSecret(false), 2000);
      } else {
        setCopiedRecovery(true);
        window.setTimeout(() => setCopiedRecovery(false), 2000);
      }
    } catch {
      toast({ tone: 'error', title: 'Unable to copy to clipboard' });
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-x-hidden bg-background text-foreground">
      {/* Subtle Enterprise Security Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_top_right,rgba(124,58,237,0.12),transparent_42%),radial-gradient(circle_at_bottom_left,rgba(79,70,229,0.08),transparent_40%)] dark:bg-[radial-gradient(circle_at_top_right,rgba(139,92,246,0.18),transparent_45%),radial-gradient(circle_at_bottom_left,rgba(30,41,59,0.55),transparent_45%)]"
      />

      {/* Top Header Bar */}
      <header className="relative z-20 flex items-center justify-between border-b border-border/70 bg-background/85 px-5 py-4 backdrop-blur-md sm:px-8">
        <div className="flex items-center gap-3">
          <BrandLogo />
          <span className="hidden h-5 w-px bg-border sm:inline-block" aria-hidden="true" />
          <Badge
            variant="default"
            className="hidden items-center gap-1.5 border border-primary/30 bg-primary/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-primary dark:text-[#C4B5FD] sm:inline-flex"
          >
            <ShieldCheck className="h-3 w-3" />
            Admin Portal
          </Badge>
        </div>

        <div className="flex items-center gap-2.5">
          <ThemeToggle showLabel />
        </div>
      </header>

      {/* Main Centered Security Card */}
      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: 'easeOut' }}
          className="w-full max-w-[440px] space-y-6"
        >
          {/* Security Identity Header */}
          <div className="space-y-2.5 text-center">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary shadow-sm dark:bg-primary/15 dark:text-[#C4B5FD]">
              {pendingMfa ? (
                <Smartphone className="h-6 w-6" />
              ) : (
                <ShieldCheck className="h-6 w-6" />
              )}
            </div>
            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary dark:text-[#A78BFA]">
                InterviewPilot Admin Portal
              </p>
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-[26px]">
                {issuedRecoveryCodes
                  ? 'Save Your Recovery Codes'
                  : pendingMfa
                    ? pendingMfa.mfaSetupRequired
                      ? 'Set Up Two-Factor Authentication'
                      : 'Two-Factor Verification'
                    : 'Administrator Sign In'}
              </h1>
              <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                {issuedRecoveryCodes
                  ? 'Store these single-use recovery codes securely. They will not be shown again.'
                  : pendingMfa
                    ? pendingMfa.mfaSetupRequired
                      ? 'Platform security policy requires TOTP MFA for administrator accounts.'
                      : 'Enter the 6-digit code from your authenticator app to complete sign-in.'
                    : 'Restricted to authorized platform administrators, content managers, and support staff.'}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-card/95 p-6 shadow-soft backdrop-blur sm:p-7">
            {/* Case 1: Signed in as a normal customer */}
            {isSignedInAsCustomerOnly ? (
              <div className="space-y-5 text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-sm font-bold text-foreground">
                    Standard Customer Account Active
                  </h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    You are currently signed in as{' '}
                    <span className="font-semibold text-foreground">{currentUser?.email}</span>,
                    which does not have administrator permissions.
                  </p>
                </div>
                <div className="flex flex-col gap-2.5">
                  <Button
                    type="button"
                    variant="gradient"
                    className="h-11 w-full rounded-xl"
                    onClick={() => navigate('/dashboard', { replace: true })}
                  >
                    Return to User Dashboard
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 w-full rounded-xl"
                    onClick={() => {
                      void logout().then(() => {
                        setAuthError(null);
                      });
                    }}
                  >
                    <LogOut className="h-4 w-4" />
                    Sign Out &amp; Use Admin Account
                  </Button>
                </div>
              </div>
            ) : issuedRecoveryCodes ? (
              /* Case 2: Mandatory MFA enrollment completed — show one-time recovery codes */
              <div className="space-y-5">
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                  <div className="flex items-center gap-2 font-semibold">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    Authenticator verified and MFA activated
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/40 p-3.5 font-mono text-xs">
                  {issuedRecoveryCodes.map((code) => (
                    <div
                      key={code}
                      className="rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-center font-semibold tracking-wider text-foreground"
                    >
                      {code}
                    </div>
                  ))}
                </div>

                <div className="flex flex-col gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 w-full rounded-xl"
                    onClick={() => void handleCopy(issuedRecoveryCodes.join('\n'), 'recovery')}
                  >
                    {copiedRecovery ? (
                      <>
                        <Check className="h-4 w-4 text-emerald-500" />
                        Copied Recovery Codes
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        Copy All Recovery Codes
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="gradient"
                    className="h-11 w-full rounded-xl font-semibold"
                    onClick={() => navigate(postEnrollmentDestination, { replace: true })}
                  >
                    Continue to Admin Portal
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ) : pendingMfa ? (
              /* Case 3: Real Backend TOTP MFA Verification / Enforced Enrollment Step */
              <form onSubmit={onSubmitMfa} className="space-y-4" noValidate>
                {authError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-destructive/35 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{authError}</span>
                  </div>
                )}

                {pendingMfa.mfaSetupRequired && pendingMfa.enrollment && (
                  <div className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-3.5 text-xs">
                    <p className="font-semibold text-foreground">
                      1. Add this key to your authenticator app (Google Authenticator, Authy, 1Password):
                    </p>
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2">
                      <code className="truncate font-mono text-xs font-bold tracking-wider text-primary dark:text-[#C4B5FD]">
                        {pendingMfa.enrollment.secret}
                      </code>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => void handleCopy(pendingMfa.enrollment!.secret, 'secret')}
                      >
                        {copiedSecret ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedSecret ? 'Copied' : 'Copy'}
                      </Button>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Issuer: <span className="font-medium text-foreground">{pendingMfa.enrollment.issuer}</span> · Account:{' '}
                      <span className="font-medium text-foreground">{pendingMfa.enrollment.accountName}</span>
                    </p>
                  </div>
                )}

                {!useRecoveryCode ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="admin-mfa-code">6-digit authenticator code</Label>
                    <Input
                      id="admin-mfa-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={7}
                      placeholder="000000"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      className="h-12 rounded-xl text-center font-mono text-lg tracking-[0.35em]"
                      autoFocus
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="admin-recovery-code">Single-use recovery code</Label>
                    <Input
                      id="admin-recovery-code"
                      type="text"
                      autoComplete="off"
                      placeholder="XXXX-XXXX-XX"
                      value={recoveryCode}
                      onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())}
                      className="h-11 rounded-xl text-center font-mono text-sm tracking-widest"
                      autoFocus
                    />
                  </div>
                )}

                <Button
                  type="submit"
                  variant="gradient"
                  className="h-11 w-full rounded-xl text-sm font-semibold"
                  disabled={verifyingMfa}
                >
                  {verifyingMfa ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Verifying...
                    </>
                  ) : (
                    <>
                      <KeyRound className="h-4 w-4" />
                      {pendingMfa.mfaSetupRequired ? 'Verify & Enable MFA' : 'Verify & Sign In'}
                    </>
                  )}
                </Button>

                <div className="flex items-center justify-between pt-1 text-xs">
                  {!pendingMfa.mfaSetupRequired ? (
                    <button
                      type="button"
                      onClick={() => {
                        setUseRecoveryCode((prev) => !prev);
                        setAuthError(null);
                      }}
                      className="font-semibold text-primary hover:underline dark:text-[#A78BFA]"
                    >
                      {useRecoveryCode ? 'Use 6-digit authenticator code' : 'Use a recovery code instead'}
                    </button>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">Step 2 of 2</span>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setPendingMfa(null);
                      setAuthError(null);
                    }}
                    className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back
                  </button>
                </div>
              </form>
            ) : (
              /* Case 4: Standard Admin Credentials Login Form */
              <form onSubmit={handleSubmit(onSubmitCredentials)} className="space-y-4" noValidate>
                {authError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-destructive/35 bg-destructive/10 px-3.5 py-2.5 text-xs leading-relaxed text-destructive"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{authError}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="admin-login-email">Administrator email</Label>
                  <Input
                    id="admin-login-email"
                    type="email"
                    placeholder="admin@interviewpilot.ai"
                    autoComplete="username"
                    aria-invalid={Boolean(errors.email)}
                    className="h-11 rounded-xl"
                    {...register('email')}
                  />
                  {errors.email && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {errors.email.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="admin-login-password">Password</Label>
                  <PasswordInput
                    id="admin-login-password"
                    placeholder="Enter administrator password"
                    autoComplete="current-password"
                    aria-invalid={Boolean(errors.password)}
                    className="h-11 rounded-xl"
                    {...register('password')}
                  />
                  {errors.password && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {errors.password.message}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 pt-0.5">
                  <Controller
                    name="rememberMe"
                    control={control}
                    render={({ field }) => (
                      <label
                        htmlFor="admin-login-remember"
                        className="inline-flex cursor-pointer select-none items-center gap-2 text-xs text-muted-foreground hover:text-foreground"
                      >
                        <button
                          id="admin-login-remember"
                          type="button"
                          role="checkbox"
                          aria-checked={field.value}
                          onClick={() => field.onChange(!field.value)}
                          className={cn(
                            'flex h-4 w-4 items-center justify-center rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            field.value
                              ? 'border-primary bg-primary text-white'
                              : 'border-input bg-[hsl(var(--input-surface))]'
                          )}
                        >
                          {field.value && <Check className="h-3 w-3 stroke-[3]" />}
                        </button>
                        <span>Keep session active</span>
                      </label>
                    )}
                  />

                  <Link
                    to="/forgot-password?portal=admin"
                    className="text-xs font-semibold text-primary transition-colors hover:underline dark:text-[#A78BFA]"
                  >
                    Forgot password?
                  </Link>
                </div>

                <Button
                  type="submit"
                  variant="gradient"
                  className="h-11 w-full rounded-xl text-sm font-semibold"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Authenticating...
                    </>
                  ) : (
                    <>
                      <Lock className="h-4 w-4" />
                      Sign In to Admin Portal
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>

                <div className="rounded-xl border border-border/70 bg-muted/35 px-3.5 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
                  All administrator authentication attempts, MFA checks, and privileged operations
                  are monitored and recorded in immutable security audit logs.
                </div>
              </form>
            )}
          </div>
        </motion.div>
      </main>

      {/* Minimal Security Footer */}
      <footer className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-5 py-4 text-[11px] text-muted-foreground sm:px-8">
        <span>© {new Date().getFullYear()} InterviewPilot AI · Administration</span>
        <span className="inline-flex items-center gap-1.5">
          <Lock className="h-3 w-3 text-primary" />
          Protected by RBAC &amp; Audit Logging
        </span>
      </footer>
    </div>
  );
}
