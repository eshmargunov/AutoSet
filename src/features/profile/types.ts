import type { users } from '@/db/schema';

export type User = typeof users.$inferSelect;

export type FitnessLevel = User['fitnessLevel'];
export type Goal = User['goal'];
export type Gender = User['gender'];
// Which plan generates sessions — see src/features/workout/rotation.ts.
// Taken off the users row (not imported from the workout feature) so the
// profile feature's own api/hooks stay self-contained, same as Goal/Gender.
export type WorkoutMode = User['workoutMode'];

export type NewProfile = {
  firstName: string;
  heightCm: number;
  weightKg: number;
  gender: Gender;
  birthDate: Date;
  fitnessLevel: FitnessLevel;
  goal: Goal;
};
