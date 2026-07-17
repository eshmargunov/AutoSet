import { and, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { sets, workoutExercises, workoutSessions } from '@/db/schema';

import type { ExerciseProgressPoint } from './types';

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
