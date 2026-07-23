import { and, desc, eq, inArray } from 'drizzle-orm';

import { db } from '@/db/client';
import {
  exerciseMuscles,
  exercisePreferences,
  exercises,
  muscleGroups,
  sets,
  userEquipment,
  users,
  workoutExercises,
  workoutSessionMuscleGroups,
  workoutSessions,
} from '@/db/schema';
import { calculateAge } from '@/utils/date';

import { MUSCLE_GROUP_ROTATION } from './rotation';
import type { RotationKey } from './rotation';
import {
  distributeExerciseCounts,
  orderSession,
  pickForGroup,
  RECENCY_HISTORY_LENGTH,
  smoothFeedback,
  splitPreferences,
} from './scoring';
import type {
  Exercise as ScoringExercise,
  Level as ScoringLevel,
  SessionRecord,
  WorkoutContext,
  WorkoutFeedback,
} from './scoring';
import type { Pattern, Region } from './taxonomy';
import type { CompletedSessionSummary, Exercise, ExerciseWithMuscles, WorkoutSessionDetail } from './types';
import { estimateTargetSetsReps, latestSessionSets } from './weightEstimation';
import type { LoggedSet, UserBody } from './weightEstimation';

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
    // id as a tiebreaker: startedAt alone can collide (e.g. two sessions
    // created within the same millisecond), and an ambiguous "most recent"
    // pick here would desync the rotation.
    .orderBy(desc(workoutSessions.startedAt), desc(workoutSessions.id))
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

// Read-only preview of what determineNextRotationEntry would pick, for the
// Home screen's "today's plan" card — shown before the user ever presses
// Start, unlike determineNextRotationEntry's own callers (startWorkoutSession)
// which commit to it by creating a session. Returns just the display-relevant
// fields rather than the full internal rotation entry.
export async function previewNextRotation(
  userId: number,
): Promise<{ key: RotationKey; muscleNames: string[] }> {
  const entry = await determineNextRotationEntry(userId);
  return { key: entry.key, muscleNames: [...entry.muscleNames] };
}

// free-exercise-db's `level` vocabulary (see scoring.ts) uses 'expert' where
// the user-facing fitness level uses 'advanced'.
function toScoringLevel(level: 'beginner' | 'intermediate' | 'advanced'): ScoringLevel {
  return level === 'advanced' ? 'expert' : level;
}

// Feeds estimateTargetSetsReps (see weightEstimation.ts) when a session's
// exercises are assigned their initial targets, so those targets reflect the
// user's build and training level rather than a flat default.
async function getUserBody(userId: number): Promise<UserBody | null> {
  const [user] = await db
    .select({
      heightCm: users.heightCm,
      weightKg: users.weightKg,
      fitnessLevel: users.fitnessLevel,
      gender: users.gender,
      birthDate: users.birthDate,
      goal: users.goal,
    })
    .from(users)
    .where(eq(users.id, userId));
  return user ?? null;
}

function targetsFor(
  exercise: Exercise,
  userBody: UserBody | null,
  lastFeedback: WorkoutFeedback | null,
): { targetSets: number; targetReps: number } {
  if (!userBody) return { targetSets: exercise.targetSetsDefault, targetReps: exercise.targetRepsDefault };
  const { sets, reps } = estimateTargetSetsReps(exercise, userBody, lastFeedback);
  return { targetSets: sets, targetReps: reps };
}

