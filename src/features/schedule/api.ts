import { eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { muscleGroups, schedule } from '@/db/schema';

import type { DayOfWeek, MuscleGroup, ScheduleByDay } from './types';

export async function getMuscleGroups(): Promise<MuscleGroup[]> {
  return db.select().from(muscleGroups).orderBy(muscleGroups.name);
}

export async function saveSchedule(userId: number, scheduleByDay: ScheduleByDay): Promise<void> {
  await db.delete(schedule).where(eq(schedule.userId, userId));

  const rows = Object.entries(scheduleByDay).flatMap(([dayOfWeek, muscleGroupIds]) =>
    muscleGroupIds.map((muscleGroupId) => ({
      userId,
      dayOfWeek: dayOfWeek as DayOfWeek,
      muscleGroupId,
    })),
  );

  if (rows.length === 0) return;
  await db.insert(schedule).values(rows);
}
