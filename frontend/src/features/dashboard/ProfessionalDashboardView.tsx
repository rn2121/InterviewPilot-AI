import { LearningStudioDashboard } from '@/features/dashboard/LearningStudioDashboard';
import type { PersonalizedWorkspaceResponse } from '@/services/workspaceService';

interface ProfessionalDashboardViewProps {
  workspace: PersonalizedWorkspaceResponse;
  onRefresh?: () => void;
  onWorkspaceRefresh?: () => void;
}

export function ProfessionalDashboardView({ workspace }: ProfessionalDashboardViewProps) {
  return <LearningStudioDashboard workspace={workspace} mode="PROFESSIONAL" />;
}
