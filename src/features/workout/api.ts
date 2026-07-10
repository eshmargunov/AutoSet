import { and, desc, eq, inArray } from 'drizzle-orm';

import { db } from '@/db/client';
import {
  exerciseMuscles,
  exercisePreferences,
  exercises,
  muscleGroups,
  sets,
  users,
  workoutExercises,
  workoutSessionMuscleGroups,
  workoutSessions,
} from '@/db/schema';

import { MUSCLE_GROUP_ROTATION } from './rotation';
import {
  distributeExerciseCounts,
  orderSession,
  pickForGroup,
  RECENCY_HISTORY_LENGTH,
  splitPreferences,
} from './scoring';
import type { Exercise as ScoringExercise, Level as ScoringLevel, SessionRecord, WorkoutContext } from './scoring';
import type { Pattern, Region } from './taxonomy';
import type { CompletedSessionSummary, Exercise, WorkoutSessionDetail } from './types';

// Derived from scoring.ts's RECENCY_PENALTY table so the two can't drift out
// of sync (soft recency penalty over the last few sessions).
const RECENT_SESSIONS_TO_EXCLUDE = RECENCY_HISTORY_LENGTH;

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

// free-exercise-db's `level` vocabulary (see scoring.ts) uses 'expert' where
// the user-facing fitness level uses 'advanced'.
function toScoringLevel(level: 'beginner' | 'intermediate' | 'advanced'): ScoringLevel {
  return level === 'advanced' ? 'expert' : level;
}

// Builds the scoring context shared across all muscle groups in a session:
// user goal and level, recent history (for the soft recency penalty),
// available equipment, and the user's liked/disliked exercises.
async function buildWorkoutContext(userId: number): Promise<WorkoutContext> {
  const [user] = await db
    .select({ fitnessLevel: users.fitnessLevel, goal: users.goal })
    .from(users)
    .where(eq(users.id, userId));

  const recentSessions = await db
    .select({ id: workoutSessions.id })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, 'completed')))
    .orderBy(desc(workoutSessions.startedAt))
    .limit(RECENT_SESSIONS_TO_EXCLUDE);

  const history: SessionRecord[] = [];
  if (recentSessions.length > 0) {
    const sessionIds = recentSessions.map((s) => s.id);
    const exerciseRows = await db
      .select({ sessionId: workoutExercises.sessionId, exerciseId: workoutExercises.exerciseId })
      .from(workoutExercises)
      .where(inArray(workoutExercises.sessionId, sessionIds));

    for (const s of recentSessions) {
      history.push({
        date: 0,
        exerciseIds: exerciseRows.filter((r) => r.sessionId === s.id).map((r) => r.exerciseId),
      });
    }
  }

  const equipmentRows = await db.selectDistinct({ equipment: exercises.equipment }).from(exercises);
  const availableEquipment = new Set(
    equipmentRows.map((r) => r.equipment).filter((e): e is string => e !== null),
  );

  const preferenceRows = await db
    .select({ exerciseId: exercisePreferences.exerciseId, preference: exercisePreferences.preference })
    .from(exercisePreferences)
    .where(eq(exercisePreferences.userId, userId));
  const { likes, dislikes } = splitPreferences(preferenceRows);

  return {
    goal: user?.goal ?? 'hypertrophy',
    level: toScoringLevel(user?.fitnessLevel ?? 'beginner'),
    availableEquipment,
    history,
    likes,
    dislikes,
  };
}

