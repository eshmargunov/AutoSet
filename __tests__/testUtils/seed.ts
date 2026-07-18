// Fixture builders for workoutApi.test.ts — inserts just enough rows (via the
// same in-memory db as dbClient.ts) to exercise startWorkoutSession/
// swapWorkoutExercise/logSet against real SQL, without pulling in the full
// free-exercise-db seed data.
import { exerciseMuscles, exercises, muscleGroups, users } from '@/db/schema';

import { db } from './dbClient';

export async function insertUser(
  overrides: Partial<typeof users.$inferInsert> = {},
): Promise<number> {
  const [row] = await db
    .insert(users)
    .values({
      firstName: 'Test',
      lastName: 'User',
      heightCm: 180,
      weightKg: 80,
      gender: 'male',
      birthDate: new Date('1995-01-01'),
      fitnessLevel: 'intermediate',
      goal: 'hypertrophy',
      createdAt: new Date(),
      ...overrides,
    })
    .returning({ id: users.id });
  return row.id;
}

export async function insertMuscleGroups(names: readonly string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  for (const name of names) {
    const [row] = await db.insert(muscleGroups).values({ name }).returning({ id: muscleGroups.id });
    map.set(name, row.id);
  }
  return map;
}

let exerciseCounter = 0;

// Inserts `count` distinct exercises that all train `muscleGroupId` as their
// primary muscle, so a muscle group's scoring pool has enough candidates for
// distributeExerciseCounts' per-group target (see scoring.ts).
export async function insertExercisesForMuscleGroup(
  muscleGroupId: number,
  muscleLabel: string,
  count: number,
  overrides: Partial<typeof exercises.$inferInsert> = {},
): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const id = `${muscleLabel}-ex-${exerciseCounter++}`;
    await db.insert(exercises).values({
      id,
      name: `${muscleLabel} exercise ${i}`,
      category: 'strength',
      equipment: 'barbell',
      level: 'beginner',
      force: null,
      mechanic: i === 0 ? 'compound' : 'isolation',
      instructions: ['Step 1'],
      previewImagePath: `${id}.jpg`,
      targetSetsDefault: 3,
      targetRepsDefault: 10,
      priority: 1,
      excludeFromPool: false,
      ...overrides,
    });
    await db.insert(exerciseMuscles).values({ exerciseId: id, muscleGroupId, role: 'primary' });
    ids.push(id);
  }
  return ids;
}
