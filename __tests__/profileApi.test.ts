// Integration tests for src/features/profile/api.ts against the same
// in-memory DB harness as workoutApi.test.ts — see __tests__/testUtils/dbClient.ts.
import { deleteUser, getAllEquipmentTypes, getUserEquipment, setUserEquipment } from '../src/features/profile/api';

import { resetDb } from './testUtils/dbClient';
import { insertExercisesForMuscleGroup, insertMuscleGroups, insertUser } from './testUtils/seed';

describe('profile/api equipment', () => {
  beforeEach(() => {
    resetDb();
  });

  test('getAllEquipmentTypes returns the distinct, non-null equipment values from the exercise pool', async () => {
    const muscleGroupIds = await insertMuscleGroups(['chest']);
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'barbell-ex', 1, { equipment: 'barbell' });
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'dumbbell-ex', 1, { equipment: 'dumbbell' });
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'bodyweight-ex', 1, { equipment: null });

    const types = await getAllEquipmentTypes();
    expect(types.slice().sort()).toEqual(['barbell', 'dumbbell']);
  });

  test('getUserEquipment reflects the most recent setUserEquipment call, a full-snapshot replace', async () => {
    const userId = await insertUser();
    expect(await getUserEquipment(userId)).toEqual([]);

    await setUserEquipment(userId, ['barbell', 'dumbbell']);
    expect((await getUserEquipment(userId)).slice().sort()).toEqual(['barbell', 'dumbbell']);

    await setUserEquipment(userId, ['machine']);
    expect(await getUserEquipment(userId)).toEqual(['machine']);

    await setUserEquipment(userId, []);
    expect(await getUserEquipment(userId)).toEqual([]);
  });

  test('deleteUser also removes that user\'s equipment rows', async () => {
    const userId = await insertUser();
    await setUserEquipment(userId, ['barbell']);

    await deleteUser(userId);

    expect(await getUserEquipment(userId)).toEqual([]);
  });
});
