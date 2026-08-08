// Unit tests for src/features/workout/weightEstimation.ts — the
// starting-weight and target-sets/reps estimators, both of which are
// autoregulated by the previous session's poor/average/excellent feedback
// (see ALGORITHM.md §1b).

import type { FitnessLevel } from '../src/features/profile/types';
import {
  estimateProgressedWeightKg,
  estimateStartingWeightKg,
  estimateTargetSetsReps,
  latestSessionSets,
  type EstimationInput,
  type LoggedSet,
  type UserBody,
} from '../src/features/workout/weightEstimation';

// heightCm/weightKg chosen so BMI is exactly 23 -> the build-adjustment
// factor in both estimators clamps to 1, isolating the effect under test
// (feedback, level, equipment...) from the BMI-based build adjustment.
// gender: 'male' and birthDate landing in the 20-40 neutral band both carry
// a 1x multiplier, so the existing numeric assertions below are unaffected
// unless a test explicitly overrides them.
// goal: 'hypertrophy' — the onboarding default and, not coincidentally, the
// only BASE_SETS_REPS column unchanged from before goal-awareness was added,
// so every pre-existing numeric assertion below stays valid unmodified.
function makeUser(o: Partial<UserBody> = {}): UserBody {
  return {
    heightCm: 200,
    weightKg: 92,
    fitnessLevel: 'intermediate',
    gender: 'male',
    birthDate: new Date(new Date().getFullYear() - 30, 0, 1),
    goal: 'hypertrophy',
    ...o,
  };
}

function birthDateForAge(age: number): Date {
  return new Date(new Date().getFullYear() - age, 0, 1);
}

function makeExercise(o: Partial<EstimationInput> = {}): EstimationInput {
  return { equipment: 'barbell', mechanic: 'compound', ...o };
}

