// Pure helpers behind the Progress screen's Overview row (design handoff
// §21/§22) — "am I improving?" answered before the detailed strength/volume
// analysis below it. Kept pure/DB-free (like deload.ts's detection rules)
// so the aggregation itself is unit-testable without a database; the hook
// (useProgressDashboard.ts) supplies real data.
import type { CompletedSessionSummary } from '@/features/workout/types';

import type { ExerciseStrengthTrend } from './types';

export const OVERVIEW_WINDOW_DAYS = 28;

function windowStartMs(now: Date): number {
  return now.getTime() - OVERVIEW_WINDOW_DAYS * 24 * 60 * 60 * 1000;
}

// Average, across compound exercises with at least two estimated-1RM points
// inside the window, of that exercise's own % change from its earliest to
// its latest point in the window — null when nothing qualifies (e.g. a new
// install, or everything tracked was only ever logged once recently).
// `trend.points` arrives oldest-first (see getStrengthTrends), so filtering
// to the window preserves that order.
export function computeStrengthDeltaPercent(strengthTrends: ExerciseStrengthTrend[], now: Date): number | null {
  const since = windowStartMs(now);
  const deltas: number[] = [];

  for (const trend of strengthTrends) {
    const inWindow = trend.points.filter((point) => point.date.getTime() >= since);
    if (inWindow.length < 2) continue;
    const first = inWindow[0].oneRepMax;
    const last = inWindow[inWindow.length - 1].oneRepMax;
    if (first <= 0) continue;
    deltas.push(((last - first) / first) * 100);
  }

  if (deltas.length === 0) return null;
  return deltas.reduce((sum, delta) => sum + delta, 0) / deltas.length;
}

// Completed sessions within the window — a rolling window rather than
// strict calendar weeks, so a mid-week glance never reads as an
// artificially low "1 workout this week" right after a Monday reset.
export function computeWorkoutsInWindow(history: CompletedSessionSummary[], now: Date): number {
  const since = windowStartMs(now);
  return history.filter((session) => session.startedAt.getTime() >= since).length;
}

// Simple weeks-in-window average — one decimal, matches the "3.0 / week"
// framing from the design handoff's mock.
export function computeConsistencyPerWeek(workoutsInWindow: number): number {
  return Math.round((workoutsInWindow / (OVERVIEW_WINDOW_DAYS / 7)) * 10) / 10;
}
