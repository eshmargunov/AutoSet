# Database Schema (MVP)

Conceptual schema — not final SQL/Drizzle code, but the entity design that `src/db/schema.ts` should follow. See [PRODUCT.md](./PRODUCT.md) for the product context behind these decisions.

## Entities

### users
One row — MVP is single-user (local, offline-first, no auth/multi-account in scope).

| Field | Type | Notes |
|---|---|---|
| id | id | |
| first_name | string | `last_name` was collected in an earlier draft and dropped (migration `0009_romantic_turbo.sql`) — the app only ever asked for/displayed a first name |
| avatar_path | string, nullable | local `file://` URI under the app's document directory (`src/features/profile/avatarStorage.ts`), migration `0010_same_shen.sql`. Deliberately **not** an R2/remote URL like exercise photos — profile photos are user-chosen personal data, so they stay fully on-device, consistent with the offline-first rule |
| height_cm | number | |
| weight_kg | number | |
| gender | enum(male, female) | collected at onboarding, shown on the profile screen; feeds `weightEstimation.ts`'s starting-weight estimate (absolute-strength difference by sex) — see ALGORITHM.md §1d. Deliberately **not** read by the exercise-selection algorithm itself (no evidence-based reason to bias which exercises get picked by sex) |
| birth_date | timestamp | age is derived from this at read time (`calculateAge` in `src/utils/date.ts`) — there is no stored `age` column, to avoid it going stale. Age feeds both the selection algorithm's `ageFit` term and `weightEstimation.ts`'s starting-weight/target-set estimates — see ALGORITHM.md §1d |
| fitness_level | enum(beginner, intermediate, advanced) | feeds the selection algorithm's `levelFit` term (penalizes exercises above the user's level) — see ALGORITHM.md §1/§6. Not "informational only" despite an earlier draft of this doc saying so |
| goal | enum(strength, hypertrophy, endurance) | feeds the selection algorithm's `goalFit` term (strength favors compounds, endurance favors isolation) — see ALGORITHM.md §1/§6 |
| workout_mode | enum(rotation, full_body) | which plan generates sessions: `rotation` (default) cycles Push/Pull/Legs, `full_body` builds every session from one whole-body movement-pattern template — see ALGORITHM.md §1i. Added in migration `0015_zippy_absorbing_man.sql`. Exists because the rotation is derived from history with no calendar state, so nothing in the data distinguishes a once-a-week lifter (for whom PPL means each muscle group every 3 weeks) from a daily one. A text enum rather than a boolean so a third plan needs no second migration |
| created_at | timestamp | |

### muscle_groups
Lookup table normalizing muscle names — used for the selection algorithm and exercise tagging. Avoids free-text typos and makes filtering/indexing straightforward. Seed values come from the distinct `primaryMuscles`/`secondaryMuscles` values in free-exercise-db — 17 values, confirmed against the actual dataset: abdominals, abductors, adductors, biceps, calves, chest, forearms, glutes, hamstrings, lats, lower back, middle back, neck, quadriceps, shoulders, traps, triceps. (Note: there is no generic "back" — the dataset splits it into `lats`/`middle back`/`lower back`.)

| Field | Type | Notes |
|---|---|---|
| id | id | |
| name | string | e.g. "chest", "biceps" |

### exercises
Seeded from free-exercise-db at first launch / build time. Field names below map to the dataset's actual schema (not the `body_part`/`target`/`gif_url` names originally assumed — the real dataset uses different fields, noted here so the seed script matches reality).

| Field | Type | Notes |
|---|---|---|
| id | string | reuse the dataset's own exercise id |
| name | string | |
| category | string | e.g. "strength", "stretching", "cardio" (from dataset) |
| equipment | string, nullable | from dataset |
| level | enum(beginner, intermediate, expert) | exercise difficulty — distinct from the user's own `fitness_level` |
| force | string, nullable | push / pull / static (from dataset) |
| mechanic | string, nullable | compound / isolation (from dataset) |
| instructions | JSON (string[]) | ordered step-by-step instructions |
| preview_image_path | string | first frame from the dataset's image sequence — used as static preview (MVP decision: no animation) |
| target_sets_default | number | not provided by the dataset; MVP hardcodes a sane default (e.g. 3) |
| target_reps_default | number | same as above (e.g. 10) |

This table also carries later, algorithm-support columns (`priority`, `region`,
`pattern`, `exclude_from_pool`, `exclude_reason`) added on top of the dataset's
own fields once the selection algorithm needed them — not duplicated here,
see [ALGORITHM.md](./ALGORITHM.md) §4 for their definitions and the migration
that added them.

### exercise_muscles
Join table: which muscle groups an exercise trains, and whether primary or secondary (maps to the dataset's `primaryMuscles`/`secondaryMuscles` arrays).

| Field | Type | Notes |
|---|---|---|
| exercise_id | FK → exercises | |
| muscle_group_id | FK → muscle_groups | |
| role | enum(primary, secondary) | |

### exercise_preferences
Per-user like/dislike signal on a specific exercise — see PRODUCT.md "Exercise
likes/dislikes". One row per (user, exercise); a preference is one or the
other, not both — liking something previously disliked overwrites the row.
Added after the initial schema draft (migration `0003_boring_lifeguard.sql`)
once the selection algorithm needed somewhere to read `likes`/`dislikes` from.
Also backs the Exercises tab catalog's favorite heart (`preference = 'liked'`,
see `getLikedExerciseIds` in `workout/api.ts`) — a short-lived separate
`user_favorites` table was tried first (migration `0012_bitter_gressill.sql`,
2026-07-25) and dropped again the same day (migration
`0013_natural_blue_marvel.sql`) once the product decision landed that
favoriting from the catalog and liking from the exercise detail screen should
be **the same signal**, not two parallel ones.

