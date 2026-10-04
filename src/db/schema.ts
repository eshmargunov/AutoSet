import { relations } from 'drizzle-orm';
import { integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// One row — MVP is single-user (local, offline-first, no auth/multi-account).
export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  firstName: text('first_name').notNull(),
  // Local file:// URI under the app's document directory (see
  // src/features/profile/avatarStorage.ts) — never a remote URL. Profile
  // photos are user-chosen personal data, unlike the exercise-image R2
  // exception, so they stay fully on-device.
  avatarPath: text('avatar_path'),
  heightCm: real('height_cm').notNull(),
  weightKg: real('weight_kg').notNull(),
  gender: text('gender', { enum: ['male', 'female'] }).notNull(),
  // Stored as a date of birth rather than a static age so age can be derived
  // (see calculateAge in src/utils/date.ts) instead of going stale.
  birthDate: integer('birth_date', { mode: 'timestamp' }).notNull(),
  fitnessLevel: text('fitness_level', {
    enum: ['beginner', 'intermediate', 'advanced'],
  }).notNull(),
  // Feeds WorkoutContext.goal in scoring.ts (goalFit: strength favors
  // compounds, endurance favors isolation, hypertrophy is a light middle
  // ground) — see ALGORITHM.md. Matches scoring.ts's Goal type exactly, no
  // vocabulary translation needed (unlike fitnessLevel -> Level).
  goal: text('goal', { enum: ['strength', 'hypertrophy', 'endurance'] })
    .notNull()
    .default('hypertrophy'),
  // Which plan session generation follows (src/features/workout/rotation.ts):
  // 'rotation' cycles Push/Pull/Legs (the default — a muscle group gets
  // trained 2x/week at ~6 sessions/week, 1x/week at ~3), 'full_body' builds
  // every session from the same whole-body movement-pattern template
  // instead. The toggle exists because the rotation is derived from history
  // with no calendar state, so the app cannot tell a once-a-week lifter
  // (for whom PPL means each muscle group every 3 weeks) from a daily one —
  // see ALGORITHM.md 1i. A text enum rather than a boolean so a third plan
  // (e.g. upper/lower) needs no second migration.
  workoutMode: text('workout_mode', { enum: ['rotation', 'full_body'] })
    .notNull()
    .default('rotation'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
});

// Lookup table normalizing muscle names, seeded from free-exercise-db's
// distinct primaryMuscles/secondaryMuscles values.
export const muscleGroups = sqliteTable('muscle_groups', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
});

// Seeded from free-exercise-db at first launch / build time.
export const exercises = sqliteTable('exercises', {
  id: text('id').primaryKey(), // reuses the dataset's own exercise id
  name: text('name').notNull(),
  category: text('category').notNull(),
  equipment: text('equipment'),
  level: text('level', { enum: ['beginner', 'intermediate', 'expert'] }).notNull(),
  force: text('force', { enum: ['push', 'pull', 'static'] }),
  mechanic: text('mechanic', { enum: ['compound', 'isolation'] }),
  instructions: text('instructions', { mode: 'json' }).$type<string[]>().notNull(),
  previewImagePath: text('preview_image_path').notNull(),
  targetSetsDefault: integer('target_sets_default').notNull(),
  targetRepsDefault: integer('target_reps_default').notNull(),

  // Enrichment fields derived at seed time (src/db/seed/enrichment.ts) — see
  // ALGORITHM.md. Not shipped by free-exercise-db itself.
  priority: integer('priority').notNull().default(1).$type<1 | 2 | 3>(),
  region: text('region'),
  pattern: text('pattern'),
  excludeFromPool: integer('exclude_from_pool', { mode: 'boolean' }).notNull().default(false),
  excludeReason: text('exclude_reason', {
    enum: ['category', 'technical_lift', 'odd_object', 'partner_required', 'manual_review'],
  }),
});

// Which muscle groups an exercise trains (maps to the dataset's
// primaryMuscles/secondaryMuscles arrays).
export const exerciseMuscles = sqliteTable(
  'exercise_muscles',
  {
    exerciseId: text('exercise_id')
      .notNull()
      .references(() => exercises.id),
    muscleGroupId: integer('muscle_group_id')
      .notNull()
      .references(() => muscleGroups.id),
    role: text('role', { enum: ['primary', 'secondary'] }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.exerciseId, table.muscleGroupId] })],
);

