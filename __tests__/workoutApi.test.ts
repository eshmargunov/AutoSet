// Integration tests for src/features/workout/api.ts against a real (in-memory
// better-sqlite3) database — see __tests__/testUtils/dbClient.ts for how
// '@/db/client' is redirected there for tests. Covers session creation,
// muscle-group rotation across sessions, and mid-session exercise swap —
// previously entirely untested (see ALGORITHM.md §6 item 5 / ROADMAP.md P1).
import { setUserEquipment } from '../src/features/profile/api';
import {
  finishWorkoutSession,
  getWorkoutSession,
  logSet,
  NoReplacementAvailableError,
  previewNextRotation,
  setExerciseCompleted,
  startWorkoutSession,
  swapWorkoutExercise,
  undoLastSet,
} from '../src/features/workout/api';
import { MUSCLE_GROUP_ROTATION } from '../src/features/workout/rotation';
import { MAX_SESSION_EXERCISES, MIN_SESSION_EXERCISES } from '../src/features/workout/scoring';

import { resetDb } from './testUtils/dbClient';
import { insertExercisesForMuscleGroup, insertMuscleGroups, insertUser } from './testUtils/seed';

const ALL_MUSCLE_NAMES = [...new Set(MUSCLE_GROUP_ROTATION.flatMap((entry) => entry.muscleNames))];

async function seedDefaultWorld(exercisesPerMuscleGroup: number): Promise<number> {
  const userId = await insertUser();
  const muscleGroupIds = await insertMuscleGroups(ALL_MUSCLE_NAMES);
  for (const name of ALL_MUSCLE_NAMES) {
    await insertExercisesForMuscleGroup(muscleGroupIds.get(name)!, name, exercisesPerMuscleGroup);
  }
  return userId;
}

