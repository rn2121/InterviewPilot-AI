import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { ProfessionalDashboardView } from '@/features/dashboard/ProfessionalDashboardView';
import { StudentDashboardView } from '@/features/dashboard/StudentDashboardView';
import { isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { workspaceService } from '@/services/workspaceService';
import { useAppStore } from '@/store/appStore';

/**
 * Personalized Career-Stage Dashboard.
 *
 * Delegates rendering strictly to the server-verified workspace mode:
 * - College Student      -> Focused, roadmap-first StudentDashboardView
 * - Working Professional -> Experience-calibrated ProfessionalDashboardView
 */
export default function DashboardPage() {
  const syncFromBackend = useAppStore((s) => s.syncFromBackend);
  const hasLiveBackend = isBackendApiEnabled() && Boolean(tokenStorage.get());

  const {
    data: workspace,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['workspace-dashboard'],
    queryFn: workspaceService.getPersonalizedDashboard,
    enabled: hasLiveBackend,
    staleTime: 30_000,
  });

  useEffect(() => {
    void syncFromBackend();
  }, [syncFromBackend]);

  if (isLoading) {
    return <PageSkeleton />;
  }

  if (isError || !workspace) {
    return (
      <ErrorState
        title="Unable to load your personalized workspace"
        description="We could not retrieve your career roadmap and progress right now. Please try again."
        onRetry={() => void refetch()}
      />
    );
  }

  if (workspace.workspaceMode === 'PROFESSIONAL') {
    return <ProfessionalDashboardView workspace={workspace} onRefresh={() => void refetch()} />;
  }

  return <StudentDashboardView workspace={workspace} onRefresh={() => void refetch()} />;
}
