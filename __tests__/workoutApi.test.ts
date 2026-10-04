// Integration tests for src/features/workout/api.ts against a real (in-memory
// better-sqlite3) database — see __tests__/testUtils/dbClient.ts for how
// '@/db/client' is redirected there for tests. Covers session creation,
// muscle-group rotation across sessions, and mid-session exercise swap —
// previously entirely untested (see ALGORITHM.md §6 item 5 / ROADMAP.md P1).
import { eq } from 'drizzle-orm';

import { sets, userDeloadState, workoutExercises, workoutSessionMuscleGroups, workoutSessions } from '@/db/schema';

import { setUserEquipment, updateUserWorkoutMode } from '../src/features/profile/api';
import {
  acceptDeload,
  addWorkoutExercises,
  clearExercisePreference,
  dismissDeload,
  finishWorkoutSession,
  getDeloadState,
  getExercisePr,
  getLastPerformance,
  getLikedExerciseIds,
  getMuscleGroupRecoveryContext,
  getWeeklyVolumeByMuscleGroup,
  getWorkoutHighlights,
  getWorkoutHistoryExport,
  getWorkoutSession,
  logSet,
  NoReplacementAvailableError,
  previewNextRotation,
  previewWhyExplainerExample,
  previewWorkoutSession,
  removeWorkoutExercise,
  setExerciseCompleted,
  setExercisePreference,
  setWorkoutSessionFeedback,
  startWorkoutSession,
  swapWorkoutExercise,
  undoLastSet,
  WEEKLY_VOLUME_WINDOW_DAYS,
} from '../src/features/workout/api';
import { DELOAD_FEEDBACK_STREAK } from '../src/features/workout/deload';
import {
  FULL_BODY_COMPOUND_SLOTS,
  FULL_BODY_MUSCLE_NAMES,
  matchRotationKey,
  MUSCLE_GROUP_ROTATION,
  sessionPlanKey,
} from '../src/features/workout/rotation';
import {
  FULL_BODY_SESSION_EXERCISES,
  MAX_SESSION_EXERCISES,
  MIN_SESSION_EXERCISES,
  RECOVERY_WINDOW_HOURS,
} from '../src/features/workout/scoring';
import { estimateTargetSetsReps } from '../src/features/workout/weightEstimation';
import type { UserBody } from '../src/features/workout/weightEstimation';