describe('estimateStartingWeightKg', () => {
  test('bodyweight-only, "body only" and bands equipment always estimate 0, regardless of feedback', () => {
    for (const equipment of [null, 'body only', 'bands'] as const) {
      const exercise = makeExercise({ equipment });
      expect(estimateStartingWeightKg(exercise, makeUser())).toBe(0);
      expect(estimateStartingWeightKg(exercise, makeUser(), 'poor')).toBe(0);
      expect(estimateStartingWeightKg(exercise, makeUser(), 'excellent')).toBe(0);
    }
  });

  test('no feedback (default) behaves like "average"', () => {
    const exercise = makeExercise();
    const user = makeUser();
    expect(estimateStartingWeightKg(exercise, user)).toBe(estimateStartingWeightKg(exercise, user, 'average'));
    expect(estimateStartingWeightKg(exercise, user, null)).toBe(estimateStartingWeightKg(exercise, user, 'average'));
  });

  test('feedback scales the estimate: poor < average < excellent', () => {
    // barbell compound, intermediate, BMI-neutral user: raw = 92 * 0.5 * 1 * 1
    // = 46kg before the feedback multiplier, rounded to the nearest 2.5kg plate.
    const exercise = makeExercise({ equipment: 'barbell', mechanic: 'compound' });
    const user = makeUser();

    const poor = estimateStartingWeightKg(exercise, user, 'poor'); // 46 * 0.9 = 41.4 -> 42.5
    const average = estimateStartingWeightKg(exercise, user, 'average'); // 46 * 1 = 46 -> 45
    const excellent = estimateStartingWeightKg(exercise, user, 'excellent'); // 46 * 1.05 = 48.3 -> 47.5

    expect(poor).toBe(42.5);
    expect(average).toBe(45);
    expect(excellent).toBe(47.5);
    expect(poor).toBeLessThan(average);
    expect(average).toBeLessThan(excellent);
  });

  test('result is always rounded to the nearest 2.5kg plate increment', () => {
    const exercise = makeExercise({ equipment: 'dumbbell', mechanic: 'isolation' });
    const user = makeUser({ weightKg: 71, heightCm: 200 }); // deliberately awkward number
    for (const feedback of ['poor', 'average', 'excellent'] as const) {
      const estimate = estimateStartingWeightKg(exercise, user, feedback);
      expect(estimate % 2.5).toBe(0);
    }
  });

  test('female estimate is lower than male, all else equal', () => {
    const exercise = makeExercise();
    const male = estimateStartingWeightKg(exercise, makeUser({ gender: 'male' }));
    const female = estimateStartingWeightKg(exercise, makeUser({ gender: 'female' }));
    expect(female).toBeLessThan(male);
  });

  test('GENDER_MULTIPLIER exact values: male 1x, female 0.7x', () => {
    // barbell compound, intermediate, BMI/age-neutral: raw before gender = 46kg.
    const exercise = makeExercise();
    expect(estimateStartingWeightKg(exercise, makeUser({ gender: 'male' }))).toBe(45); // 46 * 1 -> 45
    expect(estimateStartingWeightKg(exercise, makeUser({ gender: 'female' }))).toBe(32.5); // 46 * 0.7 = 32.2 -> 32.5
  });

  test('bodyweight-only estimate is 0 regardless of gender', () => {
    const exercise = makeExercise({ equipment: null });
    expect(estimateStartingWeightKg(exercise, makeUser({ gender: 'female' }))).toBe(0);
  });

  test('age adjusts the estimate: under 18 and over 70 are both lower than the 20-40 baseline', () => {
    const exercise = makeExercise();
    const young = estimateStartingWeightKg(exercise, makeUser({ birthDate: birthDateForAge(16) }));
    const prime = estimateStartingWeightKg(exercise, makeUser({ birthDate: birthDateForAge(30) }));
    const older = estimateStartingWeightKg(exercise, makeUser({ birthDate: birthDateForAge(72) }));
    expect(young).toBeLessThan(prime);
    expect(older).toBeLessThan(prime);
  });

  test('ageMultiplier band boundaries are exact and stepped, not a continuous curve', () => {
    // barbell compound, intermediate, BMI/gender-neutral: raw before age = 46kg.
    const exercise = makeExercise();
    const estimateAt = (age: number) => estimateStartingWeightKg(exercise, makeUser({ birthDate: birthDateForAge(age) }));

    expect(estimateAt(17)).toBe(35); // <18 band: 0.75x -> 34.5 -> 35
    expect(estimateAt(18)).toBe(45); // 18-39 band: 1x -> 46 -> 45 (jumps up at the boundary)
    expect(estimateAt(39)).toBe(45); // still 18-39 band
    expect(estimateAt(40)).toBe(42.5); // 40-54 band: 0.9x -> 41.4 -> 42.5
    expect(estimateAt(54)).toBe(42.5); // still 40-54 band
    expect(estimateAt(55)).toBe(37.5); // 55-69 band: 0.8x -> 36.8 -> 37.5
    expect(estimateAt(69)).toBe(37.5); // still 55-69 band
    expect(estimateAt(70)).toBe(30); // 70+ band: 0.65x -> 29.9 -> 30
  });

  test('gender and age adjustments combine multiplicatively', () => {
    // 55+ female: 46 * 0.7 (gender) * 0.8 (age 55-69) = 25.76 -> 25.
    const exercise = makeExercise();
    const user = makeUser({ gender: 'female', birthDate: birthDateForAge(60) });
    expect(estimateStartingWeightKg(exercise, user)).toBe(25);
  });

  test('deloadActive backs off the estimate by DELOAD_WEIGHT_MULTIPLIER (0.9x), default false is unaffected', () => {
    // BMI/gender/age-neutral intermediate: raw before deload = 46kg -> 45 without deload.
    const exercise = makeExercise();
    const user = makeUser();
    expect(estimateStartingWeightKg(exercise, user, 'average', false)).toBe(45);
    expect(estimateStartingWeightKg(exercise, user, 'average', true)).toBe(42.5); // 46 * 0.9 = 41.4 -> 42.5
  });

  test('deloadActive stacks multiplicatively with feedback, not instead of it', () => {
    const exercise = makeExercise();
    const user = makeUser();
    // 46 * 1.05 (excellent) * 0.9 (deload) = 43.47 -> 42.5.
    expect(estimateStartingWeightKg(exercise, user, 'excellent', true)).toBe(42.5);
  });

  test('bodyweight-only estimate stays 0 even with deloadActive', () => {
    const exercise = makeExercise({ equipment: null });
    expect(estimateStartingWeightKg(exercise, makeUser(), 'average', true)).toBe(0);
  });
});

