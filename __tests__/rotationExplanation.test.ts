// Unit tests for src/features/workout/rotationExplanation.ts — the pure data
// shaping behind the "Why this workout" sheet (design_handoff_algo_why_rotation).
// No selection logic lives here, just reading back what already happened
// from `history`, so these tests stay DB-free like homeState.test.ts /
// rotation.test.ts.

import { getLastCompletedRotationKey, getRestDaysByRotationKey } from '../src/features/workout/rotationExplanation';
import type { CompletedSessionSummary } from '../src/features/workout/types';

function session(overrides: Partial<CompletedSessionSummary> & { muscleGroupNames: string[] }): CompletedSessionSummary {
  return {
    id: 1,
    startedAt: new Date(2026, 7, 1),
    endedAt: new Date(2026, 7, 1),
    mode: 'rotation',
    totalVolumeKg: 0,
    ...overrides,
  };
}

describe('getLastCompletedRotationKey', () => {
  test('matches the most recent session (history[0])', () => {
    const history = [session({ muscleGroupNames: ['chest', 'triceps'] }), session({ muscleGroupNames: ['lats', 'biceps'] })];
    expect(getLastCompletedRotationKey(history)).toBe('push');
  });

  test('returns null when there is no history yet', () => {
    expect(getLastCompletedRotationKey([])).toBeNull();
  });

  test('returns null when the most recent session matches no rotation entry', () => {
    expect(getLastCompletedRotationKey([session({ muscleGroupNames: ['forearms'] })])).toBeNull();
  });
});

describe('getRestDaysByRotationKey', () => {
  const now = new Date(2026, 7, 15);

  test('computes calendar days since each group\'s most recent completed session', () => {
    const history = [
      session({ id: 3, muscleGroupNames: ['quadriceps', 'hamstrings'], endedAt: new Date(2026, 7, 14) }), // legs, yesterday
      session({ id: 2, muscleGroupNames: ['lats', 'biceps'], endedAt: new Date(2026, 7, 10) }), // pull, 5 days ago
      session({ id: 1, muscleGroupNames: ['chest', 'triceps'], endedAt: new Date(2026, 7, 13) }), // push, 2 days ago
    ];

    expect(getRestDaysByRotationKey(history, now)).toEqual({ push: 2, pull: 5, legs: 1 });
  });

  test('uses the most recent (first-in-list) session per group when a group appears more than once', () => {
    const history = [
      session({ id: 2, muscleGroupNames: ['chest'], endedAt: new Date(2026, 7, 14) }), // push, yesterday — most recent
      session({ id: 1, muscleGroupNames: ['chest'], endedAt: new Date(2026, 7, 1) }), // push, 14 days ago — stale
    ];

    expect(getRestDaysByRotationKey(history, now).push).toBe(1);
  });

  test('a group never trained resolves to null, not a fabricated day count', () => {
    const history = [session({ muscleGroupNames: ['chest'], endedAt: new Date(2026, 7, 14) })];
    const result = getRestDaysByRotationKey(history, now);
    expect(result.pull).toBeNull();
    expect(result.legs).toBeNull();
  });

  test('falls back to startedAt when endedAt is null', () => {
    const history = [session({ muscleGroupNames: ['chest'], startedAt: new Date(2026, 7, 12), endedAt: null })];
    expect(getRestDaysByRotationKey(history, now).push).toBe(3);
  });

  test('no history at all leaves every group null', () => {
    expect(getRestDaysByRotationKey([], now)).toEqual({ push: null, pull: null, legs: null });
  });
});
