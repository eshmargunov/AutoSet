import type { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';

import * as schema from './schema';
import { exerciseMusclesSeed, exercisesSeed, muscleGroupsSeed } from './seed/data.generated';

const INSERT_CHUNK_SIZE = 200;

function chunk<T>(rows: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < rows.length; i += size) chunks.push(rows.slice(i, i + size));
  return chunks;
}

export async function seedDatabase(db: ExpoSQLiteDatabase<typeof schema>): Promise<void> {
  const existing = await db.select({ id: schema.exercises.id }).from(schema.exercises).limit(1);
  if (existing.length > 0) return;

  // SQLite caps the number of bound parameters per statement, so large seed
  // arrays (e.g. 873 exercises x 11 columns) are inserted in chunks rather
  // than a single statement.
  for (const rows of chunk(muscleGroupsSeed, INSERT_CHUNK_SIZE)) {
    await db.insert(schema.muscleGroups).values(rows);
  }
  for (const rows of chunk(exercisesSeed, INSERT_CHUNK_SIZE)) {
    await db.insert(schema.exercises).values(rows);
  }
  for (const rows of chunk(exerciseMusclesSeed, INSERT_CHUNK_SIZE)) {
    await db.insert(schema.exerciseMuscles).values(rows);
  }
}