// Builds the scoring context shared across all muscle groups in a session:
// user goal and level, recent history (for the soft recency penalty),
// available equipment, and the user's liked/disliked exercises.
async function buildWorkoutContext(userId: number): Promise<WorkoutContext> {
  const [user] = await db
    .select({ fitnessLevel: users.fitnessLevel, goal: users.goal, birthDate: users.birthDate })
    .from(users)
    .where(eq(users.id, userId));

  const recentSessions = await db
    .select({ id: workoutSessions.id, feedback: workoutSessions.feedback })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, 'completed')))
    .orderBy(desc(workoutSessions.startedAt), desc(workoutSessions.id))
    .limit(RECENT_SESSIONS_TO_EXCLUDE);
  // recentSessions is ordered newest-first and already limited to the same
  // window smoothFeedback weights over, so this reuses the query rather
  // than fetching feedback separately — see scoring.ts's smoothFeedback for
  // why a recency-weighted trend replaces "just the most recent rating."
  const recentFeedback: WorkoutFeedback | null = smoothFeedback(recentSessions.map((s) => s.feedback));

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

  // Zero rows means the user hasn't opened the equipment picker yet (see
  // profile/api.ts's setUserEquipment) — fall back to every equipment type
  // in the DB rather than filtering everything out for a user who never
  // made a choice. See ALGORITHM.md §6 item 3.
  const userEquipmentRows = await db
    .select({ equipment: userEquipment.equipment })
    .from(userEquipment)
    .where(eq(userEquipment.userId, userId));
  let availableEquipment: Set<string>;
  if (userEquipmentRows.length > 0) {
    availableEquipment = new Set(userEquipmentRows.map((r) => r.equipment));
  } else {
    const equipmentRows = await db.selectDistinct({ equipment: exercises.equipment }).from(exercises);
    availableEquipment = new Set(
      equipmentRows.map((r) => r.equipment).filter((e): e is string => e !== null),
    );
  }

  const preferenceRows = await db
    .select({ exerciseId: exercisePreferences.exerciseId, preference: exercisePreferences.preference })
    .from(exercisePreferences)
    .where(eq(exercisePreferences.userId, userId));
  const { likes, lessPreferred, dislikes } = splitPreferences(preferenceRows);

  return {
    goal: user?.goal ?? 'hypertrophy',
    level: toScoringLevel(user?.fitnessLevel ?? 'beginner'),
    age: user?.birthDate ? calculateAge(user.birthDate) : null,
    availableEquipment,
    history,
    likes,
    lessPreferred,
    dislikes,
    recentFeedback,
  };
}

// Builds the scoring pool for one DB muscle group: every non-excluded
// exercise that trains it as a 'primary' muscle, minus excludeIds. Shared by
// selectExercisesForMuscleGroup (initial session generation) and
// swapWorkoutExercise (mid-session replacement) so both draw from the same
// pool-construction rules.
async function buildScoringPool(
  muscleGroupId: number,
  excludeIds: ReadonlySet<string>,
): Promise<{ scoringPool: ScoringExercise[]; poolById: Map<string, Exercise> }> {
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
  if (pool.length === 0) return { scoringPool: [], poolById: new Map() };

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

  return { scoringPool, poolById: new Map(pool.map((e) => [e.id, e])) };
}

async function selectExercisesForMuscleGroup(
  ctx: WorkoutContext,
  muscleGroupId: number,
  count: number,
  excludeIds: ReadonlySet<string>,
): Promise<Exercise[]> {
  const { scoringPool, poolById } = await buildScoringPool(muscleGroupId, excludeIds);
  if (scoringPool.length === 0) return [];

  const picked = orderSession(pickForGroup(scoringPool, ctx, count));
  return picked.map((e) => poolById.get(e.id)!);
}

export async function getInProgressSession(userId: number): Promise<{ id: number } | null> {
  const [row] = await db
    .select({ id: workoutSessions.id })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, 'in_progress')))
    .orderBy(desc(workoutSessions.startedAt), desc(workoutSessions.id))
    .limit(1);
  return row ?? null;
}

export async function getCompletedSessions(userId: number): Promise<CompletedSessionSummary[]> {
  const sessions = await db
    .select()
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, 'completed')))
    .orderBy(desc(workoutSessions.startedAt), desc(workoutSessions.id));

  if (sessions.length === 0) return [];

  const sessionIds = sessions.map((s) => s.id);

  const groupRows = await db
    .select({ sessionId: workoutSessionMuscleGroups.sessionId, name: muscleGroups.name })
    .from(workoutSessionMuscleGroups)
    .innerJoin(muscleGroups, eq(muscleGroups.id, workoutSessionMuscleGroups.muscleGroupId))
    .where(inArray(workoutSessionMuscleGroups.sessionId, sessionIds));

  // Sum(weight × reps) per session, joined through workoutExercises so a
  // single query covers every session's sets rather than one query per row —
  // grouped back down in JS below, same pattern as groupRows above.
  const volumeRows = await db
    .select({ sessionId: workoutExercises.sessionId, weight: sets.weight, reps: sets.reps })
    .from(sets)
    .innerJoin(workoutExercises, eq(workoutExercises.id, sets.workoutExerciseId))
    .where(inArray(workoutExercises.sessionId, sessionIds));
  const volumeBySessionId = new Map<number, number>();
  for (const row of volumeRows) {
    volumeBySessionId.set(
      row.sessionId,
      (volumeBySessionId.get(row.sessionId) ?? 0) + row.weight * row.reps,
    );
  }

  return sessions.map((session) => ({
    id: session.id,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    muscleGroupNames: groupRows.filter((g) => g.sessionId === session.id).map((g) => g.name),
    totalVolumeKg: volumeBySessionId.get(session.id) ?? 0,
  }));
}

