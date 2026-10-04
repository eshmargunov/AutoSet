import {
  computeConsistencyPerWeek,
  computeStrengthDeltaPercent,
  computeWorkoutsInWindow,
  OVERVIEW_WINDOW_DAYS,
} from '../src/features/progress/overview';
import type { ExerciseStrengthTrend } from '../src/features/progress/types';
import type { CompletedSessionSummary } from '../src/features/workout/types';

const NOW = new Date(2026, 7, 15); // 15 Aug 2026
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000);

function trend(points: { daysAgo: number; oneRepMax: number }[]): ExerciseStrengthTrend {
  return {
    exerciseId: 'squat',
    exerciseName: 'Squat',
    points: points.map((p) => ({ sessionId: p.daysAgo, date: daysAgo(p.daysAgo), oneRepMax: p.oneRepMax })),
  };
}

function session(startedDaysAgo: number): CompletedSessionSummary {
  return { id: startedDaysAgo, startedAt: daysAgo(startedDaysAgo), endedAt: daysAgo(startedDaysAgo), mode: 'rotation', muscleGroupNames: [], totalVolumeKg: 0 };
}

describe('computeStrengthDeltaPercent', () => {
  test('averages the in-window % change across qualifying exercises', () => {
    const trends = [
      trend([{ daysAgo: 20, oneRepMax: 100 }, { daysAgo: 5, oneRepMax: 110 }]), // +10%
      trend([{ daysAgo: 25, oneRepMax: 50 }, { daysAgo: 3, oneRepMax: 55 }]), // +10%
    ];
    expect(computeStrengthDeltaPercent(trends, NOW)).toBeCloseTo(10, 5);
  });

  test('ignores points outside the window', () => {
    const trends = [trend([{ daysAgo: 60, oneRepMax: 200 }, { daysAgo: 20, oneRepMax: 100 }, { daysAgo: 5, oneRepMax: 110 }])];
    // Only the last two points (20 and 5 days ago) fall inside the 28-day window.
    expect(computeStrengthDeltaPercent(trends, NOW)).toBeCloseTo(10, 5);
  });

  test('an exercise with fewer than two in-window points does not count', () => {
    const trends = [trend([{ daysAgo: 60, oneRepMax: 200 }, { daysAgo: 50, oneRepMax: 210 }, { daysAgo: 5, oneRepMax: 110 }])];
    expect(computeStrengthDeltaPercent(trends, NOW)).toBeNull();
  });

  test('no strength trends at all -> null, not zero', () => {
    expect(computeStrengthDeltaPercent([], NOW)).toBeNull();
  });
});

describe('computeWorkoutsInWindow / computeConsistencyPerWeek', () => {
  test('counts only sessions within the rolling window', () => {
    const history = [session(2), session(10), session(20), session(OVERVIEW_WINDOW_DAYS + 5)];
    expect(computeWorkoutsInWindow(history, NOW)).toBe(3);
  });

  test('consistency is workouts-in-window over weeks-in-window, one decimal', () => {
    expect(computeConsistencyPerWeek(12)).toBe(3); // 12 / 4 weeks
    expect(computeConsistencyPerWeek(5)).toBe(1.3); // 5 / 4 = 1.25 -> rounds to 1.3
  });
});