| Field | Type | Notes |
|---|---|---|
| user_id | FK → users | part of the composite PK (user_id, exercise_id) |
| exercise_id | FK → exercises | |
| preference | enum(liked, less_preferred, disliked) | disliking an exercise that's part of the *active* session also triggers an immediate swap to a replacement — see ALGORITHM.md §1c |
| created_at | timestamp | |

### user_equipment
Which equipment the user has told the app they have access to — see
ALGORITHM.md §6 item 3. One row per (user, equipment), `equipment` matching
the same free-text values as `exercises.equipment`. Added in migration
`0008_regular_joseph.sql`. Zero rows for a user means "never customized this,"
which the selection algorithm treats as "every equipment type available"
rather than filtering everything out — not "user has no equipment."

| Field | Type | Notes |
|---|---|---|
| user_id | FK → users | part of the composite PK (user_id, equipment) |
| equipment | string | matches `exercises.equipment`'s values, e.g. "barbell" |

### user_deload_state
Rule-based deload recommendation state — one row per user (like `users`
itself; MVP is single-user, so no composite key needed). See ALGORITHM.md
§1h: `detectDeloadNeed` evaluates volume/feedback/1RM-regression rules and,
when triggered, flips a `'none'` row to `'recommended'` — surfaced as a
dismissible banner rather than applied silently, so this state has to
persist across app opens/session-generation calls (unlike everything else in
this file that's derived at read time). Added in migration
`0011_ambitious_wrecker.sql`.

| Field | Type | Notes |
|---|---|---|
| user_id | FK → users, PK | |
| status | enum(none, recommended, active) | |
| recommended_at | timestamp, nullable | set when detection flips to `recommended` |
| active_until | timestamp, nullable | while `active` and in the future, deload multipliers apply (`DELOAD_SET_MULTIPLIER`/`DELOAD_WEIGHT_MULTIPLIER`); once it passes, the next read lazily resets status to `none` — no cron |
| dismissed_until | timestamp, nullable | set when the user dismisses a `recommended` row, so detection doesn't immediately re-flag the same still-true rule |

### workout_sessions
One row per gym visit. This **is** the "workout history" — history is just a query over completed sessions, not a separate table.

| Field | Type | Notes |
|---|---|---|
| id | id | |
| user_id | FK → users | |
| started_at | timestamp | |
| ended_at | timestamp, nullable | null while the workout is in progress |
| status | enum(in_progress, completed) | needed to distinguish an unfinished session from history |
| feedback | enum(poor, average, excellent), nullable | self-reported rating captured on the summary screen after finishing; null until set. Feeds autoregulation of the *next* session's exercise selection, target sets, and starting-weight estimate — see ALGORITHM.md §1b. Added in migration `0005_loose_blink.sql`, after the initial schema draft |
| mode | enum(rotation, full_body) | the plan this session was built with (`users.workout_mode` at creation time), migration `0015_zippy_absorbing_man.sql`. Stored per session, not read back off the user row, because the toggle only applies to new sessions. Two things need it: `matchRotationKey` can't recognize a full-body session from its muscle groups (they overlap all three rotation entries by exactly 4, so every one would be labelled "Push"), and `determineNextRotationEntry` has to skip full-body sessions so switching back to `rotation` resumes the cycle where it left off — see ALGORITHM.md §1i |

### workout_session_muscle_groups
Join table: which muscle group(s) the user picked on screen 1 for this session (may differ from the exercises' own tags if the fallback logic kicks in).

| Field | Type | Notes |
|---|---|---|
| session_id | FK → workout_sessions | |
| muscle_group_id | FK → muscle_groups | |

### workout_exercises
The generated exercise list for a session (screen 3) — one row per exercise assigned to that workout.

| Field | Type | Notes |
|---|---|---|
| id | id | |
| session_id | FK → workout_sessions | |
| exercise_id | FK → exercises | |
| position | number | display order in the list |
| target_sets | number | copied from `exercises.target_sets_default` at generation time, editable per session |
| target_reps | number | same, editable per session |
| completed | boolean | marked done on screen 3 |

### sets
Actual logged performance — one row per set, since weight/reps vary set-to-set (this replaces the single "count + weight" field originally proposed).

| Field | Type | Notes |
|---|---|---|
| id | id | |
| workout_exercise_id | FK → workout_exercises | |
| set_number | number | 1, 2, 3... |
| weight | number | |
| reps | number | |
| completed_at | timestamp, nullable | |

## How this supports the selection algorithm

"Exercises used in the last N sessions for muscle group X" (see PRODUCT.md) is answered by joining:
`sets` → `workout_exercises` → `workout_sessions` (ordered by `started_at desc`, `status = completed`, limit N) → `exercises` → `exercise_muscles` (filtered by `muscle_group_id = X`).

## Migrations

Actual SQL migrations + snapshots live in `drizzle/` at the repo root
(drizzle-kit generated, run via `npm run db:generate`), numbered sequentially
(`0000`…). Every schema change in `src/db/schema.ts` must ship with one — see
CLAUDE.md rule 5. This document is the conceptual/entity view, not a mirror of
the migration history; when the two disagree, `schema.ts` + `drizzle/` are the
source of truth.

## Not covered here (out of MVP scope)

- Multi-user / auth (single local user only)
- Cloud sync (see PRODUCT.md backlog)
