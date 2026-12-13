import { useRef, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { googleAuthService } from '@/services/googleAuthService';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/toastStore';
import { resolvePostAuthDestination } from '@/utils/authRedirect';
import { cn } from '@/utils/cn';

interface GoogleSignInButtonProps {
  label?: string;
  disabled?: boolean;
  returnTo?: string | null;
  className?: string;
}

/**
 * Official Google "G" multi-color logo SVG.
 */
function GoogleLogo({ className }: { className?: string }) {
  return (
    <svg
      className={cn('h-4 w-4 shrink-0', className)}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

/**
 * Production-ready Google Sign-In trigger with official G emblem, loading/disabled
 * states, duplicate-attempt guard, and honest configuration/error reporting.
 * Never simulates authentication success or bypasses auth guards.
 */
export function GoogleSignInButton({
  label = 'Continue with Google',
  disabled = false,
  returnTo = null,
  className,
}: GoogleSignInButtonProps) {
  const navigate = useNavigate();
  const authenticateWithGoogle = useAuthStore((s) => s.authenticateWithGoogle);
  const { toast } = useToast();

  const [isLoading, setIsLoading] = useState(false);
  const [errorState, setErrorState] = useState<{
    message: string;
    setupHint?: string;
  } | null>(null);

  const inFlightRef = useRef(false);

  const handleGoogleSignIn = async () => {
    if (disabled || isLoading || inFlightRef.current) return;

    inFlightRef.current = true;
    setIsLoading(true);
    setErrorState(null);

    try {
      const result = await googleAuthService.signInWithGoogle();

      if (!result.ok) {
        setErrorState({
          message: result.message,
          setupHint: result.setupHint,
        });
        toast({
          tone: result.code === 'NOT_CONFIGURED' ? 'warning' : 'error',
          title:
            result.code === 'NOT_CONFIGURED'
              ? 'Google Sign-In Setup Required'
              : 'Google Sign-In Failed',
          description: result.message,
        });
        return;
      }

      // Only authenticate and redirect after genuine Google verification succeeds
      const { user } = await authenticateWithGoogle(result.profile);
      const destination = resolvePostAuthDestination({
        requestedFrom: returnTo,
        onboardingCompleted: user.onboardingCompleted,
        roles: user.roles,
      });
      toast({
        tone: 'success',
        title: 'Signed in with Google',
        description: `Welcome, ${result.profile.fullName}.`,
      });
      navigate(destination, {
        replace: true,
        state:
          destination === '/onboarding' && returnTo
            ? { from: returnTo }
            : undefined,
      });
    } catch (err) {
      setErrorState({
        message:
          err instanceof Error && err.message
            ? err.message
            : 'An unexpected error interrupted Google Sign-In. Please try again.',
      });
    } finally {
      inFlightRef.current = false;
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <Button
        type="button"
        variant="outline"
        disabled={disabled || isLoading}
        onClick={handleGoogleSignIn}
        aria-busy={isLoading}
        className={cn(
          'h-11 w-full rounded-xl border-border bg-card font-medium text-foreground shadow-sm transition-all hover:border-primary/40 hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-primary/50',
          className
        )}
      >
        {isLoading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            <span>Connecting to Google...</span>
          </>
        ) : (
          <>
            <GoogleLogo />
            <span>{label}</span>
          </>
        )}
      </Button>

      {errorState && (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-800 dark:text-amber-200"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="space-y-1">
              <p className="font-semibold">{errorState.message}</p>
              {errorState.setupHint && (
                <p className="text-[11px] opacity-90">{errorState.setupHint}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
