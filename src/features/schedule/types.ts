import type { muscleGroups, schedule } from '@/db/schema';

export type DayOfWeek = typeof schedule.$inferSelect['dayOfWeek'];

export type MuscleGroup = typeof muscleGroups.$inferSelect;

export type ScheduleByDay = Record<DayOfWeek, number[]>;
