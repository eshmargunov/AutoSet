import { and, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { userFavorites } from '@/db/schema';

export async function getFavoriteExerciseIds(userId: number): Promise<Set<string>> {
  const rows = await db
    .select({ exerciseId: userFavorites.exerciseId })
    .from(userFavorites)
    .where(eq(userFavorites.userId, userId));
  return new Set(rows.map((r) => r.exerciseId));
}

export async function addFavorite(userId: number, exerciseId: string): Promise<void> {
  await db.insert(userFavorites).values({ userId, exerciseId, createdAt: new Date() }).onConflictDoNothing();
}

export async function removeFavorite(userId: number, exerciseId: string): Promise<void> {
  await db
    .delete(userFavorites)
    .where(and(eq(userFavorites.userId, userId), eq(userFavorites.exerciseId, exerciseId)));
}