export async function startWorkoutSession(userId: number): Promise<number> {
  const entry = await determineNextRotationEntry(userId);
  const muscleGroupIds = await getMuscleGroupIdsByNames(entry.muscleNames);
  const ctx = await buildWorkoutContext(userId);
  const userBody = await getUserBody(userId);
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
            ...targetsFor(exercise, userBody, ctx.recentFeedback ?? null),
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

// Removes the most recently logged set for this exercise — a quick fix for
// a mis-tap (wrong weight/reps, or "Finish set" pressed twice), not a
// general set editor: only the last set is eligible, so setNumber stays
// contiguous for whatever gets logged next (logSet always assigns
// existing.length + 1 — deleting a set from the middle would let a future
// insert collide with a surviving setNumber). If removing it drops the
// exercise below its target set count, un-marks it as completed so it
// re-enters the active rotation instead of silently staying "done" with
// fewer sets than intended.
export async function undoLastSet(workoutExerciseId: number): Promise<void> {
  const existing = await db
    .select({ id: sets.id, setNumber: sets.setNumber })
    .from(sets)
    .where(eq(sets.workoutExerciseId, workoutExerciseId));
  if (existing.length === 0) return;
  const lastSet = existing.reduce((latest, set) => (set.setNumber > latest.setNumber ? set : latest));

  const [workoutExercise] = await db
    .select({ targetSets: workoutExercises.targetSets })
    .from(workoutExercises)
    .where(eq(workoutExercises.id, workoutExerciseId));

  // Synchronous callback: the expo-sqlite driver runs transactions
  // synchronously (see startWorkoutSession above for the same constraint).
  await db.transaction((tx) => {
    tx.delete(sets).where(eq(sets.id, lastSet.id)).run();
    const remainingCount = existing.length - 1;
    if (workoutExercise && remainingCount < workoutExercise.targetSets) {
      tx.update(workoutExercises)
        .set({ completed: false })
        .where(eq(workoutExercises.id, workoutExerciseId))
        .run();
    }
  });
}

export async function setExerciseCompleted(workoutExerciseId: number, completed: boolean): Promise<void> {
  await db.update(workoutExercises).set({ completed }).where(eq(workoutExercises.id, workoutExerciseId));
}

export type LastPerformance = { weight: number; reps: number } | null;

// Most recent logged set for this exercise from a previously *completed*
// session (never the in-progress one) — feeds the "last time" reference and
// weight-delta the active workout screen shows, so progression is visible at
// a glance instead of requiring a trip to history.
export async function getLastPerformance(userId: number, exerciseId: string): Promise<LastPerformance> {
  const [row] = await db
    .select({ weight: sets.weight, reps: sets.reps })
    .from(sets)
    .innerJoin(workoutExercises, eq(workoutExercises.id, sets.workoutExerciseId))
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutExercises.sessionId))
    .where(
      and(
        eq(workoutSessions.userId, userId),
        eq(workoutSessions.status, 'completed'),
        eq(workoutExercises.exerciseId, exerciseId),
      ),
    )
    .orderBy(desc(sets.completedAt), desc(sets.id))
    .limit(1);
  return row ?? null;
}

// Heaviest weight logged for this exercise across the user's *completed*
// sessions (never the in-progress one) — the "new PR" moment on the active
// workout screen compares a just-logged set's weight against this to decide
// whether to celebrate. Mirrors getLastPerformance's shape/scope, just
// ordered/maxed on weight instead of most recent.
export async function getExercisePr(userId: number, exerciseId: string): Promise<number | null> {
  const [row] = await db
    .select({ weight: sets.weight })
    .from(sets)
    .innerJoin(workoutExercises, eq(workoutExercises.id, sets.workoutExerciseId))
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutExercises.sessionId))
    .where(
      and(
        eq(workoutSessions.userId, userId),
        eq(workoutSessions.status, 'completed'),
        eq(workoutExercises.exerciseId, exerciseId),
      ),
    )
    .orderBy(desc(sets.weight))
    .limit(1);
  return row?.weight ?? null;
}

