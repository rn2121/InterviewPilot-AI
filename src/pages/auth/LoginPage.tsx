import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Check, Info, Loader2 } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { GoogleSignInButton } from '@/features/auth/GoogleSignInButton';
import { PasswordInput } from '@/features/auth/PasswordInput';
import { AuthLayout } from '@/layouts/AuthLayout';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/toastStore';
import { resolvePostAuthDestination, sanitizeReturnPath } from '@/utils/authRedirect';
import { cn } from '@/utils/cn';

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  rememberMe: z.boolean().default(true),
});

type LoginValues = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const login = useAuthStore((s) => s.login);
  const { toast } = useToast();

  const requestedFrom = sanitizeReturnPath(
    (location.state as { from?: string } | null)?.from
  );

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
      rememberMe: true,
    },
  });

  const onSubmit = async (values: LoginValues) => {
    try {
      const signedInUser = await login(values.email, values.password, values.rememberMe);
      const destination = resolvePostAuthDestination({
        requestedFrom,
        onboardingCompleted: signedInUser.onboardingCompleted,
      });
      toast({
        tone: 'success',
        title: 'Welcome back',
        description: 'Signed in to your InterviewPilot AI workspace.',
      });
      navigate(destination, {
        replace: true,
        state:
          destination === '/onboarding' && requestedFrom
            ? { from: requestedFrom }
            : undefined,
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Sign in failed',
        description:
          err instanceof Error ? err.message : 'Invalid email or password. Please try again.',
      });
    }
  };

  return (
    <AuthLayout
      title="Welcome Back"
      subtitle="Continue your journey towards interview success."
      footer={
        <p className="text-xs text-muted-foreground">
          Don&apos;t have an account?{' '}
          <Link
            to="/signup"
            state={requestedFrom ? { from: requestedFrom } : undefined}
            className="font-semibold text-primary transition-colors hover:underline dark:text-[#A78BFA]"
          >
            Create an account
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {requestedFrom && (
          <div className="flex items-center gap-2 rounded-xl border border-primary/25 bg-primary/8 px-3 py-2 text-xs text-foreground">
            <Info className="h-3.5 w-3.5 shrink-0 text-primary" />
            <span className="truncate">
              Sign in to continue to{' '}
              <code className="font-mono text-[11px] text-primary dark:text-[#C4B5FD]">
                {requestedFrom}
              </code>
            </span>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="login-email">Email address</Label>
          <Input
            id="login-email"
            type="email"
            placeholder="you@company.com"
            autoComplete="email"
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
          <Label htmlFor="login-password">Password</Label>
          <PasswordInput
            id="login-password"
            placeholder="Enter your password"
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

        {/* Remember Me + Forgot Password Row */}
        <div className="flex items-center justify-between gap-3 pt-0.5">
          <Controller
            name="rememberMe"
            control={control}
            render={({ field }) => (
              <label
                htmlFor="login-remember"
                className="inline-flex cursor-pointer select-none items-center gap-2 text-xs text-muted-foreground hover:text-foreground"
              >
                <button
                  id="login-remember"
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
                <span>Remember me</span>
              </label>
            )}
          />

          <Link
            to="/forgot-password"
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
              Signing In...
            </>
          ) : (
            <>
              Sign In
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Button>

        {/* Visually Separated Divider */}
        <div className="relative py-2">
          <div className="absolute inset-0 flex items-center" aria-hidden="true">
            <span className="w-full border-t border-border" />
          </div>
          <div className="relative flex justify-center">
            <span className="bg-card px-3 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
              OR CONTINUE WITH
            </span>
          </div>
        </div>

        {/* Official Google Sign-In Integration */}
        <GoogleSignInButton
          label="Continue with Google"
          disabled={isSubmitting}
          returnTo={requestedFrom}
        />

        <p className="pt-1 text-center text-[11px] leading-relaxed text-muted-foreground">
          Frontend simulated email authentication active until a backend identity provider is connected.
        </p>
      </form>
    </AuthLayout>
  );
}
