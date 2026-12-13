import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, CheckCircle2, Loader2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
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
import { sanitizeReturnPath } from '@/utils/authRedirect';

const signupSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Please enter your full name'),
    email: z.string().trim().email('Enter a valid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type SignupValues = z.infer<typeof signupSchema>;

export default function SignupPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const signup = useAuthStore((s) => s.signup);
  const { toast } = useToast();

  const requestedFrom = sanitizeReturnPath(
    (location.state as { from?: string } | null)?.from
  );

  const {
    register,
    watch,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      fullName: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  const pwd = watch('password') ?? '';
  const hasMinLen = pwd.length >= 8;
  const hasNumber = /\d/.test(pwd);

  const onSubmit = async (values: SignupValues) => {
    try {
      await signup({
        fullName: values.fullName,
        email: values.email,
        password: values.password,
      });
      toast({
        tone: 'success',
        title: 'Account created',
        description: 'Let’s personalize your InterviewPilot AI workspace.',
      });
      navigate('/onboarding', {
        replace: true,
        state: requestedFrom ? { from: requestedFrom } : undefined,
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Could not create account',
        description:
          err instanceof Error
            ? err.message
            : 'Registration failed. Please check your details and try again.',
      });
    }
  };

  return (
    <AuthLayout
      title="Create Your Account"
      subtitle="Build strong fundamentals, practice DSA & system design, and walk into interviews confident."
      footer={
        <p className="text-xs text-muted-foreground">
          Already have an account?{' '}
          <Link
            to="/login"
            state={requestedFrom ? { from: requestedFrom } : undefined}
            className="font-semibold text-primary transition-colors hover:underline dark:text-[#A78BFA]"
          >
            Sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="signup-name">Full name</Label>
          <Input
            id="signup-name"
            type="text"
            placeholder="Priya Sharma"
            autoComplete="name"
            aria-invalid={Boolean(errors.fullName)}
            className="h-11 rounded-xl"
            {...register('fullName')}
          />
          {errors.fullName && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {errors.fullName.message}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="signup-email">Email address</Label>
          <Input
            id="signup-email"
            type="email"
            placeholder="priya@company.com"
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
          <Label htmlFor="signup-password">Password</Label>
          <PasswordInput
            id="signup-password"
            placeholder="Minimum 8 characters"
            autoComplete="new-password"
            aria-invalid={Boolean(errors.password)}
            className="h-11 rounded-xl"
            {...register('password')}
          />
          {errors.password && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {errors.password.message}
            </p>
          )}
          {pwd.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
              <span
                className={
                  hasMinLen
                    ? 'inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400'
                    : 'inline-flex items-center gap-1 text-muted-foreground'
                }
              >
                <CheckCircle2 className="h-3 w-3" />
                8+ characters
              </span>
              <span
                className={
                  hasNumber
                    ? 'inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400'
                    : 'inline-flex items-center gap-1 text-muted-foreground'
                }
              >
                <CheckCircle2 className="h-3 w-3" />
                Includes a number
              </span>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="signup-confirm">Confirm password</Label>
          <PasswordInput
            id="signup-confirm"
            placeholder="Re-enter password"
            autoComplete="new-password"
            aria-invalid={Boolean(errors.confirmPassword)}
            className="h-11 rounded-xl"
            {...register('confirmPassword')}
          />
          {errors.confirmPassword && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {errors.confirmPassword.message}
            </p>
          )}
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
              Creating Account...
            </>
          ) : (
            <>
              Create Account
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Button>

        {/* Visually Separated Divider */}
        <div className="relative py-1.5">
          <div className="absolute inset-0 flex items-center" aria-hidden="true">
            <span className="w-full border-t border-border" />
          </div>
          <div className="relative flex justify-center">
            <span className="bg-card px-3 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
              OR CONTINUE WITH
            </span>
          </div>
        </div>

        {/* Official Google Sign-Up / Sign-In Integration */}
        <GoogleSignInButton
          label="Continue with Google"
          disabled={isSubmitting}
          returnTo={requestedFrom}
        />
      </form>
    </AuthLayout>
  );
}
