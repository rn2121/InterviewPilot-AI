import { Loader2 } from 'lucide-react';
import { BrandLogo } from '@/components/common/BrandLogo';

/**
 * Full-screen theme-aware splash shown strictly while verifying an existing session
 * on startup so protected routes never flash before authentication completes.
 */
export function AuthLoadingScreen() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-screen w-full flex-col items-center justify-center gap-5 bg-background px-6 text-foreground"
    >
      <BrandLogo showTagline />
      <div className="flex items-center gap-2.5 rounded-full border border-border bg-card px-4 py-2 text-xs font-medium text-muted-foreground shadow-soft">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
        <span>Verifying session...</span>
      </div>
    </div>
  );
}
