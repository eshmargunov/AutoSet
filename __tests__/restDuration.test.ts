// Unit tests for src/features/workout/restDuration.ts — the goal/mechanic
// aware rest-timer duration (ALGORITHM.md §1f), replacing the old
// flat 60s regardless of goal or exercise type.

import { estimateRestSeconds } from '../src/features/workout/restDuration';

describe('estimateRestSeconds', () => {
  test('strength rests longer than hypertrophy, which rests longer than endurance, for compound work', () => {
    const strength = estimateRestSeconds('strength', 'compound');
    const hypertrophy = estimateRestSeconds('hypertrophy', 'compound');
    const endurance = estimateRestSeconds('endurance', 'compound');
    expect(strength).toBeGreaterThan(hypertrophy);
    expect(hypertrophy).toBeGreaterThan(endurance);
  });

  test('isolation work rests less than compound work, for strength and endurance', () => {
    for (const goal of ['strength', 'endurance'] as const) {
      expect(estimateRestSeconds(goal, 'isolation')).toBeLessThan(estimateRestSeconds(goal, 'compound'));
    }
  });

  test('null mechanic (bodyweight-style exercises with no mechanic tag) is treated as compound', () => {
    expect(estimateRestSeconds('hypertrophy', null)).toBe(estimateRestSeconds('hypertrophy', 'compound'));
  });

  test('hypertrophy stays flat at the old DEFAULT_REST_SECONDS (60s) regardless of mechanic', () => {
    expect(estimateRestSeconds('hypertrophy', 'isolation')).toBe(60);
    expect(estimateRestSeconds('hypertrophy', 'compound')).toBe(60);
    expect(estimateRestSeconds('hypertrophy', null)).toBe(60);
  });
});
