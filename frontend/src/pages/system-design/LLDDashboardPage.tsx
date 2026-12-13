import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  DesignStudioShell,
  type DesignStudioTab,
} from '@/features/system-design/DesignStudioShell';
import LLDConceptsPage from '@/pages/system-design/lld/LLDConceptsPage';
import LLDExampleDetailPage from '@/pages/system-design/lld/LLDExampleDetailPage';
import LLDExamplesPage from '@/pages/system-design/lld/LLDExamplesPage';
import LLDInterviewPrepPage from '@/pages/system-design/lld/LLDInterviewPrepPage';
import LLDPracticePage from '@/pages/system-design/lld/LLDPracticePage';

const VALID_TABS: DesignStudioTab[] = ['learning', 'practice', 'interview', 'questions'];

function parseTab(raw: string | null): DesignStudioTab {
  if (raw && (VALID_TABS as string[]).includes(raw)) {
    return raw as DesignStudioTab;
  }
  return 'learning';
}

export default function LLDDashboardPage() {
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
      track="LLD"
      title="Low-Level Design Learning Studio"
      description="Master object-oriented design step by step — from clean classes, SOLID principles, and UML diagrams to design patterns and real-world machine coding interviews."
      learnHighlights={[
        'OOP & SOLID Principles',
        'Class & Sequence UML Diagrams',
        'Creational, Structural & Behavioral Patterns',
        'Concurrency & Extensible Architecture',
      ]}
      activeTab={activeTab}
      onTabChange={handleTabChange}
    >
      {activeTab === 'learning' && <LLDConceptsPage embedded />}
      {activeTab === 'practice' && <LLDPracticePage embedded />}
      {activeTab === 'interview' && <LLDInterviewPrepPage embedded />}
      {activeTab === 'questions' &&
        (selectedQuestionSlug ? (
          <LLDExampleDetailPage
            embedded
            exampleSlug={selectedQuestionSlug}
            onBack={handleBackToQuestions}
          />
        ) : (
          <LLDExamplesPage embedded onSelectExample={handleOpenProblem} />
        ))}
    </DesignStudioShell>
  );
}
