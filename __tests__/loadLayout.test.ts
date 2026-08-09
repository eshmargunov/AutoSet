// Unit tests for src/features/workout/loadLayout.ts — the dumbbell/
// kettlebell implement-count heuristic that drives WeightHero's "per hand" /
// "one hand" caption and total-weight line (app/workout/[id]/index.tsx).

import { loadLayout } from '../src/features/workout/loadLayout';

function ex(id: string, equipment: string | null) {
  return { id, equipment };
}

describe('loadLayout', () => {
  test('non-dumbbell/kettlebell equipment returns null (no layout, no change to existing UI)', () => {
    expect(loadLayout(ex('Barbell_Squat', 'barbell'))).toBeNull();
    expect(loadLayout(ex('Leg_Press', 'machine'))).toBeNull();
    expect(loadLayout(ex('Seated_Cable_Rows', 'cable'))).toBeNull();
    expect(loadLayout(ex('Pushups', 'body only'))).toBeNull();
    expect(loadLayout(ex('Standing_Rope_Crunch', null))).toBeNull();
    expect(loadLayout(ex('Barbell_Curl', 'e-z curl bar'))).toBeNull();
  });

  test('explicit two-implement names resolve to implementCount 2', () => {
    expect(loadLayout(ex('Bent_Over_Two-Dumbbell_Row', 'dumbbell'))).toEqual({
      implementCount: 2,
      implementKey: 'dumbbell',
      perHand: true,
    });
    expect(loadLayout(ex('Two-Arm_Kettlebell_Military_Press', 'kettlebells'))).toEqual({
      implementCount: 2,
      implementKey: 'kettlebell',
      perHand: true,
    });
    expect(loadLayout(ex('Double_Kettlebell_Jerk', 'kettlebells'))?.implementCount).toBe(2);
    expect(loadLayout(ex('Front_Squats_With_Two_Kettlebells', 'kettlebells'))?.implementCount).toBe(2);
  });

  test('explicit one-implement names resolve to implementCount 1', () => {
    expect(loadLayout(ex('One-Arm_Dumbbell_Row', 'dumbbell'))).toEqual({
      implementCount: 1,
      implementKey: 'dumbbell',
      perHand: true,
    });
    expect(loadLayout(ex('Alternate_Hammer_Curl', 'dumbbell'))?.implementCount).toBe(1);
    expect(loadLayout(ex('One-Arm_Kettlebell_Swings', 'kettlebells'))?.implementCount).toBe(1);
    expect(loadLayout(ex('Single_Dumbbell_Raise', 'dumbbell'))?.implementCount).toBe(1);
  });

  test('a two-implement marker wins over a same-name one-implement marker', () => {
    // Contains both "Double_" (two) and "Alternating" (one) — the explicit
    // implement-count marker wins, since "alternating" only describes tempo.
    expect(loadLayout(ex('Double_Kettlebell_Alternating_Hang_Clean', 'kettlebells'))?.implementCount).toBe(2);
  });

  test('curated single-implement exceptions (no marker in the name)', () => {
    expect(loadLayout(ex('Goblet_Squat', 'kettlebells'))?.implementCount).toBe(1);
    expect(loadLayout(ex('Kettlebell_Turkish_Get-Up_Squat_style', 'kettlebells'))?.implementCount).toBe(1);
    expect(loadLayout(ex('Kettlebell_Windmill', 'kettlebells'))?.implementCount).toBe(1);
  });

  test('curated two-implement exception (no marker in the name)', () => {
    expect(loadLayout(ex('Plyo_Kettlebell_Pushups', 'kettlebells'))?.implementCount).toBe(2);
  });

  test('default for unmarked, non-excepted dumbbell/kettlebell names is 2 (paired press/row/curl)', () => {
    expect(loadLayout(ex('Dumbbell_Bench_Press', 'dumbbell'))?.implementCount).toBe(2);
    expect(loadLayout(ex('Hammer_Curls', 'dumbbell'))?.implementCount).toBe(2);
    expect(loadLayout(ex('Dumbbell_Shoulder_Press', 'dumbbell'))?.implementCount).toBe(2);
  });

  test('implementKey reflects the equipment field', () => {
    expect(loadLayout(ex('Dumbbell_Bench_Press', 'dumbbell'))?.implementKey).toBe('dumbbell');
    expect(loadLayout(ex('Kettlebell_Windmill', 'kettlebells'))?.implementKey).toBe('kettlebell');
  });
});
