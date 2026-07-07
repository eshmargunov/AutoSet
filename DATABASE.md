# Database Schema (MVP)

Conceptual schema — not final SQL/Drizzle code, but the entity design that `src/db/schema.ts` should follow. See [PRODUCT.md](./PRODUCT.md) for the product context behind these decisions.

## Entities

### users
One row — MVP is single-user (local, offline-first, no auth/multi-account in scope).

| Field | Type | Notes |
|---|---|---|
| id | id | |
| first_name | string | |
| last_name | string | |
| height_cm | number | |
| weight_kg | number | |
| fitness_level | enum(beginner, intermediate, advanced) | informational only in MVP, not used by the selection algorithm |
| created_at | timestamp | |

### muscle_groups
Lookup table normalizing muscle names — used for the schedule, the selection algorithm, and exercise tagging. Avoids free-text typos and makes filtering/indexing straightforward. Seed values come from the distinct `primaryMuscles`/`secondaryMuscles` values in free-exercise-db — 17 values, confirmed against the actual dataset: abdominals, abductors, adductors, biceps, calves, chest, forearms, glutes, hamstrings, lats, lower back, middle back, neck, quadriceps, shoulders, traps, triceps. (Note: there is no generic "back" — the dataset splits it into `lats`/`middle back`/`lower back`.)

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

### exercise_muscles
Join table: which muscle groups an exercise trains, and whether primary or secondary (maps to the dataset's `primaryMuscles`/`secondaryMuscles` arrays).

| Field | Type | Notes |
|---|---|---|
| exercise_id | FK → exercises | |
| muscle_group_id | FK → muscle_groups | |
| role | enum(primary, secondary) | |

### schedule
The user's weekly split, set up during onboarding and editable from the Profile screen. One row per (day, muscle group) — a day can map to more than one group (e.g. Monday → chest AND triceps).

| Field | Type | Notes |
|---|---|---|
| id | id | |
| user_id | FK → users | |
| day_of_week | enum(mon..sun) | |
| muscle_group_id | FK → muscle_groups | |

### workout_sessions
One row per gym visit. This **is** the "workout history" — history is just a query over completed sessions, not a separate table.

| Field | Type | Notes |
|---|---|---|
| id | id | |
| user_id | FK → users | |
| started_at | timestamp | |
| ended_at | timestamp, nullable | null while the workout is in progress |
| status | enum(in_progress, completed) | needed to distinguish an unfinished session from history |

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

## Not covered here (out of MVP scope)

- Multi-user / auth (single local user only)
- Cloud sync (see PRODUCT.md backlog)
- Equipment-availability filtering in the algorithm
