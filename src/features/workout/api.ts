import { and, desc, eq, inArray } from 'drizzle-orm';

import { db } from '@/db/client';
import {
  exerciseMuscles,
  exercises,
  muscleGroups,
  sets,
  workoutExercises,
  workoutSessionMuscleGroups,
  workoutSessions,
} from '@/db/schema';
import { sampleRandom } from '@/utils/random';

import { MUSCLE_GROUP_ROTATION } from './rotation';
import type { CompletedSessionSummary, Exercise, WorkoutSessionDetail } from './types';

const RECENT_SESSIONS_TO_EXCLUDE = 3;
const EXERCISES_PER_MUSCLE_GROUP = 2;

async function getMuscleGroupIdsByNames(names: readonly string[]): Promise<number[]> {
  const rows = await db
    .select({ id: muscleGroups.id })
    .from(muscleGroups)
    .where(inArray(muscleGroups.name, names as string[]));
  return rows.map((r) => r.id);
}

async function determineNextRotationEntry(userId: number) {
  const [lastCompleted] = await db
    .select({ id: workoutSessions.id })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, 'completed')))
    .orderBy(desc(workoutSessions.startedAt))
    .limit(1);

  if (!lastCompleted) return MUSCLE_GROUP_ROTATION[0];

  const lastGroupRows = await db
    .select({ muscleGroupId: workoutSessionMuscleGroups.muscleGroupId })
    .from(workoutSessionMuscleGroups)
    .where(eq(workoutSessionMuscleGroups.sessionId, lastCompleted.id));
  const lastGroupIds = new Set(lastGroupRows.map((r) => r.muscleGroupId));

  let bestIndex = 0;
  let bestOverlap = -1;
  for (let i = 0; i < MUSCLE_GROUP_ROTATION.length; i++) {
    const ids = await getMuscleGroupIdsByNames(MUSCLE_GROUP_ROTATION[i].muscleNames);
    const overlap = ids.filter((id) => lastGroupIds.has(id)).length;
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      bestIndex = i;
    }
  }

  return MUSCLE_GROUP_ROTATION[(bestIndex + 1) % MUSCLE_GROUP_ROTATION.length];
}

async function getExcludedExerciseIds(userId: number, muscleGroupId: number): Promise<Set<string>> {
  const recentSessions = await db
    .select({ id: workoutSessions.id })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, 'completed')))
    .orderBy(desc(workoutSessions.startedAt))
    .limit(RECENT_SESSIONS_TO_EXCLUDE);

  if (recentSessions.length === 0) return new Set();

  const rows = await db
    .select({ exerciseId: workoutExercises.exerciseId })
    .from(workoutExercises)
    .innerJoin(exerciseMuscles, eq(exerciseMuscles.exerciseId, workoutExercises.exerciseId))
    .where(
      and(
        inArray(
          workoutExercises.sessionId,
          recentSessions.map((s) => s.id),
        ),
        eq(exerciseMuscles.muscleGroupId, muscleGroupId),
      ),
    );

  return new Set(rows.map((r) => r.exerciseId));
}

async function selectExercisesForMuscleGroup(userId: number, muscleGroupId: number): Promise<Exercise[]> {
  const poolRows = await db
    .select()
    .from(exercises)
    .innerJoin(exerciseMuscles, eq(exerciseMuscles.exerciseId, exercises.id))
    .where(eq(exerciseMuscles.muscleGroupId, muscleGroupId));

  const pool = poolRows.map((row) => row.exercises);
  const excluded = await getExcludedExerciseIds(userId, muscleGroupId);
  const filteredPool = pool.filter((exercise) => !excluded.has(exercise.id));

  return sampleRandom(filteredPool.length >= EXERCISES_PER_MUSCLE_GROUP ? filteredPool : pool, EXERCISES_PER_MUSCLE_GROUP);
}

export async function getInProgressSession(userId: number): Promise<{ id: number } | null> {
  const [row] = await db
    .select({ id: workoutSessions.id })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, 'in_progress')))
    .orderBy(desc(workoutSessions.startedAt))
    .limit(1);
  return row ?? null;
}

