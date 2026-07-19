import type { exercises, sets, workoutExercises, workoutSessions } from '@/db/schema';

type WorkoutSession = typeof workoutSessions.$inferSelect;
type WorkoutExercise = typeof workoutExercises.$inferSelect;
export type ExerciseSet = typeof sets.$inferSelect;
export type Exercise = typeof exercises.$inferSelect;

export type WorkoutExerciseWithDetails = WorkoutExercise & {
  exercise: Exercise;
  sets: ExerciseSet[];
};

export type ExerciseWithMuscles = Exercise & {
  primaryMuscles: string[];
  secondaryMuscles: string[];
};

export type WorkoutSessionDetail = WorkoutSession & {
  muscleGroupNames: string[];
  exercises: WorkoutExerciseWithDetails[];
};

export type CompletedSessionSummary = {
  id: number;
  startedAt: Date;
  endedAt: Date | null;
  muscleGroupNames: string[];
  totalVolumeKg: number;
};
