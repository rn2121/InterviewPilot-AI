import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  DesignStudioShell,
  type DesignStudioTab,
} from '@/features/system-design/DesignStudioShell';
import HLDConceptsPage from '@/pages/system-design/hld/HLDConceptsPage';
import HLDExampleDetailPage from '@/pages/system-design/hld/HLDExampleDetailPage';
import HLDExamplesPage from '@/pages/system-design/hld/HLDExamplesPage';
import HLDInterviewPrepPage from '@/pages/system-design/hld/HLDInterviewPrepPage';
import HLDPracticePage from '@/pages/system-design/hld/HLDPracticePage';

const VALID_TABS: DesignStudioTab[] = ['learning', 'practice', 'interview', 'questions'];

function parseTab(raw: string | null): DesignStudioTab {
  if (raw && (VALID_TABS as string[]).includes(raw)) {
    return raw as DesignStudioTab;
  }
  return 'learning';
}

export default function HLDDashboardPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<DesignStudioTab>(() => parseTab(searchParams.get('tab')));
  const [selectedQuestionSlug, setSelectedQuestionSlug] = useState<string | null>(
    () => searchParams.get('problem')
  );

  useEffect(() => {
    const paramTab = parseTab(searchParams.get('tab'));
    if (paramTab !== activeTab) {
      setActiveTab(paramTab);
    }
    const prob = searchParams.get('problem');
    setSelectedQuestionSlug(prob);
  }, [searchParams]);

  const handleTabChange = (nextTab: DesignStudioTab) => {
    setActiveTab(nextTab);
    setSelectedQuestionSlug(null);
    const nextParams = new URLSearchParams();
    nextParams.set('tab', nextTab);
    setSearchParams(nextParams, { replace: true });
  };

  const handleOpenProblem = (slug: string) => {
    setSelectedQuestionSlug(slug);
    const nextParams = new URLSearchParams();
    nextParams.set('tab', 'questions');
    nextParams.set('problem', slug);
    setSearchParams(nextParams, { replace: false });
  };

  const handleBackToQuestions = () => {
    setSelectedQuestionSlug(null);
    const nextParams = new URLSearchParams();
    nextParams.set('tab', 'questions');
    setSearchParams(nextParams, { replace: true });
  };

  return (
    <DesignStudioShell
      track="HLD"
      title="High-Level Design Learning Studio"
      description="Learn how large-scale distributed systems work in plain English — from API gateways, caching, and database sharding to event-driven architecture and real-world system design interviews."
      learnHighlights={[
        'Microservices, API Gateway & Load Balancing',
        'Caching, CDN, SQL/NoSQL & Sharding',
        'Message Queues, CAP & Fault Tolerance',
        'Scalability, Observability & Trade-offs',
      ]}
      activeTab={activeTab}
      onTabChange={handleTabChange}
    >
      {activeTab === 'learning' && <HLDConceptsPage embedded />}
      {activeTab === 'practice' && <HLDPracticePage embedded />}
      {activeTab === 'interview' && <HLDInterviewPrepPage embedded />}
      {activeTab === 'questions' &&
        (selectedQuestionSlug ? (
          <HLDExampleDetailPage
            embedded
            exampleSlug={selectedQuestionSlug}
            onBack={handleBackToQuestions}
          />
        ) : (
          <HLDExamplesPage embedded onSelectExample={handleOpenProblem} />
        ))}
    </DesignStudioShell>
  );
}
