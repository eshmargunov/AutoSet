// Unit tests for src/features/workout/muscleHeatmap.ts — today's-plan muscle
// recovery status (ALGORITHM.md §7b). Pure functions only; api.ts's
// integration with the real getMuscleGroupRecoveryContext query is covered
// in workoutApi.test.ts.

import {
  buildMuscleHeatmap,
  classifyRecovery,
  FATIGUED_THRESHOLD,
  orderMuscleNamesByStatus,
  RECOVERING_THRESHOLD,
  type MuscleHeatmapEntry,
} from '../src/features/workout/muscleHeatmap';

describe('classifyRecovery', () => {
  test('below the recovering threshold is fresh', () => {
    expect(classifyRecovery(0)).toBe('fresh');
    expect(classifyRecovery(RECOVERING_THRESHOLD - 0.01)).toBe('fresh');
  });

  test('at/above the recovering threshold but below fatigued is recovering', () => {
    expect(classifyRecovery(RECOVERING_THRESHOLD)).toBe('recovering');
    expect(classifyRecovery(FATIGUED_THRESHOLD - 0.01)).toBe('recovering');
  });

  test('at/above the fatigued threshold is fatigued', () => {
    expect(classifyRecovery(FATIGUED_THRESHOLD)).toBe('fatigued');
    expect(classifyRecovery(1)).toBe('fatigued');
  });
});

describe('buildMuscleHeatmap', () => {
  test('a muscle absent from the recovery map is fresh, not missing', () => {
    const result = buildMuscleHeatmap(['chest'], new Map());
    expect(result).toEqual([{ muscleName: 'chest', bucket: 'fresh' }]);
  });

  test('preserves the input muscle order and maps each to its own bucket', () => {
    const recoveryByMuscle = new Map([
      ['chest', 0],
      ['triceps', 0.5],
      ['shoulders', 0.9],
    ]);
    const result = buildMuscleHeatmap(['shoulders', 'chest', 'triceps'], recoveryByMuscle);
    expect(result).toEqual([
      { muscleName: 'shoulders', bucket: 'fatigued' },
      { muscleName: 'chest', bucket: 'fresh' },
      { muscleName: 'triceps', bucket: 'recovering' },
    ]);
  });
});

describe('orderMuscleNamesByStatus', () => {
  test('pushes recovering/fatigued muscles to the end, preserving order within each group', () => {
    const status: MuscleHeatmapEntry[] = [
      { muscleName: 'shoulders', bucket: 'fatigued' },
      { muscleName: 'chest', bucket: 'fresh' },
      { muscleName: 'triceps', bucket: 'recovering' },
      { muscleName: 'abdominals', bucket: 'fresh' },
    ];
    const ordered = orderMuscleNamesByStatus(
      ['shoulders', 'chest', 'triceps', 'abdominals'],
      status,
    );
    expect(ordered).toEqual(['chest', 'abdominals', 'shoulders', 'triceps']);
  });

  test('a muscle missing from status counts as fresh and stays ahead of non-fresh ones', () => {
    const status: MuscleHeatmapEntry[] = [{ muscleName: 'chest', bucket: 'fatigued' }];
    expect(orderMuscleNamesByStatus(['chest', 'back'], status)).toEqual(['back', 'chest']);
  });

  test('all-fresh input is left in its original order', () => {
    expect(orderMuscleNamesByStatus(['legs', 'quadriceps'], [])).toEqual(['legs', 'quadriceps']);
  });
});
