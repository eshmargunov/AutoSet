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
  // Which plan built it (workout_sessions.mode) — feeds sessionPlanKey in
  // rotation.ts, since a full-body session is indistinguishable from a Push
  // one by muscle groups alone.
  mode: WorkoutSession['mode'];
  muscleGroupNames: string[];
  totalVolumeKg: number;
};

// Flattened, JSON-serializable shape for the "export history" backup
// (src/features/profile/historyExport.ts) — trims each exercise down to its
// id/name instead of the full `exercises` row (instructions array,
// previewImagePath, etc.), which would otherwise multiply the attachment
// size by every logged set with no benefit to the user reading the backup.
export type WorkoutHistoryExportSet = {
  setNumber: number;
  weight: number;
  reps: number;
  completedAt: string | null;
};

export type WorkoutHistoryExportExercise = {
  exerciseId: string;
  name: string;
  targetSets: number;
  targetReps: number;
  sets: WorkoutHistoryExportSet[];
};

export type WorkoutHistoryExportSession = {
  id: number;
  startedAt: string;
  endedAt: string | null;
  feedback: WorkoutSession['feedback'];
  muscleGroupNames: string[];
  exercises: WorkoutHistoryExportExercise[];
};
