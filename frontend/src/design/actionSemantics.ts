/**
 * Standardized 6-Color Semantic Action System across InterviewPilot AI.
 *
 * Enforces instant visual recognition of action intent in both Dark and Light modes:
 * 1. EXPLANATION / LEARN  -> Emerald / Green  (knowledge acquisition & core theory)
 * 2. REVISION             -> Amber / Yellow   (quick notes, recall & revision checks)
 * 3. PRACTICE             -> Purple / Violet  (DSA coding, exercises & hands-on labs)
 * 4. TEST / ASSESSMENT    -> Coral / Rose     (timed exams & knowledge checks — non-destructive)
 * 5. AI INTERVIEW         -> Cyan             (AI mock & managerial interviews)
 * 6. REPORTS / ANALYTICS  -> Indigo           (performance insights & scorecards)
 */
export type ActionSemanticKey = 'learn' | 'revision' | 'practice' | 'test' | 'interview' | 'reports';

export const ACTION_SEMANTICS = {
  learn: {
    label: 'Learn',
    card: 'border-emerald-500/30 bg-emerald-500/[0.06] hover:border-emerald-400/60',
    badge: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    button:
      'border border-emerald-500/45 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-500/25 hover:border-emerald-400/70',
    solidButton:
      'bg-emerald-600 text-white hover:bg-emerald-500 shadow-sm shadow-emerald-900/25',
    icon: 'text-emerald-600 dark:text-emerald-400',
    ringStroke: '#10b981',
  },
  revision: {
    label: 'Revision',
    card: 'border-amber-500/30 bg-amber-500/[0.06] hover:border-amber-400/60',
    badge: 'border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300',
    button:
      'border border-amber-500/45 bg-amber-500/15 text-amber-900 dark:text-amber-200 hover:bg-amber-500/25 hover:border-amber-400/70',
    solidButton:
      'bg-amber-500 text-slate-950 hover:bg-amber-400 shadow-sm shadow-amber-900/25',
    icon: 'text-amber-600 dark:text-amber-400',
    ringStroke: '#f59e0b',
  },
  practice: {
    label: 'Practice',
    card: 'border-violet-500/30 bg-violet-500/[0.06] hover:border-violet-400/60',
    badge: 'border-violet-500/35 bg-violet-500/15 text-violet-700 dark:text-violet-300',
    button:
      'border border-violet-500/45 bg-violet-500/15 text-violet-800 dark:text-violet-200 hover:bg-violet-500/25 hover:border-violet-400/70',
    solidButton:
      'bg-violet-600 text-white hover:bg-violet-500 shadow-sm shadow-violet-900/25',
    icon: 'text-violet-600 dark:text-violet-400',
    ringStroke: '#8b5cf6',
  },
  test: {
    label: 'Test',
    card: 'border-rose-500/30 bg-rose-500/[0.06] hover:border-rose-400/60',
    badge: 'border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-rose-300',
    button:
      'border border-rose-500/45 bg-rose-500/15 text-rose-800 dark:text-rose-200 hover:bg-rose-500/25 hover:border-rose-400/70',
    solidButton:
      'bg-rose-600 text-white hover:bg-rose-500 shadow-sm shadow-rose-900/25',
    icon: 'text-rose-600 dark:text-rose-400',
    ringStroke: '#f43f5e',
  },
  interview: {
    label: 'AI Interview',
    card: 'border-cyan-500/30 bg-cyan-500/[0.06] hover:border-cyan-400/60',
    badge: 'border-cyan-500/35 bg-cyan-500/15 text-cyan-800 dark:text-cyan-300',
    button:
      'border border-cyan-500/45 bg-cyan-500/15 text-cyan-900 dark:text-cyan-200 hover:bg-cyan-500/25 hover:border-cyan-400/70',
    solidButton:
      'bg-cyan-600 text-white hover:bg-cyan-500 shadow-sm shadow-cyan-900/25',
    icon: 'text-cyan-600 dark:text-cyan-400',
    ringStroke: '#06b6d4',
  },
  reports: {
    label: 'Reports & Analytics',
    card: 'border-indigo-500/30 bg-indigo-500/[0.06] hover:border-indigo-400/60',
    badge: 'border-indigo-500/35 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
    button:
      'border border-indigo-500/45 bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 hover:bg-indigo-500/25 hover:border-indigo-400/70',
    solidButton:
      'bg-indigo-600 text-white hover:bg-indigo-500 shadow-sm shadow-indigo-900/25',
    icon: 'text-indigo-600 dark:text-indigo-400',
    ringStroke: '#6366f1',
  },
} as const;

export function actionKindToSemantic(kind: string): ActionSemanticKey {
  switch (kind.toUpperCase()) {
    case 'LEARN':
      return 'learn';
    case 'REVISION':
      return 'revision';
    case 'PRACTICE':
      return 'practice';
    case 'TEST':
      return 'test';
    case 'INTERVIEW':
      return 'interview';
    case 'REPORTS':
      return 'reports';
    default:
      return 'learn';
  }
}

export function healthStatusStyle(status: string): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'STRONG':
    case 'COMPLETED':
      return {
        label: status === 'COMPLETED' ? 'Completed' : 'Strong',
        className: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
      };
    case 'GOOD_PROGRESS':
    case 'IN_PROGRESS':
      return {
        label: status === 'IN_PROGRESS' ? 'In Progress' : 'Good Progress',
        className: 'border-violet-500/35 bg-violet-500/15 text-violet-700 dark:text-violet-300',
      };
    case 'NEEDS_IMPROVEMENT':
      return {
        label: 'Needs Improvement',
        className: 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300',
      };
    default:
      return {
        label: 'Not Started',
        className: 'border-border bg-muted/40 text-muted-foreground',
      };
  }
}
