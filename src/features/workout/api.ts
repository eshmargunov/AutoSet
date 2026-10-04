import { and, desc, eq, gte, inArray, lt, ne } from 'drizzle-orm';

import { db } from '@/db/client';
import {
  exerciseMuscles,
  exercisePreferences,
  exercises,
  muscleGroups,
  sets,
  userDeloadState,
  userEquipment,
  users,
  workoutExercises,
  workoutSessionMuscleGroups,
  workoutSessions,
} from '@/db/schema';
import { calculateAge, getWeekStart } from '@/utils/date';

import {
  DELOAD_ACTIVE_DURATION_DAYS,
  DELOAD_DISMISS_SNOOZE_DAYS,
  DELOAD_FEEDBACK_STREAK,
  DELOAD_VOLUME_STREAK_WEEKS,
  detectDeloadNeed,
  oneRepMaxTrendsByExercise,
} from './deload';
import type { CompoundSetRow, DeloadStatus } from './deload';
import { selectHighlights } from './highlight';
import type { HighlightCandidate, WorkoutHighlightData } from './highlight';
import { buildMuscleHeatmap } from './muscleHeatmap';
import type { MuscleHeatmapEntry } from './muscleHeatmap';
import { estimateSessionMinutes } from './restDuration';
import {
  FULL_BODY_MUSCLE_NAMES,
  FULL_BODY_SLOTS,
  MUSCLE_GROUP_ROTATION,
  resolvePoolGroupNames,
} from './rotation';
import type { FullBodySlot, SessionPlanKey, WorkoutMode } from './rotation';
import {
  distributeExerciseCounts,
  finalizeFullBodyComposition,
  finalizeSessionComposition,
  FULL_BODY_SESSION_EXERCISES,
  orderSession,
  pickForGroup,
  RECENCY_HISTORY_LENGTH,
  RECOVERY_WINDOW_HOURS,
  SECONDARY_MUSCLE_WEIGHT,
  smoothFeedback,
  splitPreferences,
} from './scoring';
import type {
  Exercise as ScoringExercise,
  GroupSelection,
  Level as ScoringLevel,
  SessionRecord,
  WorkoutContext,
  WorkoutFeedback,
} from './scoring';
import type { Pattern, Region } from './taxonomy';
import type {
  CompletedSessionSummary,
  Exercise,
  ExerciseWithMuscles,
  WorkoutHistoryExportSession,
  WorkoutSessionDetail,
} from './types';
import { classifyVolume, getVolumeLandmark } from './volumeLandmarks';
import type { VolumeStatus } from './volumeLandmarks';
import {
  estimateOneRepMax,
  estimateProgressedWeightKg,
  estimateStartingWeightKg,
  estimateTargetSetsReps,
  latestSessionSets,
} from './weightEstimation';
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

// Like getMuscleGroupIdsByNames, but keeps each id paired with its name —
// startWorkoutSession needs the name (not just the id) to look up that
// group's weekly-volume landmark (volumeLandmarks.ts). `inArray`'s result
// order isn't guaranteed to match the input `names` order (in practice
// SQLite returns rows by rowid, i.e. muscle_groups.id ascending — 'abdominals'
// is id 1, so it sorted first regardless of where it sits in a rotation
// entry's muscleNames array), so the result is explicitly reordered to match
// `names` before returning. This matters beyond display: startWorkoutSession
// feeds this array's order straight into distributeExerciseCounts (which
// muscle group gets the "+1" remainder slot) and into finalizeSessionComposition's
// last-group pinning (scoring.ts) — both silently broke once abs joined the
// Push rotation entry until this was fixed (2026-07-26).
async function getMuscleGroupsByNames(names: readonly string[]): Promise<{ id: number; name: string }[]> {
  const rows = await db
    .select({ id: muscleGroups.id, name: muscleGroups.name })
    .from(muscleGroups)
    .where(inArray(muscleGroups.name, names as string[]));
  const byName = new Map(rows.map((r) => [r.name, r]));
  return names.map((n) => byName.get(n)).filter((r): r is { id: number; name: string } => r != null);
}

