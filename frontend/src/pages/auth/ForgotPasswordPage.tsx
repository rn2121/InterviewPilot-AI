import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ArrowRight, CheckCircle2, Mail } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AuthLayout } from '@/layouts/AuthLayout';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/toastStore';

const forgotSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
});

type ForgotValues = z.infer<typeof forgotSchema>;

export default function ForgotPasswordPage() {
  const [searchParams] = useSearchParams();
  const isAdminPortal = searchParams.get('portal') === 'admin';
  const backToLoginPath = isAdminPortal ? '/admin/login' : '/login';
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [devTokenHint, setDevTokenHint] = useState<string | null>(null);
  const requestPasswordReset = useAuthStore((s) => s.requestPasswordReset);
  const { toast } = useToast();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotValues>({
    resolver: zodResolver(forgotSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (values: ForgotValues) => {
    try {
      const res = await requestPasswordReset(values.email);
      setSubmittedEmail(values.email);
      setDevTokenHint(res.devTokenHint ?? null);
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Recovery request failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  return (
    <AuthLayout
      title="Forgot Your Password?"
      subtitle="Enter the email linked to your InterviewPilot AI account to generate a recovery link."
      footer={
        <Link
          to={backToLoginPath}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {isAdminPortal ? 'Back to Admin Sign In' : 'Back to Sign In'}
        </Link>
      }
    >
      {submittedEmail ? (
        <div className="space-y-5 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-bold text-foreground">Recovery Link Ready</h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              If an account exists for{' '}
              <span className="font-semibold text-foreground">{submittedEmail}</span>, a simulated
              password recovery token has been prepared for this frontend workspace.
            </p>
          </div>
          <div className="flex flex-col gap-2.5 pt-1">
            <Button asChild variant="gradient" className="h-11 w-full rounded-xl">
              <Link
                to={
                  devTokenHint
                    ? `/reset-password?token=${encodeURIComponent(devTokenHint)}${isAdminPortal ? '&portal=admin' : ''}`
                    : isAdminPortal
                      ? '/reset-password?portal=admin'
                      : '/reset-password'
                }
              >
                Proceed to Reset Password
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-10 w-full rounded-xl"
              onClick={() => setSubmittedEmail(null)}
            >
              Try a Different Email
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="forgot-email">Email address</Label>
            <Input
              id="forgot-email"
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

          <Button
            type="submit"
            variant="gradient"
            className="h-11 w-full rounded-xl text-sm font-semibold"
            disabled={isSubmitting}
          >
            <Mail className="h-4 w-4" />
            Send Recovery Link
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
