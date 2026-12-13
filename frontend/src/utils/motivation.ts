/**
 * Contextual, non-repetitive motivational message engine for InterviewPilot AI.
 *
 * Principles:
 * - Encourages learners warmly without being childish or distracting.
 * - Strictly contextual (driven by actual user progress, time of day, or attempt outcome).
 * - Never shames users for missed goals or 0-day streaks.
 * - Never invents fake progress or fake achievements.
 */

const DASHBOARD_MESSAGES = [
  "You're making progress. Keep going!",
  'Your future self will thank you for today’s effort.',
  'Consistency beats perfection. One step at a time.',
  'Every problem you solve makes you stronger.',
] as const;

const DSA_SOLVED_MESSAGES = [
  'Great job! Another problem mastered.',
  "You're getting better with every attempt.",
  'Small wins create big achievements.',
] as const;

const DSA_STRUGGLE_MESSAGES = [
  "Don't worry. Every developer struggles with new concepts.",
  'Take a hint, understand the approach, and try again.',
  "Progress isn't always fast, but every attempt counts.",
] as const;

const TOPIC_COMPLETED_MESSAGES = [
  "Topic completed! You're one step closer to your goal.",
  'Excellent progress. Ready for the next challenge?',
] as const;

const DAILY_GOALS_MESSAGES = [
  "Amazing work! You've completed today's learning goals.",
  "You showed up today. That's what matters.",
] as const;

const lastIndexByBucket = new Map<string, number>();

function pickNextNonRepeating(bucket: string, pool: readonly string[], seedHint = 0): string {
  const prev = lastIndexByBucket.get(bucket);
  let idx = Math.abs(seedHint) % pool.length;
  if (prev !== undefined && idx === prev) {
    idx = (prev + 1) % pool.length;
  }
  lastIndexByBucket.set(bucket, idx);
  return pool[idx];
}

export function getTimeOfDayGreeting(now = new Date()): string {
  const hr = now.getHours();
  if (hr < 12) return 'Good Morning';
  if (hr < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export function getDashboardMotivation(params: {
  problemsSolved: number;
  streakDays: number;
  overallPercent: number;
}): string {
  if (params.problemsSolved === 0 && params.overallPercent === 0) {
    return 'Every great engineering career starts with one focused step. Pick your first topic below.';
  }
  if (params.streakDays >= 3) {
    return pickNextNonRepeating('dashboard', DASHBOARD_MESSAGES, params.streakDays);
  }
  return pickNextNonRepeating(
    'dashboard',
    DASHBOARD_MESSAGES,
    params.problemsSolved + new Date().getDate()
  );
}

export function getDsaOutcomeMotivation(accepted: boolean, attemptSeed = 0): string {
  if (accepted) {
    return pickNextNonRepeating('dsa_solved', DSA_SOLVED_MESSAGES, attemptSeed);
  }
  return pickNextNonRepeating('dsa_struggle', DSA_STRUGGLE_MESSAGES, attemptSeed);
}

export function getTopicCompletedMotivation(completedCount = 0): string {
  return pickNextNonRepeating('topic_done', TOPIC_COMPLETED_MESSAGES, completedCount);
}

export function getDailyGoalMotivation(completedCount: number, totalCount: number): string {
  if (totalCount > 0 && completedCount >= totalCount) {
    return pickNextNonRepeating('daily_goals', DAILY_GOALS_MESSAGES, completedCount);
  }
  if (completedCount > 0) {
    return `${completedCount} of ${totalCount} tasks done today — steady momentum builds confidence.`;
  }
  return 'Start with one small task below to kick off today’s session.';
}