// A user's explicit opinion on a specific exercise — feeds
// WorkoutContext.likes / .lessPreferred / .dislikes in scoring.ts: 'liked'
// ("Recommend More") gives a scoring bonus, 'less_preferred' ("Recommend
// Less") gives a soft scoring penalty but stays eligible for selection,
// 'disliked' ("Never Again") hard-excludes the exercise from selection
// (unless the muscle group's pool would otherwise fall short of its target
// count) and immediately swaps it out of the active session if it's part of
// one — see ALGORITHM.md §1c / §1f. One row per (user,
// exercise) — a preference is exactly one of the three, not a combination,
// so setting a new one overwrites the row rather than stacking.
export const exercisePreferences = sqliteTable(
  'exercise_preferences',
  {
    userId: integer('user_id')
      .notNull()
      .references(() => users.id),
    exerciseId: text('exercise_id')
      .notNull()
      .references(() => exercises.id),
    preference: text('preference', { enum: ['liked', 'less_preferred', 'disliked'] }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.exerciseId] })],
);

// Which equipment types the user has told the app they have access to — one
// row per (user, equipment), 'equipment' matching the free-text values
// exercises.equipment already uses (e.g. "barbell", "dumbbell"). Feeds
// WorkoutContext.availableEquipment in scoring.ts (see workout/api.ts's
// buildWorkoutContext): a user with zero rows here hasn't customized this
// yet, so buildWorkoutContext falls back to "every equipment type in the DB"
// rather than filtering everything out — see ALGORITHM.md §6 item 3.
export const userEquipment = sqliteTable(
  'user_equipment',
  {
    userId: integer('user_id')
      .notNull()
      .references(() => users.id),
    equipment: text('equipment').notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.equipment] })],
);

// Rule-based deload recommendation state — one row per user (like `users`
// itself; MVP is single-user, so no composite key needed). See
// ALGORITHM.md §1h: src/features/workout/deload.ts's
// detectDeloadNeed evaluates volume/feedback/1RM-regression rules and, when
// triggered, flips a 'none' row to 'recommended' — surfaced as a dismissible
// banner rather than applied silently, so this state has to persist across
// app opens/session-generation calls (unlike everything else in this file
// that's derived at read time, "did the user already act on this" is real
// user state, not something re-derivable from workout history alone).
export const userDeloadState = sqliteTable('user_deload_state', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id),
  status: text('status', { enum: ['none', 'recommended', 'active'] }).notNull().default('none'),
  recommendedAt: integer('recommended_at', { mode: 'timestamp' }),
  // Set when the user accepts the recommendation; deload multipliers
  // (DELOAD_SET_MULTIPLIER / DELOAD_WEIGHT_MULTIPLIER in weightEstimation.ts)
  // apply while status is 'active' and this is in the future. Once it
  // passes, the next read resets status back to 'none' — checked lazily,
  // same "no cron needed" pattern the rest of this app already uses.
  activeUntil: integer('active_until', { mode: 'timestamp' }),
  // Set when the user dismisses a 'recommended' row instead of accepting it,
  // so detection doesn't immediately re-flag the exact same still-true rule
  // on the very next check — a dismiss should mean "not now", not "ask me
  // again in five seconds".
  dismissedUntil: integer('dismissed_until', { mode: 'timestamp' }),
});

// One row per gym visit — this is "workout history"; history is just a query
// over completed sessions, not a separate table.
export const workoutSessions = sqliteTable('workout_sessions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id),
  startedAt: integer('started_at', { mode: 'timestamp' }).notNull(),
  endedAt: integer('ended_at', { mode: 'timestamp' }),
  status: text('status', { enum: ['in_progress', 'completed'] }).notNull(),
  // Self-reported effort/difficulty rating, captured on the Workout Complete
  // screen. Null until the user picks one — not asked while still in progress.
  feedback: text('feedback', { enum: ['poor', 'average', 'excellent'] }),
  // Which plan generated this session (users.workoutMode at creation time).
  // Persisted per session rather than read back off the user row because the
  // toggle only applies to new sessions: an old session has to stay labelled
  // and interpreted the way it was built. Two things need it specifically:
  // matchRotationKey cannot tell a full-body session apart by muscle groups
  // (it overlaps all three rotation entries equally, 4/4/4, and would label
  // every one of them "Push"), and determineNextRotationEntry has to skip
  // full-body sessions so toggling back to 'rotation' resumes the
  // Push/Pull/Legs cycle where it left off instead of always landing on Pull.
  mode: text('mode', { enum: ['rotation', 'full_body'] }).notNull().default('rotation'),
});

// Which muscle group(s) the user picked on screen 1 for this session (may
// differ from the exercises' own tags if the fallback logic kicks in).
export const workoutSessionMuscleGroups = sqliteTable(
  'workout_session_muscle_groups',
  {
    sessionId: integer('session_id')
      .notNull()
      .references(() => workoutSessions.id),
    muscleGroupId: integer('muscle_group_id')
      .notNull()
      .references(() => muscleGroups.id),
  },
  (table) => [primaryKey({ columns: [table.sessionId, table.muscleGroupId] })],
);