async function determineNextRotationEntry(userId: number) {
  const [lastCompleted] = await db
    .select({ id: workoutSessions.id })
    .from(workoutSessions)
    // Full-body sessions (workoutMode === 'full_body') are skipped, not just
    // unmatched: their muscle groups overlap all three rotation entries by
    // exactly 4, so the tie-break below would resolve every one of them to
    // Push and hand back Pull. Ignoring them means switching the mode off
    // resumes the Push/Pull/Legs cycle from the last session that was
    // actually part of it.
    .where(
      and(
        eq(workoutSessions.userId, userId),
        eq(workoutSessions.status, 'completed'),
        eq(workoutSessions.mode, 'rotation'),
      ),
    )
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
//
// muscleStatus (ALGORITHM.md §7b) is scoped to just this entry's own muscle
// groups (3, not all 17) — see muscleHeatmap.ts's module doc for why that
// scoping matters. Reuses getMuscleGroupRecoveryContext, the same query
// scoring.ts's recoveryFit reads for selection, so the card can't show
// "fresh" for a muscle the algorithm itself is treating as fatigued.
export async function previewNextRotation(
  userId: number,
): Promise<{ key: SessionPlanKey; muscleNames: string[]; muscleStatus: MuscleHeatmapEntry[] }> {
  const mode = await getWorkoutMode(userId);
  const recoveryByMuscle = await getMuscleGroupRecoveryContext(userId, Date.now());

  // Full-body mode has no rotation to advance — every session is the same
  // plan — so the card previews the plan's own muscle list instead.
  if (mode === 'full_body') {
    const muscleNames = [...FULL_BODY_MUSCLE_NAMES];
    return { key: 'full_body', muscleNames, muscleStatus: buildMuscleHeatmap(muscleNames, recoveryByMuscle) };
  }

  const entry = await determineNextRotationEntry(userId);
  const muscleNames = [...entry.muscleNames];
  return { key: entry.key, muscleNames, muscleStatus: buildMuscleHeatmap(muscleNames, recoveryByMuscle) };
}

// users.workoutMode — which plan generates this user's next session (see
// rotation.ts). Defaults to 'rotation' when there's no user row yet, matching
// the column default, so session generation behaves exactly as it did before
// the toggle existed.
async function getWorkoutMode(userId: number): Promise<WorkoutMode> {
  const [user] = await db
    .select({ workoutMode: users.workoutMode })
    .from(users)
    .where(eq(users.id, userId));
  return user?.workoutMode ?? 'rotation';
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
  volumeStatus: VolumeStatus | null = null,
  deloadActive = false,
): { targetSets: number; targetReps: number } {
  if (!userBody) return { targetSets: exercise.targetSetsDefault, targetReps: exercise.targetRepsDefault };
  const { sets, reps } = estimateTargetSetsReps(exercise, userBody, lastFeedback, volumeStatus, deloadActive);
  return { targetSets: sets, targetReps: reps };
}

// A single exercise's set count on a fatigue scale of [0, 1] — 3+ sets on an
// exercise counts as "fully" fatiguing that muscle for recovery purposes (a
// typical working-set count for one exercise), 1-2 sets count proportionally
// less. Local to this query (not exported from scoring.ts) since it's an
// implementation detail of turning a raw set count into a weight, not part
// of the scoring formula itself.
const TYPICAL_SETS_FOR_FULL_FATIGUE = 3;

// Per-muscle-group fatigue over the last RECOVERY_WINDOW_HOURS, feeding
// WorkoutContext.muscleRecovery / scoring.ts's recoveryFit (see
// ALGORITHM.md §1g). Reuses the same join chain DATABASE.md
// documents for "exercises used in the last N sessions for muscle group X"
// (sets -> workoutExercises -> workoutSessions -> exercises ->
// exerciseMuscles), just aggregated in JS rather than SQL — same
// flat-rows-then-group-in-JS pattern as getCompletedSessions' volumeRows.
// Exported (despite being an internal buildWorkoutContext helper) so this
// query/aggregation logic — session-window filtering, role weighting, time
// decay — is directly integration-tested against a real DB, same reasoning
// as getLastSessionSets. See __tests__/workoutApi.test.ts.
export async function getMuscleGroupRecoveryContext(userId: number, now: number): Promise<Map<string, number>> {
  const cutoff = new Date(now - RECOVERY_WINDOW_HOURS * 60 * 60 * 1000);
  const recentSessions = await db
    .select({ id: workoutSessions.id, endedAt: workoutSessions.endedAt })
    .from(workoutSessions)
    .where(
      and(
        eq(workoutSessions.userId, userId),
        eq(workoutSessions.status, 'completed'),
        gte(workoutSessions.endedAt, cutoff),
      ),
    );
  if (recentSessions.length === 0) return new Map();

  const sessionIds = recentSessions.map((s) => s.id);
  const sessionEndedAtById = new Map(recentSessions.map((s) => [s.id, s.endedAt!.getTime()]));

  const exerciseRows = await db
    .select({ id: workoutExercises.id, sessionId: workoutExercises.sessionId, exerciseId: workoutExercises.exerciseId })
    .from(workoutExercises)
    .where(inArray(workoutExercises.sessionId, sessionIds));
  if (exerciseRows.length === 0) return new Map();

  const setRows = await db
    .select({ workoutExerciseId: sets.workoutExerciseId })
    .from(sets)
    .where(
      inArray(
        sets.workoutExerciseId,
        exerciseRows.map((r) => r.id),
      ),
    );
  const setCountByWorkoutExerciseId = new Map<number, number>();
  for (const row of setRows) {
    setCountByWorkoutExerciseId.set(row.workoutExerciseId, (setCountByWorkoutExerciseId.get(row.workoutExerciseId) ?? 0) + 1);
  }

  const muscleRows = await db
    .select({ exerciseId: exerciseMuscles.exerciseId, name: muscleGroups.name, role: exerciseMuscles.role })
    .from(exerciseMuscles)
    .innerJoin(muscleGroups, eq(muscleGroups.id, exerciseMuscles.muscleGroupId))
    .where(
      inArray(
        exerciseMuscles.exerciseId,
        exerciseRows.map((r) => r.exerciseId),
      ),
    );
  const musclesByExerciseId = new Map<string, { name: string; role: 'primary' | 'secondary' }[]>();
  for (const row of muscleRows) {
    const list = musclesByExerciseId.get(row.exerciseId) ?? [];
    list.push({ name: row.name, role: row.role });
    musclesByExerciseId.set(row.exerciseId, list);
  }

  const fatigueByMuscle = new Map<string, number>();
  for (const we of exerciseRows) {
    const setCount = setCountByWorkoutExerciseId.get(we.id) ?? 0;
    if (setCount === 0) continue;
    const sessionEndedAt = sessionEndedAtById.get(we.sessionId)!;
    const hoursSince = (now - sessionEndedAt) / (1000 * 60 * 60);
    const timeDecay = Math.max(0, 1 - hoursSince / RECOVERY_WINDOW_HOURS);
    if (timeDecay === 0) continue;
    const setVolumeWeight = Math.min(1, setCount / TYPICAL_SETS_FOR_FULL_FATIGUE);

    for (const { name, role } of musclesByExerciseId.get(we.exerciseId) ?? []) {
      const roleWeight = role === 'primary' ? 1 : SECONDARY_MUSCLE_WEIGHT;
      const contribution = timeDecay * roleWeight * setVolumeWeight;
      fatigueByMuscle.set(name, Math.max(fatigueByMuscle.get(name) ?? 0, contribution));
    }
  }
  return fatigueByMuscle;
}

export const WEEKLY_VOLUME_WINDOW_DAYS = 7;

// Total logged sets per muscle group over the last WEEKLY_VOLUME_WINDOW_DAYS
// (role = 'primary' only — weekly volume landmarks are conventionally
// primary-mover sets, unlike getMuscleGroupRecoveryContext's fatigue signal
// above, which deliberately also counts secondary involvement), feeding
// volumeLandmarks.ts's classifyVolume (ALGORITHM.md §1g). Same
// join chain and flat-rows-then-aggregate-in-JS pattern as
// getMuscleGroupRecoveryContext, just summed instead of maxed — unlike
// recovery (a single worst contributor gates fatigue), weekly volume is
// genuinely additive across every exercise/session in the window. Exported
// for the same direct-integration-test reason as getMuscleGroupRecoveryContext.
export async function getWeeklyVolumeByMuscleGroup(
  userId: number,
  since: number,
  until?: number,
): Promise<Map<string, number>> {
  const conditions = [
    eq(workoutSessions.userId, userId),
    eq(workoutSessions.status, 'completed'),
    gte(workoutSessions.startedAt, new Date(since)),
  ];
  // Only add an upper bound when the caller actually passed one (see
  // getWeeklyVolumeStatusTrend below, which buckets into non-overlapping
  // weeks) — every other caller wants "since, through now". Deliberately
  // `until?: number` rather than `until = Date.now()`: a default re-evaluated
  // at call time and then compared against a *second*, later Date.now() call
  // is a self-referential race (the two can straddle a millisecond boundary),
  // which spuriously added this filter for callers who never asked for an
  // upper bound at all and intermittently excluded same-tick sessions.
  if (until !== undefined) conditions.push(lt(workoutSessions.startedAt, new Date(until)));

  const recentSessions = await db
    .select({ id: workoutSessions.id })
    .from(workoutSessions)
    .where(and(...conditions));
  if (recentSessions.length === 0) return new Map();

  const sessionIds = recentSessions.map((s) => s.id);
  const exerciseRows = await db
    .select({ id: workoutExercises.id, exerciseId: workoutExercises.exerciseId })
    .from(workoutExercises)
    .where(inArray(workoutExercises.sessionId, sessionIds));
  if (exerciseRows.length === 0) return new Map();

  const setRows = await db
    .select({ workoutExerciseId: sets.workoutExerciseId })
    .from(sets)
    .where(
      inArray(
        sets.workoutExerciseId,
        exerciseRows.map((r) => r.id),
      ),
    );
  const setCountByWorkoutExerciseId = new Map<number, number>();
  for (const row of setRows) {
    setCountByWorkoutExerciseId.set(row.workoutExerciseId, (setCountByWorkoutExerciseId.get(row.workoutExerciseId) ?? 0) + 1);
  }

  const primaryMuscleRows = await db
    .select({ exerciseId: exerciseMuscles.exerciseId, name: muscleGroups.name })
    .from(exerciseMuscles)
    .innerJoin(muscleGroups, eq(muscleGroups.id, exerciseMuscles.muscleGroupId))
    .where(
      and(
        inArray(
          exerciseMuscles.exerciseId,
          exerciseRows.map((r) => r.exerciseId),
        ),
        eq(exerciseMuscles.role, 'primary'),
      ),
    );
  const primaryMusclesByExerciseId = new Map<string, string[]>();
  for (const row of primaryMuscleRows) {
    const list = primaryMusclesByExerciseId.get(row.exerciseId) ?? [];
    list.push(row.name);
    primaryMusclesByExerciseId.set(row.exerciseId, list);
  }

  const volumeByMuscle = new Map<string, number>();
  for (const we of exerciseRows) {
    const setCount = setCountByWorkoutExerciseId.get(we.id) ?? 0;
    if (setCount === 0) continue;
    for (const name of primaryMusclesByExerciseId.get(we.exerciseId) ?? []) {
      volumeByMuscle.set(name, (volumeByMuscle.get(name) ?? 0) + setCount);
    }
  }
  return volumeByMuscle;
}

const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;

// Per-week VolumeStatus breakdown for deload detection's volume-based rule
// (deload.ts's detectDeloadNeed) — weekCount non-overlapping 7-day buckets,
// newest first (index 0 = the current week, matching every other
// newest-first convention in this file). Each week's array is just that
// week's statuses (not keyed by muscle name — the majority-over_mrv check
// doesn't care which muscle, only the distribution), so an untouched muscle
// group that week correctly doesn't appear and can't dilute the majority.
export async function getWeeklyVolumeStatusTrend(
  userId: number,
  weekCount: number,
  level: UserBody['fitnessLevel'],
  now: number = Date.now(),
): Promise<VolumeStatus[][]> {
  const trend: VolumeStatus[][] = [];
  for (let week = 0; week < weekCount; week++) {
    const until = now - week * MS_PER_WEEK;
    const since = until - MS_PER_WEEK;
    const volumeByMuscle = await getWeeklyVolumeByMuscleGroup(userId, since, until);
    trend.push(
      [...volumeByMuscle.entries()].map(([name, weeklySets]) => classifyVolume(weeklySets, getVolumeLandmark(name, level))),
    );
  }
  return trend;
}

// Every logged set for every 'compound' exercise the user has trained
// across completed sessions, newest-session-first — feeds deload.ts's
// oneRepMaxTrendsByExercise (regression-based rule). Unlike
// getLastSessionSets (single exercise, narrowed to its one latest session),
// this deliberately spans every compound exercise and every session, since
// the regression rule needs to check all of them for a decline, not just
// one specific exercise.
export async function getCompoundOneRepMaxTrends(userId: number): Promise<number[][]> {
  const rows: CompoundSetRow[] = await db
    .select({ exerciseId: workoutExercises.exerciseId, sessionId: workoutExercises.sessionId, weight: sets.weight, reps: sets.reps })
    .from(sets)
    .innerJoin(workoutExercises, eq(workoutExercises.id, sets.workoutExerciseId))
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutExercises.sessionId))
    .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
    .where(
      and(
        eq(workoutSessions.userId, userId),
        eq(workoutSessions.status, 'completed'),
        eq(exercises.mechanic, 'compound'),
      ),
    )
    .orderBy(desc(workoutSessions.startedAt), desc(workoutSessions.id));

  return oneRepMaxTrendsByExercise(rows);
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
  const muscleRecovery = await getMuscleGroupRecoveryContext(userId, Date.now());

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
    muscleRecovery,
  };
}

