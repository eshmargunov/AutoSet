// Unit tests for src/features/workout/deload.ts — rule-based deload
// detection (ALGORITHM_ADDITIONS.md #3). Pure functions only; api.ts's
// integration with real queries/state is covered in workoutApi.test.ts.

import {
  DELOAD_FEEDBACK_STREAK,
  DELOAD_VOLUME_STREAK_WEEKS,
  detectDeloadNeed,
  isMonotonicDecline,
  oneRepMaxTrendsByExercise,
  type CompoundSetRow,
  type DeloadDetectionInputs,
} from '../src/features/workout/deload';

function makeInputs(o: Partial<DeloadDetectionInputs> = {}): DeloadDetectionInputs {
  return {
    weeklyVolumeStatusTrend: [],
    recentSessionFeedback: [],
    compoundOneRepMaxTrends: [],
    ...o,
  };
}

describe('isMonotonicDecline', () => {
  test('requires at least `streak` data points', () => {
    expect(isMonotonicDecline([10, 20], 3)).toBe(false);
    expect(isMonotonicDecline([], 3)).toBe(false);
  });

  test('true when the first `streak` entries strictly increase (newest-first = declining over time)', () => {
    expect(isMonotonicDecline([80, 90, 100], 3)).toBe(true);
  });

  test('false on a flat or improving trend (newest >= an older value)', () => {
    expect(isMonotonicDecline([100, 100, 100], 3)).toBe(false); // flat
    expect(isMonotonicDecline([100, 90, 80], 3)).toBe(false); // improving over time
  });

  test('only the first `streak` entries matter — an older dip past the window is ignored', () => {
    // Most recent 3 (100, 110, 120) are a decline; the 4th (older) value
    // being lower than expected shouldn't matter.
    expect(isMonotonicDecline([100, 110, 120, 50], 3)).toBe(true);
  });

  test('a single non-increasing pair anywhere in the window breaks the streak', () => {
    expect(isMonotonicDecline([100, 90, 120], 3)).toBe(false); // 100 !< 90
  });
});

describe('detectDeloadNeed', () => {
  test('no data at all does not trigger', () => {
    expect(detectDeloadNeed(makeInputs())).toBe(false);
  });

  describe('volume-based rule', () => {
    test('triggers when a majority of trained groups sit at over_mrv for DELOAD_VOLUME_STREAK_WEEKS consecutive weeks', () => {
      const overMajorityWeek: ('under_mev' | 'in_range' | 'near_mrv' | 'over_mrv')[] = [
        'over_mrv', 'over_mrv', 'in_range',
      ];
      const trend = Array.from({ length: DELOAD_VOLUME_STREAK_WEEKS }, () => overMajorityWeek);
      expect(detectDeloadNeed(makeInputs({ weeklyVolumeStatusTrend: trend }))).toBe(true);
    });

    test('does not trigger when only a minority of groups are over_mrv', () => {
      const minorityWeek: ('under_mev' | 'in_range' | 'near_mrv' | 'over_mrv')[] = [
        'over_mrv', 'in_range', 'in_range',
      ];
      const trend = Array.from({ length: DELOAD_VOLUME_STREAK_WEEKS }, () => minorityWeek);
      expect(detectDeloadNeed(makeInputs({ weeklyVolumeStatusTrend: trend }))).toBe(false);
    });

    test('does not trigger on fewer than DELOAD_VOLUME_STREAK_WEEKS weeks of data, even if the one week available is majority over_mrv', () => {
      const trend: 'over_mrv'[][] = [['over_mrv', 'over_mrv']];
      expect(detectDeloadNeed(makeInputs({ weeklyVolumeStatusTrend: trend }))).toBe(false);
    });

    test('a single non-over_mrv week within the streak breaks it', () => {
      const trend: ('over_mrv' | 'in_range')[][] = [
        ['over_mrv', 'over_mrv'],
        ['in_range', 'in_range'],
      ];
      expect(detectDeloadNeed(makeInputs({ weeklyVolumeStatusTrend: trend }))).toBe(false);
    });
  });

  describe('feedback-based rule', () => {
    test(`triggers on ${DELOAD_FEEDBACK_STREAK} consecutive 'poor' ratings`, () => {
      const feedback = Array.from({ length: DELOAD_FEEDBACK_STREAK }, () => 'poor' as const);
      expect(detectDeloadNeed(makeInputs({ recentSessionFeedback: feedback }))).toBe(true);
    });

    test('does not trigger when the streak is broken by a non-poor rating', () => {
      expect(detectDeloadNeed(makeInputs({ recentSessionFeedback: ['poor', 'average', 'poor'] }))).toBe(false);
    });

    test('unrated sessions (null) count as "not poor", breaking the streak', () => {
      expect(detectDeloadNeed(makeInputs({ recentSessionFeedback: ['poor', null] }))).toBe(false);
    });

    test('does not trigger on fewer than DELOAD_FEEDBACK_STREAK rated sessions', () => {
      expect(detectDeloadNeed(makeInputs({ recentSessionFeedback: ['poor'] }))).toBe(false);
    });
  });

  describe('regression-based rule', () => {
    test('triggers when any tracked compound exercise shows a monotonic 1RM decline', () => {
      const trends = [
        [100, 100, 100], // flat, fine
        [80, 90, 100], // declining — this one trips it
      ];
      expect(detectDeloadNeed(makeInputs({ compoundOneRepMaxTrends: trends }))).toBe(true);
    });

    test('does not trigger when no exercise has a full-length declining streak', () => {
      const trends = [
        [100, 100, 100],
        [100, 90, 95], // dipped then recovered — not a 3-session decline
      ];
      expect(detectDeloadNeed(makeInputs({ compoundOneRepMaxTrends: trends }))).toBe(false);
    });
  });

  test('rules combine with OR — any single rule is enough', () => {
    const onlyFeedback = makeInputs({ recentSessionFeedback: ['poor', 'poor'] });
    expect(detectDeloadNeed(onlyFeedback)).toBe(true);
  });
});