import { db, resetDb } from './testUtils/dbClient';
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

  describe('previewNextRotation.muscleStatus (ALGORITHM.md §7b)', () => {
    test('every previewed muscle is fresh with no training history', async () => {
      const userId = await seedDefaultWorld(3);
      const preview = await previewNextRotation(userId);
      expect(preview.muscleStatus).toEqual(
        preview.muscleNames.map((muscleName) => ({ muscleName, bucket: 'fresh' })),
      );
    });

    test('a muscle trained in the last completed session of the same rotation entry shows fatigued', async () => {
      const userId = await seedDefaultWorld(3);

      const s1 = await startWorkoutSession(userId);
      const detail1 = await getWorkoutSession(s1);
      const target = detail1!.exercises[0]; // one of MUSCLE_GROUP_ROTATION[0]'s (push) muscles
      const trainedMuscle = target.exercise.name.split(' exercise')[0]; // insertExercisesForMuscleGroup's muscleLabel
      await logSet(target.id, 40, 10);
      await logSet(target.id, 40, 10);
      await logSet(target.id, 40, 10);
      await finishWorkoutSession(s1);

      // Cycle through pull and legs (no logging needed) so the next preview
      // lands back on push — the same entry `trainedMuscle` belongs to.
      await finishWorkoutSession(await startWorkoutSession(userId));
      await finishWorkoutSession(await startWorkoutSession(userId));

      const preview = await previewNextRotation(userId);
      expect(preview.key).toBe(MUSCLE_GROUP_ROTATION[0].key);
      expect(preview.muscleStatus).toContainEqual({ muscleName: trainedMuscle, bucket: 'fatigued' });
    });
  });

  describe('previewWhyExplainerExample (design_handoff_algo_why_rotation pages 2-3)', () => {
    test('falls back to a first-time estimate when the example exercise has no logged history', async () => {
      const userId = await seedDefaultWorld(3);
      const example = await previewWhyExplainerExample(userId, false);

      expect(example).not.toBeNull();
      expect(example!.planKey).toBe(MUSCLE_GROUP_ROTATION[0].key); // push, no history yet
      expect(example!.weight.isFirstTime).toBe(true);
      if (example!.weight.isFirstTime) {
        expect(example!.weight.todayKg).not.toBeNull();
        expect(example!.weight.todayReps).toBeGreaterThan(0);
      }
    });

    test('switches to a logged-history projection once the example exercise has been trained in an earlier cycle', async () => {
      // Exactly one exercise per muscle group (see the swapWorkoutExercise
      // test above for why this makes selection deterministic) — so every
      // pull session picks the exact same 4 exercises, just possibly in a
      // different order. Logging the same known weight/reps on all four
      // means whichever one buildSessionComposition later orders first is
      // guaranteed to already have that exact history to project from.
      const userId = await seedDefaultWorld(1);

      const push1 = await startWorkoutSession(userId);
      await finishWorkoutSession(push1);

      const pullSessionId = await startWorkoutSession(userId);
      const pullDetail = await getWorkoutSession(pullSessionId);
      for (const exercise of pullDetail!.exercises) {
        await logSet(exercise.id, 60, 8);
      }
      await finishWorkoutSession(pullSessionId);

      await finishWorkoutSession(await startWorkoutSession(userId)); // legs
      await finishWorkoutSession(await startWorkoutSession(userId)); // push again

      // Rotation is now back on pull — the same entry trained (and logged)
      // two cycles ago above.
      const example = await previewWhyExplainerExample(userId, false);
      expect(example).not.toBeNull();
      expect(example!.planKey).toBe(MUSCLE_GROUP_ROTATION[1].key); // pull
      expect(example!.weight.isFirstTime).toBe(false);
      if (!example!.weight.isFirstTime) {
        expect(example!.weight.lastKg).toBe(60);
        expect(example!.weight.lastReps).toBe(8);
        expect(example!.weight.todayKg).not.toBeNull();
      }
    });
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

  test('swapWorkoutExercise falls back to the original exercise once the equal-cost pool is exhausted', async () => {
    // Reproduces the real-world case: a muscle group whose only same-
    // priority-tier candidate fails the equipment hard filter. Before the
    // fallback, candidatePool committing to that (ineligible) same-tier
    // subset — instead of falling back to the full pool — meant a second
    // swap threw NoReplacementAvailableError even though the exercise this
    // slot started with (a different priority tier, but eligible) was free
    // again.
    const userId = await insertUser();
    await setUserEquipment(userId, ['barbell']);
    const muscleGroupIds = await insertMuscleGroups(['back']);
    const backGroupId = muscleGroupIds.get('back')!;

    const [original] = await insertExercisesForMuscleGroup(backGroupId, 'back-original', 1, {
      priority: 2,
      equipment: 'barbell',
    });
    const [sameEquipment] = await insertExercisesForMuscleGroup(backGroupId, 'back-same-equipment', 1, {
      priority: 3,
      equipment: 'barbell',
    });
    // Same priority tier as `sameEquipment`, but its equipment isn't
    // available — the candidate that must fail the hard filter.
    await insertExercisesForMuscleGroup(backGroupId, 'back-other-equipment', 1, {
      priority: 3,
      equipment: 'other',
    });

    const [session] = await db
      .insert(workoutSessions)
      .values({ userId, startedAt: new Date(), status: 'in_progress' })
      .returning();
    await db.insert(workoutSessionMuscleGroups).values({ sessionId: session.id, muscleGroupId: backGroupId });
    const [workoutExercise] = await db
      .insert(workoutExercises)
      .values({
        sessionId: session.id,
        exerciseId: original,
        originalExerciseId: original,
        position: 0,
        targetSets: 3,
        targetReps: 10,
        completed: false,
      })
      .returning();

    // Swap 1: the barbell candidate beats the equipment-locked one.
    const first = await swapWorkoutExercise(userId, session.id, workoutExercise.id);
    expect(first.id).toBe(sameEquipment);

    // Swap 2: the only same-tier candidate left (otherEquipment) fails the
    // equipment filter, so it should cycle back to the original exercise
    // instead of throwing.
    const second = await swapWorkoutExercise(userId, session.id, workoutExercise.id);
    expect(second.id).toBe(original);
  });

  test('addWorkoutExercises appends new exercises to the end of the session and skips ones already in it', async () => {
    const userId = await seedDefaultWorld(3);
    const sessionId = await startWorkoutSession(userId);
    const before = await getWorkoutSession(sessionId);
    const beforeCount = before!.exercises.length;
    const existingExerciseId = before!.exercises[0].exerciseId;
    const lastPosition = before!.exercises[beforeCount - 1].position;

    // 'forearms' isn't part of any MUSCLE_GROUP_ROTATION entry, so an
    // exercise tagged with it is guaranteed not to already be in the session
    // (unlike drawing from seedDefaultWorld's rotation muscle groups, which
    // could coincidentally already be picked).
    const extraMuscleGroupId = (await insertMuscleGroups(['forearms'])).get('forearms')!;
    const [newExerciseId] = await insertExercisesForMuscleGroup(extraMuscleGroupId, 'forearms', 1);

    await addWorkoutExercises(userId, sessionId, [newExerciseId, existingExerciseId]);

    const after = await getWorkoutSession(sessionId);
    expect(after!.exercises).toHaveLength(beforeCount + 1);

    const appended = after!.exercises[after!.exercises.length - 1];
    expect(appended.exerciseId).toBe(newExerciseId);
    expect(appended.completed).toBe(false);
    expect(appended.position).toBe(lastPosition + 1);
    expect(appended.targetSets).toBeGreaterThan(0);
    expect(appended.targetReps).toBeGreaterThan(0);

    // existingExerciseId wasn't duplicated even though it was passed in again.
    const exerciseIds = after!.exercises.map((e) => e.exerciseId);
    expect(exerciseIds.filter((id) => id === existingExerciseId)).toHaveLength(1);
  });

  test('addWorkoutExercises throws once the session is completed', async () => {
    const userId = await seedDefaultWorld(3);
    const sessionId = await startWorkoutSession(userId);
    await finishWorkoutSession(sessionId);

    const extraMuscleGroupId = (await insertMuscleGroups(['forearms'])).get('forearms')!;
    const [newExerciseId] = await insertExercisesForMuscleGroup(extraMuscleGroupId, 'forearms', 1);

    await expect(addWorkoutExercises(userId, sessionId, [newExerciseId])).rejects.toThrow(
      'Cannot add exercises to a completed workout session',
    );
  });

  test('removeWorkoutExercise deletes the exercise and its logged sets, leaving the rest of the session untouched', async () => {
    const userId = await seedDefaultWorld(3);
    const sessionId = await startWorkoutSession(userId);
    const before = await getWorkoutSession(sessionId);
    const [target, neighbor] = before!.exercises;

    await logSet(target.id, 40, 12);
    await logSet(target.id, 42, 10);
    await logSet(neighbor.id, 60, 8);

    await removeWorkoutExercise(sessionId, target.id);

    const after = await getWorkoutSession(sessionId);
    expect(after!.exercises).toHaveLength(before!.exercises.length - 1);
    expect(after!.exercises.some((e) => e.id === target.id)).toBe(false);
    // Remaining rows keep their original order/position — no renumbering.
    expect(after!.exercises.map((e) => e.id)).toEqual(before!.exercises.slice(1).map((e) => e.id));
    expect(after!.exercises.map((e) => e.position)).toEqual(before!.exercises.slice(1).map((e) => e.position));

    // The removed exercise's sets are gone outright (the sets FK has no
    // cascade, so this is the function's own doing), the neighbor's survive.
    const orphanedSets = await db.select().from(sets).where(eq(sets.workoutExerciseId, target.id));
    expect(orphanedSets).toHaveLength(0);
    const neighborAfter = after!.exercises.find((e) => e.id === neighbor.id)!;
    expect(neighborAfter.sets.map((s) => s.weight)).toEqual([60]);
  });

  test('removeWorkoutExercise refuses to empty the session', async () => {
    const userId = await seedDefaultWorld(3);
    const sessionId = await startWorkoutSession(userId);
    const detail = await getWorkoutSession(sessionId);

    // Peel off every exercise but one, then the last removal must fail and
    // leave that one in place.
    const [last, ...others] = detail!.exercises;
    for (const e of others) {
      await removeWorkoutExercise(sessionId, e.id);
    }
    await expect(removeWorkoutExercise(sessionId, last.id)).rejects.toThrow(
      'Cannot remove the last exercise from a workout session',
    );

    const after = await getWorkoutSession(sessionId);
    expect(after!.exercises.map((e) => e.id)).toEqual([last.id]);
  });

  test('removeWorkoutExercise throws once the session is completed', async () => {
    const userId = await seedDefaultWorld(3);
    const sessionId = await startWorkoutSession(userId);
    const detail = await getWorkoutSession(sessionId);
    await finishWorkoutSession(sessionId);

    await expect(removeWorkoutExercise(sessionId, detail!.exercises[0].id)).rejects.toThrow(
      'Cannot remove exercises from a completed workout session',
    );
  });

  test('removeWorkoutExercise rejects a workout exercise that belongs to a different session', async () => {
    const userId = await seedDefaultWorld(3);
    const firstSessionId = await startWorkoutSession(userId);
    const firstDetail = await getWorkoutSession(firstSessionId);
    await finishWorkoutSession(firstSessionId);
    const secondSessionId = await startWorkoutSession(userId);

    await expect(removeWorkoutExercise(secondSessionId, firstDetail!.exercises[0].id)).rejects.toThrow(
      'Workout exercise not found in this session',
    );
    // The first session's row wasn't touched through the wrong session id.
    const firstAfter = await getWorkoutSession(firstSessionId);
    expect(firstAfter!.exercises).toHaveLength(firstDetail!.exercises.length);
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

  // On-device feedback (2026-07-26): every session should have exactly 2
  // staple (priority 3) exercises, sorted first, and exactly one ab
  // exercise, sorted last — see finalizeSessionComposition (scoring.ts).
  // Each muscle group below has at least one staple candidate except
  // abdominals (none), so pickForGroup's inherent randomness can still land
  // on 0-3 staples before finalization — the assertions only rely on what
  // finalization guarantees, not on which specific candidates got picked.
  test('startWorkoutSession always has exactly 2 staples (sorted first) and exactly one ab exercise (sorted last)', async () => {
    const userId = await insertUser();
    const pushNames = MUSCLE_GROUP_ROTATION[0].muscleNames; // chest, shoulders, triceps, abdominals
    const muscleGroupIds = await insertMuscleGroups(pushNames);

    for (const group of ['chest', 'shoulders', 'triceps']) {
      await insertExercisesForMuscleGroup(muscleGroupIds.get(group)!, `${group}-staple`, 1, { priority: 3 });
      await insertExercisesForMuscleGroup(muscleGroupIds.get(group)!, `${group}-iso`, 2, { priority: 2 });
    }
    await insertExercisesForMuscleGroup(muscleGroupIds.get('abdominals')!, 'abdominals-iso', 3, { priority: 2 });

    const sessionId = await startWorkoutSession(userId);
    const detail = await getWorkoutSession(sessionId);
    const exercises = detail!.exercises;

    const abExercises = exercises.filter((e) => e.exercise.id.startsWith('abdominals-iso'));
    expect(abExercises).toHaveLength(1);
    expect(exercises[exercises.length - 1].exercise.id).toBe(abExercises[0].exercise.id);

    const staples = exercises.filter((e) => e.exercise.priority === 3);
    expect(staples).toHaveLength(2);
    // Staples occupy exactly the first N positions (N = staple count),
    // i.e. no non-staple appears before a staple.
    const priorities = exercises.map((e) => e.exercise.priority);
    expect(priorities.slice(0, staples.length).every((p) => p === 3)).toBe(true);
    expect(priorities.slice(staples.length).every((p) => p !== 3)).toBe(true);
  });

  describe('getMuscleGroupRecoveryContext', () => {
    test('no completed sessions yields an empty map', async () => {
      const userId = await seedDefaultWorld(3);
      expect((await getMuscleGroupRecoveryContext(userId, Date.now())).size).toBe(0);
    });

    test('a just-finished session with logged sets shows up as fatigued for the muscle it trained', async () => {
      const userId = await seedDefaultWorld(3);
      const sessionId = await startWorkoutSession(userId);
      const detail = await getWorkoutSession(sessionId);
      const target = detail!.exercises[0]; // trains one of MUSCLE_GROUP_ROTATION[0]'s (push) muscles

      // 3+ sets is TYPICAL_SETS_FOR_FULL_FATIGUE, so this maxes the set-volume
      // weight component, isolating the time-decay component below.
      await logSet(target.id, 40, 10);
      await logSet(target.id, 40, 10);
      await logSet(target.id, 40, 10);
      await finishWorkoutSession(sessionId);

      const recovery = await getMuscleGroupRecoveryContext(userId, Date.now());
      const trainedMuscle = target.exercise.name.split(' exercise')[0]; // insertExercisesForMuscleGroup's muscleLabel
      const fatigue = recovery.get(trainedMuscle) ?? 0;
      // hoursSince is ~0 (session just finished), so time decay is ~1 — allow
      // slack for the real (sub-millisecond) elapsed time between finishing
      // the session and reading it back.
      expect(fatigue).toBeGreaterThan(0.99);
      expect(fatigue).toBeLessThanOrEqual(1);
    });

    test('a session finished beyond RECOVERY_WINDOW_HOURS ago contributes no fatigue', async () => {
      const userId = await seedDefaultWorld(3);
      const sessionId = await startWorkoutSession(userId);
      const detail = await getWorkoutSession(sessionId);
      const target = detail!.exercises[0];
      await logSet(target.id, 40, 10);
      await finishWorkoutSession(sessionId);

      // Backdate endedAt past the recovery window — getMuscleGroupRecoveryContext
      // filters this out at the query level (gte(endedAt, cutoff)), so it
      // never even reaches the time-decay math.
      const longAgo = new Date(Date.now() - (RECOVERY_WINDOW_HOURS + 1) * 60 * 60 * 1000);
      await db.update(workoutSessions).set({ endedAt: longAgo }).where(eq(workoutSessions.id, sessionId));

      expect((await getMuscleGroupRecoveryContext(userId, Date.now())).size).toBe(0);
    });

    test('an in-progress (not yet completed) session contributes no fatigue', async () => {
      const userId = await seedDefaultWorld(3);
      const sessionId = await startWorkoutSession(userId);
      const detail = await getWorkoutSession(sessionId);
      await logSet(detail!.exercises[0].id, 40, 10);
      // Deliberately not calling finishWorkoutSession.

      expect((await getMuscleGroupRecoveryContext(userId, Date.now())).size).toBe(0);
    });
  });

  describe('getWeeklyVolumeByMuscleGroup', () => {
    function since(): number {
      return Date.now() - WEEKLY_VOLUME_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    }

    test('no completed sessions yields an empty map', async () => {
      const userId = await seedDefaultWorld(3);
      expect((await getWeeklyVolumeByMuscleGroup(userId, since())).size).toBe(0);
    });

    test('sums logged sets for the trained muscle group across completed sessions', async () => {
      const userId = await seedDefaultWorld(3);
      const sessionId = await startWorkoutSession(userId);
      const detail = await getWorkoutSession(sessionId);
      const target = detail!.exercises[0];
      const trainedMuscle = target.exercise.name.split(' exercise')[0];

      await logSet(target.id, 40, 10);
      await logSet(target.id, 40, 10);
      await finishWorkoutSession(sessionId);

      const volume = await getWeeklyVolumeByMuscleGroup(userId, since());
      expect(volume.get(trainedMuscle)).toBe(2);
    });

    test('a session started before the window is excluded', async () => {
      const userId = await seedDefaultWorld(3);
      const sessionId = await startWorkoutSession(userId);
      const detail = await getWorkoutSession(sessionId);
      await logSet(detail!.exercises[0].id, 40, 10);
      await finishWorkoutSession(sessionId);

      const outsideWindow = Date.now() - (WEEKLY_VOLUME_WINDOW_DAYS + 1) * 24 * 60 * 60 * 1000;
      await db.update(workoutSessions).set({ startedAt: new Date(outsideWindow) }).where(eq(workoutSessions.id, sessionId));

      expect((await getWeeklyVolumeByMuscleGroup(userId, since())).size).toBe(0);
    });

    test('an in-progress session does not count toward weekly volume', async () => {
      const userId = await seedDefaultWorld(3);
      const sessionId = await startWorkoutSession(userId);
      const detail = await getWorkoutSession(sessionId);
      await logSet(detail!.exercises[0].id, 40, 10);
      // Deliberately not calling finishWorkoutSession.

      expect((await getWeeklyVolumeByMuscleGroup(userId, since())).size).toBe(0);
    });
  });

  test('a muscle group well past its weekly MRV gets a reduced target set count on its next session', async () => {
    // Matches insertUser's defaults exactly, since estimateTargetSetsReps
    // needs the same UserBody startWorkoutSession itself would have built
    // via getUserBody, to compute a same-inputs baseline for comparison.
    const fixtureUser: UserBody = {
      heightCm: 180,
      weightKg: 80,
      fitnessLevel: 'intermediate',
      gender: 'male',
      birthDate: new Date('1995-01-01'),
      goal: 'hypertrophy',
    };
    const userId = await insertUser();
    const muscleGroupIds = await insertMuscleGroups([
      ...new Set(MUSCLE_GROUP_ROTATION.flatMap((entry) => entry.muscleNames)),
    ]);
    const chestExerciseIds = await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'chest', 3);
    for (const name of MUSCLE_GROUP_ROTATION.flatMap((entry) => entry.muscleNames)) {
      if (name === 'chest') continue;
      await insertExercisesForMuscleGroup(muscleGroupIds.get(name)!, name, 3);
    }

    // A synthetic prior completed session, entirely direct-DB (not via
    // startWorkoutSession, so its exercise pick is fully controlled): tagged
    // as a Legs session so determineNextRotationEntry's real next pick below
    // lands on Push (chest included) — getWeeklyVolumeByMuscleGroup itself
    // doesn't care about this tag, only about the actual logged sets.
    const [priorSession] = await db
      .insert(workoutSessions)
      .values({ userId, startedAt: new Date(), status: 'in_progress' })
      .returning();
    await db.insert(workoutSessionMuscleGroups).values(
      MUSCLE_GROUP_ROTATION[2].muscleNames.map((name) => ({
        sessionId: priorSession.id,
        muscleGroupId: muscleGroupIds.get(name)!,
      })),
    );
    const [priorWorkoutExercise] = await db
      .insert(workoutExercises)
      .values({
        sessionId: priorSession.id,
        exerciseId: chestExerciseIds[0],
        position: 0,
        targetSets: 3,
        targetReps: 10,
        completed: false,
      })
      .returning();
    // 30 sets comfortably clears every fitness level's 'large'-tier MRV
    // (intermediate: 22 — see volumeLandmarks.ts), so this is robust to
    // exactly which chest exercise/level is involved.
    for (let i = 0; i < 30; i++) {
      await logSet(priorWorkoutExercise.id, 40, 10);
    }
    await finishWorkoutSession(priorSession.id);

    const sessionId = await startWorkoutSession(userId);
    const detail = await getWorkoutSession(sessionId);
    expect(detail!.muscleGroupNames.slice().sort()).toEqual([...MUSCLE_GROUP_ROTATION[0].muscleNames].sort());

    const chestInSession = detail!.exercises.find((e) => e.exercise.name.startsWith('chest'));
    expect(chestInSession).toBeDefined();

    const baseline = estimateTargetSetsReps(
      { equipment: chestInSession!.exercise.equipment, mechanic: chestInSession!.exercise.mechanic },
      fixtureUser,
      null,
      null, // no volume adjustment — this is the "no prior volume" baseline
    );
    expect(chestInSession!.targetSets).toBe(Math.max(1, baseline.sets - 1));
    expect(chestInSession!.targetSets).toBeLessThan(baseline.sets);
  });

  describe('deload detection state machine', () => {
    async function completeSessionWithFeedback(
      userId: number,
      feedback: 'poor' | 'average' | 'excellent',
    ): Promise<number> {
      const sessionId = await startWorkoutSession(userId);
      await finishWorkoutSession(sessionId);
      await setWorkoutSessionFeedback(sessionId, feedback);
      return sessionId;
    }

    test('a fresh user with no history is "none"', async () => {
      const userId = await seedDefaultWorld(3);
      expect((await getDeloadState(userId)).status).toBe('none');
    });

    test(`a streak of ${DELOAD_FEEDBACK_STREAK} consecutive 'poor' sessions flips state to "recommended"`, async () => {
      const userId = await seedDefaultWorld(3);
      for (let i = 0; i < DELOAD_FEEDBACK_STREAK; i++) {
        await completeSessionWithFeedback(userId, 'poor');
      }
      expect((await getDeloadState(userId)).status).toBe('recommended');
    });

    test('a broken streak (one non-poor session) does not trigger', async () => {
      const userId = await seedDefaultWorld(3);
      await completeSessionWithFeedback(userId, 'poor');
      await completeSessionWithFeedback(userId, 'average');
      expect((await getDeloadState(userId)).status).toBe('none');
    });

    test('once "recommended", checking again keeps it "recommended" rather than resetting', async () => {
      const userId = await seedDefaultWorld(3);
      for (let i = 0; i < DELOAD_FEEDBACK_STREAK; i++) {
        await completeSessionWithFeedback(userId, 'poor');
      }
      await getDeloadState(userId); // first check triggers 'recommended'
      expect((await getDeloadState(userId)).status).toBe('recommended');
    });

    test('acceptDeload transitions to "active" with a future activeUntil', async () => {
      const userId = await seedDefaultWorld(3);
      await acceptDeload(userId);
      const state = await getDeloadState(userId);
      expect(state.status).toBe('active');
      expect(state.activeUntil).not.toBeNull();
      expect(state.activeUntil!.getTime()).toBeGreaterThan(Date.now());
    });

    test('an active deload reduces targetSets on the next generated session', async () => {
      const userId = await seedDefaultWorld(3);
      await acceptDeload(userId);

      const sessionId = await startWorkoutSession(userId);
      const detail = await getWorkoutSession(sessionId);
      const target = detail!.exercises[0];

      const fixtureUser: UserBody = {
        heightCm: 180,
        weightKg: 80,
        fitnessLevel: 'intermediate',
        gender: 'male',
        birthDate: new Date('1995-01-01'),
        goal: 'hypertrophy',
      };
      // No sets were ever logged in this test, so real weekly volume for
      // every muscle group is 0 -> 'under_mev' — match that here so the
      // comparison isolates deloadActive's own effect from volumeStatus's.
      const withoutDeload = estimateTargetSetsReps(
        { equipment: target.exercise.equipment, mechanic: target.exercise.mechanic },
        fixtureUser,
        null,
        'under_mev',
        false,
      );
      expect(target.targetSets).toBeLessThan(withoutDeload.sets);
    });

    test('dismissDeload resets to "none" and snoozes re-detection even though the trigger is still true', async () => {
      const userId = await seedDefaultWorld(3);
      for (let i = 0; i < DELOAD_FEEDBACK_STREAK; i++) {
        await completeSessionWithFeedback(userId, 'poor');
      }
      await getDeloadState(userId);
      await dismissDeload(userId);
      expect((await getDeloadState(userId)).status).toBe('none');
    });

    test('an active deload auto-expires back to "none" once activeUntil has passed', async () => {
      const userId = await seedDefaultWorld(3);
      await acceptDeload(userId);
      await db
        .update(userDeloadState)
        .set({ activeUntil: new Date(Date.now() - 1000) })
        .where(eq(userDeloadState.userId, userId));
      expect((await getDeloadState(userId)).status).toBe('none');
    });
  });

  // getLikedExerciseIds backs the Exercises tab catalog's favorite heart
  // (src/features/workout/hooks/useLikedExercises) — deliberately the same
  // signal as "Recommend more" on the exercise detail screen, not a separate
  // favorites table. See PRODUCT.md "Exercise catalog".
  describe('getLikedExerciseIds', () => {
    test('returns only exercises marked liked, not less_preferred/disliked, and is scoped per user', async () => {
      const userA = await insertUser();
      const userB = await insertUser();
      const muscleGroupIds = await insertMuscleGroups(['chest']);
      const [likedId, lessPreferredId, dislikedId] = await insertExercisesForMuscleGroup(
        muscleGroupIds.get('chest')!,
        'chest-ex',
        3,
      );

      await setExercisePreference(userA, likedId, 'liked');
      await setExercisePreference(userA, lessPreferredId, 'less_preferred');
      await setExercisePreference(userA, dislikedId, 'disliked');
      await setExercisePreference(userB, likedId, 'liked');

      expect(await getLikedExerciseIds(userA)).toEqual(new Set([likedId]));
      expect(await getLikedExerciseIds(userB)).toEqual(new Set([likedId]));
    });

    test('re-liking after a dislike, and clearing, both update the liked set', async () => {
      const userId = await insertUser();
      const muscleGroupIds = await insertMuscleGroups(['chest']);
      const [exerciseId] = await insertExercisesForMuscleGroup(muscleGroupIds.get('chest')!, 'chest-ex', 1);

      await setExercisePreference(userId, exerciseId, 'disliked');
      expect(await getLikedExerciseIds(userId)).toEqual(new Set());

      await setExercisePreference(userId, exerciseId, 'liked');
      expect(await getLikedExerciseIds(userId)).toEqual(new Set([exerciseId]));

      await clearExercisePreference(userId, exerciseId);
      expect(await getLikedExerciseIds(userId)).toEqual(new Set());
    });
  });

  // excludeSessionId exists specifically for getWorkoutHighlights (below):
  // once a session is marked 'completed', getExercisePr/getLastPerformance
  // would otherwise "beat themselves" using their own just-logged sets.
  describe('getExercisePr / getLastPerformance excludeSessionId', () => {
    test('excluding a session drops its sets from both the PR and the last-performance lookup', async () => {
      const userId = await insertUser();
      const muscleGroupIds = await insertMuscleGroups(['back']);
      const [exerciseId] = await insertExercisesForMuscleGroup(muscleGroupIds.get('back')!, 'back-ex', 1);

      const [session1] = await db
        .insert(workoutSessions)
        .values({ userId, startedAt: new Date(2024, 0, 1), endedAt: new Date(2024, 0, 1), status: 'completed' })
        .returning();
      const [we1] = await db
        .insert(workoutExercises)
        .values({ sessionId: session1.id, exerciseId, position: 0, targetSets: 1, targetReps: 10, completed: true })
        .returning();
      await db.insert(sets).values({ workoutExerciseId: we1.id, setNumber: 1, weight: 50, reps: 10, completedAt: new Date(2024, 0, 1) });

      const [session2] = await db
        .insert(workoutSessions)
        .values({ userId, startedAt: new Date(2024, 0, 8), endedAt: new Date(2024, 0, 8), status: 'completed' })
        .returning();
      const [we2] = await db
        .insert(workoutExercises)
        .values({ sessionId: session2.id, exerciseId, position: 0, targetSets: 1, targetReps: 10, completed: true })
        .returning();
      await db.insert(sets).values({ workoutExerciseId: we2.id, setNumber: 1, weight: 60, reps: 10, completedAt: new Date(2024, 0, 8) });

      expect(await getExercisePr(userId, exerciseId)).toBe(60);
      expect(await getExercisePr(userId, exerciseId, session2.id)).toBe(50);

      expect(await getLastPerformance(userId, exerciseId)).toEqual({ weight: 60, reps: 10 });
      expect(await getLastPerformance(userId, exerciseId, session2.id)).toEqual({ weight: 50, reps: 10 });
    });
  });

  describe('getWorkoutHighlights', () => {
    test('a session that beats the prior PR surfaces a personal_best highlight', async () => {
      const userId = await insertUser();
      const muscleGroupIds = await insertMuscleGroups(['back']);
      const [exerciseId] = await insertExercisesForMuscleGroup(muscleGroupIds.get('back')!, 'back-ex', 1);

      const [priorSession] = await db
        .insert(workoutSessions)
        .values({ userId, startedAt: new Date(2024, 0, 1), endedAt: new Date(2024, 0, 1), status: 'completed' })
        .returning();
      const [priorWe] = await db
        .insert(workoutExercises)
        .values({ sessionId: priorSession.id, exerciseId, position: 0, targetSets: 1, targetReps: 10, completed: true })
        .returning();
      await db.insert(sets).values({ workoutExerciseId: priorWe.id, setNumber: 1, weight: 50, reps: 10, completedAt: new Date(2024, 0, 1) });

      const [session] = await db
        .insert(workoutSessions)
        .values({ userId, startedAt: new Date(), endedAt: new Date(), status: 'completed' })
        .returning();
      const [we] = await db
        .insert(workoutExercises)
        .values({ sessionId: session.id, exerciseId, position: 0, targetSets: 1, targetReps: 10, completed: true })
        .returning();
      await db.insert(sets).values({ workoutExerciseId: we.id, setNumber: 1, weight: 55, reps: 10, completedAt: new Date() });

      const detail = await getWorkoutSession(session.id);
      const highlights = await getWorkoutHighlights(userId, detail!);
      expect(highlights).toEqual([{ type: 'personal_best', exerciseId, exerciseName: expect.any(String), weightKg: 55, deltaKg: 5 }]);
    });

    test('a session that PRs two different exercises surfaces a highlight for each, largest delta first', async () => {
      const userId = await insertUser();
      const muscleGroupIds = await insertMuscleGroups(['back']);
      const [exerciseIdA, exerciseIdB] = await insertExercisesForMuscleGroup(muscleGroupIds.get('back')!, 'back-ex', 2);

      const [priorSession] = await db
        .insert(workoutSessions)
        .values({ userId, startedAt: new Date(2024, 0, 1), endedAt: new Date(2024, 0, 1), status: 'completed' })
        .returning();
      const [priorWeA, priorWeB] = await db
        .insert(workoutExercises)
        .values([
          { sessionId: priorSession.id, exerciseId: exerciseIdA, position: 0, targetSets: 1, targetReps: 10, completed: true },
          { sessionId: priorSession.id, exerciseId: exerciseIdB, position: 1, targetSets: 1, targetReps: 10, completed: true },
        ])
        .returning();
      await db.insert(sets).values([
        { workoutExerciseId: priorWeA.id, setNumber: 1, weight: 50, reps: 10, completedAt: new Date(2024, 0, 1) },
        { workoutExerciseId: priorWeB.id, setNumber: 1, weight: 30, reps: 10, completedAt: new Date(2024, 0, 1) },
      ]);

      const [session] = await db
        .insert(workoutSessions)
        .values({ userId, startedAt: new Date(), endedAt: new Date(), status: 'completed' })
        .returning();
      const [weA, weB] = await db
        .insert(workoutExercises)
        .values([
          { sessionId: session.id, exerciseId: exerciseIdA, position: 0, targetSets: 1, targetReps: 10, completed: true },
          { sessionId: session.id, exerciseId: exerciseIdB, position: 1, targetSets: 1, targetReps: 10, completed: true },
        ])
        .returning();
      // A's delta (+5) is smaller than B's (+10), so B should sort first.
      await db.insert(sets).values([
        { workoutExerciseId: weA.id, setNumber: 1, weight: 55, reps: 10, completedAt: new Date() },
        { workoutExerciseId: weB.id, setNumber: 1, weight: 40, reps: 10, completedAt: new Date() },
      ]);

      const detail = await getWorkoutSession(session.id);
      const highlights = await getWorkoutHighlights(userId, detail!);
      expect(highlights).toEqual([
        { type: 'personal_best', exerciseId: exerciseIdB, exerciseName: expect.any(String), weightKg: 40, deltaKg: 10 },
        { type: 'personal_best', exerciseId: exerciseIdA, exerciseName: expect.any(String), weightKg: 55, deltaKg: 5 },
      ]);
    });

    test('a session with no PR/progression and no history falls back to consistency once the weekly goal is met', async () => {
      const userId = await insertUser();
      const muscleGroupIds = await insertMuscleGroups(['back']);
      const [exerciseId] = await insertExercisesForMuscleGroup(muscleGroupIds.get('back')!, 'back-ex', 1);

      const sessionIds: number[] = [];
      for (let i = 0; i < MUSCLE_GROUP_ROTATION.length; i++) {
        const [session] = await db
          .insert(workoutSessions)
          .values({ userId, startedAt: new Date(), endedAt: new Date(), status: 'completed' })
          .returning();
        const [we] = await db
          .insert(workoutExercises)
          .values({ sessionId: session.id, exerciseId, position: 0, targetSets: 1, targetReps: 10, completed: true })
          .returning();
        // Same weight every time: never a PR, never a progression.
        await db.insert(sets).values({ workoutExerciseId: we.id, setNumber: 1, weight: 40, reps: 10, completedAt: new Date() });
        sessionIds.push(session.id);
      }

      const lastSessionId = sessionIds[sessionIds.length - 1];
      const detail = await getWorkoutSession(lastSessionId);
      const highlights = await getWorkoutHighlights(userId, detail!);
      expect(highlights).toEqual([
        {
          type: 'consistency',
          workoutsThisWeek: MUSCLE_GROUP_ROTATION.length,
          goalPerWeek: MUSCLE_GROUP_ROTATION.length,
        },
      ]);
    });

    test('nothing meaningful happened -> empty array, not a placeholder', async () => {
      const userId = await insertUser();
      const muscleGroupIds = await insertMuscleGroups(['back']);
      const [exerciseId] = await insertExercisesForMuscleGroup(muscleGroupIds.get('back')!, 'back-ex', 1);

      const [session] = await db
        .insert(workoutSessions)
        .values({ userId, startedAt: new Date(), endedAt: new Date(), status: 'completed' })
        .returning();
      const [we] = await db
        .insert(workoutExercises)
        .values({ sessionId: session.id, exerciseId, position: 0, targetSets: 1, targetReps: 10, completed: true })
        .returning();
      await db.insert(sets).values({ workoutExerciseId: we.id, setNumber: 1, weight: 40, reps: 10, completedAt: new Date() });

      const detail = await getWorkoutSession(session.id);
      expect(await getWorkoutHighlights(userId, detail!)).toEqual([]);
    });
  });

  describe('getWorkoutHistoryExport', () => {
    test('returns completed sessions with muscle groups, exercises and sets, newest first', async () => {
      const userId = await seedDefaultWorld(2);

      const s1 = await startWorkoutSession(userId);
      const detail1 = await getWorkoutSession(s1);
      await logSet(detail1!.exercises[0].id, 60, 8);
      await logSet(detail1!.exercises[0].id, 62.5, 6);
      await finishWorkoutSession(s1);

      const s2 = await startWorkoutSession(userId);
      await finishWorkoutSession(s2);

      const history = await getWorkoutHistoryExport(userId);

      expect(history).toHaveLength(2);
      // Newest session first, matching getCompletedSessions's ordering.
      expect(history[0].id).toBe(s2);
      expect(history[1].id).toBe(s1);

      const exported1 = history[1];
      expect(exported1.muscleGroupNames.slice().sort()).toEqual(
        [...MUSCLE_GROUP_ROTATION[0].muscleNames].sort(),
      );
      expect(exported1.exercises.length).toBe(detail1!.exercises.length);
      const exportedFirstExercise = exported1.exercises.find((e) => e.exerciseId === detail1!.exercises[0].exerciseId);
      expect(exportedFirstExercise?.sets).toEqual([
        { setNumber: 1, weight: 60, reps: 8, completedAt: expect.any(String) },
        { setNumber: 2, weight: 62.5, reps: 6, completedAt: expect.any(String) },
      ]);
    });

    test('excludes in-progress sessions and returns an empty array with no history', async () => {
      const userId = await seedDefaultWorld(2);
      await startWorkoutSession(userId);

      expect(await getWorkoutHistoryExport(userId)).toEqual([]);
    });
  });

  // ---------------------------------------------------------------------
  // Full-body plan (users.workoutMode === 'full_body', ALGORITHM.md §1i)
  // ---------------------------------------------------------------------

  describe('full-body plan', () => {
    // Matches insertUser's defaults, same reasoning as the MRV test above:
    // a baseline has to be computed from the UserBody getUserBody builds.
    const fixtureUser: UserBody = {
      heightCm: 180,
      weightKg: 80,
      fitnessLevel: 'intermediate',
      gender: 'male',
      birthDate: new Date('1995-01-01'),
      goal: 'hypertrophy',
    };

    // One pattern-tagged exercise pool per muscle group the plan draws on,
    // which seedDefaultWorld can't provide: its fixtures leave `pattern`
    // null, and the compound slots select *by* pattern. `skip` leaves a
    // muscle group out of the catalog entirely, for the degradation tests.
    // Everything is inserted as a compound so a target-set assertion doesn't
    // depend on which mechanic a slot happened to pick.
    const PATTERNS_BY_GROUP: [string, string | null][] = [
      ['quadriceps', 'squat'],
      ['hamstrings', 'hip_hinge'],
      ['glutes', 'hip_thrust'],
      ['chest', 'horizontal_press'],
      ['lats', 'vertical_pull'],
      ['middle back', 'horizontal_pull'],
      ['shoulders', 'overhead_press'],
      ['abdominals', null],
      ['biceps', null],
      ['triceps', null],
      ['calves', 'calf_raise'],
    ];

    async function seedFullBodyWorld(
      options: { workoutMode?: 'rotation' | 'full_body'; skip?: string[]; patternOverrides?: Record<string, string | null> } = {},
    ): Promise<number> {
      const userId = await insertUser({ workoutMode: options.workoutMode ?? 'full_body' });
      // ALL_MUSCLE_NAMES (the rotation's groups) plus anything only the
      // full-body plan touches, so muscle_groups is complete either way.
      const names = [...new Set([...ALL_MUSCLE_NAMES, ...PATTERNS_BY_GROUP.map(([name]) => name)])];
      const muscleGroupIds = await insertMuscleGroups(names);
      for (const [name, defaultPattern] of PATTERNS_BY_GROUP) {
        if (options.skip?.includes(name)) continue;
        const pattern = options.patternOverrides && name in options.patternOverrides
          ? options.patternOverrides[name]
          : defaultPattern;
        await insertExercisesForMuscleGroup(muscleGroupIds.get(name)!, name, 3, { pattern, mechanic: 'compound' });
      }
      return userId;
    }

    test('builds a whole-body session at the full-body budget', async () => {
      const userId = await seedFullBodyWorld();

      const sessionId = await startWorkoutSession(userId);
      const detail = await getWorkoutSession(sessionId);

      expect(detail!.exercises).toHaveLength(FULL_BODY_SESSION_EXERCISES);
      expect(detail!.exercises.length).toBeGreaterThan(MAX_SESSION_EXERCISES);
      // Every compound slot is filled from its own pattern list — the "one
      // session covers the whole body" claim. Asserted per slot rather than
      // against fixed pattern names because a slot's list is a set of
      // alternatives: the hinge slot is equally well filled by a hip_hinge
      // or a hip_thrust, and which one the softmax draws is random.
      const patterns = new Set(detail!.exercises.map((e) => e.exercise.pattern));
      for (const slot of FULL_BODY_COMPOUND_SLOTS) {
        expect(slot.patterns!.some((pattern) => patterns.has(pattern))).toBe(true);
      }
      // No duplicates across slots, including the two that share a pool
      // (vertical/horizontal pull both draw on lats).
      const exerciseIds = detail!.exercises.map((e) => e.exerciseId);
      expect(new Set(exerciseIds).size).toBe(exerciseIds.length);
    });

    test('persists the plan on the session and labels it as full body', async () => {
      const userId = await seedFullBodyWorld();

      const sessionId = await startWorkoutSession(userId);
      const detail = await getWorkoutSession(sessionId);

      expect(detail!.mode).toBe('full_body');
      expect(sessionPlanKey(detail!)).toBe('full_body');
      // Without the stored mode this would come back 'push': a full-body
      // session's muscle groups overlap all three rotation entries equally.
      expect(matchRotationKey(detail!.muscleGroupNames)).toBe('push');
    });

    test('records only the muscle groups its exercises actually train', async () => {
      const userId = await seedFullBodyWorld();

      const sessionId = await startWorkoutSession(userId);
      const detail = await getWorkoutSession(sessionId);

      // Read off the picks, not the slot template: 'lower back', 'traps' and
      // the rest of the rotation's groups are never trained here.
      expect(detail!.muscleGroupNames).not.toContain('lower back');
      expect(detail!.muscleGroupNames).not.toContain('traps');
      expect(detail!.muscleGroupNames.length).toBeGreaterThan(0);
      for (const name of detail!.muscleGroupNames) {
        expect(FULL_BODY_MUSCLE_NAMES).toContain(name);
      }
    });

    test('orders abs last and the leg compounds first', async () => {
      const userId = await seedFullBodyWorld();

      const sessionId = await startWorkoutSession(userId);
      const detail = await getWorkoutSession(sessionId);

      const names = detail!.exercises.map((e) => e.exercise.name);
      expect(names[0].startsWith('quadriceps')).toBe(true);
      expect(names[names.length - 1].startsWith('abdominals')).toBe(true);
    });

    test('does not add the under-MEV set bonus the rotation plan adds', async () => {
      // A session with no logged history is under MEV for every muscle group,
      // so the rotation path's VOLUME_SET_ADJUSTMENT gives every exercise
      // +1 set. The full-body path suppresses that: nine exercises already
      // carry the extra volume (see FULL_BODY_SESSION_EXERCISES).
      const baseline = estimateTargetSetsReps({ equipment: 'barbell', mechanic: 'compound' }, fixtureUser, null, null);

      const fullBodyUserId = await seedFullBodyWorld();
      const fullBodyDetail = await getWorkoutSession(await startWorkoutSession(fullBodyUserId));
      for (const exercise of fullBodyDetail!.exercises) {
        expect(exercise.targetSets).toBe(baseline.sets);
      }

      // A second user over the *same* catalog (seeding the world twice would
      // collide on muscle_groups.name) — identical pools, different plan.
      const rotationUserId = await insertUser({ workoutMode: 'rotation' });
      const rotationDetail = await getWorkoutSession(await startWorkoutSession(rotationUserId));
      for (const exercise of rotationDetail!.exercises) {
        expect(exercise.targetSets).toBe(baseline.sets + 1);
      }
    });

    test('previews the plan instead of the next rotation entry', async () => {
      const userId = await seedFullBodyWorld();

      const preview = await previewNextRotation(userId);

      expect(preview.key).toBe('full_body');
      expect(preview.muscleNames).toEqual(FULL_BODY_MUSCLE_NAMES);
      expect(preview.muscleStatus).toHaveLength(FULL_BODY_MUSCLE_NAMES.length);
    });

    test('previewWorkoutSession hands back the full-body composition it displayed', async () => {
      const userId = await seedFullBodyWorld();

      const { preview, composition } = await previewWorkoutSession(userId);
      expect(preview.key).toBe('full_body');
      expect(preview.totalExercises).toBe(FULL_BODY_SESSION_EXERCISES);
      // Every section carries at least one exercise (no "· 0" headings), and
      // each muscle group appears as exactly one section.
      const sectionNames = preview.groups.map((g) => g.groupName);
      expect(new Set(sectionNames).size).toBe(sectionNames.length);
      for (const group of preview.groups) expect(group.exercises.length).toBeGreaterThan(0);

      const sessionId = await startWorkoutSession(userId, composition);
      const detail = await getWorkoutSession(sessionId);
      expect(detail!.exercises.map((e) => e.exerciseId)).toEqual(composition.orderedExerciseIds);
      expect(detail!.mode).toBe('full_body');
    });

    test('a full-body session does not shift the Push/Pull/Legs rotation', async () => {
      const userId = await seedFullBodyWorld({ workoutMode: 'rotation' });

      // A real rotation session first — Push, with no history.
      const pushSessionId = await startWorkoutSession(userId);
      const pushDetail = await getWorkoutSession(pushSessionId);
      expect(matchRotationKey(pushDetail!.muscleGroupNames)).toBe('push');
      await finishWorkoutSession(pushSessionId);

      // Then a full-body one, completed.
      await updateUserWorkoutMode(userId, 'full_body');
      await finishWorkoutSession(await startWorkoutSession(userId));

      // Back to rotation: the cycle resumes after Push rather than being
      // thrown by the full-body session's all-three-entries overlap (which
      // on its own would resolve to Push and hand back Pull — the same
      // answer, so the next session after *that* is what proves it: Legs).
      await updateUserWorkoutMode(userId, 'rotation');
      const pullSessionId = await startWorkoutSession(userId);
      const pullDetail = await getWorkoutSession(pullSessionId);
      expect(matchRotationKey(pullDetail!.muscleGroupNames)).toBe('pull');
      await finishWorkoutSession(pullSessionId);

      const legsDetail = await getWorkoutSession(await startWorkoutSession(userId));
      expect(matchRotationKey(legsDetail!.muscleGroupNames)).toBe('legs');
    });

    test('falls back to the whole muscle group when no exercise matches a slot pattern', async () => {
      // This user's only quad exercises are leg extensions — no squat
      // pattern anywhere in the catalog. The slot must still train quads.
      const userId = await seedFullBodyWorld({ patternOverrides: { quadriceps: 'knee_extension' } });

      const detail = await getWorkoutSession(await startWorkoutSession(userId));

      expect(detail!.exercises).toHaveLength(FULL_BODY_SESSION_EXERCISES);
      expect(detail!.muscleGroupNames).toContain('quadriceps');
      expect(detail!.exercises.some((e) => e.exercise.pattern === 'knee_extension')).toBe(true);
    });

    test('passes an unfillable slot budget down the residual queue', async () => {
      // No chest exercises at all (not even an unpatterned one), so the
      // horizontal-press slot can't be filled — the session should still
      // come back at full size by reaching further down the residual queue,
      // rather than losing an exercise.
      const userId = await seedFullBodyWorld({ skip: ['chest'] });

      const detail = await getWorkoutSession(await startWorkoutSession(userId));

      expect(detail!.exercises).toHaveLength(FULL_BODY_SESSION_EXERCISES);
      expect(detail!.muscleGroupNames).not.toContain('chest');
      expect(detail!.muscleGroupNames).toContain('calves');
    });

    test('counts a finished full-body session toward a one-per-week consistency goal', async () => {
      const userId = await seedFullBodyWorld();
      const sessionId = await startWorkoutSession(userId);
      const detail = await getWorkoutSession(sessionId);
      // One logged set, no PR/progression to beat (nothing prior), so the
      // consistency highlight is the one that can surface.
      await logSet(detail!.exercises[0].id, 40, 10);
      await finishWorkoutSession(sessionId);

      const highlights = await getWorkoutHighlights(userId, (await getWorkoutSession(sessionId))!);

      // goalPerWeek is 1 in full-body mode (3 — one per rotation entry — in
      // rotation mode), so a single session crosses the weekly goal.
      expect(highlights).toEqual([{ type: 'consistency', workoutsThisWeek: 1, goalPerWeek: 1 }]);
    });
  });
});
