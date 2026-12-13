import * as React from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';

interface RouteErrorBoundaryInnerProps {
  children: React.ReactNode;
  resetKey: string;
  sectionLabel?: string;
  onNavigateDashboard: () => void;
}

interface RouteErrorBoundaryState {
  hasError: boolean;
}

/**
 * Route-level React Error Boundary that:
 * - Resets automatically when navigating to a different route (`resetKey`).
 * - Never exposes raw JS stack traces, internal server details, or secrets to users.
 * - Logs full diagnostic error context for developers in the console.
 * - Offers both "Try Again" and "Back to Dashboard" recovery actions.
 */
class RouteErrorBoundaryInner extends React.Component<
  RouteErrorBoundaryInnerProps,
  RouteErrorBoundaryState
> {
  constructor(props: RouteErrorBoundaryInnerProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): RouteErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error(
      `[RouteErrorBoundary] Render error in ${this.props.sectionLabel ?? this.props.resetKey}:`,
      error,
      info.componentStack
    );
  }

  componentDidUpdate(prevProps: RouteErrorBoundaryInnerProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="flex min-h-[420px] items-center justify-center p-6"
          data-testid="route-error-fallback"
        >
          <div className="w-full max-w-md rounded-2xl border border-rose-500/25 bg-card/90 p-8 text-center shadow-lg">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-semibold text-foreground">
              We hit a snag loading this view
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Something interrupted rendering this section. Your account data is safe — try
              reloading this view or return to your dashboard.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button type="button" variant="outline" size="sm" onClick={this.handleRetry}>
                <RefreshCw className="h-3.5 w-3.5" />
                Try Again
              </Button>
              <Button
                type="button"
                variant="gradient"
                size="sm"
                onClick={() => {
                  this.setState({ hasError: false });
                  this.props.onNavigateDashboard();
                }}
              >
                <Home className="h-3.5 w-3.5" />
                Back to Dashboard
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export function RouteErrorBoundary({
  children,
  sectionLabel,
}: {
  children: React.ReactNode;
  sectionLabel?: string;
}) {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <RouteErrorBoundaryInner
      resetKey={`${location.pathname}${location.search}`}
      sectionLabel={sectionLabel}
      onNavigateDashboard={() => navigate('/dashboard')}
    >
      {children}
    </RouteErrorBoundaryInner>
  );
}
