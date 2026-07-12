import { eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { exercisePreferences, users } from '@/db/schema';

import type { NewProfile, User } from './types';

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
    tx.delete(users).where(eq(users.id, id)).run();
  });
}
