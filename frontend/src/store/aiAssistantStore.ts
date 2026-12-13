import { create } from 'zustand';
import type { ProgrammingLanguage } from '@/types';

export type AssistantTab = 'dsa' | 'resume' | 'roadmap';
export type DsaAssistMode = 'HINT' | 'APPROACH' | 'FULL_SOLUTION' | 'DEBUG';

export interface DsaEditorContext {
  problemId?: string;
  problemTitle?: string;
  problemStatement?: string;
  language?: ProgrammingLanguage;
  userCode?: string;
  customInput?: string;
  compilerOutput?: string;
  executionStatus?: string;
}

export interface PageContextSnapshot {
  moduleContext: string;
  route: string;
  topicTitle?: string;
  topicSummary?: string;
  problemId?: string;
}

interface AiAssistantState {
  open: boolean;
  activeTab: AssistantTab;
  dsaMode: DsaAssistMode;
  dsaContext: DsaEditorContext | null;
  pageContext: PageContextSnapshot | null;

  setOpen: (open: boolean) => void;
  setActiveTab: (tab: AssistantTab) => void;
  setPageContext: (ctx: PageContextSnapshot | null) => void;
  setDsaContext: (ctx: DsaEditorContext | null) => void;

  /** Open contextual helper directly into DSA Helper preloaded with editor code/error context */
  openDsaHelper: (ctx: DsaEditorContext, mode?: DsaAssistMode) => void;
  /** Open contextual helper directly into Resume Lab */
  openResumeLab: () => void;
  /** Open contextual helper directly into Personalized AI Roadmap */
  openRoadmapBuilder: () => void;
}

export const useAiAssistantStore = create<AiAssistantState>((set) => ({
  open: false,
  activeTab: 'dsa',
  dsaMode: 'HINT',
  dsaContext: null,
  pageContext: null,

  setOpen: (open) => set({ open }),
  setActiveTab: (activeTab) => set({ activeTab }),
  setPageContext: (pageContext) => set({ pageContext }),
  setDsaContext: (dsaContext) => set({ dsaContext }),

  openDsaHelper: (dsaContext, dsaMode = 'HINT') =>
    set({
      open: true,
      activeTab: 'dsa',
      dsaContext,
      dsaMode,
      pageContext: {
        moduleContext: 'DSA',
        route: window.location.pathname,
        topicTitle: dsaContext.problemTitle,
        problemId: dsaContext.problemId,
      },
    }),

  openResumeLab: () =>
    set({
      open: true,
      activeTab: 'resume',
    }),

  openRoadmapBuilder: () =>
    set({
      open: true,
      activeTab: 'roadmap',
    }),
}));
