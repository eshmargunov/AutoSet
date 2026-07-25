// Integration test for src/db/seed.ts's seedDatabase against a real in-memory
// DB (same pattern as workoutApi.test.ts) — confirms the database-removal
// policy (enrichment.ts's shouldRemoveFromDatabase, ALGORITHM.md §6 item 1)
// actually keeps strongman/olympic-weightlifting/technical_lift exercises out
// of the seeded `exercises` table, not just out of the auto-selection pool.
import { eq } from 'drizzle-orm';

import { exercises } from '@/db/schema';

import { seedDatabase } from '../src/db/seed';
import { db, resetDb } from './testUtils/dbClient';

describe('seedDatabase', () => {
  beforeEach(() => {
    resetDb();
  });

  test('never inserts strongman, olympic weightlifting, or technical_lift exercises', async () => {
    await seedDatabase(db as any);

    const total = await db.select().from(exercises);
    expect(total.length).toBe(750); // 873 - 123 removed

    for (const id of ['Farmers_Walk', 'Snatch', 'Clean_and_Jerk', 'Deadlift_with_Bands', 'Kettlebell_Windmill']) {
      const rows = await db.select().from(exercises).where(eq(exercises.id, id));
      expect(rows).toHaveLength(0);
    }
  });

  test('keeps stretching/cardio/plyometrics exercises (excluded from pool, not removed)', async () => {
    await seedDatabase(db as any);

    const rows = await db.select().from(exercises).where(eq(exercises.id, '90_90_Hamstring'));
    expect(rows).toHaveLength(1);
    expect(rows[0].excludeFromPool).toBe(true);
  });
});
