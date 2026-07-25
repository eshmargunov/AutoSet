import { addFavorite, getFavoriteExerciseIds, removeFavorite } from '../src/features/favorites/api';

import { resetDb } from './testUtils/dbClient';
import { insertExercisesForMuscleGroup, insertMuscleGroups, insertUser } from './testUtils/seed';

describe('favorites/api', () => {
  beforeEach(() => {
    resetDb();
  });

  test('add, re-add, and remove a favorite', async () => {
    const userId = await insertUser();
    const muscleGroupIds = await insertMuscleGroups(['chest']);
    const [exerciseId] = await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'chest-ex', 1);

    expect(await getFavoriteExerciseIds(userId)).toEqual(new Set());

    await addFavorite(userId, exerciseId);
    expect(await getFavoriteExerciseIds(userId)).toEqual(new Set([exerciseId]));

    // Re-adding an existing favorite should not throw (onConflictDoNothing).
    await addFavorite(userId, exerciseId);
    expect(await getFavoriteExerciseIds(userId)).toEqual(new Set([exerciseId]));

    await removeFavorite(userId, exerciseId);
    expect(await getFavoriteExerciseIds(userId)).toEqual(new Set());
  });

  test('favorites are scoped per user', async () => {
    const userA = await insertUser();
    const userB = await insertUser();
    const muscleGroupIds = await insertMuscleGroups(['chest']);
    const [exerciseId] = await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'chest-ex', 1);

    await addFavorite(userA, exerciseId);

    expect(await getFavoriteExerciseIds(userA)).toEqual(new Set([exerciseId]));
    expect(await getFavoriteExerciseIds(userB)).toEqual(new Set());
  });
});