function makeSet(weight: number, reps: number): LoggedSet {
  return { weight, reps };
}

describe('estimateProgressedWeightKg', () => {
  test('no history yields null (caller should fall back to estimateStartingWeightKg)', () => {
    expect(estimateProgressedWeightKg([], 8)).toBeNull();
  });

  test('reps performed exactly at target reproduces the same weight (Epley round-trip)', () => {
    // 1RM = 100 * (1 + 8/30) = 126.67; weightForTargetReps(126.67, 8) = 100 exactly.
    const progressed = estimateProgressedWeightKg([makeSet(100, 8)], 8);
    expect(progressed).toBe(100);
  });

  test('exceeding the old target raises the suggested weight, continuously, not by a flat plate', () => {
    // last time: 100kg for 10 reps (more than today's target of 8) -> higher
    // projected 1RM -> higher suggested weight than the round-trip baseline.
    const progressed = estimateProgressedWeightKg([makeSet(100, 10)], 8);
    expect(progressed).toBe(105);
    expect(progressed).toBeGreaterThan(100);
  });

  test('missing the old target lowers the suggested weight, continuously', () => {
    // last time: 100kg for only 5 reps (short of today's target of 8) ->
    // lower projected 1RM -> lower suggested weight than the baseline.
    const progressed = estimateProgressedWeightKg([makeSet(100, 5)], 8);
    expect(progressed).toBe(92.5);
    expect(progressed).toBeLessThan(100);
  });

  test('uses the best (highest estimated 1RM) set of the session, not just the last logged one', () => {
    // A fatigued/light set (100kg x 5) shouldn't drag the estimate down when
    // a later set in the same session (90kg x 12) implies a higher 1RM.
    const weakSetOnly = estimateProgressedWeightKg([makeSet(100, 5)], 6);
    const withBetterSet = estimateProgressedWeightKg([makeSet(100, 5), makeSet(90, 12)], 6);
    expect(weakSetOnly).toBe(97.5);
    expect(withBetterSet).toBe(105);
    expect(withBetterSet).toBeGreaterThan(weakSetOnly!);
  });

  test('feedback still scales the projected estimate: poor < average < excellent', () => {
    const sets = [makeSet(100, 8)]; // round-trips to exactly 100 before feedback
    expect(estimateProgressedWeightKg(sets, 8, 'poor')).toBe(90);
    expect(estimateProgressedWeightKg(sets, 8, 'average')).toBe(100);
    expect(estimateProgressedWeightKg(sets, 8, 'excellent')).toBe(105);
  });

  test('bodyweight-only history (weight 0) stays at 0 regardless of reps performed', () => {
    expect(estimateProgressedWeightKg([makeSet(0, 12)], 10)).toBe(0);
  });

  test('deloadActive backs off the projected estimate by DELOAD_WEIGHT_MULTIPLIER (0.9x), stacking with feedback', () => {
    const sets = [makeSet(100, 8)]; // round-trips to exactly 100 before feedback/deload
    expect(estimateProgressedWeightKg(sets, 8, 'average', false)).toBe(100);
    expect(estimateProgressedWeightKg(sets, 8, 'average', true)).toBe(90); // 100 * 0.9 = 90
    expect(estimateProgressedWeightKg(sets, 8, 'excellent', true)).toBe(95); // 100 * 1.05 * 0.9 = 94.5 -> 95
  });

  test('picks the true best set out of more than two, regardless of position', () => {
    // Middle set (120kg x 3, 1RM 132) beats both the first (80kg x 10, 1RM
    // 106.67) and the last (100kg x 8, 1RM 126.67).
    const sets = [makeSet(80, 10), makeSet(120, 3), makeSet(100, 8)];
    expect(estimateProgressedWeightKg(sets, 8)).toBe(105);
  });

  test('a lower target rep count suggests more weight than a higher one, from the same history', () => {
    const sets = [makeSet(100, 10)];
    const forFiveReps = estimateProgressedWeightKg(sets, 5)!;
    const forEightReps = estimateProgressedWeightKg(sets, 8)!;
    const forTwelveReps = estimateProgressedWeightKg(sets, 12)!;
    expect(forFiveReps).toBe(115);
    expect(forEightReps).toBe(105);
    expect(forTwelveReps).toBe(95);
    expect(forFiveReps).toBeGreaterThan(forEightReps);
    expect(forEightReps).toBeGreaterThan(forTwelveReps);
  });
});

