import type { ExerciseSet, WorkoutExerciseWithDetails, WorkoutSessionDetail } from './types';

export type SessionStats = {
  durationMinutes: number;
  totalVolumeKg: number;
  totalSets: number;
};

// Shared by the post-workout summary screen and the read-only completed-
// session view (app/workout/[id]/summary.tsx and app/workout/[id]/index.tsx)
// so the two don't compute duration/volume/sets from session.exercises with
// slightly different rounding/edge-case handling.
export function getSessionStats(session: WorkoutSessionDetail): SessionStats {
  const durationMinutes = session.endedAt
    ? Math.round((session.endedAt.getTime() - session.startedAt.getTime()) / 60000)
    : 0;

  const totalVolumeKg = session.exercises.reduce(
    (sum, workoutExercise) =>
      sum + workoutExercise.sets.reduce((setSum, set) => setSum + set.weight * set.reps, 0),
    0,
  );

  const totalSets = session.exercises.reduce((sum, workoutExercise) => sum + workoutExercise.sets.length, 0);

  return { durationMinutes, totalVolumeKg, totalSets };
}

export type CurrentSetDisplay = { current: number; total: number };

// "Set X of Y" for one exercise — total accounts for a completed exercise
// that picked up extra sets beyond its original target (see
// ActiveExerciseCard/ExerciseRow's Math.max(targetSets, sets.length) fix,
// 2026-08-09), current is capped at that same total. Shared by the active
// workout screen's AppBar (design handoff §7: set outranks exercise) and
// ActiveExerciseCard's own SetProgress label, so the two can never disagree.
export function getCurrentSetDisplay(workoutExercise: WorkoutExerciseWithDetails): CurrentSetDisplay {
  const total = Math.max(workoutExercise.targetSets, workoutExercise.sets.length);
  const current = Math.min(workoutExercise.sets.length + 1, total);
  return { current, total };
}

export type SetGroup = { weight: number; reps: number; count: number };

// Consecutive sets logged with the same weight and reps collapse into one
// group ("60×7 ×6" instead of six repeated "60×7" chips) — read by the
// completed-session detail screen's ReadOnlyExerciseRow
// (app/workout/[id]/index.tsx), which is also what a past session in Home's
// history list opens. Only merges adjacent sets, not the same weight/reps
// recurring later after something else in between — a set log is
// chronological, and collapsing non-adjacent runs would hide the order sets
// were actually performed in.
export function groupConsecutiveSets(sets: ExerciseSet[]): SetGroup[] {
  const groups: SetGroup[] = [];
  for (const set of sets) {
    const last = groups[groups.length - 1];
    if (last && last.weight === set.weight && last.reps === set.reps) {
      last.count += 1;
    } else {
      groups.push({ weight: set.weight, reps: set.reps, count: 1 });
    }
  }
  return groups;
}
