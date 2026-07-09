import type { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';

import * as schema from './schema';
import { exerciseMusclesSeed, exercisesSeed, muscleGroupsSeed } from './seed/data.generated';
import { assertEnrichment, enrichAll, type RawExercise } from './seed/enrichment';

const INSERT_CHUNK_SIZE = 200;

function chunk<T>(rows: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < rows.length; i += size) chunks.push(rows.slice(i, i + size));
  return chunks;
}

// The generated seed normalizes muscles into exerciseMusclesSeed, but
// enrichment.ts (region/pattern classification) needs them inline per
// exercise, matching free-exercise-db's own shape. Reconstruct them here
// rather than duplicating that data in the generator output.
function buildRawExercises(): RawExercise[] {
  const muscleNameById = new Map(muscleGroupsSeed.map((m) => [m.id, m.name]));
  const primaryMuscles = new Map<string, string[]>();
  const secondaryMuscles = new Map<string, string[]>();
  for (const link of exerciseMusclesSeed) {
    const name = muscleNameById.get(link.muscleGroupId);
    if (!name) continue;
    const target = link.role === 'primary' ? primaryMuscles : secondaryMuscles;
    const list = target.get(link.exerciseId) ?? [];
    list.push(name);
    target.set(link.exerciseId, list);
  }

  return exercisesSeed.map((e) => ({
    id: e.id,
    name: e.name,
    force: e.force as RawExercise['force'],
    level: e.level as RawExercise['level'],
    mechanic: e.mechanic as RawExercise['mechanic'],
    equipment: e.equipment ?? null,
    category: e.category,
    primaryMuscles: primaryMuscles.get(e.id) ?? [],
    secondaryMuscles: secondaryMuscles.get(e.id) ?? [],
  }));
}

export async function seedDatabase(db: ExpoSQLiteDatabase<typeof schema>): Promise<void> {
  const existing = await db.select({ id: schema.exercises.id }).from(schema.exercises).limit(1);
  if (existing.length > 0) return;

  const enriched = enrichAll(buildRawExercises());
  assertEnrichment(enriched);
  const enrichmentById = new Map(
    enriched.map(({ id, priority, region, pattern, excludeFromPool, excludeReason }) => [
      id,
      { priority, region, pattern, excludeFromPool, excludeReason },
    ]),
  );
  const exercisesWithEnrichment = exercisesSeed.map((e) => ({
    ...e,
    ...enrichmentById.get(e.id)!,
  }));

  // SQLite caps the number of bound parameters per statement, so large seed
  // arrays (e.g. 873 exercises x 16 columns) are inserted in chunks rather
  // than a single statement.
  for (const rows of chunk(muscleGroupsSeed, INSERT_CHUNK_SIZE)) {
    await db.insert(schema.muscleGroups).values(rows);
  }
  for (const rows of chunk(exercisesWithEnrichment, INSERT_CHUNK_SIZE)) {
    await db.insert(schema.exercises).values(rows);
  }
  for (const rows of chunk(exerciseMusclesSeed, INSERT_CHUNK_SIZE)) {
    await db.insert(schema.exerciseMuscles).values(rows);
  }
}