describe('workout/api', () => {
  beforeEach(() => {
    resetDb();
  });

  test('startWorkoutSession builds a 5-7 exercise session for the first rotation entry with no history', async () => {
    const userId = await seedDefaultWorld(3);

    const sessionId = await startWorkoutSession(userId);
    const detail = await getWorkoutSession(sessionId);

    expect(detail).not.toBeNull();
    expect(detail!.status).toBe('in_progress');
    expect(detail!.muscleGroupNames.slice().sort()).toEqual(
      [...MUSCLE_GROUP_ROTATION[0].muscleNames].sort(),
    );
    expect(detail!.exercises.length).toBeGreaterThanOrEqual(MIN_SESSION_EXERCISES);
    expect(detail!.exercises.length).toBeLessThanOrEqual(MAX_SESSION_EXERCISES);

    const exerciseIds = detail!.exercises.map((e) => e.exerciseId);
    expect(new Set(exerciseIds).size).toBe(exerciseIds.length);
  });

  test('rotation cycles push -> pull -> legs -> push across completed sessions', async () => {
    const userId = await seedDefaultWorld(3);

    const s1 = await startWorkoutSession(userId);
    expect((await getWorkoutSession(s1))!.muscleGroupNames.slice().sort()).toEqual(
      [...MUSCLE_GROUP_ROTATION[0].muscleNames].sort(),
    );
    await finishWorkoutSession(s1);

    const s2 = await startWorkoutSession(userId);
    expect((await getWorkoutSession(s2))!.muscleGroupNames.slice().sort()).toEqual(
      [...MUSCLE_GROUP_ROTATION[1].muscleNames].sort(),
    );
    await finishWorkoutSession(s2);

    const s3 = await startWorkoutSession(userId);
    expect((await getWorkoutSession(s3))!.muscleGroupNames.slice().sort()).toEqual(
      [...MUSCLE_GROUP_ROTATION[2].muscleNames].sort(),
    );
    await finishWorkoutSession(s3);

    const s4 = await startWorkoutSession(userId);
    expect((await getWorkoutSession(s4))!.muscleGroupNames.slice().sort()).toEqual(
      [...MUSCLE_GROUP_ROTATION[0].muscleNames].sort(),
    );
  });

  test('previewNextRotation matches the rotation entry startWorkoutSession commits to next', async () => {
    const userId = await seedDefaultWorld(3);

    const preview1 = await previewNextRotation(userId);
    expect(preview1.key).toBe(MUSCLE_GROUP_ROTATION[0].key);
    expect(preview1.muscleNames.slice().sort()).toEqual([...MUSCLE_GROUP_ROTATION[0].muscleNames].sort());

    const s1 = await startWorkoutSession(userId);
    expect((await getWorkoutSession(s1))!.muscleGroupNames.slice().sort()).toEqual(
      preview1.muscleNames.slice().sort(),
    );
    await finishWorkoutSession(s1);

    const preview2 = await previewNextRotation(userId);
    expect(preview2.key).toBe(MUSCLE_GROUP_ROTATION[1].key);

    const s2 = await startWorkoutSession(userId);
    expect((await getWorkoutSession(s2))!.muscleGroupNames.slice().sort()).toEqual(
      preview2.muscleNames.slice().sort(),
    );
  });

  test('swapWorkoutExercise replaces the exercise and discards its logged sets', async () => {
    const userId = await seedDefaultWorld(3);
    const sessionId = await startWorkoutSession(userId);
    const before = await getWorkoutSession(sessionId);
    const target = before!.exercises[0];
    await logSet(target.id, 50, 10);

    const replacement = await swapWorkoutExercise(userId, sessionId, target.id);
    expect(replacement.id).not.toBe(target.exerciseId);

    const after = await getWorkoutSession(sessionId);
    const updated = after!.exercises.find((e) => e.id === target.id)!;
    expect(updated.exerciseId).toBe(replacement.id);
    expect(updated.sets).toHaveLength(0);
    expect(updated.completed).toBe(false);

    const exerciseIds = after!.exercises.map((e) => e.exerciseId);
    expect(new Set(exerciseIds).size).toBe(exerciseIds.length);
  });

  test('swapWorkoutExercise throws NoReplacementAvailableError when its muscle group has no other candidate', async () => {
    // Exactly one exercise per muscle group: after excluding the exercises
    // already in the session (which includes the target itself), every
    // group's pool is empty.
    const userId = await seedDefaultWorld(1);
    const sessionId = await startWorkoutSession(userId);
    const detail = await getWorkoutSession(sessionId);
    const target = detail!.exercises[0];

    await expect(swapWorkoutExercise(userId, sessionId, target.id)).rejects.toThrow(
      NoReplacementAvailableError,
    );
  });

  test('undoLastSet removes only the most recently logged set and keeps numbering contiguous', async () => {
    const userId = await seedDefaultWorld(3);
    const sessionId = await startWorkoutSession(userId);
    const detail = await getWorkoutSession(sessionId);
    const target = detail!.exercises[0];

    await logSet(target.id, 40, 12);
    await logSet(target.id, 42, 10);
    await undoLastSet(target.id);

    const afterUndo = await getWorkoutSession(sessionId);
    const updated = afterUndo!.exercises.find((e) => e.id === target.id)!;
    expect(updated.sets.map((s) => s.setNumber)).toEqual([1]);
    expect(updated.sets[0].weight).toBe(40);

    await logSet(target.id, 44, 8);
    const afterRelog = await getWorkoutSession(sessionId);
    const updatedAgain = afterRelog!.exercises.find((e) => e.id === target.id)!;
    expect(updatedAgain.sets.map((s) => s.setNumber)).toEqual([1, 2]);
  });

  test('undoLastSet reopens a completed exercise once its set count drops below target', async () => {
    const userId = await seedDefaultWorld(3);
    const sessionId = await startWorkoutSession(userId);
    const detail = await getWorkoutSession(sessionId);
    const target = detail!.exercises[0];

    // targetSets is user/exercise-derived (see targetsFor/estimateTargetSetsReps),
    // not a fixed default — log exactly that many sets rather than assuming 3.
    for (let i = 0; i < target.targetSets; i++) {
      await logSet(target.id, 40, 10);
    }
    await setExerciseCompleted(target.id, true);

    await undoLastSet(target.id);

    const after = await getWorkoutSession(sessionId);
    const updated = after!.exercises.find((e) => e.id === target.id)!;
    expect(updated.completed).toBe(false);
    expect(updated.sets).toHaveLength(target.targetSets - 1);
  });

  test('startWorkoutSession excludes exercises whose equipment is not in the user\'s saved list', async () => {
    const userId = await insertUser();
    const pushNames = MUSCLE_GROUP_ROTATION[0].muscleNames; // chest, shoulders, triceps
    const muscleGroupIds = await insertMuscleGroups(pushNames);

    // chest: 2 machine-only exercises + 1 bodyweight fallback so the group
    // still has something eligible once machine is filtered out.
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'chest-machine', 2, {
      equipment: 'machine',
    });
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'chest-bodyweight', 1, {
      equipment: null,
    });
    // shoulders: every candidate needs equipment the user doesn't have, so
    // this group should end up contributing nothing to the session.
    await insertExercisesForMuscleGroup(muscleGroupIds.get('shoulders')!, 'shoulders-machine', 3, {
      equipment: 'machine',
    });
    // triceps: bodyweight only — always eligible regardless of equipment.
    await insertExercisesForMuscleGroup(muscleGroupIds.get('triceps')!, 'triceps-bodyweight', 3, {
      equipment: null,
    });

    await setUserEquipment(userId, ['dumbbell']);

    const sessionId = await startWorkoutSession(userId);
    const detail = await getWorkoutSession(sessionId);

    expect(detail!.exercises.length).toBeGreaterThan(0);
    const equipmentUsed = detail!.exercises.map((e) => e.exercise.equipment);
    expect(equipmentUsed).not.toContain('machine');
    const idsUsed = detail!.exercises.map((e) => e.exerciseId);
    expect(idsUsed.every((id) => !id.startsWith('shoulders-machine'))).toBe(true);
  });

  test('startWorkoutSession allows every equipment type for a user who never set an equipment list', async () => {
    const userId = await insertUser();
    const pushNames = MUSCLE_GROUP_ROTATION[0].muscleNames;
    const muscleGroupIds = await insertMuscleGroups(pushNames);
    await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'chest-machine', 3, {
      equipment: 'machine',
    });
    await insertExercisesForMuscleGroup(muscleGroupIds.get('shoulders')!, 'shoulders-machine', 3, {
      equipment: 'machine',
    });
    await insertExercisesForMuscleGroup(muscleGroupIds.get('triceps')!, 'triceps-machine', 3, {
      equipment: 'machine',
    });
    // No setUserEquipment call — zero user_equipment rows.

    const sessionId = await startWorkoutSession(userId);
    const detail = await getWorkoutSession(sessionId);

    expect(detail!.exercises.length).toBeGreaterThan(0);
    expect(detail!.exercises.every((e) => e.exercise.equipment === 'machine')).toBe(true);
  });
});
