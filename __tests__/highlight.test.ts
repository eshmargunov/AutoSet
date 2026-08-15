import { selectHighlights } from '../src/features/workout/highlight';
import type { HighlightCandidate } from '../src/features/workout/highlight';

const pr = (exerciseId: string, deltaKg: number): HighlightCandidate => ({
  type: 'personal_best',
  exerciseId,
  exerciseName: exerciseId,
  weightKg: 100,
  deltaKg,
});

const progression = (exerciseId: string, deltaKg: number): HighlightCandidate => ({
  type: 'progression',
  exerciseId,
  exerciseName: exerciseId,
  weightKg: 100,
  deltaKg,
});

describe('selectHighlights', () => {
  test('a personal best beats a progression and consistency', () => {
    const result = selectHighlights([progression('a', 5), pr('b', 1)], { workoutsThisWeek: 3, goalPerWeek: 3 });
    expect(result).toEqual([{ type: 'personal_best', exerciseId: 'b', exerciseName: 'b', weightKg: 100, deltaKg: 1 }]);
  });

  test('all personal bests are kept, largest delta first, when there are several', () => {
    const result = selectHighlights([pr('a', 2.5), pr('b', 5)], null);
    expect(result.map((h) => (h as { exerciseId: string }).exerciseId)).toEqual(['b', 'a']);
    expect(result.every((h) => h.type === 'personal_best')).toBe(true);
  });

  test('all progressions are kept when there is no personal best', () => {
    const result = selectHighlights([progression('a', 2.5), progression('b', 6)], { workoutsThisWeek: 1, goalPerWeek: 3 });
    expect(result).toEqual([
      { type: 'progression', exerciseId: 'b', exerciseName: 'b', weightKg: 100, deltaKg: 6 },
      { type: 'progression', exerciseId: 'a', exerciseName: 'a', weightKg: 100, deltaKg: 2.5 },
    ]);
  });

  test('consistency is used when there is no PR/progression and the goal is met', () => {
    const result = selectHighlights([], { workoutsThisWeek: 3, goalPerWeek: 3 });
    expect(result).toEqual([{ type: 'consistency', workoutsThisWeek: 3, goalPerWeek: 3 }]);
  });

  test('consistency is not shown when the weekly goal is not met', () => {
    const result = selectHighlights([], { workoutsThisWeek: 2, goalPerWeek: 3 });
    expect(result).toEqual([]);
  });

  test('consistency is not shown again for a later session the same week that already passed the goal', () => {
    // Reward must be earned once, not become a standing state for the rest
    // of the week (design handoff §84) — the 4th/5th session past a 3-goal
    // no longer qualifies, unlike the >= check this replaces.
    const result = selectHighlights([], { workoutsThisWeek: 4, goalPerWeek: 3 });
    expect(result).toEqual([]);
  });

  test('nothing meaningful happened -> empty array, not a placeholder', () => {
    expect(selectHighlights([], null)).toEqual([]);
  });
});