export async function getCompletedSessions(userId: number): Promise<CompletedSessionSummary[]> {
  const sessions = await db
    .select()
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, 'completed')))
    .orderBy(desc(workoutSessions.startedAt));

  if (sessions.length === 0) return [];

  const groupRows = await db
    .select({ sessionId: workoutSessionMuscleGroups.sessionId, name: muscleGroups.name })
    .from(workoutSessionMuscleGroups)
    .innerJoin(muscleGroups, eq(muscleGroups.id, workoutSessionMuscleGroups.muscleGroupId))
    .where(
      inArray(
        workoutSessionMuscleGroups.sessionId,
        sessions.map((s) => s.id),
      ),
    );

  return sessions.map((session) => ({
    id: session.id,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    muscleGroupNames: groupRows.filter((g) => g.sessionId === session.id).map((g) => g.name),
  }));
}

export async function startWorkoutSession(userId: number): Promise<number> {
  const entry = await determineNextRotationEntry(userId);
  const muscleGroupIds = await getMuscleGroupIdsByNames(entry.muscleNames);

  const [session] = await db
    .insert(workoutSessions)
    .values({ userId, startedAt: new Date(), status: 'in_progress' })
    .returning();

  await db
    .insert(workoutSessionMuscleGroups)
    .values(muscleGroupIds.map((muscleGroupId) => ({ sessionId: session.id, muscleGroupId })));

  let position = 0;
  for (const muscleGroupId of muscleGroupIds) {
    const selected = await selectExercisesForMuscleGroup(userId, muscleGroupId);
    for (const exercise of selected) {
      await db.insert(workoutExercises).values({
        sessionId: session.id,
        exerciseId: exercise.id,
        position: position++,
        targetSets: exercise.targetSetsDefault,
        targetReps: exercise.targetRepsDefault,
        completed: false,
      });
    }
  }

  return session.id;
}

export async function getWorkoutSession(sessionId: number): Promise<WorkoutSessionDetail | null> {
  const [session] = await db.select().from(workoutSessions).where(eq(workoutSessions.id, sessionId));
  if (!session) return null;

  const muscleGroupRows = await db
    .select({ name: muscleGroups.name })
    .from(workoutSessionMuscleGroups)
    .innerJoin(muscleGroups, eq(muscleGroups.id, workoutSessionMuscleGroups.muscleGroupId))
    .where(eq(workoutSessionMuscleGroups.sessionId, sessionId));

  const exerciseRows = await db
    .select()
    .from(workoutExercises)
    .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
    .where(eq(workoutExercises.sessionId, sessionId))
    .orderBy(workoutExercises.position);

  const setRows =
    exerciseRows.length === 0
      ? []
      : await db.select().from(sets).where(
          inArray(
            sets.workoutExerciseId,
            exerciseRows.map((r) => r.workout_exercises.id),
          ),
        );

  return {
    ...session,
    muscleGroupNames: muscleGroupRows.map((r) => r.name),
    exercises: exerciseRows.map((row) => ({
      ...row.workout_exercises,
      exercise: row.exercises,
      sets: setRows
        .filter((s) => s.workoutExerciseId === row.workout_exercises.id)
        .sort((a, b) => a.setNumber - b.setNumber),
    })),
  };
}

export async function logSet(workoutExerciseId: number, weight: number, reps: number): Promise<void> {
  const existing = await db
    .select({ id: sets.id })
    .from(sets)
    .where(eq(sets.workoutExerciseId, workoutExerciseId));

  await db.insert(sets).values({
    workoutExerciseId,
    setNumber: existing.length + 1,
    weight,
    reps,
    completedAt: new Date(),
  });
}

export async function setExerciseCompleted(workoutExerciseId: number, completed: boolean): Promise<void> {
  await db.update(workoutExercises).set({ completed }).where(eq(workoutExercises.id, workoutExerciseId));
}

export async function finishWorkoutSession(sessionId: number): Promise<void> {
  await db
    .update(workoutSessions)
    .set({ endedAt: new Date(), status: 'completed' })
    .where(eq(workoutSessions.id, sessionId));
}

export async function getExerciseDetail(exerciseId: string): Promise<Exercise | null> {
  const [row] = await db.select().from(exercises).where(eq(exercises.id, exerciseId));
  return row ?? null;
}
