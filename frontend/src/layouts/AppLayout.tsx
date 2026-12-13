import { Suspense, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import { PageSkeleton } from '@/components/common/States';
import { FloatingAiAssistant } from '@/features/assistant/FloatingAiAssistant';
import { Sidebar } from '@/layouts/Sidebar';
import { Topbar } from '@/layouts/Topbar';
import { useAppStore } from '@/store/appStore';
import { cn } from '@/utils/cn';

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const location = useLocation();

  return (
    <div className="min-h-screen studio-canvas-bg text-foreground">
      <Sidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />

      <div
        className={cn(
          'flex min-h-screen flex-col transition-all duration-200',
          collapsed ? 'lg:pl-[74px]' : 'lg:pl-[258px]'
        )}
      >
        <Topbar onOpenMobileMenu={() => setMobileOpen(true)} />
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 pb-20 sm:px-6 lg:px-8">
          <RouteErrorBoundary sectionLabel="Workspace">
            <Suspense fallback={<PageSkeleton />}>
              <div key={location.pathname} className="animate-page-enter">
                <Outlet />
              </div>
            </Suspense>
          </RouteErrorBoundary>
        </main>
      </div>

      {/* Contextual Workspace Helper Drawer (DSA Helper / Resume Lab / Personalized Roadmap) */}
      <FloatingAiAssistant />
    </div>
  );
}
