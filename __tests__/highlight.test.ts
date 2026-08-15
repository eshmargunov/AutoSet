import { selectHighlight } from '../src/features/workout/highlight';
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

describe('selectHighlight', () => {
  test('a personal best beats a progression and consistency', () => {
    const result = selectHighlight([progression('a', 5), pr('b', 1)], { workoutsThisWeek: 3, goalPerWeek: 3 });
    expect(result).toEqual({ type: 'personal_best', exerciseId: 'b', exerciseName: 'b', weightKg: 100, deltaKg: 1 });
  });

  test('the largest personal best wins when there are several', () => {
    const result = selectHighlight([pr('a', 2.5), pr('b', 5)], null);
    expect(result?.type).toBe('personal_best');
    expect((result as { exerciseId: string }).exerciseId).toBe('b');
  });

  test('a progression is used when there is no personal best', () => {
    const result = selectHighlight([progression('a', 2.5)], { workoutsThisWeek: 1, goalPerWeek: 3 });
    expect(result).toEqual({ type: 'progression', exerciseId: 'a', exerciseName: 'a', weightKg: 100, deltaKg: 2.5 });
  });

  test('consistency is used when there is no PR/progression and the goal is met', () => {
    const result = selectHighlight([], { workoutsThisWeek: 3, goalPerWeek: 3 });
    expect(result).toEqual({ type: 'consistency', workoutsThisWeek: 3, goalPerWeek: 3 });
  });

  test('consistency is not shown when the weekly goal is not met', () => {
    const result = selectHighlight([], { workoutsThisWeek: 2, goalPerWeek: 3 });
    expect(result).toBeNull();
  });

  test('consistency is not shown again for a later session the same week that already passed the goal', () => {
    // Reward must be earned once, not become a standing state for the rest
    // of the week (design handoff §84) — the 4th/5th session past a 3-goal
    // no longer qualifies, unlike the >= check this replaces.
    const result = selectHighlight([], { workoutsThisWeek: 4, goalPerWeek: 3 });
    expect(result).toBeNull();
  });

  test('nothing meaningful happened -> null, not a placeholder', () => {
    expect(selectHighlight([], null)).toBeNull();
  });
});
