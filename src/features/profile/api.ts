import { eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { exercisePreferences, exercises, userEquipment, users } from '@/db/schema';

import type { NewProfile, User, WorkoutMode } from './types';

export async function getUser(): Promise<User | null> {
  const rows = await db.select().from(users).limit(1);
  return rows[0] ?? null;
}

export async function createUser(input: NewProfile): Promise<User> {
  const [user] = await db
    .insert(users)
    .values({ ...input, createdAt: new Date() })
    .returning();
  return user;
}

export async function updateUser(id: number, input: NewProfile): Promise<User> {
  const [user] = await db.update(users).set(input).where(eq(users.id, id)).returning();
  return user;
}

// Single-field update for the workout-mode toggle (Profile > Training).
// Separate from updateUser, which takes a whole NewProfile from the edit
// form — the toggle saves on tap, with no form to validate, same shape as
// updateUserAvatar below.
export async function updateUserWorkoutMode(id: number, workoutMode: WorkoutMode): Promise<User> {
  const [user] = await db.update(users).set({ workoutMode }).where(eq(users.id, id)).returning();
  return user;
}

export async function updateUserAvatar(id: number, avatarPath: string | null): Promise<User> {
  const [user] = await db.update(users).set({ avatarPath }).where(eq(users.id, id)).returning();
  return user;
}

// Deletes the user and their direct exercise preferences only. Workout
// history (sessions/workoutExercises/sets/workoutSessionMuscleGroups) is
// intentionally left in place — this is a "reset my profile" action, not a
// full data wipe, so those rows survive with a userId that no longer
// resolves (by design, not an oversight).
export async function deleteUser(id: number): Promise<void> {
  // Synchronous callback: the expo-sqlite driver runs transactions
  // synchronously (see startWorkoutSession in features/workout/api.ts for
  // the same constraint), so .run() is used instead of await throughout.
  await db.transaction((tx) => {
    tx.delete(exercisePreferences).where(eq(exercisePreferences.userId, id)).run();
    tx.delete(userEquipment).where(eq(userEquipment.userId, id)).run();
    tx.delete(users).where(eq(users.id, id)).run();
  });
}

// Every equipment value present anywhere in the exercise pool — drives the
// equipment picker's checklist. Kept independent from workout/api.ts's own
// "no rows yet" fallback query (same shape, different feature) rather than a
// shared cross-feature import, per this repo's one-api.ts-per-feature rule.
export async function getAllEquipmentTypes(): Promise<string[]> {
  const rows = await db.selectDistinct({ equipment: exercises.equipment }).from(exercises);
  return rows.map((r) => r.equipment).filter((e): e is string => e !== null);
}

export async function getUserEquipment(userId: number): Promise<string[]> {
  const rows = await db
    .select({ equipment: userEquipment.equipment })
    .from(userEquipment)
    .where(eq(userEquipment.userId, userId));
  return rows.map((r) => r.equipment);
}

// Always replaces the full set (delete + insert) rather than diffing, so an
// empty `equipment` array unambiguously means "user explicitly has nothing
// checked" — distinct from "no rows because they never opened this screen,"
// which workout/api.ts's buildWorkoutContext treats as "everything
// available."
export async function setUserEquipment(userId: number, equipment: string[]): Promise<void> {
  await db.transaction((tx) => {
    tx.delete(userEquipment).where(eq(userEquipment.userId, userId)).run();
    if (equipment.length > 0) {
      tx.insert(userEquipment)
        .values(equipment.map((value) => ({ userId, equipment: value })))
        .run();
    }
  });
}
