// Unit tests for src/features/workout/sessionStats.ts's groupConsecutiveSets
// — the run-length-encoding used by the completed-session detail screen's
// ReadOnlyExerciseRow (app/workout/[id]/index.tsx) to collapse repeated
// weight×reps sets into one chip with a ×count suffix.

import { groupConsecutiveSets } from '../src/features/workout/sessionStats';
import type { ExerciseSet } from '../src/features/workout/types';

function set(weight: number, reps: number): ExerciseSet {
  return { id: 0, workoutExerciseId: 0, setNumber: 0, weight, reps, completedAt: null };
}

describe('groupConsecutiveSets', () => {
  test('empty input returns no groups', () => {
    expect(groupConsecutiveSets([])).toEqual([]);
  });

  test('six identical sets collapse into a single group with count 6', () => {
    const sets = Array.from({ length: 6 }, () => set(60, 7));
    expect(groupConsecutiveSets(sets)).toEqual([{ weight: 60, reps: 7, count: 6 }]);
  });

  test('runs of different weight/reps stay separate, in order', () => {
    const sets = [set(33.3, 8), set(33.3, 8), set(38.3, 8), set(38.3, 10), set(38.3, 10)];
    expect(groupConsecutiveSets(sets)).toEqual([
      { weight: 33.3, reps: 8, count: 2 },
      { weight: 38.3, reps: 8, count: 1 },
      { weight: 38.3, reps: 10, count: 2 },
    ]);
  });

  test('a repeated weight/reps pair separated by a different set is not merged across the gap', () => {
    const sets = [set(60, 7), set(65, 5), set(60, 7)];
    expect(groupConsecutiveSets(sets)).toEqual([
      { weight: 60, reps: 7, count: 1 },
      { weight: 65, reps: 5, count: 1 },
      { weight: 60, reps: 7, count: 1 },
    ]);
  });
});