// Every set logged for this exercise in the user's most recently *completed*
// session that included it — feeds estimateProgressedWeightKg's real,
// logged-history weight suggestion (see weightEstimation.ts), as opposed to
// getLastPerformance above (a single set, for the "last time" UI reference/
// delta only). Pulls every completed-session set for this exercise rather
// than joining on a specific session id up front, then narrows to "just the
// newest session" via latestSessionSets (weightEstimation.ts) — cheap for a
// single local user's data volume, and avoids a second round-trip to first
// look up "which session was that." That narrowing is a pure function
// specifically so it's unit-testable without a real database. Returns []
// (not null) when there's no history yet, so estimateProgressedWeightKg's
// own `.length === 0` check is the single source of truth for "nothing to
// project from."
export async function getLastSessionSets(userId: number, exerciseId: string): Promise<LoggedSet[]> {
  const rows = await db
    .select({ sessionId: workoutSessions.id, weight: sets.weight, reps: sets.reps })
    .from(sets)
    .innerJoin(workoutExercises, eq(workoutExercises.id, sets.workoutExerciseId))
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutExercises.sessionId))
    .where(
      and(
        eq(workoutSessions.userId, userId),
        eq(workoutSessions.status, 'completed'),
        eq(workoutExercises.exerciseId, exerciseId),
      ),
    )
    .orderBy(desc(workoutSessions.startedAt), desc(workoutSessions.id));

  return latestSessionSets(rows);
}

// Thrown when no other exercise trains the same muscle group (pool
// exhausted by exclusions/equipment) — the caller should tell the user there
// is nothing to swap to rather than silently keeping the original exercise.
export class NoReplacementAvailableError extends Error {
  constructor() {
    super('No equal-cost replacement exercise is available for this muscle group.');
    this.name = 'NoReplacementAvailableError';
  }
}

// Swaps one exercise in an in-progress session for a different exercise of
// equal 'cost' (same priority tier — see ALGORITHM.md's priority field) that
// trains the same muscle group, so the user can route around a machine
// that's busy or broken that day without losing the session's intended
// training stimulus. Falls back to the full muscle-group pool if no
// same-tier candidate survives the hard filters. Any sets already logged
// against the old exercise are discarded — they belong to a movement this
// workoutExercise row no longer represents.
export async function swapWorkoutExercise(
  userId: number,
  sessionId: number,
  workoutExerciseId: number,
): Promise<Exercise> {
  const [session] = await db
    .select({ status: workoutSessions.status })
    .from(workoutSessions)
    .where(eq(workoutSessions.id, sessionId));
  if (!session) throw new Error('Workout session not found');
  // A completed session is history, not something to keep tuning — only an
  // in-progress session's exercises can be swapped.
  if (session.status !== 'in_progress') {
    throw new Error('Cannot swap exercises in a completed workout session');
  }

  const [current] = await db
    .select()
    .from(workoutExercises)
    .where(and(eq(workoutExercises.id, workoutExerciseId), eq(workoutExercises.sessionId, sessionId)));
  if (!current) throw new Error('Workout exercise not found in this session');

  const [originalExercise] = await db.select().from(exercises).where(eq(exercises.id, current.exerciseId));
  if (!originalExercise) throw new Error('Original exercise not found');

  const sessionGroupRows = await db
    .select({ muscleGroupId: workoutSessionMuscleGroups.muscleGroupId })
    .from(workoutSessionMuscleGroups)
    .where(eq(workoutSessionMuscleGroups.sessionId, sessionId));
  const sessionGroupIds = new Set(sessionGroupRows.map((r) => r.muscleGroupId));

  const originalMuscleRows = await db
    .select({ muscleGroupId: exerciseMuscles.muscleGroupId })
    .from(exerciseMuscles)
    .where(and(eq(exerciseMuscles.exerciseId, current.exerciseId), eq(exerciseMuscles.role, 'primary')));
  // Prefer whichever of the exercise's primary muscle groups this session
  // was actually built around, so the replacement targets the same intended
  // muscle group rather than an unrelated secondary tag.
  const targetGroupId =
    originalMuscleRows.map((r) => r.muscleGroupId).find((id) => sessionGroupIds.has(id)) ??
    originalMuscleRows[0]?.muscleGroupId;
  if (targetGroupId === undefined) throw new NoReplacementAvailableError();

  const otherExerciseRows = await db
    .select({ exerciseId: workoutExercises.exerciseId })
    .from(workoutExercises)
    .where(eq(workoutExercises.sessionId, sessionId));
  // Excludes the current exercise itself (so the pick is actually different)
  // and every other exercise already in this session — same no-duplicates
  // rule startWorkoutSession applies across muscle groups.
  const excludeIds = new Set(otherExerciseRows.map((r) => r.exerciseId));

  const ctx = await buildWorkoutContext(userId);
  const { scoringPool, poolById } = await buildScoringPool(targetGroupId, excludeIds);
  if (scoringPool.length === 0) throw new NoReplacementAvailableError();

  // "Equal cost" = same priority tier as the exercise being replaced (see
  // ALGORITHM.md: priority is the curated "how staple is this movement"
  // signal). Falls back to the full pool if no same-tier candidate survives
  // pickForGroup's hard equipment/dislike filters.
  const samePriorityPool = scoringPool.filter((e) => (e.priority ?? 1) === (originalExercise.priority ?? 1));
  const candidatePool = samePriorityPool.length > 0 ? samePriorityPool : scoringPool;

  const [replacement] = pickForGroup(candidatePool, ctx, 1);
  if (!replacement) throw new NoReplacementAvailableError();
  const newExercise = poolById.get(replacement.id)!;
  const userBody = await getUserBody(userId);

  // Synchronous callback: the expo-sqlite driver runs transactions
  // synchronously (see startWorkoutSession above for the same constraint).
  await db.transaction((tx) => {
    tx.delete(sets).where(eq(sets.workoutExerciseId, workoutExerciseId)).run();
    tx.update(workoutExercises)
      .set({
        exerciseId: newExercise.id,
        ...targetsFor(newExercise, userBody, ctx.recentFeedback ?? null),
        completed: false,
      })
      .where(eq(workoutExercises.id, workoutExerciseId))
      .run();
  });

  return newExercise;
}