// Builds the scoring pool for one or more DB muscle groups: every
// non-excluded exercise that trains any of them as a 'primary' muscle, minus
// excludeIds. Multiple ids are passed for a rotation slot that folds a
// thin-pool tag into a sibling's pool (see rotation.ts's
// MUSCLE_GROUP_POOL_MERGES) — normally this is just a single-id array.
// Shared by selectExercisesForMuscleGroup (initial session generation) and
// swapWorkoutExercise (mid-session replacement) so both draw from the same
// pool-construction rules.
async function buildScoringPool(
  muscleGroupIds: number[],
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
    .where(and(inArray(exerciseMuscles.muscleGroupId, muscleGroupIds), eq(exerciseMuscles.role, 'primary')));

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

// `patterns` (full-body slots only, see rotation.ts's FullBodySlot) narrows
// the pool to those movement patterns — that's what makes a slot a *squat*
// slot rather than any quad exercise. It's a preference, not a filter: if no
// candidate survives it (a user with no barbell/rack has no squat-pattern
// exercise at all, and pattern coverage itself is deliberately incomplete —
// enrichment.ts leaves exotic movements and every abs exercise at null), the
// group's whole pool is used instead, so the slot still contributes an
// exercise for that muscle rather than silently dropping out of the session.
async function selectExercisesForMuscleGroup(
  ctx: WorkoutContext,
  muscleGroupIds: number[],
  count: number,
  excludeIds: ReadonlySet<string>,
  patterns?: readonly Pattern[],
): Promise<{ picked: ScoringExercise[]; candidates: ScoringExercise[]; poolById: Map<string, Exercise> }> {
  const { scoringPool, poolById } = await buildScoringPool(muscleGroupIds, excludeIds);
  if (scoringPool.length === 0) return { picked: [], candidates: [], poolById };

  const narrowed =
    patterns && patterns.length > 0
      // != null: ScoringExercise.pattern is optional *and* nullable.
      ? scoringPool.filter((e) => e.pattern != null && patterns.includes(e.pattern))
      : scoringPool;
  const pool = narrowed.length > 0 ? narrowed : scoringPool;

  const picked = orderSession(pickForGroup(pool, ctx, count));
  return {
    picked,
    // Full eligible-by-equipment pool (superset of picked) — lets
    // finalizeSessionComposition (scoring.ts) swap in/out a staple within
    // this same group without a second DB round-trip. Kept in scoring.ts's
    // leaner Exercise shape (has primaryMuscles, needed by scoreExercise) —
    // poolById below resolves a final pick back to the DB-row shape
    // targetsFor/storage need.
    candidates: pool,
    poolById,
  };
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
    // Needed by sessionPlanKey (rotation.ts) to label the session: a
    // full-body one can't be recognized from muscleGroupNames alone.
    mode: session.mode,
    muscleGroupNames: groupRows.filter((g) => g.sessionId === session.id).map((g) => g.name),
    totalVolumeKg: volumeBySessionId.get(session.id) ?? 0,
  }));
}

// Full logged history for the "export history" backup (Profile screen) — every
// completed session with its muscle groups, exercises and sets, batched the
// same way getCompletedSessions is (one query per table across all session
// ids, joined back together in JS) rather than one round-trip per session.
export async function getWorkoutHistoryExport(userId: number): Promise<WorkoutHistoryExportSession[]> {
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

  const exerciseRows = await db
    .select({
      id: workoutExercises.id,
      sessionId: workoutExercises.sessionId,
      exerciseId: workoutExercises.exerciseId,
      targetSets: workoutExercises.targetSets,
      targetReps: workoutExercises.targetReps,
      name: exercises.name,
    })
    .from(workoutExercises)
    .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
    .where(inArray(workoutExercises.sessionId, sessionIds))
    .orderBy(workoutExercises.position);

  const workoutExerciseIds = exerciseRows.map((r) => r.id);
  const setRows =
    workoutExerciseIds.length === 0
      ? []
      : await db.select().from(sets).where(inArray(sets.workoutExerciseId, workoutExerciseIds));

  return sessions.map((session) => ({
    id: session.id,
    startedAt: session.startedAt.toISOString(),
    endedAt: session.endedAt ? session.endedAt.toISOString() : null,
    feedback: session.feedback,
    muscleGroupNames: groupRows.filter((g) => g.sessionId === session.id).map((g) => g.name),
    exercises: exerciseRows
      .filter((e) => e.sessionId === session.id)
      .map((e) => ({
        exerciseId: e.exerciseId,
        name: e.name,
        targetSets: e.targetSets,
        targetReps: e.targetReps,
        sets: setRows
          .filter((s) => s.workoutExerciseId === e.id)
          .sort((a, b) => a.setNumber - b.setNumber)
          .map((s) => ({
            setNumber: s.setNumber,
            weight: s.weight,
            reps: s.reps,
            completedAt: s.completedAt ? s.completedAt.toISOString() : null,
          })),
      })),
  }));
}

export type WorkoutPreviewExercise = { exerciseId: string; name: string; targetSets: number; targetReps: number };
export type WorkoutPreviewGroup = { groupName: string; exercises: WorkoutPreviewExercise[] };

