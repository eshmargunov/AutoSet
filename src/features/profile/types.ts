import type { users } from '@/db/schema';

export type User = typeof users.$inferSelect;

export type FitnessLevel = User['fitnessLevel'];
export type Goal = User['goal'];

export type NewProfile = {
  firstName: string;
  lastName: string;
  heightCm: number;
  weightKg: number;
  fitnessLevel: FitnessLevel;
  goal: Goal;
};
