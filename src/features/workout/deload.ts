// Rule-based deload detection (ALGORITHM_ADDITIONS.md #3 / ALGORITHM.md
// §1h) — explicitly rule-based, not ML: this app has nowhere near the data
// volume (single local user, MVP-stage) to fit anything, and a transparent
// rule is something the user can understand and override, which matters
// more for a fatigue/injury-adjacent recommendation than raw predictive
// accuracy would. Pure functions only, so detection logic is unit-testable
// without a database — src/features/workout/api.ts feeds these from real
// queries and owns the persisted user_deload_state row (see schema.ts).

import type { WorkoutFeedback } from './scoring';
import type { VolumeStatus } from './volumeLandmarks';
import { estimateOneRepMax } from './weightEstimation';

export type DeloadStatus = 'none' | 'recommended' | 'active';

// Majority of trained muscle groups sitting at over_mrv for this many
// consecutive weeks triggers the volume-based rule.
export const DELOAD_VOLUME_STREAK_WEEKS = 2;
// This many consecutive completed sessions rated 'poor' triggers the
// feedback-based rule — a streak, not a single bad session (that's already
// handled lighter-touch by scoring.ts's smoothFeedback, see ALGORITHM.md §1b).
export const DELOAD_FEEDBACK_STREAK = 2;
// A tracked compound lift's best-1RM declining across this many consecutive
// sessions of that exercise triggers the regression-based rule.
export const DELOAD_REGRESSION_STREAK = 3;
// How long an accepted deload stays 'active' before auto-resetting to 'none'.
export const DELOAD_ACTIVE_DURATION_DAYS = 7;
// How long a dismissed recommendation is snoozed before detection can
// re-flag the same still-true rule — a dismiss should mean "not now", not
// "ask me again in five seconds".
export const DELOAD_DISMISS_SNOOZE_DAYS = 3;

// True if `weekStatuses` (one VolumeStatus per actively-trained muscle group
// that week — untouched groups aren't included, so they can't dilute the
// majority) has more than half at 'over_mrv'.
function isMajorityOverMrv(weekStatuses: VolumeStatus[]): boolean {
  if (weekStatuses.length === 0) return false;
  const overCount = weekStatuses.filter((s) => s === 'over_mrv').length;
  return overCount > weekStatuses.length / 2;
}

// True if the first `streak` entries of `newestFirst` are strictly
// increasing (index 0 = newest = smallest) — i.e. the value has been
// declining, session over session, reading oldest-to-newest. Requires at
// least `streak` data points; a short history never counts as a decline.
export function isMonotonicDecline(newestFirst: number[], streak: number): boolean {
  if (newestFirst.length < streak) return false;
  for (let i = 0; i < streak - 1; i++) {
    if (!(newestFirst[i] < newestFirst[i + 1])) return false;
  }
  return true;
}

export type DeloadDetectionInputs = {
  // Newest week first. Each entry is that week's VolumeStatus per
  // actively-trained muscle group (see getWeeklyVolumeStatusTrend in api.ts).
  weeklyVolumeStatusTrend: VolumeStatus[][];
  // Newest session first. Unrated sessions (null/undefined) count as "not
  // poor" here — unlike scoring.ts's smoothFeedback, this rule wants a raw
  // streak of explicit 'poor' ratings, not a trend score.
  recentSessionFeedback: (WorkoutFeedback | null | undefined)[];
  // One array per tracked compound exercise, each newest-session-first —
  // see oneRepMaxTrendsByExercise below for how these get built from raw
  // logged sets.
  compoundOneRepMaxTrends: number[][];
};

/** Rule-based OR of all three deload triggers — see the module doc comment. */
export function detectDeloadNeed(inputs: DeloadDetectionInputs): boolean {
  const volumeFlag =
    inputs.weeklyVolumeStatusTrend.length >= DELOAD_VOLUME_STREAK_WEEKS &&
    inputs.weeklyVolumeStatusTrend.slice(0, DELOAD_VOLUME_STREAK_WEEKS).every(isMajorityOverMrv);

  const feedbackFlag =
    inputs.recentSessionFeedback.length >= DELOAD_FEEDBACK_STREAK &&
    inputs.recentSessionFeedback.slice(0, DELOAD_FEEDBACK_STREAK).every((f) => f === 'poor');

  const regressionFlag = inputs.compoundOneRepMaxTrends.some((trend) =>
    isMonotonicDecline(trend, DELOAD_REGRESSION_STREAK),
  );

  return volumeFlag || feedbackFlag || regressionFlag;
}

export type CompoundSetRow = { exerciseId: string; sessionId: number; weight: number; reps: number };

/**
 * Groups flat (exerciseId, sessionId, weight, reps) rows — as api.ts's
 * getCompoundOneRepMaxTrends queries them, ordered newest-session-first,
 * same convention as weightEstimation.ts's getLastSessionSets/
 * latestSessionSets — into one best-1RM-per-session trend per exercise,
 * each still newest-session-first. Pulled out as a pure function for the
 * same reason latestSessionSets/splitPreferences were: unit-testable
 * without a real database.
 */
export function oneRepMaxTrendsByExercise(rows: CompoundSetRow[]): number[][] {
  const sessionOrderByExercise = new Map<string, number[]>();
  const bestOneRmBySessionByExercise = new Map<string, Map<number, number>>();

  for (const row of rows) {
    let sessionOrder = sessionOrderByExercise.get(row.exerciseId);
    if (!sessionOrder) {
      sessionOrder = [];
      sessionOrderByExercise.set(row.exerciseId, sessionOrder);
    }
    let bySession = bestOneRmBySessionByExercise.get(row.exerciseId);
    if (!bySession) {
      bySession = new Map();
      bestOneRmBySessionByExercise.set(row.exerciseId, bySession);
    }
    if (!bySession.has(row.sessionId)) sessionOrder.push(row.sessionId);

    const oneRm = estimateOneRepMax(row.weight, row.reps);
    bySession.set(row.sessionId, Math.max(bySession.get(row.sessionId) ?? 0, oneRm));
  }

  const trends: number[][] = [];
  for (const [exerciseId, sessionOrder] of sessionOrderByExercise) {
    const bySession = bestOneRmBySessionByExercise.get(exerciseId)!;
    trends.push(sessionOrder.map((sessionId) => bySession.get(sessionId)!));
  }
  return trends;
}