// Opaque handle produced by buildSessionComposition and threaded back into
// startWorkoutSession by the preview screen (see previewWorkoutSession's
// doc comment for why this matters — reusing it, rather than recomputing, is
// what guarantees the preview and the persisted session actually match).
export type WorkoutSessionComposition = {
  // Which plan built this — persisted on the session row (see schema.ts's
  // workout_sessions.mode) so it stays interpretable after the user flips
  // the toggle.
  mode: WorkoutMode;
  planKey: SessionPlanKey;
  muscleGroupIds: number[];
  orderedExerciseIds: string[];
  combinedPoolById: Map<string, Exercise>;
  targetsByExerciseId: Map<string, { targetSets: number; targetReps: number }>;
  groups: WorkoutPreviewGroup[];
};

// Everything the two selection paths below produce before targets and
// display grouping are computed from it — that shared tail lives in
// assembleComposition so the rotation and full-body paths can't drift apart
// on how targets are estimated or how the preview is grouped.
type CompositionDraft = {
  mode: WorkoutMode;
  planKey: SessionPlanKey;
  muscleGroupIds: number[];
  // One entry per muscle group (rotation) or per slot (full body), in the
  // order they should appear in the session.
  groupSelections: GroupSelection[];
  orderedExerciseIds: string[];
  combinedPoolById: Map<string, Exercise>;
  // Which groupSelections entry each exercise belongs to. Built differently
  // per path — see each path's comment at the point it's assembled.
  groupIndexByExerciseId: Map<string, number>;
  // Parallel to groupSelections. null means "apply no weekly-volume
  // correction to this group's set count" (full-body mode passes all nulls).
  volumeStatusByGroupIndex: (VolumeStatus | null)[];
  userBody: UserBody | null;
  recentFeedback: WorkoutFeedback | null;
  deloadActive: boolean;
};

function assembleComposition(draft: CompositionDraft): WorkoutSessionComposition {
  // Computed once here (pure function, no DB access) and reused by both the
  // preview screen's display and startWorkoutSession's insert below — so a
  // precomputed composition persists exactly the targets it showed, not a
  // freshly recomputed value.
  const targetsByExerciseId = new Map<string, { targetSets: number; targetReps: number }>();
  for (const exerciseId of draft.orderedExerciseIds) {
    const exercise = draft.combinedPoolById.get(exerciseId)!;
    const groupIndex = draft.groupIndexByExerciseId.get(exerciseId)!;
    targetsByExerciseId.set(
      exerciseId,
      targetsFor(
        exercise,
        draft.userBody,
        draft.recentFeedback,
        draft.volumeStatusByGroupIndex[groupIndex],
        draft.deloadActive,
      ),
    );
  }

  // Display grouping for the preview screen: one section per muscle group,
  // each listing its exercises in the same relative order they'll be
  // persisted in (orderedExerciseIds, filtered — not resorted). Sections are
  // keyed by group *name*, so the two full-body slots that can draw on the
  // same muscle group (overhead press / side delts) merge into one section
  // rather than producing two with the same heading.
  const groups: WorkoutPreviewGroup[] = [];
  const sectionIndexByName = new Map<string, number>();
  draft.groupSelections.forEach((selection, groupIndex) => {
    const exercises = draft.orderedExerciseIds
      .filter((id) => draft.groupIndexByExerciseId.get(id) === groupIndex)
      .map((id) => ({
        exerciseId: id,
        name: draft.combinedPoolById.get(id)!.name,
        ...targetsByExerciseId.get(id)!,
      }));
    // A group whose pool came back empty contributes no section rather than
    // an empty one under a "· 0" heading.
    if (exercises.length === 0) return;

    const existing = sectionIndexByName.get(selection.groupName);
    if (existing !== undefined) {
      groups[existing].exercises.push(...exercises);
      return;
    }
    sectionIndexByName.set(selection.groupName, groups.length);
    groups.push({ groupName: selection.groupName, exercises });
  });

  return {
    mode: draft.mode,
    planKey: draft.planKey,
    muscleGroupIds: draft.muscleGroupIds,
    orderedExerciseIds: draft.orderedExerciseIds,
    combinedPoolById: draft.combinedPoolById,
    targetsByExerciseId,
    groups,
  };
}

// The read-only exercise-selection half of session creation — everything
// startWorkoutSession used to do before its `db.transaction` call, pulled
// out so previewWorkoutSession (no transaction, nothing written) and
// startWorkoutSession (writes it) can share exactly one code path instead of
// two copies that could drift apart.
//
// Note pickForGroup samples with Math.random, so calling this twice for the
// same user is NOT guaranteed to return the same exercises — callers that
// need the preview and the persisted session to match must reuse the single
// composition object this returns rather than calling this again (see
// previewWorkoutSession).
async function buildSessionComposition(userId: number): Promise<WorkoutSessionComposition> {
  const mode = await getWorkoutMode(userId);
  return mode === 'full_body' ? buildFullBodyComposition(userId) : buildRotationComposition(userId);
}

