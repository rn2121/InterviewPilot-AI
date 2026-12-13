import { LearningStudioDashboard } from '@/features/dashboard/LearningStudioDashboard';
import type { PersonalizedWorkspaceResponse } from '@/services/workspaceService';

interface StudentDashboardViewProps {
  workspace: PersonalizedWorkspaceResponse;
  onRefresh?: () => void;
  onWorkspaceRefresh?: () => void;
}

export function StudentDashboardView({ workspace }: StudentDashboardViewProps) {
  return <LearningStudioDashboard workspace={workspace} mode="STUDENT" />;
}