describe('latestSessionSets', () => {
  test('empty input yields an empty array', () => {
    expect(latestSessionSets([])).toEqual([]);
  });

  test('keeps only the rows belonging to the first (newest) sessionId, dropping older sessions', () => {
    const rows = [
      { sessionId: 2, weight: 100, reps: 8 },
      { sessionId: 2, weight: 100, reps: 6 },
      { sessionId: 1, weight: 90, reps: 10 }, // older session — must be dropped
    ];
    expect(latestSessionSets(rows)).toEqual([
      { weight: 100, reps: 8 },
      { weight: 100, reps: 6 },
    ]);
  });

  test('a single session returns all of its sets, sessionId stripped', () => {
    const rows = [
      { sessionId: 5, weight: 50, reps: 12 },
      { sessionId: 5, weight: 55, reps: 10 },
      { sessionId: 5, weight: 60, reps: 8 },
    ];
    expect(latestSessionSets(rows)).toEqual([
      { weight: 50, reps: 12 },
      { weight: 55, reps: 10 },
      { weight: 60, reps: 8 },
    ]);
  });

  test('an old session with more sets does not leak in alongside the newest one', () => {
    const rows = [
      { sessionId: 9, weight: 100, reps: 5 }, // newest session, only 1 set
      { sessionId: 8, weight: 90, reps: 10 },
      { sessionId: 8, weight: 90, reps: 9 },
      { sessionId: 8, weight: 90, reps: 8 },
    ];
    expect(latestSessionSets(rows)).toEqual([{ weight: 100, reps: 5 }]);
  });
});

