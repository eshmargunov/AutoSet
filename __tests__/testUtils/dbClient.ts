// Test-only stand-in for src/db/client.ts. jest.config.js's moduleNameMapper
// redirects every '@/db/client' import to this file, so workout/api.ts (and
// anything else that imports the real client) gets a real SQLite engine
// (better-sqlite3, in-memory) instead of expo-sqlite, which needs a native
// module Jest can't load under Node. drizzle-orm/sqlite-core's query builder
// is driver-agnostic, so schema.ts and api.ts need no test-specific changes.
import path from 'path';

import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';

import * as schema from '@/db/schema';

const sqlite = new Database(':memory:');
sqlite.pragma('foreign_keys = ON');

export const db = drizzle(sqlite, { schema });

migrate(db, { migrationsFolder: path.join(__dirname, '..', '..', 'drizzle') });

// Tables in child-to-parent order so deleting respects FK constraints.
// Called from beforeEach in test files to give each test a clean, isolated
// database without re-running migrations (module state is cached across
// tests within the same file, only reset across files by Jest itself).
export function resetDb(): void {
  sqlite.exec(`
    DELETE FROM sets;
    DELETE FROM workout_exercises;
    DELETE FROM workout_session_muscle_groups;
    DELETE FROM workout_sessions;
    DELETE FROM exercise_preferences;
    DELETE FROM user_equipment;
    DELETE FROM user_deload_state;
    DELETE FROM user_favorites;
    DELETE FROM exercise_muscles;
    DELETE FROM exercises;
    DELETE FROM muscle_groups;
    DELETE FROM users;
  `);
}
