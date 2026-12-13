import { ArrowLeft, Compass } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export default function NotFoundPage() {
  return (
    <div className="flex min-h-[65vh] flex-col items-center justify-center text-center px-4">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-card text-[#22D3EE]">
        <Compass className="h-7 w-7" />
      </div>
      <p className="font-mono text-xs font-semibold uppercase tracking-widest text-[#A78BFA]">
        404 · Route Not Found
      </p>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground">
        This page doesn’t exist in InterviewPilot AI
      </h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        The link may be outdated or misspelled. Jump back to your personalized Dashboard to continue
        preparing.
      </p>
      <Button asChild variant="gradient" className="mt-6">
        <Link to="/dashboard">
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </Link>
      </Button>
    </div>
  );
}