describe('estimateTargetSetsReps', () => {
  test('no feedback (default) behaves like "average"', () => {
    const exercise = makeExercise();
    const user = makeUser();
    expect(estimateTargetSetsReps(exercise, user)).toEqual(estimateTargetSetsReps(exercise, user, 'average'));
    expect(estimateTargetSetsReps(exercise, user, null)).toEqual(estimateTargetSetsReps(exercise, user, 'average'));
  });

  test('feedback shifts the target rep count by -1 / 0 / +1, not the set count', () => {
    // intermediate compound base: { sets: 4, reps: 8 } (BASE_SETS_REPS).
    const exercise = makeExercise({ equipment: 'barbell', mechanic: 'compound' });
    const user = makeUser({ fitnessLevel: 'intermediate' });

    expect(estimateTargetSetsReps(exercise, user, 'poor')).toEqual({ sets: 4, reps: 7 });
    expect(estimateTargetSetsReps(exercise, user, 'average')).toEqual({ sets: 4, reps: 8 });
    expect(estimateTargetSetsReps(exercise, user, 'excellent')).toEqual({ sets: 4, reps: 9 });
  });

  test('age 55+ backs the set count off by one, below 55 is unaffected', () => {
    // intermediate compound base: { sets: 4, reps: 8 }.
    const exercise = makeExercise({ equipment: 'barbell', mechanic: 'compound' });
    const younger = makeUser({ birthDate: birthDateForAge(54) });
    const older = makeUser({ birthDate: birthDateForAge(55) });
    expect(estimateTargetSetsReps(exercise, younger).sets).toBe(4);
    expect(estimateTargetSetsReps(exercise, older).sets).toBe(3);
  });

  test('age set reduction never drops the set count below 1', () => {
    // beginner isolation base is { sets: 2, reps: 12 } — the lowest base in
    // the table — so the age-55+ adjustment (-1) alone lands on the floor.
    const exercise = makeExercise({ equipment: 'dumbbell', mechanic: 'isolation' });
    const user = makeUser({ fitnessLevel: 'beginner', birthDate: birthDateForAge(60) });
    expect(estimateTargetSetsReps(exercise, user).sets).toBe(1);
  });

  test('gender does not affect target sets or reps', () => {
    const exercise = makeExercise({ equipment: 'barbell', mechanic: 'compound' });
    const male = estimateTargetSetsReps(exercise, makeUser({ gender: 'male' }));
    const female = estimateTargetSetsReps(exercise, makeUser({ gender: 'female' }));
    expect(male).toEqual(female);
  });

  test('feedback does not affect the set count for loaded (non-bodyweight) exercises', () => {
    const exercise = makeExercise({ equipment: 'barbell', mechanic: 'compound' });
    const user = makeUser();
    const poor = estimateTargetSetsReps(exercise, user, 'poor');
    const excellent = estimateTargetSetsReps(exercise, user, 'excellent');
    expect(poor.sets).toBe(excellent.sets);
  });

  test('feedback shifts reps for bodyweight exercises too, composed with the BMI-based rep adjustment', () => {
    const exercise = makeExercise({ equipment: null, mechanic: 'compound' });
    const user = makeUser({ fitnessLevel: 'intermediate' }); // BMI-neutral (buildAdjustment == 1)
    const poor = estimateTargetSetsReps(exercise, user, 'poor');
    const excellent = estimateTargetSetsReps(exercise, user, 'excellent');
    expect(poor.sets).toBe(excellent.sets); // sets track age/volume, not feedback
    expect(poor.reps).toBe(7); // base 8 - 1, BMI-neutral so no further scaling
    expect(excellent.reps).toBe(9); // base 8 + 1
  });

  test('goal drives rep range: strength < hypertrophy < endurance, at the same level/mechanic', () => {
    const exercise = makeExercise({ equipment: 'barbell', mechanic: 'compound' });
    const strength = estimateTargetSetsReps(exercise, makeUser({ goal: 'strength' }));
    const hypertrophy = estimateTargetSetsReps(exercise, makeUser({ goal: 'hypertrophy' }));
    const endurance = estimateTargetSetsReps(exercise, makeUser({ goal: 'endurance' }));
    expect(strength.reps).toBeLessThan(hypertrophy.reps);
    expect(hypertrophy.reps).toBeLessThan(endurance.reps);
  });

  test('hypertrophy goal reproduces the pre-goal-aware base sets/reps exactly, at every level/mechanic', () => {
    // Locks in that adding goal-awareness didn't shift behavior for the
    // onboarding-default goal, which every earlier test in this file relies on.
    const cases: [FitnessLevel, EstimationInput['mechanic'], number, number][] = [
      ['beginner', 'compound', 3, 10],
      ['beginner', 'isolation', 2, 12],
      ['intermediate', 'compound', 4, 8],
      ['intermediate', 'isolation', 3, 12],
      ['advanced', 'compound', 5, 6],
      ['advanced', 'isolation', 4, 12],
    ];
    for (const [fitnessLevel, mechanic, sets, reps] of cases) {
      const exercise = makeExercise({ equipment: 'barbell', mechanic });
      const user = makeUser({ fitnessLevel, goal: 'hypertrophy' });
      expect(estimateTargetSetsReps(exercise, user)).toEqual({ sets, reps });
    }
  });

  test('no volumeStatus (default) behaves like "in_range" (no adjustment)', () => {
    const exercise = makeExercise({ equipment: 'barbell', mechanic: 'compound' });
    const user = makeUser();
    expect(estimateTargetSetsReps(exercise, user)).toEqual(estimateTargetSetsReps(exercise, user, null, 'in_range'));
  });

  test('volumeStatus shifts the target set count by +1 / 0 / 0 / -1 for under_mev / in_range / near_mrv / over_mrv', () => {
    // intermediate compound base: { sets: 4, reps: 8 } (hypertrophy, BASE_SETS_REPS).
    const exercise = makeExercise({ equipment: 'barbell', mechanic: 'compound' });
    const user = makeUser({ fitnessLevel: 'intermediate' });

    expect(estimateTargetSetsReps(exercise, user, null, 'under_mev').sets).toBe(5);
    expect(estimateTargetSetsReps(exercise, user, null, 'in_range').sets).toBe(4);
    expect(estimateTargetSetsReps(exercise, user, null, 'near_mrv').sets).toBe(4);
    expect(estimateTargetSetsReps(exercise, user, null, 'over_mrv').sets).toBe(3);
  });

  test('volumeStatus never drops the set count below 1, stacked with 55+ age', () => {
    const exercise = makeExercise({ equipment: 'dumbbell', mechanic: 'isolation' });
    const user = makeUser({ fitnessLevel: 'beginner', birthDate: birthDateForAge(60) });
    expect(estimateTargetSetsReps(exercise, user, null, 'over_mrv').sets).toBe(1);
  });

  test('volumeStatus stacks additively with the age adjustment rather than overriding it', () => {
    // intermediate compound base: 4. 55+ age (-1) + over_mrv (-1) = 2.
    const exercise = makeExercise({ equipment: 'barbell', mechanic: 'compound' });
    const user = makeUser({ fitnessLevel: 'intermediate', birthDate: birthDateForAge(60) });
    expect(estimateTargetSetsReps(exercise, user, null, 'over_mrv').sets).toBe(2);
  });

  test('feedback and volumeStatus land on independent axes: feedback moves reps, volumeStatus moves sets', () => {
    // intermediate compound base: { sets: 4, reps: 8 }.
    const exercise = makeExercise({ equipment: 'barbell', mechanic: 'compound' });
    const user = makeUser({ fitnessLevel: 'intermediate' });
    expect(estimateTargetSetsReps(exercise, user, 'excellent', 'under_mev')).toEqual({ sets: 5, reps: 9 });
  });

  test('deloadActive multiplicatively backs off the final set count by ~DELOAD_SET_MULTIPLIER (0.6x), applied after the additive adjustments', () => {
    // intermediate compound: base 4, no feedback/volume adjustment -> 4 * 0.6 = 2.4 -> round to 2.
    const exercise = makeExercise({ equipment: 'barbell', mechanic: 'compound' });
    const user = makeUser({ fitnessLevel: 'intermediate' });
    expect(estimateTargetSetsReps(exercise, user, null, null, false).sets).toBe(4);
    expect(estimateTargetSetsReps(exercise, user, null, null, true).sets).toBe(2);
  });

  test('deloadActive never drops the set count below 1', () => {
    // beginner isolation base 2 -> 2 * 0.6 = 1.2 -> rounds to 1, floor holds regardless.
    const exercise = makeExercise({ equipment: 'dumbbell', mechanic: 'isolation' });
    const user = makeUser({ fitnessLevel: 'beginner' });
    expect(estimateTargetSetsReps(exercise, user, null, null, true).sets).toBe(1);
  });
});
