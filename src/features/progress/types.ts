export type TrackedExercise = {
  exerciseId: string;
  name: string;
};

export type ExerciseProgressPoint = {
  sessionId: number;
  date: Date;
  maxWeight: number;
  totalVolume: number;
  totalReps: number;
};