describe('oneRepMaxTrendsByExercise', () => {
  test('empty input yields an empty array', () => {
    expect(oneRepMaxTrendsByExercise([])).toEqual([]);
  });

  test('groups by exercise and takes the best (highest) 1RM per session', () => {
    const rows: CompoundSetRow[] = [
      // Session 3 (newest) for 'bench': two sets, best is 100kg x 8.
      { exerciseId: 'bench', sessionId: 3, weight: 100, reps: 8 },
      { exerciseId: 'bench', sessionId: 3, weight: 90, reps: 5 },
      // Session 2 for 'bench'.
      { exerciseId: 'bench', sessionId: 2, weight: 95, reps: 8 },
      // Session 1 (oldest) for 'bench'.
      { exerciseId: 'bench', sessionId: 1, weight: 90, reps: 8 },
    ];
    const trends = oneRepMaxTrendsByExercise(rows);
    expect(trends).toHaveLength(1);
    // Epley: 100*(1+8/30)=126.67, 95*(1+8/30)=120.33, 90*(1+8/30)=114.
    expect(trends[0][0]).toBeCloseTo(126.67, 1); // session 3 (newest) first
    expect(trends[0][1]).toBeCloseTo(120.33, 1);
    expect(trends[0][2]).toBeCloseTo(114, 1);
  });

  test('keeps distinct exercises as separate trends', () => {
    const rows: CompoundSetRow[] = [
      { exerciseId: 'bench', sessionId: 2, weight: 100, reps: 8 },
      { exerciseId: 'squat', sessionId: 2, weight: 140, reps: 5 },
      { exerciseId: 'bench', sessionId: 1, weight: 95, reps: 8 },
      { exerciseId: 'squat', sessionId: 1, weight: 130, reps: 5 },
    ];
    const trends = oneRepMaxTrendsByExercise(rows);
    expect(trends).toHaveLength(2);
    for (const trend of trends) expect(trend).toHaveLength(2);
  });

  test('preserves the caller-provided session order (assumed newest-first) rather than re-sorting', () => {
    // Deliberately out of numeric sessionId order — the function must trust
    // row order, not infer it from the id, same contract as
    // weightEstimation.ts's latestSessionSets.
    const rows: CompoundSetRow[] = [
      { exerciseId: 'bench', sessionId: 5, weight: 100, reps: 5 },
      { exerciseId: 'bench', sessionId: 2, weight: 90, reps: 5 },
    ];
    const trends = oneRepMaxTrendsByExercise(rows);
    expect(trends[0][0]).toBeGreaterThan(trends[0][1]); // session 5's 1RM first, as given
  });
});
