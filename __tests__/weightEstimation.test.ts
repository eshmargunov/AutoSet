// Unit tests for src/features/workout/weightEstimation.ts — the
// starting-weight and target-sets/reps estimators, both of which are
// autoregulated by the previous session's poor/average/excellent feedback
// (see ALGORITHM.md §1b).

import {
  estimateStartingWeightKg,
  estimateTargetSetsReps,
  type EstimationInput,
  type UserBody,
} from '../src/features/workout/weightEstimation';

// heightCm/weightKg chosen so BMI is exactly 23 -> the build-adjustment
// factor in both estimators clamps to 1, isolating the effect under test
// (feedback, level, equipment...) from the BMI-based build adjustment.
// gender: 'male' and birthDate landing in the 20-40 neutral band both carry
// a 1x multiplier, so the existing numeric assertions below are unaffected
// unless a test explicitly overrides them.
function makeUser(o: Partial<UserBody> = {}): UserBody {
  return {
    heightCm: 200,
    weightKg: 92,
    fitnessLevel: 'intermediate',
    gender: 'male',
    birthDate: new Date(new Date().getFullYear() - 30, 0, 1),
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
});

describe('estimateTargetSetsReps', () => {
  test('no feedback (default) behaves like "average"', () => {
    const exercise = makeExercise();
    const user = makeUser();
    expect(estimateTargetSetsReps(exercise, user)).toEqual(estimateTargetSetsReps(exercise, user, 'average'));
    expect(estimateTargetSetsReps(exercise, user, null)).toEqual(estimateTargetSetsReps(exercise, user, 'average'));
  });

  test('feedback shifts the target set count by -1 / 0 / +1', () => {
    // intermediate compound base: { sets: 4, reps: 8 } (BASE_SETS_REPS).
    const exercise = makeExercise({ equipment: 'barbell', mechanic: 'compound' });
    const user = makeUser({ fitnessLevel: 'intermediate' });

    expect(estimateTargetSetsReps(exercise, user, 'poor').sets).toBe(3);
    expect(estimateTargetSetsReps(exercise, user, 'average').sets).toBe(4);
    expect(estimateTargetSetsReps(exercise, user, 'excellent').sets).toBe(5);
  });

  test('feedback never drops the set count below 1', () => {
    // beginner isolation base is { sets: 2, reps: 12 } — the lowest base in
    // the table — so a "poor" rating (-1) lands exactly on the floor.
    const exercise = makeExercise({ equipment: 'dumbbell', mechanic: 'isolation' });
    const user = makeUser({ fitnessLevel: 'beginner' });
    expect(estimateTargetSetsReps(exercise, user, 'poor').sets).toBe(1);
  });

  test('age 55+ backs the set count off by one, below 55 is unaffected', () => {
    // intermediate compound base: { sets: 4, reps: 8 }.
    const exercise = makeExercise({ equipment: 'barbell', mechanic: 'compound' });
    const younger = makeUser({ birthDate: birthDateForAge(54) });
    const older = makeUser({ birthDate: birthDateForAge(55) });
    expect(estimateTargetSetsReps(exercise, younger).sets).toBe(4);
    expect(estimateTargetSetsReps(exercise, older).sets).toBe(3);
  });

  test('age set reduction never drops the set count below 1, stacked with a poor rating', () => {
    const exercise = makeExercise({ equipment: 'dumbbell', mechanic: 'isolation' });
    const user = makeUser({ fitnessLevel: 'beginner', birthDate: birthDateForAge(60) });
    expect(estimateTargetSetsReps(exercise, user, 'poor').sets).toBe(1);
  });

  test('gender does not affect target sets or reps', () => {
    const exercise = makeExercise({ equipment: 'barbell', mechanic: 'compound' });
    const male = estimateTargetSetsReps(exercise, makeUser({ gender: 'male' }));
    const female = estimateTargetSetsReps(exercise, makeUser({ gender: 'female' }));
    expect(male).toEqual(female);
  });

  test('feedback does not affect target reps for loaded (non-bodyweight) exercises', () => {
    const exercise = makeExercise({ equipment: 'barbell', mechanic: 'compound' });
    const user = makeUser();
    const poor = estimateTargetSetsReps(exercise, user, 'poor');
    const excellent = estimateTargetSetsReps(exercise, user, 'excellent');
    expect(poor.reps).toBe(excellent.reps);
  });

  test('feedback still adjusts sets for bodyweight exercises, independent of the BMI-based rep adjustment', () => {
    const exercise = makeExercise({ equipment: null, mechanic: 'compound' });
    const user = makeUser({ fitnessLevel: 'intermediate' }); // BMI-neutral, so reps == base reps
    const poor = estimateTargetSetsReps(exercise, user, 'poor');
    const excellent = estimateTargetSetsReps(exercise, user, 'excellent');
    expect(poor.sets).toBe(3);
    expect(excellent.sets).toBe(5);
    expect(poor.reps).toBe(excellent.reps); // reps track BMI, not feedback
  });
});
