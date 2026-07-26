import {
  getAllExerciseCategories,
  getExerciseCatalogCount,
  getExerciseCatalogPage,
  getExerciseIdsByNameMatch,
} from '../src/features/exercises/api';

import { resetDb } from './testUtils/dbClient';
import { insertExercisesForMuscleGroup, insertMuscleGroups } from './testUtils/seed';

const NO_FILTER = { muscleGroupNames: [], equipment: [], categories: [] };

describe('exercises/api catalog', () => {
  beforeEach(() => {
    resetDb();
  });

  test('getAllExerciseCategories returns distinct categories', async () => {
    const muscleGroupIds = await insertMuscleGroups(['chest']);
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'strength-ex', 2, { category: 'strength' });
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'cardio-ex', 1, { category: 'cardio' });

    expect((await getAllExerciseCategories()).sort()).toEqual(['cardio', 'strength']);
  });

  // Product decision (2026-07-26): these niche categories are hidden from
  // the filter sheet's Category chips, though exercises in them still
  // appear in the unfiltered catalog and in search.
  test('getAllExerciseCategories hides niche categories from the filter chip list', async () => {
    const muscleGroupIds = await insertMuscleGroups(['chest']);
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'strength-ex', 1, { category: 'strength' });
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'strongman-ex', 1, { category: 'strongman' });
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'powerlifting-ex', 1, {
      category: 'powerlifting',
    });
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'olympic-ex', 1, {
      category: 'olympic weightlifting',
    });

    expect(await getAllExerciseCategories()).toEqual(['strength']);
  });

  test('filters by category', async () => {
    const muscleGroupIds = await insertMuscleGroups(['chest']);
    const strengthIds = await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'strength-ex', 2, {
      category: 'strength',
    });
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'cardio-ex', 1, { category: 'cardio' });

    const { rows, total } = await getExerciseCatalogPage({ ...NO_FILTER, categories: ['strength'] }, 10, 0);
    expect(total).toBe(2);
    expect(rows.map((r) => r.id).sort()).toEqual([...strengthIds].sort());
  });

  test('filters by equipment', async () => {
    const muscleGroupIds = await insertMuscleGroups(['chest']);
    const barbellIds = await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'barbell-ex', 2, {
      equipment: 'barbell',
    });
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'dumbbell-ex', 1, { equipment: 'dumbbell' });

    const { rows, total } = await getExerciseCatalogPage({ ...NO_FILTER, equipment: ['barbell'] }, 10, 0);
    expect(total).toBe(2);
    expect(rows.map((r) => r.id).sort()).toEqual([...barbellIds].sort());
  });

  test('filters by muscle group name via the exercise_muscles join', async () => {
    const muscleGroupIds = await insertMuscleGroups(['chest', 'lats']);
    const chestIds = await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'chest-ex', 2);
    await insertExercisesForMuscleGroup(muscleGroupIds.get('lats')!, 'back-ex', 1);

    const { rows, total } = await getExerciseCatalogPage({ ...NO_FILTER, muscleGroupNames: ['chest'] }, 10, 0);
    expect(total).toBe(2);
    expect(rows.map((r) => r.id).sort()).toEqual([...chestIds].sort());
    expect(rows[0].primaryMuscles).toEqual(['chest']);
  });

  test('an empty favoriteIds list (favorites-only, no favorites yet) matches nothing', async () => {
    const muscleGroupIds = await insertMuscleGroups(['chest']);
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'chest-ex', 3);

    const { rows, total } = await getExerciseCatalogPage({ ...NO_FILTER, favoriteIds: [] }, 10, 0);
    expect(rows).toEqual([]);
    expect(total).toBe(0);
  });

  test('an empty searchIds list (search matched nothing) matches nothing', async () => {
    const muscleGroupIds = await insertMuscleGroups(['chest']);
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'chest-ex', 3);

    const { rows, total } = await getExerciseCatalogPage({ ...NO_FILTER, searchIds: [] }, 10, 0);
    expect(rows).toEqual([]);
    expect(total).toBe(0);
  });

  test('paginates with limit/offset without duplicating or skipping rows', async () => {
    const muscleGroupIds = await insertMuscleGroups(['chest']);
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'chest-ex', 5);

    const page1 = await getExerciseCatalogPage(NO_FILTER, 2, 0);
    const page2 = await getExerciseCatalogPage(NO_FILTER, 2, 2);
    const page3 = await getExerciseCatalogPage(NO_FILTER, 2, 4);

    expect(page1.total).toBe(5);
    expect(page1.rows).toHaveLength(2);
    expect(page2.rows).toHaveLength(2);
    expect(page3.rows).toHaveLength(1);

    const allIds = [...page1.rows, ...page2.rows, ...page3.rows].map((r) => r.id);
    expect(new Set(allIds).size).toBe(5);
  });

  test('getExerciseCatalogCount matches the page total without fetching rows', async () => {
    const muscleGroupIds = await insertMuscleGroups(['chest']);
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'chest-ex', 3);

    expect(await getExerciseCatalogCount(NO_FILTER)).toBe(3);
  });

  // Regression: exercises.json's English translation dictionary is empty
  // (English names ARE exercises.name, shown via defaultValue rather than a
  // translation), so search needs a raw-name SQL fallback or an English
  // search silently matches nothing — see useExerciseCatalog's
  // computeSearchIds.
  test('getExerciseIdsByNameMatch matches the raw DB name case-insensitively', async () => {
    const muscleGroupIds = await insertMuscleGroups(['legs']);
    const [squatId] = await insertExercisesForMuscleGroup(muscleGroupIds.get('legs')!, 'legs-ex', 1, {
      name: 'Barbell Squat',
    });
    await insertExercisesForMuscleGroup(muscleGroupIds.get('legs')!, 'legs-ex', 1, { name: 'Lunge' });

    expect(await getExerciseIdsByNameMatch('squat')).toEqual([squatId]);
    expect(await getExerciseIdsByNameMatch('SQUAT')).toEqual([squatId]);
    expect(await getExerciseIdsByNameMatch('nonexistent')).toEqual([]);
  });
});
