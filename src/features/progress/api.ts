import { and, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { exercises, sets, workoutExercises, workoutSessions } from '@/db/schema';
import type { FitnessLevel } from '@/features/profile/types';
import { getWeeklyVolumeByMuscleGroup } from '@/features/workout/api';
import { estimateOneRepMax } from '@/features/workout/weightEstimation';
import { classifyVolume, getVolumeLandmark } from '@/features/workout/volumeLandmarks';

import type { ExerciseProgressPoint, ExerciseStrengthTrend, MuscleVolumeTrendEntry, StrengthTrendPoint } from './types';

// One point per session that logged at least one set of this exercise:
// heaviest weight lifted (the classic "PR" metric), total volume
// (weight x reps summed across sets), and total reps — oldest first, for a
// left-to-right trend chart.
export async function getExerciseProgress(userId: number, exerciseId: string): Promise<ExerciseProgressPoint[]> {
  const rows = await db
    .select({
      sessionId: workoutSessions.id,
      startedAt: workoutSessions.startedAt,
      weight: sets.weight,
      reps: sets.reps,
    })
    .from(sets)
    .innerJoin(workoutExercises, eq(workoutExercises.id, sets.workoutExerciseId))
    .innerJoin(workoutSessions, eq(workoutSessions.id, workoutExercises.sessionId))
    .where(and(eq(workoutSessions.userId, userId), eq(workoutExercises.exerciseId, exerciseId)));

  const bySession = new Map<number, ExerciseProgressPoint>();
  for (const row of rows) {
    const point = bySession.get(row.sessionId) ?? {
      sessionId: row.sessionId,
      date: row.startedAt,
      maxWeight: 0,
      totalVolume: 0,
      totalReps: 0,
    };
    point.maxWeight = Math.max(point.maxWeight, row.weight);
    point.totalVolume += row.weight * row.reps;
    point.totalReps += row.reps;
    bySession.set(row.sessionId, point);
  }

  return Array.from(bySession.values()).sort((a, b) => a.date.getTime() - b.date.getTime());
}

const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;

// Every logged set for every 'compound' exercise across completed sessions,
// grouped into one estimated-1RM-per-session trend per exercise — same join
// shape and Epley projection as workout/api.ts's getCompoundOneRepMaxTrends
// (which feeds deload.ts's regression rule), kept as a separate query here
// rather than reusing that one because it deliberately strips exercise
// identity/dates for its narrower purpose. Only exercises with at least two
// session-points are returned — nothing to trend from a single point.
export async function getStrengthTrends(userId: number): Promise<ExerciseStrengthTrend[]> {
  const rows = await db
    .select({
      exerciseId: workoutExercises.exerciseId,
      exerciseName: exercises.name,
      sessionId: workoutExercises.sessionId,
      date: workoutSessions.startedAt,
      weight: sets.weight,
      reps: sets.reps,
    })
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
    );

  const nameByExercise = new Map<string, string>();
  const bySessionByExercise = new Map<string, Map<number, { date: Date; best: number }>>();

  for (const row of rows) {
    nameByExercise.set(row.exerciseId, row.exerciseName);
    let bySession = bySessionByExercise.get(row.exerciseId);
    if (!bySession) {
      bySession = new Map();
      bySessionByExercise.set(row.exerciseId, bySession);
    }
    const oneRepMax = estimateOneRepMax(row.weight, row.reps);
    const existing = bySession.get(row.sessionId);
    bySession.set(row.sessionId, { date: row.date, best: Math.max(existing?.best ?? 0, oneRepMax) });
  }

  const trends: ExerciseStrengthTrend[] = [];
  for (const [exerciseId, bySession] of bySessionByExercise) {
    const points: StrengthTrendPoint[] = Array.from(bySession.entries())
      .map(([sessionId, { date, best }]) => ({ sessionId, date, oneRepMax: best }))
      .sort((a, b) => a.date.getTime() - b.date.getTime());
    if (points.length < 2) continue;
    trends.push({ exerciseId, exerciseName: nameByExercise.get(exerciseId)!, points });
  }
  return trends;
}

// This week's trained volume per muscle group vs. its MEV/MAV/MRV landmark —
// reuses getWeeklyVolumeByMuscleGroup (workout/api.ts) and
// getVolumeLandmark/classifyVolume (workout/volumeLandmarks.ts), the same
// building blocks deload.ts's volume-based rule already runs through
// getWeeklyVolumeStatusTrend, just kept per-muscle-name here instead of
// collapsed into a status-only distribution.
export async function getVolumeTrend(userId: number, level: FitnessLevel): Promise<MuscleVolumeTrendEntry[]> {
  const since = Date.now() - MS_PER_WEEK;
  const volumeByMuscle = await getWeeklyVolumeByMuscleGroup(userId, since);
  return [...volumeByMuscle.entries()]
    .map(([muscleGroupName, weeklySets]) => {
      const landmark = getVolumeLandmark(muscleGroupName, level);
      return { muscleGroupName, weeklySets, status: classifyVolume(weeklySets, landmark), landmark };
    })
    .sort((a, b) => b.weeklySets - a.weeklySets);
}
