import type { WorkoutSessionDetail } from './types';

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