// The generated exercise list for a session (screen 3) — one row per
// exercise assigned to that workout.
export const workoutExercises = sqliteTable('workout_exercises', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  sessionId: integer('session_id')
    .notNull()
    .references(() => workoutSessions.id),
  exerciseId: text('exercise_id')
    .notNull()
    .references(() => exercises.id),
  // The exercise this slot was assigned when the row was first created,
  // untouched by later swaps (unlike exerciseId above). Lets swapWorkoutExercise
  // fall back to "show the exercise this slot started with" instead of an
  // error once a muscle group's tiny candidate pool is exhausted — see
  // ALGORITHM.md's swap section. Null on rows created before this column
  // existed; swapWorkoutExercise treats null the same as "no fallback available".
  originalExerciseId: text('original_exercise_id').references(() => exercises.id),
  position: integer('position').notNull(),
  targetSets: integer('target_sets').notNull(),
  targetReps: integer('target_reps').notNull(),
  completed: integer('completed', { mode: 'boolean' }).notNull().default(false),
});

// Actual logged performance — one row per set, since weight/reps vary
// set-to-set.
export const sets = sqliteTable('sets', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  workoutExerciseId: integer('workout_exercise_id')
    .notNull()
    .references(() => workoutExercises.id),
  setNumber: integer('set_number').notNull(),
  weight: real('weight').notNull(),
  reps: integer('reps').notNull(),
  completedAt: integer('completed_at', { mode: 'timestamp' }),
});

export const usersRelations = relations(users, ({ many, one }) => ({
  workoutSessions: many(workoutSessions),
  exercisePreferences: many(exercisePreferences),
  equipment: many(userEquipment),
  deloadState: one(userDeloadState, { fields: [users.id], references: [userDeloadState.userId] }),
}));

export const userEquipmentRelations = relations(userEquipment, ({ one }) => ({
  user: one(users, { fields: [userEquipment.userId], references: [users.id] }),
}));

export const userDeloadStateRelations = relations(userDeloadState, ({ one }) => ({
  user: one(users, { fields: [userDeloadState.userId], references: [users.id] }),
}));

export const exercisePreferencesRelations = relations(exercisePreferences, ({ one }) => ({
  user: one(users, { fields: [exercisePreferences.userId], references: [users.id] }),
  exercise: one(exercises, { fields: [exercisePreferences.exerciseId], references: [exercises.id] }),
}));

export const muscleGroupsRelations = relations(muscleGroups, ({ many }) => ({
  exerciseMuscles: many(exerciseMuscles),
  workoutSessionMuscleGroups: many(workoutSessionMuscleGroups),
}));

export const exercisesRelations = relations(exercises, ({ many }) => ({
  exerciseMuscles: many(exerciseMuscles),
  workoutExercises: many(workoutExercises),
}));

export const exerciseMusclesRelations = relations(exerciseMuscles, ({ one }) => ({
  exercise: one(exercises, {
    fields: [exerciseMuscles.exerciseId],
    references: [exercises.id],
  }),
  muscleGroup: one(muscleGroups, {
    fields: [exerciseMuscles.muscleGroupId],
    references: [muscleGroups.id],
  }),
}));

// "Exercises used in the last N sessions for muscle group X" (PRODUCT.md
// selection algorithm) is answered by walking this chain:
// sets -> workoutExercises -> workoutSessions (ordered by startedAt desc,
// status = 'completed', limit N) -> exercises -> exerciseMuscles (filtered
// by muscleGroupId).
export const workoutSessionsRelations = relations(workoutSessions, ({ one, many }) => ({
  user: one(users, { fields: [workoutSessions.userId], references: [users.id] }),
  muscleGroups: many(workoutSessionMuscleGroups),
  exercises: many(workoutExercises),
}));

export const workoutSessionMuscleGroupsRelations = relations(
  workoutSessionMuscleGroups,
  ({ one }) => ({
    session: one(workoutSessions, {
      fields: [workoutSessionMuscleGroups.sessionId],
      references: [workoutSessions.id],
    }),
    muscleGroup: one(muscleGroups, {
      fields: [workoutSessionMuscleGroups.muscleGroupId],
      references: [muscleGroups.id],
    }),
  }),
);

export const workoutExercisesRelations = relations(workoutExercises, ({ one, many }) => ({
  session: one(workoutSessions, {
    fields: [workoutExercises.sessionId],
    references: [workoutSessions.id],
  }),
  exercise: one(exercises, {
    fields: [workoutExercises.exerciseId],
    references: [exercises.id],
  }),
  sets: many(sets),
}));

export const setsRelations = relations(sets, ({ one }) => ({
  workoutExercise: one(workoutExercises, {
    fields: [sets.workoutExerciseId],
    references: [workoutExercises.id],
  }),
}));