export async function finishWorkoutSession(sessionId: number): Promise<void> {
  await db
    .update(workoutSessions)
    .set({ endedAt: new Date(), status: 'completed' })
    .where(eq(workoutSessions.id, sessionId));
}

// Re-exported so UI call sites can `import type { WorkoutFeedback } from
// './api'` without reaching into scoring.ts directly.
export type { WorkoutFeedback } from './scoring';

export async function setWorkoutSessionFeedback(
  sessionId: number,
  feedback: WorkoutFeedback,
): Promise<void> {
  await db.update(workoutSessions).set({ feedback }).where(eq(workoutSessions.id, sessionId));
}

// The rating that should autoregulate the *next* session's exercise
// selection, target sets/reps, and starting-weight estimate — i.e. the
// same smoothed feedback trend buildWorkoutContext computes (see
// smoothFeedback in scoring.ts), exposed separately from buildWorkoutContext
// (which is session-generation-only and not exported) so the workout screen
// can use the same signal to bias the starting-weight prefill for a
// brand-new exercise within the *current* in-progress session. Must use the
// same window/smoothing as buildWorkoutContext, or the two would disagree
// about what "recent feedback" is for the same session.
export async function getLastWorkoutFeedback(userId: number): Promise<WorkoutFeedback | null> {
  const recentSessions = await db
    .select({ feedback: workoutSessions.feedback })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, 'completed')))
    .orderBy(desc(workoutSessions.startedAt), desc(workoutSessions.id))
    .limit(RECENT_SESSIONS_TO_EXCLUDE);
  return smoothFeedback(recentSessions.map((s) => s.feedback));
}

export async function getExerciseDetail(exerciseId: string): Promise<ExerciseWithMuscles | null> {
  const [row] = await db.select().from(exercises).where(eq(exercises.id, exerciseId));
  if (!row) return null;

  const muscleRows = await db
    .select({ name: muscleGroups.name, role: exerciseMuscles.role })
    .from(exerciseMuscles)
    .innerJoin(muscleGroups, eq(muscleGroups.id, exerciseMuscles.muscleGroupId))
    .where(eq(exerciseMuscles.exerciseId, exerciseId));

  return {
    ...row,
    primaryMuscles: muscleRows.filter((m) => m.role === 'primary').map((m) => m.name),
    secondaryMuscles: muscleRows.filter((m) => m.role === 'secondary').map((m) => m.name),
  };
}

export type ExercisePreference = 'liked' | 'less_preferred' | 'disliked' | null;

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
  preference: 'liked' | 'less_preferred' | 'disliked',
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