async function buildRotationComposition(userId: number): Promise<WorkoutSessionComposition> {
  const entry = await determineNextRotationEntry(userId);
  // Paired id+name (not just getMuscleGroupIdsByNames' ids) so each group's
  // weekly-volume landmark lookup below can key off its name — see
  // getMuscleGroupsByNames.
  const muscleGroupRows = await getMuscleGroupsByNames(entry.muscleNames);
  const muscleGroupIds = muscleGroupRows.map((r) => r.id);
  const ctx = await buildWorkoutContext(userId);
  const userBody = await getUserBody(userId);
  const weeklyVolume = await getWeeklyVolumeByMuscleGroup(userId, Date.now() - WEEKLY_VOLUME_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const deloadState = await getDeloadState(userId);
  const counts = distributeExerciseCounts(muscleGroupIds.length);

  // A rotation slot can fold a thin-pool muscle tag into a sibling's
  // candidate pool (rotation.ts's MUSCLE_GROUP_POOL_MERGES, e.g. glutes
  // absorbing adductors/abductors) — resolve any such extra DB rows once,
  // up front, so the per-group loop below doesn't need a query per iteration.
  const idByName = new Map(muscleGroupRows.map((r) => [r.name, r.id]));
  const extraNames = [...new Set(entry.muscleNames.flatMap((name) => resolvePoolGroupNames(name)))].filter(
    (name) => !idByName.has(name),
  );
  if (extraNames.length > 0) {
    for (const row of await getMuscleGroupsByNames(extraNames)) idByName.set(row.name, row.id);
  }

  // Selection is read-only (and awaits the pool/preference queries). usedExerciseIds
  // is threaded through the loop so a later group in the same session can't
  // re-pick an exercise an earlier group already claimed.
  const usedExerciseIds = new Set<string>();
  const groupSelections: GroupSelection[] = [];
  const combinedPoolById = new Map<string, Exercise>();
  for (let i = 0; i < muscleGroupIds.length; i++) {
    const poolGroupIds = resolvePoolGroupNames(muscleGroupRows[i].name).map((name) => idByName.get(name)!);
    const { picked, candidates, poolById } = await selectExercisesForMuscleGroup(ctx, poolGroupIds, counts[i], usedExerciseIds);
    for (const exercise of picked) usedExerciseIds.add(exercise.id);
    for (const [id, exercise] of poolById) combinedPoolById.set(id, exercise);
    groupSelections.push({ groupName: muscleGroupRows[i].name, picked, candidates });
  }

  // Session-wide corrective pass (exactly-2-staples quota, staples-first /
  // abs-always-last ordering) — see scoring.ts's section comment. Runs after
  // every group's picks are in since it can swap an exercise for a same-group
  // alternative to hit the quota. Operates on scoring.ts's leaner Exercise
  // shape (has primaryMuscles, needed by scoreExercise) — combinedPoolById
  // resolves each ordered id back to the DB-row shape targetsFor/storage need.
  const orderedExerciseIds = finalizeSessionComposition(groupSelections, ctx).map((e) => e.id);
  // Built from `candidates` (not `picked`) since finalizeSessionComposition
  // can swap in an exercise that wasn't in the original per-group pick —
  // always from that same group's candidate pool, though, so every possible
  // post-swap exercise is guaranteed to resolve here. Collision-free because
  // rotation groups are disjoint by primary muscle: an exercise appears in
  // exactly one group's pool (unlike the full-body slots below).
  const groupIndexByExerciseId = new Map<string, number>();
  groupSelections.forEach((g, gi) => {
    for (const e of g.candidates) groupIndexByExerciseId.set(e.id, gi);
  });

  // One volumeStatus per group (not per exercise) — every exercise selected
  // for a given DB muscle group shares that group's weekly-volume standing,
  // see ALGORITHM.md §1g.
  const volumeStatusByGroupIndex: (VolumeStatus | null)[] = muscleGroupRows.map((group) =>
    userBody ? classifyVolume(weeklyVolume.get(group.name) ?? 0, getVolumeLandmark(group.name, userBody.fitnessLevel)) : null,
  );

  return assembleComposition({
    mode: 'rotation',
    planKey: entry.key,
    muscleGroupIds,
    groupSelections,
    orderedExerciseIds,
    combinedPoolById,
    groupIndexByExerciseId,
    volumeStatusByGroupIndex,
    userBody,
    recentFeedback: ctx.recentFeedback ?? null,
    deloadActive: deloadState.status === 'active',
  });
}

/**
 * Full-body selection (users.workoutMode === 'full_body', ALGORITHM.md §1i):
 * one exercise per slot from rotation.ts's FULL_BODY_SLOTS — six compound
 * patterns that cover the whole body, then the ranked residual queue — until
 * FULL_BODY_SESSION_EXERCISES is reached.
 *
 * Walking one flat slot list (compounds, then residuals) is what makes the
 * budget degrade gracefully: a slot whose pool is empty even after its
 * pattern preference falls back (no chest exercise at all for this user's
 * equipment) contributes nothing and the budget passes down the queue to the
 * next residual slot, so the session still comes back at full size wherever
 * the catalog allows it.
 */
async function buildFullBodyComposition(userId: number): Promise<WorkoutSessionComposition> {
  const ctx = await buildWorkoutContext(userId);
  const userBody = await getUserBody(userId);
  const deloadState = await getDeloadState(userId);

  // Every muscle group the plan can touch, resolved in one query up front —
  // including those only reachable through a pool merge (glutes absorbing
  // adductors/abductors, rotation.ts's MUSCLE_GROUP_POOL_MERGES).
  const planGroupNames = [...new Set(FULL_BODY_MUSCLE_NAMES.flatMap((name) => resolvePoolGroupNames(name)))];
  const idByName = new Map((await getMuscleGroupsByNames(planGroupNames)).map((r) => [r.name, r.id]));

  const usedExerciseIds = new Set<string>();
  const groupSelections: GroupSelection[] = [];
  const combinedPoolById = new Map<string, Exercise>();
  const groupIndexByExerciseId = new Map<string, number>();
  const trainedGroupNames = new Set<string>();
  let filled = 0;

  for (const slot of FULL_BODY_SLOTS) {
    if (filled >= FULL_BODY_SESSION_EXERCISES) break;

    const poolGroupIds = slotPoolGroupIds(slot, idByName);
    if (poolGroupIds.length === 0) continue;

    const { picked, candidates, poolById } = await selectExercisesForMuscleGroup(
      ctx,
      poolGroupIds,
      1,
      usedExerciseIds,
      slot.patterns,
    );
    if (picked.length === 0) continue;

    const slotIndex = groupSelections.length;
    for (const exercise of picked) {
      usedExerciseIds.add(exercise.id);
      // Mapped from `picked`, not `candidates` (the rotation path's choice):
      // full-body slots draw on overlapping pools — the vertical- and
      // horizontal-pull slots both include lats — so one candidate id can
      // legitimately appear in two slots' pools, and a candidates-wide map
      // would reassign an already-picked exercise to the later slot.
      groupIndexByExerciseId.set(exercise.id, slotIndex);
      // The muscle groups actually trained, read off the picks themselves
      // rather than the slot's nominal groups (a hinge slot can land on a
      // glute-primary movement) — this is what gets persisted as the
      // session's muscle groups and what swapWorkoutExercise matches against.
      for (const muscleName of exercise.primaryMuscles) {
        if (idByName.has(muscleName)) trainedGroupNames.add(muscleName);
      }
    }
    for (const [id, exercise] of poolById) combinedPoolById.set(id, exercise);
    groupSelections.push({ groupName: slot.muscleGroupNames[0], picked, candidates });
    filled += picked.length;
  }

  const orderedExerciseIds = finalizeFullBodyComposition(groupSelections).map((e) => e.id);

  return assembleComposition({
    mode: 'full_body',
    planKey: 'full_body',
    muscleGroupIds: [...trainedGroupNames].map((name) => idByName.get(name)!),
    groupSelections,
    orderedExerciseIds,
    combinedPoolById,
    groupIndexByExerciseId,
    // Deliberately all null — see FULL_BODY_SESSION_EXERCISES in scoring.ts.
    // A once-a-week full-body session is permanently under MEV for every
    // muscle group, so VOLUME_SET_ADJUSTMENT's +1 would apply to all nine
    // exercises every session; nine exercises already *is* the extra volume.
    volumeStatusByGroupIndex: groupSelections.map(() => null),
    userBody,
    recentFeedback: ctx.recentFeedback ?? null,
    deloadActive: deloadState.status === 'active',
  });
}

// A full-body slot's pool ids: its own muscle groups plus anything merged
// into them (rotation.ts's MUSCLE_GROUP_POOL_MERGES), skipping names absent
// from the DB rather than asserting — muscle_groups is seeded data, and a
// missing row should cost one slot, not throw on session creation.
function slotPoolGroupIds(slot: FullBodySlot, idByName: Map<string, number>): number[] {
  const names = new Set(slot.muscleGroupNames.flatMap((name) => resolvePoolGroupNames(name)));
  return [...names].map((name) => idByName.get(name)).filter((id): id is number => id !== undefined);
}

export type WorkoutPreview = {
  key: SessionPlanKey;
  groups: WorkoutPreviewGroup[];
  totalExercises: number;
  totalTargetSets: number;
  estimatedMinutes: number;
};

// Read-only preview of the full session startWorkoutSession would create —
// same exercise selection, grouped by muscle group for display — for the
// workout preview screen (app/workout/preview.tsx), shown before the user
// commits to a session. Returns the WorkoutPreview alongside the internal
// composition it was built from; pass that composition straight into
// startWorkoutSession to persist exactly what was previewed instead of
// resampling (buildSessionComposition's doc comment explains why a second
// call isn't guaranteed to agree with the first).
export async function previewWorkoutSession(
  userId: number,
): Promise<{ preview: WorkoutPreview; composition: WorkoutSessionComposition }> {
  const composition = await buildSessionComposition(userId);
  const totalExercises = composition.orderedExerciseIds.length;
  const totalTargetSets = [...composition.targetsByExerciseId.values()].reduce((sum, t) => sum + t.targetSets, 0);
  return {
    preview: {
      key: composition.planKey,
      groups: composition.groups,
      totalExercises,
      totalTargetSets,
      estimatedMinutes: estimateSessionMinutes(totalTargetSets),
    },
    composition,
  };
}

// The "example-anchor" exercise + weight data behind pages 2-3 of the "Why"
// explainer sheet (design_handoff_algo_why_rotation) — reuses
// previewWorkoutSession as-is (same selection previewed by the "View plan"
// screen, per that handoff's "не пересчитывать заново" rule) rather than
// running any new selection logic, then reads back the first exercise it
// picked plus the exact weight-estimation functions the active workout
// screen already uses for that exercise. deloadActive is passed in (not
// re-queried) since the Home screen already has it from useDeloadStatus.
export type WhyExplainerWeight =
  | { isFirstTime: true; todayKg: number | null; todayReps: number }
  | { isFirstTime: false; lastKg: number; lastReps: number; todayKg: number | null; todayReps: number };

export type WhyExplainerExample = {
  planKey: SessionPlanKey;
  exerciseId: string;
  exerciseName: string;
  groupName: string;
  mechanic: 'compound' | 'isolation' | null;
  equipment: string | null;
  weight: WhyExplainerWeight;
};

export async function previewWhyExplainerExample(userId: number, deloadActive: boolean): Promise<WhyExplainerExample | null> {
  const { composition } = await previewWorkoutSession(userId);
  const exerciseId = composition.orderedExerciseIds[0];
  const exercise = exerciseId ? composition.combinedPoolById.get(exerciseId) : undefined;
  const targets = exerciseId ? composition.targetsByExerciseId.get(exerciseId) : undefined;
  if (!exerciseId || !exercise || !targets) return null;

  const group = composition.groups.find((g) => g.exercises.some((e) => e.exerciseId === exerciseId));
  const targetReps = targets.targetReps;

  const [lastSessionSets, lastFeedback, userBody] = await Promise.all([
    getLastSessionSets(userId, exerciseId),
    getLastWorkoutFeedback(userId),
    getUserBody(userId),
  ]);

  let weight: WhyExplainerWeight;
  if (lastSessionSets.length > 0) {
    const bestSet = lastSessionSets.reduce((best, s) =>
      estimateOneRepMax(s.weight, s.reps) > estimateOneRepMax(best.weight, best.reps) ? s : best,
    );
    weight = {
      isFirstTime: false,
      lastKg: bestSet.weight,
      lastReps: bestSet.reps,
      todayKg: estimateProgressedWeightKg(lastSessionSets, targetReps, lastFeedback, deloadActive),
      todayReps: targetReps,
    };
  } else {
    weight = {
      isFirstTime: true,
      todayKg: userBody ? estimateStartingWeightKg(exercise, userBody, lastFeedback, deloadActive) : null,
      todayReps: targetReps,
    };
  }

  return {
    planKey: composition.planKey,
    exerciseId,
    exerciseName: exercise.name,
    groupName: group?.groupName ?? '',
    mechanic: exercise.mechanic,
    equipment: exercise.equipment,
    weight,
  };
}

// `precomputed` is a WorkoutSessionComposition from a prior previewWorkoutSession
// call (the preview screen's "Start workout" button) — when passed, this only
// persists it (no re-selection), guaranteeing the created session matches
// exactly what the user previewed. Without it (the home screen's quick-start
// "Start workout" button, which never showed a preview), selection runs fresh
// via buildSessionComposition — the pre-existing behavior.
export async function startWorkoutSession(userId: number, precomputed?: WorkoutSessionComposition): Promise<number> {
  const composition = precomputed ?? (await buildSessionComposition(userId));

  // Writes are wrapped in a transaction so a crash/kill mid-session-creation
  // can't leave an orphaned in_progress session with a partial exercise
  // list. The expo-sqlite driver runs transactions synchronously (see
  // drizzle-orm/expo-sqlite's session.js), so the callback must stay
  // synchronous — .run()/.all() instead of await, per drizzle's documented
  // pattern for sync SQLite drivers.
  return db.transaction((tx) => {
    const [session] = tx
      .insert(workoutSessions)
      // `mode` comes from the composition, not a fresh read of
      // users.workoutMode: a composition precomputed by the preview screen
      // must persist as the plan it was actually built from, even if the
      // toggle changed in between.
      .values({ userId, startedAt: new Date(), status: 'in_progress', mode: composition.mode })
      .returning()
      .all();

    // Guarded because the full-body path derives these from the exercises it
    // actually picked, so an exhausted catalog can leave it empty — and
    // drizzle's .values([]) throws rather than inserting nothing. The
    // rotation path always has its entry's groups, empty pools or not.
    if (composition.muscleGroupIds.length > 0) {
      tx.insert(workoutSessionMuscleGroups)
        .values(composition.muscleGroupIds.map((muscleGroupId) => ({ sessionId: session.id, muscleGroupId })))
        .run();
    }

    let position = 0;
    for (const exerciseId of composition.orderedExerciseIds) {
      const exercise = composition.combinedPoolById.get(exerciseId)!;
      const targets = composition.targetsByExerciseId.get(exerciseId)!;
      tx.insert(workoutExercises)
        .values({
          sessionId: session.id,
          exerciseId: exercise.id,
          originalExerciseId: exercise.id,
          position: position++,
          targetSets: targets.targetSets,
          targetReps: targets.targetReps,
          completed: false,
        })
        .run();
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
// a glance instead of requiring a trip to history. `excludeSessionId` lets
// getWorkoutHighlights ask "what was the last performance *before* this
// session" for a session that's already been marked completed by the time
// the highlight is computed (see highlight.ts) — every other call site
// leaves it unset, matching the previous unconditional behavior.
export async function getLastPerformance(
  userId: number,
  exerciseId: string,
  excludeSessionId?: number,
): Promise<LastPerformance> {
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
        excludeSessionId !== undefined ? ne(workoutSessions.id, excludeSessionId) : undefined,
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
// ordered/maxed on weight instead of most recent. See getLastPerformance's
// doc comment for why `excludeSessionId` exists.
export async function getExercisePr(
  userId: number,
  exerciseId: string,
  excludeSessionId?: number,
): Promise<number | null> {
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
        excludeSessionId !== undefined ? ne(workoutSessions.id, excludeSessionId) : undefined,
      ),
    )
    .orderBy(desc(sets.weight))
    .limit(1);
  return row?.weight ?? null;
}

// Earned highlights for a just-finished workout (design handoff §16/§17/
// §18/§31) — computed once from the completed session plus this user's
// history, reused verbatim by the Summary screen and by Home's
// completed_today state (useHomeState.ts) so the two never disagree about
// what "today's win(s)" were. `session` must already be the *completed*
// WorkoutSessionDetail — its own id is excluded from the PR/last-performance
// comparisons below (see getExercisePr/getLastPerformance's
// excludeSessionId) since by the time this runs the session itself already
// counts as completed history and would otherwise "beat" itself.
export async function getWorkoutHighlights(
  userId: number,
  session: WorkoutSessionDetail,
): Promise<WorkoutHighlightData[]> {
  const candidates: HighlightCandidate[] = [];

  for (const workoutExercise of session.exercises) {
    if (workoutExercise.sets.length === 0) continue;
    const sessionBest = workoutExercise.sets.reduce((max, set) => Math.max(max, set.weight), 0);
    const { exerciseId } = workoutExercise;
    const exerciseName = workoutExercise.exercise.name;

    const priorPr = await getExercisePr(userId, exerciseId, session.id);
    if (priorPr !== null && sessionBest > priorPr) {
      candidates.push({
        type: 'personal_best',
        exerciseId,
        exerciseName,
        weightKg: sessionBest,
        deltaKg: Math.round((sessionBest - priorPr) * 10) / 10,
      });
      continue;
    }

    const lastPerformance = await getLastPerformance(userId, exerciseId, session.id);
    if (lastPerformance !== null && sessionBest > lastPerformance.weight) {
      candidates.push({
        type: 'progression',
        exerciseId,
        exerciseName,
        weightKg: sessionBest,
        deltaKg: Math.round((sessionBest - lastPerformance.weight) * 10) / 10,
      });
    }
  }

  // Consistency fallback: this week's completed-session count (including the
  // session just finished) against the weekly goal the session's own plan
  // implies — one session per rotation entry (3) in rotation mode, but a
  // single session in full-body mode, which is the frequency that plan
  // exists for. Keyed off the finished session's mode rather than the
  // current toggle so a highlight describes the week that was actually
  // trained.
  const completedSessions = await getCompletedSessions(userId);
  const weekStart = getWeekStart(new Date()).getTime();
  const workoutsThisWeek = completedSessions.filter((s) => s.startedAt.getTime() >= weekStart).length;
  const goalPerWeek = session.mode === 'full_body' ? 1 : MUSCLE_GROUP_ROTATION.length;

  return selectHighlights(candidates, { workoutsThisWeek, goalPerWeek });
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
// training stimulus. Falls back to the full muscle-group pool only when no
// exercise shares that priority tier at all — a same-tier candidate that
// exists but fails the equipment/dislike hard filter does NOT trigger that
// fallback (a known gap, see ALGORITHM.md §1c), which is what the
// originalExerciseId fallback further down covers instead. Any sets already
// logged against the old exercise are discarded — they belong to a movement
// this workoutExercise row no longer represents.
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

  // Same pool-merge as buildSessionComposition (rotation.ts's
  // MUSCLE_GROUP_POOL_MERGES) — a swap targeting a folded-in tag like
  // adductors/abductors should offer the same combined pool a fresh session
  // would, not just that tag's own near-empty one.
  const [targetGroup] = await db.select({ name: muscleGroups.name }).from(muscleGroups).where(eq(muscleGroups.id, targetGroupId));
  const poolGroupNames = targetGroup ? resolvePoolGroupNames(targetGroup.name) : [];
  const poolGroupIds =
    poolGroupNames.length > 1 ? (await getMuscleGroupsByNames(poolGroupNames)).map((r) => r.id) : [targetGroupId];

  const ctx = await buildWorkoutContext(userId);
  const { scoringPool, poolById } = await buildScoringPool(poolGroupIds, excludeIds);

  let newExercise: Exercise | undefined;
  if (scoringPool.length > 0) {
    // "Equal cost" = same priority tier as the exercise being replaced (see
    // ALGORITHM.md: priority is the curated "how staple is this movement"
    // signal). Falls back to the full pool if no same-tier candidate survives
    // pickForGroup's hard equipment/dislike filters.
    const samePriorityPool = scoringPool.filter((e) => (e.priority ?? 1) === (originalExercise.priority ?? 1));
    const candidatePool = samePriorityPool.length > 0 ? samePriorityPool : scoringPool;
    const [replacement] = pickForGroup(candidatePool, ctx, 1);
    if (replacement) newExercise = poolById.get(replacement.id)!;
  }

  // A muscle group's real candidate pool is often tiny (e.g. "lower back"
  // has only a couple of exercises app-wide once niche/duplicate variants
  // are excluded — see ALGORITHM.md §6 item 1), so a session can cycle
  // through every eligible exercise within a swap or two. Rather than
  // dead-ending with NoReplacementAvailableError once the pool is
  // exhausted, cycle back to whatever this slot started with — unless
  // that's exactly what's already showing (nothing left to offer) or this
  // row predates the originalExerciseId column (null, no fallback known).
  if (!newExercise && current.originalExerciseId && current.originalExerciseId !== current.exerciseId) {
    [newExercise] = await db.select().from(exercises).where(eq(exercises.id, current.originalExerciseId));
  }

  if (!newExercise) throw new NoReplacementAvailableError();
  const userBody = await getUserBody(userId);

  const weeklyVolume = await getWeeklyVolumeByMuscleGroup(userId, Date.now() - WEEKLY_VOLUME_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const volumeStatus: VolumeStatus | null =
    userBody && targetGroup ? classifyVolume(weeklyVolume.get(targetGroup.name) ?? 0, getVolumeLandmark(targetGroup.name, userBody.fitnessLevel)) : null;
  const deloadState = await getDeloadState(userId);

  // Synchronous callback: the expo-sqlite driver runs transactions
  // synchronously (see startWorkoutSession above for the same constraint).
  await db.transaction((tx) => {
    tx.delete(sets).where(eq(sets.workoutExerciseId, workoutExerciseId)).run();
    tx.update(workoutExercises)
      .set({
        exerciseId: newExercise.id,
        ...targetsFor(newExercise, userBody, ctx.recentFeedback ?? null, volumeStatus, deloadState.status === 'active'),
        completed: false,
      })
      .where(eq(workoutExercises.id, workoutExerciseId))
      .run();
  });

  return newExercise;
}

// Appends user-picked exercises from the full catalog to the end of an
// in-progress session (design_handoff_add_exercise's "Add exercise" flow) —
// unlike startWorkoutSession/swapWorkoutExercise, these aren't drawn from a
// scored muscle-group pool, so this skips straight to targetsFor per
// exercise, keyed off each one's own primary muscle group's weekly-volume
// standing, the same inputs startWorkoutSession uses so an added exercise
// still gets a sensible starting target instead of a flat default. Ids
// already present in the session are silently skipped rather than
// duplicated. New rows are appended after the current max position so they
// land at the end of the list, as unfinished (completed: false).
export async function addWorkoutExercises(
  userId: number,
  sessionId: number,
  exerciseIds: string[],
): Promise<void> {
  if (exerciseIds.length === 0) return;

  const [session] = await db
    .select({ status: workoutSessions.status })
    .from(workoutSessions)
    .where(eq(workoutSessions.id, sessionId));
  if (!session) throw new Error('Workout session not found');
  if (session.status !== 'in_progress') {
    throw new Error('Cannot add exercises to a completed workout session');
  }

  const existingRows = await db
    .select({ exerciseId: workoutExercises.exerciseId })
    .from(workoutExercises)
    .where(eq(workoutExercises.sessionId, sessionId));
  const existingIds = new Set(existingRows.map((r) => r.exerciseId));
  const newIds = [...new Set(exerciseIds)].filter((id) => !existingIds.has(id));
  if (newIds.length === 0) return;

  const exerciseRows = await db.select().from(exercises).where(inArray(exercises.id, newIds));
  const exerciseById = new Map(exerciseRows.map((e) => [e.id, e]));

  const primaryMuscleRows = await db
    .select({ exerciseId: exerciseMuscles.exerciseId, name: muscleGroups.name })
    .from(exerciseMuscles)
    .innerJoin(muscleGroups, eq(muscleGroups.id, exerciseMuscles.muscleGroupId))
    .where(and(inArray(exerciseMuscles.exerciseId, newIds), eq(exerciseMuscles.role, 'primary')));
  const primaryGroupByExerciseId = new Map<string, string>();
  for (const row of primaryMuscleRows) {
    if (!primaryGroupByExerciseId.has(row.exerciseId)) primaryGroupByExerciseId.set(row.exerciseId, row.name);
  }

  const userBody = await getUserBody(userId);
  const ctx = await buildWorkoutContext(userId);
  const deloadState = await getDeloadState(userId);
  const weeklyVolume = await getWeeklyVolumeByMuscleGroup(
    userId,
    Date.now() - WEEKLY_VOLUME_WINDOW_DAYS * 24 * 60 * 60 * 1000,
  );

  const [lastExercise] = await db
    .select({ position: workoutExercises.position })
    .from(workoutExercises)
    .where(eq(workoutExercises.sessionId, sessionId))
    .orderBy(desc(workoutExercises.position))
    .limit(1);

  // Synchronous callback: the expo-sqlite driver runs transactions
  // synchronously (see startWorkoutSession above for the same constraint).
  await db.transaction((tx) => {
    let position = (lastExercise?.position ?? -1) + 1;
    for (const id of newIds) {
      const exercise = exerciseById.get(id);
      if (!exercise) continue;
      const groupName = primaryGroupByExerciseId.get(id);
      const volumeStatus: VolumeStatus | null =
        userBody && groupName
          ? classifyVolume(weeklyVolume.get(groupName) ?? 0, getVolumeLandmark(groupName, userBody.fitnessLevel))
          : null;
      tx.insert(workoutExercises)
        .values({
          sessionId,
          exerciseId: exercise.id,
          originalExerciseId: exercise.id,
          position: position++,
          ...targetsFor(exercise, userBody, ctx.recentFeedback ?? null, volumeStatus, deloadState.status === 'active'),
          completed: false,
        })
        .run();
    }
  });
}

// Drops one exercise from an in-progress session entirely — the user's
// "not doing this one today" escape hatch (long-press on an exercise in
// app/workout/[id]/index.tsx), as opposed to swapWorkoutExercise, which keeps
// the slot and its training stimulus and only changes which movement fills
// it. Any sets already logged against it go with it: they belong to a
// movement the session no longer contains, and leaving them orphaned would
// still count toward history/PRs (getExercisePr etc. reach sets through
// workout_exercises — and the sets FK has no ON DELETE CASCADE, so the
// delete order here matters). Refuses to empty the session: a workout with
// zero exercises has nothing to log and would finish into a blank history
// row. The screen checks that first and explains it (see
// handleRemoveRequest there), so this throw is a backstop, not the UX.
// Surviving rows keep their `position` untouched — gaps are harmless
// (getWorkoutSession orders by position, addWorkoutExercises appends after
// the current max), so there's no renumbering to keep consistent.
export async function removeWorkoutExercise(sessionId: number, workoutExerciseId: number): Promise<void> {
  const [session] = await db
    .select({ status: workoutSessions.status })
    .from(workoutSessions)
    .where(eq(workoutSessions.id, sessionId));
  if (!session) throw new Error('Workout session not found');
  if (session.status !== 'in_progress') {
    throw new Error('Cannot remove exercises from a completed workout session');
  }

  const sessionExerciseRows = await db
    .select({ id: workoutExercises.id })
    .from(workoutExercises)
    .where(eq(workoutExercises.sessionId, sessionId));
  if (!sessionExerciseRows.some((r) => r.id === workoutExerciseId)) {
    throw new Error('Workout exercise not found in this session');
  }
  if (sessionExerciseRows.length <= 1) {
    throw new Error('Cannot remove the last exercise from a workout session');
  }

  // Synchronous callback: the expo-sqlite driver runs transactions
  // synchronously (see startWorkoutSession above for the same constraint).
  await db.transaction((tx) => {
    tx.delete(sets).where(eq(sets.workoutExerciseId, workoutExerciseId)).run();
    tx.delete(workoutExercises).where(eq(workoutExercises.id, workoutExerciseId)).run();
  });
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

// Bulk form of getExercisePreference, filtered to 'liked' — backs the
// Exercises tab catalog's favorite heart/toggle (src/features/exercises),
// which is deliberately the *same* signal as the "Recommend more" button on
// the exercise detail screen, not a separate bookmark list: liking an
// exercise from either place favorites it in the other. See ALGORITHM.md
// §1c for how 'liked' also feeds workout-generation scoring.
export async function getLikedExerciseIds(userId: number): Promise<Set<string>> {
  const rows = await db
    .select({ exerciseId: exercisePreferences.exerciseId })
    .from(exercisePreferences)
    .where(and(eq(exercisePreferences.userId, userId), eq(exercisePreferences.preference, 'liked')));
  return new Set(rows.map((r) => r.exerciseId));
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

// ---------- Deload detection (ALGORITHM.md §1h) ----------

export type DeloadState = { status: DeloadStatus; activeUntil: Date | null };

// Raw feedback for the last `limit` completed sessions, newest first —
// unlike getLastWorkoutFeedback (smoothFeedback's recency-weighted trend,
// §1b), the deload feedback rule wants the literal streak of ratings, not a
// weighted score, so one non-'poor' session genuinely breaks it.
async function getRecentRawFeedback(userId: number, limit: number): Promise<(WorkoutFeedback | null)[]> {
  const rows = await db
    .select({ feedback: workoutSessions.feedback })
    .from(workoutSessions)
    .where(and(eq(workoutSessions.userId, userId), eq(workoutSessions.status, 'completed')))
    .orderBy(desc(workoutSessions.startedAt), desc(workoutSessions.id))
    .limit(limit);
  return rows.map((r) => r.feedback);
}

/**
 * Resolves the user's current deload state, running detection lazily rather
 * than on a schedule — no cron in this app, same pattern as
 * userDeloadState.activeUntil's own lazy expiry (see schema.ts):
 *
 * - 'active' past its activeUntil resets to 'none' first.
 * - 'active' still within its window, or 'recommended' (already surfaced,
 *   awaiting the user's accept/dismiss), are returned as-is — detection
 *   doesn't re-run while there's already something for the user to act on
 *   or already acted on.
 * - 'none' with an unexpired dismiss snooze stays 'none' without
 *   re-running detection — see DELOAD_DISMISS_SNOOZE_DAYS.
 * - otherwise, runs detectDeloadNeed (deload.ts) against fresh queries and,
 *   if triggered, upgrades the row to 'recommended'.
 */
export async function getDeloadState(userId: number): Promise<DeloadState> {
  const now = new Date();
  const [existing] = await db.select().from(userDeloadState).where(eq(userDeloadState.userId, userId));

  if (existing?.status === 'active') {
    if (existing.activeUntil && existing.activeUntil.getTime() > now.getTime()) {
      return { status: 'active', activeUntil: existing.activeUntil };
    }
    await db.update(userDeloadState).set({ status: 'none', activeUntil: null }).where(eq(userDeloadState.userId, userId));
    return { status: 'none', activeUntil: null };
  }

  if (existing?.status === 'recommended') {
    return { status: 'recommended', activeUntil: null };
  }

  if (existing?.dismissedUntil && existing.dismissedUntil.getTime() > now.getTime()) {
    return { status: 'none', activeUntil: null };
  }

  const userBody = await getUserBody(userId);
  if (!userBody) return { status: 'none', activeUntil: null };

  const [weeklyVolumeStatusTrend, recentSessionFeedback, compoundOneRepMaxTrends] = await Promise.all([
    getWeeklyVolumeStatusTrend(userId, DELOAD_VOLUME_STREAK_WEEKS, userBody.fitnessLevel, now.getTime()),
    getRecentRawFeedback(userId, DELOAD_FEEDBACK_STREAK),
    getCompoundOneRepMaxTrends(userId),
  ]);

  const triggered = detectDeloadNeed({ weeklyVolumeStatusTrend, recentSessionFeedback, compoundOneRepMaxTrends });
  if (!triggered) return { status: 'none', activeUntil: null };

  await db
    .insert(userDeloadState)
    .values({ userId, status: 'recommended', recommendedAt: now, dismissedUntil: null })
    .onConflictDoUpdate({
      target: userDeloadState.userId,
      set: { status: 'recommended', recommendedAt: now, dismissedUntil: null },
    });
  return { status: 'recommended', activeUntil: null };
}

// User accepted a 'recommended' deload — goes 'active' for
// DELOAD_ACTIVE_DURATION_DAYS, during which estimateTargetSetsReps /
// estimateStartingWeightKg / estimateProgressedWeightKg (weightEstimation.ts)
// apply their deload multipliers.
export async function acceptDeload(userId: number): Promise<void> {
  const activeUntil = new Date(Date.now() + DELOAD_ACTIVE_DURATION_DAYS * 24 * 60 * 60 * 1000);
  await db
    .insert(userDeloadState)
    .values({ userId, status: 'active', activeUntil })
    .onConflictDoUpdate({ target: userDeloadState.userId, set: { status: 'active', activeUntil } });
}

// User dismissed a 'recommended' deload — back to 'none', snoozed so the
// same still-true rule doesn't immediately re-trigger (see
// DELOAD_DISMISS_SNOOZE_DAYS).
export async function dismissDeload(userId: number): Promise<void> {
  const dismissedUntil = new Date(Date.now() + DELOAD_DISMISS_SNOOZE_DAYS * 24 * 60 * 60 * 1000);
  await db
    .insert(userDeloadState)
    .values({ userId, status: 'none', dismissedUntil })
    .onConflictDoUpdate({ target: userDeloadState.userId, set: { status: 'none', dismissedUntil } });
}
