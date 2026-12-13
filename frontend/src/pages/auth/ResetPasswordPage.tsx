import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, CheckCircle2, KeyRound } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/features/auth/PasswordInput';
import { AuthLayout } from '@/layouts/AuthLayout';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/toastStore';

const resetSchema = z
  .object({
    token: z.string().trim().optional(),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type ResetValues = z.infer<typeof resetSchema>;

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isAdminPortal = searchParams.get('portal') === 'admin';
  const loginPath = isAdminPortal ? '/admin/login' : '/login';
  const resetPassword = useAuthStore((s) => s.resetPassword);
  const { toast } = useToast();

  const {
    register,
    watch,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetValues>({
    resolver: zodResolver(resetSchema),
    defaultValues: {
      token: searchParams.get('token') ?? '',
      password: '',
      confirmPassword: '',
    },
  });

  const pwd = watch('password') ?? '';
  const hasMinLen = pwd.length >= 8;
  const hasNumber = /\d/.test(pwd);

  const onSubmit = async (values: ResetValues) => {
    try {
      await resetPassword(values.token || searchParams.get('token') || '', values.password);
      toast({
        tone: 'success',
        title: 'Password updated',
        description: 'Sign in with your new credentials.',
      });
      navigate(loginPath);
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Password reset failed',
        description:
          err instanceof Error ? err.message : 'Invalid or expired password reset token.',
      });
    }
  };

  return (
    <AuthLayout
      title="Set a New Password"
      subtitle="Choose a strong password to protect your InterviewPilot AI account."
      footer={
        <Link
          to={loginPath}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {isAdminPortal ? 'Return to Admin Sign In' : 'Return to Sign In'}
        </Link>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="reset-token">Recovery token</Label>
          <Input
            id="reset-token"
            type="text"
            placeholder="Paste recovery token from email"
            className="h-11 rounded-xl font-mono text-xs"
            {...register('token')}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="reset-password">New password</Label>
          <PasswordInput
            id="reset-password"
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
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="reset-confirm">Confirm new password</Label>
          <PasswordInput
            id="reset-confirm"
            placeholder="Repeat new password"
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

        <div className="space-y-1.5 rounded-xl border border-border bg-muted/50 p-3.5 text-xs">
          <div
            className={
              hasMinLen
                ? 'flex items-center gap-2 font-medium text-emerald-600 dark:text-emerald-400'
                : 'flex items-center gap-2 text-muted-foreground'
            }
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            At least 8 characters
          </div>
          <div
            className={
              hasNumber
                ? 'flex items-center gap-2 font-medium text-emerald-600 dark:text-emerald-400'
                : 'flex items-center gap-2 text-muted-foreground'
            }
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            Contains at least one number
          </div>
        </div>

        <Button
          type="submit"
          variant="gradient"
          className="h-11 w-full rounded-xl text-sm font-semibold"
          disabled={isSubmitting}
        >
          <KeyRound className="h-4 w-4" />
          Save New Password
        </Button>
      </form>
    </AuthLayout>
  );
}
