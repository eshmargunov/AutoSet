import type { VolumeLandmark, VolumeStatus } from '@/features/workout/volumeLandmarks';

export type ExerciseProgressPoint = {
  sessionId: number;
  date: Date;
  maxWeight: number;
  totalVolume: number;
  totalReps: number;
};

export type StrengthTrendPoint = {
  sessionId: number;
  date: Date;
  oneRepMax: number;
};

// One tracked compound exercise's estimated-1RM trend across sessions — the
// cross-session complement to ExerciseProgressPoint (which is per-exercise
// raw weight, shown one exercise at a time on the exercise detail screen).
export type ExerciseStrengthTrend = {
  exerciseId: string;
  exerciseName: string;
  points: StrengthTrendPoint[];
};

// Current week's trained volume for one muscle group vs. its MEV/MAV/MRV
// landmark (src/features/workout/volumeLandmarks.ts) — same classification
// the deload system uses, reshaped for display instead of collapsed into a
// deload yes/no rule.
export type MuscleVolumeTrendEntry = {
  muscleGroupName: string;
  weeklySets: number;
  status: VolumeStatus;
  landmark: VolumeLandmark;
};