async function selectExercisesForMuscleGroup(
  ctx: WorkoutContext,
  muscleGroupId: number,
  count: number,
  excludeIds: ReadonlySet<string>,
): Promise<Exercise[]> {
  // role = 'primary' only: exerciseMuscles also carries 'secondary' rows
  // (e.g. Bench Press -> triceps), and without this filter an exercise
  // shows up in every muscle group it merely assists, not just the one it
  // targets. That both dilutes a group's pool with off-target movements and
  // — combined with excludeIds below — is what let the same exercise get
  // picked twice in one session (once per group it happened to touch).
  const poolRows = await db
    .select()
    .from(exercises)
    .innerJoin(exerciseMuscles, eq(exerciseMuscles.exerciseId, exercises.id))
    .where(and(eq(exerciseMuscles.muscleGroupId, muscleGroupId), eq(exerciseMuscles.role, 'primary')));

  // poolExercises() is generic over the closed Enrichment taxonomy (region/
  // pattern), which the exercises table stores as plain nullable text —
  // filter inline rather than widening the schema's column types for this.
  // excludeIds hard-excludes exercises already picked for an earlier muscle
  // group in this same session (startWorkoutSession loops per DB muscle
  // group, so nothing else prevents a cross-group duplicate).
  const pool = poolRows
    .map((row) => row.exercises)
    .filter((e) => !e.excludeFromPool && !excludeIds.has(e.id));
  if (pool.length === 0) return [];

  const primaryMuscleRows = await db
    .select({ exerciseId: exerciseMuscles.exerciseId, name: muscleGroups.name })
    .from(exerciseMuscles)
    .innerJoin(muscleGroups, eq(muscleGroups.id, exerciseMuscles.muscleGroupId))
    .where(
      and(
        inArray(
          exerciseMuscles.exerciseId,
          pool.map((e) => e.id),
        ),
        eq(exerciseMuscles.role, 'primary'),
      ),
    );
  const primaryMusclesById = new Map<string, string[]>();
  for (const row of primaryMuscleRows) {
    const list = primaryMusclesById.get(row.exerciseId) ?? [];
    list.push(row.name);
    primaryMusclesById.set(row.exerciseId, list);
  }

  const scoringPool: ScoringExercise[] = pool.map((e) => ({
    ...e,
    // The DB stores region/pattern as plain text; assertEnrichment (run at
    // seed time) guarantees every value is a member of the closed taxonomy.
    region: e.region as Region | null,
    pattern: e.pattern as Pattern | null,
    primaryMuscles: primaryMusclesById.get(e.id) ?? [],
    secondaryMuscles: [],
  }));

  const picked = orderSession(pickForGroup(scoringPool, ctx, count));
  const poolById = new Map(pool.map((e) => [e.id, e]));
  return picked.map((e) => poolById.get(e.id)!);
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
  const ctx = await buildWorkoutContext(userId);
  const counts = distributeExerciseCounts(muscleGroupIds.length);

  // Selection is read-only (and awaits the pool/preference queries), so it
  // happens before the transaction below. usedExerciseIds is threaded
  // through the loop so a later group in the same session can't re-pick an
  // exercise an earlier group already claimed.
  const usedExerciseIds = new Set<string>();
  const selectedByGroup: Exercise[][] = [];
  for (let i = 0; i < muscleGroupIds.length; i++) {
    const selected = await selectExercisesForMuscleGroup(ctx, muscleGroupIds[i], counts[i], usedExerciseIds);
    for (const exercise of selected) usedExerciseIds.add(exercise.id);
    selectedByGroup.push(selected);
  }

  // Writes are wrapped in a transaction so a crash/kill mid-session-creation
  // can't leave an orphaned in_progress session with a partial exercise
  // list. The expo-sqlite driver runs transactions synchronously (see
  // drizzle-orm/expo-sqlite's session.js), so the callback must stay
  // synchronous — .run()/.all() instead of await, per drizzle's documented
  // pattern for sync SQLite drivers.
  return db.transaction((tx) => {
    const [session] = tx
      .insert(workoutSessions)
      .values({ userId, startedAt: new Date(), status: 'in_progress' })
      .returning()
      .all();

    tx.insert(workoutSessionMuscleGroups)
      .values(muscleGroupIds.map((muscleGroupId) => ({ sessionId: session.id, muscleGroupId })))
      .run();

    let position = 0;
    for (const selected of selectedByGroup) {
      for (const exercise of selected) {
        tx.insert(workoutExercises)
          .values({
            sessionId: session.id,
            exerciseId: exercise.id,
            position: position++,
            targetSets: exercise.targetSetsDefault,
            targetReps: exercise.targetRepsDefault,
            completed: false,
          })
          .run();
      }
    }

    return session.id;
  });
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

export type ExercisePreference = 'liked' | 'disliked' | null;

export async function getExercisePreference(userId: number, exerciseId: string): Promise<ExercisePreference> {
  const [row] = await db
    .select({ preference: exercisePreferences.preference })
    .from(exercisePreferences)
    .where(and(eq(exercisePreferences.userId, userId), eq(exercisePreferences.exerciseId, exerciseId)))
    .limit(1);
  return row?.preference ?? null;
}

// Upsert: liking an exercise you'd previously disliked (or vice versa)
// overwrites the row rather than stacking — a preference is one or the other.
export async function setExercisePreference(
  userId: number,
  exerciseId: string,
  preference: 'liked' | 'disliked',
): Promise<void> {
  await db
    .insert(exercisePreferences)
    .values({ userId, exerciseId, preference, createdAt: new Date() })
    .onConflictDoUpdate({
      target: [exercisePreferences.userId, exercisePreferences.exerciseId],
      set: { preference, createdAt: new Date() },
    });
}

export async function clearExercisePreference(userId: number, exerciseId: string): Promise<void> {
  await db
    .delete(exercisePreferences)
    .where(and(eq(exercisePreferences.userId, userId), eq(exercisePreferences.exerciseId, exerciseId)));
}
