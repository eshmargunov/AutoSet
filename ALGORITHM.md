# FitAI — Workout Generation Algorithm (Design Note)

> Handoff / decision log so the design isn't lost. Written in English to match
> the project's agent-first documentation convention (`CLAUDE.md`, `PRODUCT.md`,
> `DATABASE.md`, `ROADMAP.md`). Captures the exercise-selection algorithm, its
> rationale, current status, and the concrete artifacts to reference.

---

## 1. The algorithm

### Core reframing

The original idea was "pick each exercise **either** randomly **or** by best
training effect." That's a false dichotomy. Both live on one continuum, so the
design collapses them into a single mechanism:

> **Score every candidate → sample proportional to `exp(score / T)`.**

Temperature `T` is the dial: large `T` ≈ uniform random, `T → 0` ≈ greedy
best-pick. Good exercises come up more often but not always, so variety survives
without being forced.

### The caveat that shapes everything

**Progressive overload is the primary driver of results — more than exercise
choice.** Aggressive rotation fights it: if every session swaps the movement,
the user can never add weight/reps on the same lift. So variety is dosed only
enough to (a) cover all sub-regions of a muscle and (b) avoid boredom — no more.
The old "exclude the last 3 sessions" hard rule is replaced by a **soft recency
penalty** that decays over the last few sessions and doesn't break on small pools.

### Scoring inputs

Relevance score per exercise combines:

- `priority` (1–3) — curated "how staple is this movement" (from enrichment).
- `mechanic` — compounds get a bonus and are ordered first in the session.
- recency — soft penalty if used in the last ~3 sessions (decaying).
- user signal — `+` for liked, exclusion for disliked/swapped-away.
- `goalFit` — strength favors compounds, endurance favors isolation, etc.
- `levelFit` — penalize exercises above the user's level.
- `recentFeedback` — last completed session's poor/average/excellent rating
  nudges the compound-exercise bonus up or down (see §1b).
- `ageFit` — extra caution against `expert`-level (highest skill-demand)
  exercises once the user is past a caution-age threshold (see §1d).
- equipment — **hard filter** (`-Infinity`) when the equipment isn't available.

### Complementary second pick (MMR)

When picking 2 exercises per group, the second shouldn't duplicate the first.
Each pick maximizes **Maximal Marginal Relevance**:

```
mmr = λ · normalizedRelevance − (1 − λ) · maxSimilarityToAlreadyPicked
```

`similarity()` penalizes same `pattern` / `region` / `force` / shared muscles.
This is where "internet best-practice" coverage rules live implicitly — e.g.
back = one vertical pull + one horizontal pull; shoulders = press + side raise +
rear delt (deliberately kept as a staple because it's chronically under-trained);
hamstrings = one hip-hinge + one knee-flexion; calves = standing + seated.

### Session ordering

Compounds first, isolation after — standard and cheap.

### The three knobs

| Knob | Meaning | Default |
|------|---------|---------|
| `temperature` | randomness ↔ optimality | `0.2` |
| `lambda` | relevance ↔ within-group diversity | `0.7` |
| `priority` / `region` / `pattern` (data) | the "effectiveness" signal MMR & scoring read | from enrichment |

`temperature` is **scale-sensitive**: relevance is min-max normalized to `[0,1]`
inside MMR, so useful temperatures are small (~0.15–0.3). Change the
normalization → re-tune `temperature`.

---

## 1a. Muscle-group rotation & session volume

### Rotation: Push / Pull / Legs

`src/features/workout/rotation.ts` defines `MUSCLE_GROUP_ROTATION`, grouped by
**movement pattern**, not raw body part:

| Day | DB muscle-group tags | Tag count |
|---|---|---|
| Push | chest, shoulders, triceps | 3 |
| Pull | lats, middle back, lower back, biceps | 4 |
| Legs | quadriceps, hamstrings, glutes, calves, adductors, abductors | 6 |

Shoulders sit on **Push**, not Legs — they're heavily recruited as synergists
in bench/overhead press, not in squats or hinges, so grouping by "what moves
together" beats grouping by an earlier, more arbitrary 3-way split (the
original "Back + Biceps / Chest + Triceps / Legs + Shoulders" MVP draft,
which bolted shoulders onto leg day purely to balance tag counts — see
PRODUCT.md's git history for that version).

**Why PPL specifically:** the frequency literature of the last ~20 years
(Schoenfeld et al.'s 2016 meta-analysis and follow-up work) consistently
shows training a muscle **2×/week beats 1×/week at equal weekly volume** for
hypertrophy — it beats the classic 5-day "bro split" (one body part per day,
each hit once a week). A 3-entry rotation naturally delivers this: used
~6×/week it cycles Push→Pull→Legs→Push→Pull→Legs (2×/week per muscle); used
~3×/week it still gives a clean 1×/week full-body rotation, which is still a
reasonable floor.

`api.ts`'s `determineNextRotationEntry` finds which rotation entry the most
recent **completed** session best overlaps with muscle-group-wise, then
advances to the next entry (wrapping around). No completed session yet (first
-ever workout) → defaults to entry 0 (**Push**). A skipped or reordered
session just shifts the rotation rather than breaking it — no calendar/
schedule state to get out of sync.

### Session volume: always 5–7 exercises total

A session is **5 to 7 exercises total, never fewer, never more** — regardless
of how many DB muscle-group tags the active rotation entry touches. This
replaced an earlier version that picked a fixed 2 exercises per muscle-group
tag, which produced wildly inconsistent session lengths purely as a side
effect of how many tags free-exercise-db happens to use for a given body
region (Push's 3 tags → 4 exercises, Legs' 6-7 tags → 12-14) — not a real
training-volume decision.

`distributeExerciseCounts(groupCount)` in `scoring.ts` implements this:

```
total = clamp(groupCount, MIN=5, MAX=7)
base  = floor(total / groupCount)
remainder = total - base * groupCount   // first `remainder` groups get +1
```

This guarantees every muscle-group tag in the session gets **at least one**
exercise (holds as long as `groupCount <= MAX_SESSION_EXERCISES`, true for
all three rotation entries today — Push→5, Pull→5, Legs→6) while the total
stays in `[5, 7]`. `startWorkoutSession` computes this once per session and
passes each group's count into `selectExercisesForMuscleGroup`, which forwards
it to `pickForGroup` as `count`.

5–7 lines up with typical evidence-based hypertrophy volume landmarks for a
single session touching 2–3 muscle groups (roughly 10–20 weekly sets per
muscle spread over ~2 sessions/week implies a handful of exercises per
session, not a dozen) — it's a reasonable session length for a solo gym-goer
without turning into a multi-hour bro-split day.

---

## 1b. Session feedback autoregulation

After finishing a workout (`app/workout/[id]/summary.tsx`) the user picks one
of three ratings — 🙁 poor / 😐 average / 🙂 excellent — persisted as
`workout_sessions.feedback` (migration `0005_loose_blink.sql`). The rating on
the most recently **completed** session feeds back into the *next* session as
an autoregulation signal, on the same three axes the rest of this document
already covers:

| Signal | Where | Effect |
|---|---|---|
| Exercise selection | `scoring.ts`'s `scoreExercise`, via `WorkoutContext.recentFeedback` | `FEEDBACK_COMPOUND_BIAS` nudges the compound-exercise bonus: `poor` (−0.3) leans toward lower-fatigue isolation work, `excellent` (+0.3) leans further into compounds, `average`/no rating yet is a no-op. |
| Target sets | `weightEstimation.ts`'s `estimateTargetSetsReps` | `FEEDBACK_SET_ADJUSTMENT` shifts the base set count by −1 / 0 / +1, floored at 1 set. |
| Starting weight | `weightEstimation.ts`'s `estimateStartingWeightKg` | `FEEDBACK_WEIGHT_MULTIPLIER` scales the estimate by 0.9× / 1× / 1.05×. |

`api.ts`'s `buildWorkoutContext` reads the last completed session's feedback
once and threads it through `ctx.recentFeedback` for both selection
(`pickForGroup`) and target calculation (`targetsFor`), so `startWorkoutSession`
and `swapWorkoutExercise` apply the same rating consistently. The weight/target
estimators are pure functions evaluated client-side rather than persisted
outright (only `workoutExercises.targetSets`/`targetReps` are stored), so the
active workout screen (`app/workout/[id]/index.tsx`) and exercise detail
screen (`app/workout/[id]/exercise/[exerciseId].tsx`) independently fetch the
same signal via `getLastWorkoutFeedback` / `useLastWorkoutFeedback` — this
keeps the starting-weight prefill and the displayed target in sync with what
`startWorkoutSession` actually wrote for that session.

Deliberately a **light nudge, not a hard rule** — same philosophy as the
temperature/softmax mechanism in §1: a single `poor` rating shouldn't swing
the next session wildly, since one bad day (sleep, stress, an off lift) is
noisy signal on its own. The thresholds (±0.3 score bias, ±1 set, ±5–10%
weight) are initial estimates, not calibrated against outcome data — same
caveat as `goalFit`/`levelFit` in §6.

---

## 1c. Exercise substitution (swap)

`swapWorkoutExercise` (`workout/api.ts`) replaces one exercise in an
**in-progress** session without losing the intended training stimulus: it
targets the same muscle group (preferring whichever of the exercise's primary
muscles the session was actually built around), excludes every exercise
already in the session, and picks an "equal cost" candidate — same
`priority` tier as the exercise being replaced — via `pickForGroup`, falling
back to the full group pool if no same-tier candidate survives the hard
filters (equipment, dislikes). Already-logged sets on the replaced
`workout_exercises` row are discarded — they belong to a movement the row no
longer represents. `NoReplacementAvailableError` surfaces when the pool is
exhausted (e.g. every candidate for that muscle group is disliked or
equipment-filtered).

The only entry point today is the exercise detail screen's dislike button:
disliking an exercise that's part of the *active* session both records the
dislike (hard-excludes it from future selection, per §1) and immediately
calls `swapWorkoutExercise` to replace it in the current session, so the user
never has to finish a set on an exercise they just said "don't suggest
again" to. There is no standalone "swap" button independent of disliking.
This means exercise substitution is **not** fully out of MVP scope, contrary
to an earlier draft of PRODUCT.md — only a *dedicated* swap UI (swap without
also disliking) remains deferred.

---

## 1d. Gender & age

`users.gender` and `users.birthDate` (age derived via `calculateAge`, see
DATABASE.md) were collected at onboarding from the start but, until now,
were purely informational — nothing downstream read them. Both now feed the
algorithm, asymmetrically by design:

| Signal | Where | Effect |
|---|---|---|
| Age | `scoring.ts`'s `scoreExercise`, via `WorkoutContext.age` | `ageFit`: once the user is past `AGE_CAUTION_THRESHOLD` (55), `expert`-level exercises get an extra `-0.4` penalty on top of the existing `levelFit` gap penalty — technique breakdown under fatigue on a max-skill-demand lift carries more injury risk for an older lifter. Beginner/intermediate exercises are unaffected at any age. |
| Age | `weightEstimation.ts`'s `estimateStartingWeightKg` | `ageMultiplier`: a coarse stepped curve (`<18`: 0.75×, `18-39`: 1×, `40-54`: 0.9×, `55-69`: 0.8×, `70+`: 0.65×) modeling the rise-plateau-decline shape of age-related strength capacity. |
| Age | `weightEstimation.ts`'s `estimateTargetSetsReps` | `ageSetAdjustment`: `-1` set once the user is 55+, reflecting reduced inter-set/inter-session recovery capacity — same "light nudge," never below the existing floor of 1 set. |
| Gender | `weightEstimation.ts`'s `estimateStartingWeightKg` | `GENDER_MULTIPLIER`: `female: 0.7×` vs `male: 1×`, a single coarse midpoint for the well-documented average absolute-strength gap between sexes (commonly cited ~60-70% upper body, ~75-80% lower body — the estimator doesn't split by body region, hence one blended figure). |

**Deliberately excluded:**

- **Gender does not feed exercise selection** (`scoring.ts`) — there's no
  evidence-based reason to bias *which* exercises get picked by sex (unlike
  *how much load* they can move, which is a real, measurable difference).
  Encoding sex-stereotyped exercise choice (e.g. "more isolation for women")
  would be baseless and is explicitly avoided.
- **Gender does not feed target sets** (`estimateTargetSetsReps`) — set-count
  volume tolerance isn't clearly differentiated by sex in the training
  literature, unlike absolute load capacity. Only age adjusts sets.

Same caveat as `goalFit`/`levelFit`/the feedback thresholds (see §6 item 2 /
item 8): directionally reasonable, initial estimates, not calibrated against
outcome data.

---

## 2. Data source

- **free-exercise-db** (`yuhonas/free-exercise-db`, `dist/exercises.json`),
  ~**873 exercises**, public domain — cleared for the paid app.
- Ships: `name, force, level, mechanic, equipment, primaryMuscles,
  secondaryMuscles, category, instructions, images, id`.
- **Does NOT ship** `priority` / `region` / `pattern` → derived at seed time.
- Vocabulary gotchas confirmed against the real dataset:
  - `level` is `beginner | intermediate | **expert**` (NOT `advanced`).
  - `equipment` includes `null` and `"other"`.
  - `category` includes `strength, powerlifting, stretching, plyometrics,
    strongman, olympic weightlifting, cardio`.

---

## 2a. Pool exclusion (`excludeFromPool`)

The selection pool targets a general gym-goer training **solo**. Exercises stay
in the DB (detail pages / search still work) but are flagged out of automatic
selection via `excludeFromPool` + `excludeReason`. Rules (`classifyExclusion`):

- **Non-strength category** → out: `stretching, cardio, plyometrics, strongman,
  olympic weightlifting`. (Removes Atlas Stones, all olympic clean/snatch/jerk,
  and the partner medicine-ball throws in one stroke.)
- **Technical lifts by name** (even if tagged `strength`): `clean, snatch, jerk,
  muscle up, turkish, get-up`. Catches ~28 kettlebell cleans, `Dumbbell_Clean`,
  `Power_Clean`, `Muscle_Up`, etc.
- **Non-gym implements** among `strength`: `sled`, `rope climb` (+ belt-and-
  suspenders odd-object keywords).
- **Partner-required**: `Prone_Manual_Hamstring`, `Standing_Towel_Triceps_Extension`,
  and any name containing `manual`. Optional-spotter lifts (bench, military press)
  are deliberately **kept** — a spotter is safety, not a requirement.

Validated on the full dataset: **584/873 remain in pool**, 289 excluded
(254 category, 28 technical, 5 odd-object, 2 partner). All 45 staples survive.
Use `poolExercises(enriched)` to get the selectable set.

---

## 2b. Bugs found & fixed

- **`Level` type** — was `advanced`; free-exercise-db uses `expert`. Fixed in
  `scoring.ts`.
- **Substring keyword collision (important)** — pattern rules matched bare
  substrings, so `"machine"` contains `"chin"` → every *Machine* / *Smith
  Machine* press was mislabeled `vertical_pull`; `"flat"` contains `"lat"` → same.
  This corrupts `region`/`pattern` and therefore MMR similarity. Fixed with a
  word-boundary matcher (`has()` using `\b`) and by dropping the redundant `lat `
  keyword. 27 patterns corrected (e.g. `Smith_Machine_Close-Grip_Bench_Press`:
  `vertical_pull` → `close_grip_press`).
- **Untagged-pattern guard** — now scoped to pooled exercises in *patterned*
  muscle groups, so excluded oddballs and abs/forearms/neck don't inflate it.

---

## 3. What's done

- **Algorithm designed & implemented** — `scoring.ts`: weighted `scoreExercise`,
  `softmaxSample` (numerically stable), `pickForGroup` (MMR), `buildWorkout`.
  Type-checks under `--strict`.
- **Enrichment layer built & validated** — `enrichment.ts`: closed taxonomies
  (`REGIONS`, `PATTERNS`, `EXCLUDE_REASONS`), a curated `STAPLES` set (45 ids, all
  verified to exist in the dataset), a deterministic `classifyExercise`
  (priority/region/pattern **+ excludeFromPool/excludeReason**), plus
  `enrichAll`, `poolExercises`, and `assertEnrichment` (CI gate). Type-checks
  under `--strict`; runs clean end-to-end on the real dataset.
- **Pool-exclusion layer built & validated** (see §2a) — 584/873 selectable,
  289 excluded, all staples survive.
- **Substring-collision bug fixed** (see §2b) — word-boundary matcher; 27
  patterns corrected.
- **Validated against the full 873-row dataset:**
  - Region coverage: **100%** for supported groups.
  - Pattern: only **~14 exotic movements** end up `pattern: null` by design;
    they fall back to `force` + muscle overlap in `similarity()`.
  - Priority split: `3` → 45 staples, `2` → standard equipped strength work,
    `1` → everything else in-pool.
- **Push/Pull/Legs rotation + 5–7 exercise session volume** (see §1a) —
  `rotation.ts` groups by movement pattern instead of raw body part;
  `distributeExerciseCounts` in `scoring.ts` replaces the old fixed
  "2 exercises per muscle-group tag" rule that made sessions swing from 4 to
  14 exercises depending on how many tags a rotation entry happened to touch.
- **Session feedback autoregulation** (see §1b) — the poor/average/excellent
  rating captured on `app/workout/[id]/summary.tsx`, persisted as
  `workout_sessions.feedback` (migration `0005_loose_blink.sql`), now feeds
  `WorkoutContext.recentFeedback` (exercise-selection bias in `scoring.ts`)
  and `weightEstimation.ts`'s `estimateTargetSetsReps`/
  `estimateStartingWeightKg` (target-set and starting-weight adjustment) for
  the next session. Unit tested: `__tests__/scoring.test.ts` pins down the
  `recentFeedback` compound-bonus bias (and its `null`/`undefined` ==
  `'average'` fallback); `__tests__/weightEstimation.test.ts` covers the
  `-1/0/+1` set adjustment (incl. the floor at 1 set) and the `0.9×/1×/1.05×`
  weight multiplier, both isolated from the BMI-based build adjustment via a
  BMI-neutral test user.
- **Exercise substitution (swap)** (see §1c) — `swapWorkoutExercise` in
  `workout/api.ts` lets a dislike on the exercise detail screen swap the
  disliked exercise out of the *active* session for a same-priority-tier
  replacement, not just exclude it from future sessions.
- **Gender & age wired into selection/sets/weight** (see §1d) — previously
  collected at onboarding but purely informational. `WorkoutContext.age`
  feeds a new `ageFit` term in `scoring.ts` (extra caution against
  `expert`-level exercises past a caution-age threshold);
  `weightEstimation.ts`'s `UserBody` gained `gender`/`birthDate`, feeding a
  `GENDER_MULTIPLIER` and `ageMultiplier` on the starting-weight estimate and
  an `ageSetAdjustment` on target sets. Gender deliberately does **not**
  affect exercise selection or target sets — see §1d for the rationale.
  Unit tested: `__tests__/scoring.test.ts`'s `ageFit` cases,
  `__tests__/weightEstimation.test.ts`'s gender/age cases.

---

## 4. What's to do

> Decision log, chronological — kept for context on *why* each change
> happened. For a current, deduplicated list of what's actually still open,
> see §6 "Known tech debt" instead.

- [x] **`Level` fix** (`advanced` → `expert`) — done in `scoring.ts`.
- [x] **Stricter filtering** — `excludeFromPool` covers non-strength categories,
      broadened technical filter (clean/snatch/jerk/muscle-up/get-up regardless of
      equipment), non-gym implements, and partner-required. Done in `enrichment.ts`.
- [x] **Substring-collision bug** — fixed with word-boundary matcher.
- [x] **Schema:** `priority` (int), `region` (text, null), `pattern` (text,
      null), `excludeFromPool` (bool), `excludeReason` (text, null) columns
      added to `src/db/schema.ts` (migration `0002_silly_the_hunter.sql`).
      `force`/`mechanic` also tightened from plain `text` to enums, and
      `priority` typed `.$type<1 | 2 | 3>()`, so the DB row's TS type lines up
      with `scoring.ts`'s `Exercise` without casts.
- [x] **Wire enrichment into the seed script** — `src/db/seed.ts` reconstructs
      `RawExercise[]` from the generated seed data, runs
      `enrichAll(raw)` → `assertEnrichment(rows)` (CI gate), then inserts.
      `src/features/workout/api.ts`'s `selectExercisesForMuscleGroup` filters
      out `excludeFromPool` exercises and picks via `pickForGroup` (scoring +
      softmax + MMR) instead of pure random sampling.
- [ ] **Human review** — still open, see §6 item 1.
- [x] **Recency vs dominance tuning** — validated with a simulation
      (`__tests__/scoring.test.ts`, "recency/temperature tuning") against the
      worst case for repetition: a 3-exercise pool with one dominant P3
      staple. With the current defaults (`RECENCY_PENALTY = [1.5, 0.8, 0.35]`,
      `temperature = 0.2`) the staple wins ~87% of cold-start picks, repeats
      immediately only ~16% of the time, and is back in favor ~85% of the
      time two sessions later — dominant but not deterministic, with a real
      (not just theoretical) recency effect. No constant change was needed;
      the simulation is now a permanent regression test with tolerance bounds
      so a future change to those constants that breaks either property (all
      one exercise, or no dominance at all) fails loudly.
- [ ] **Calibrate heuristics** — still open, see §6 item 2.
- [x] **Unit tests** — `__tests__/scoring.test.ts` and `__tests__/enrichment.test.ts`,
      all deterministic via an injected seeded `rng` (mulberry32). Covers
      `scoreExercise`'s individual terms, `softmaxSample`'s greedy-limit and
      determinism, `pickForGroup`'s MMR diversity / dislikes fallback /
      equipment hard-filter, `buildWorkout`'s compounds-first ordering, and
      `enrichment.ts`'s pattern/region/priority classification (incl. a
      regression test for the machine/chin substring-collision bug),
      exclusion rules, and the `assertEnrichment` CI gate.
      `__tests__/seed-enrichment.integration.test.ts` additionally runs the
      exact `src/db/seed.ts` reconstruction + `enrichAll` pipeline against the
      real 873-exercise generated dataset and asserts it reproduces the
      584/873 pool, the 289-exclusion breakdown, all 45 staples, and the
      pattern-coverage numbers this doc quotes — so those numbers can't
      silently drift as the dataset or rules change.
- [x] **Centralize `Region`/`Pattern`/`Priority`** — moved to
      `src/features/workout/taxonomy.ts`; both `scoring.ts` and
      `enrichment.ts` import from there (see "Open coupling note" below).
- [x] **Wire up `ctx.likes` / `ctx.dislikes`** — both were hardcoded to empty
      `Set`s (scoring supported them, nothing fed them). Added the
      `exercise_preferences` table (migration `0003_boring_lifeguard.sql`,
      composite PK on `user_id, exercise_id`, `preference: 'liked' | 'disliked'`
      — one row per exercise per user, so a preference can't be both at once;
      liking something previously disliked overwrites the row via
      `onConflictDoUpdate`). `getExercisePreference` / `setExercisePreference` /
      `clearExercisePreference` in `workout/api.ts`; `buildWorkoutContext`
      splits the rows into `ctx.likes` / `ctx.dislikes`. UI: a Like/Dislike
      button pair on the exercise detail screen (`useExercisePreference` hook).
- [x] **Bug: compounds-first ordering never applied to real sessions** —
      `orderSession` (see "Session ordering" above) was only called from
      `buildWorkout`, which nothing in `workout/api.ts` actually calls;
      `selectExercisesForMuscleGroup` picked via `pickForGroup` directly, so
      real `position` values reflected DB join order, not compound-before-
      isolation. `orderSession` is now exported from `scoring.ts` and applied
      in `selectExercisesForMuscleGroup` before returning. Direct unit tests
      added (`__tests__/scoring.test.ts`, `orderSession` describe block) —
      previously it was only exercised indirectly through `buildWorkout`,
      which no production code path uses.
- [x] **`ctx.goal` was hardcoded to `'hypertrophy'`** for every user —
      `users` had a `fitnessLevel` column feeding `ctx.level` but nothing
      backing `ctx.goal`, so `goalFit`'s strength/endurance branches were
      dead for every real session. Added a `goal` column to `users`
      (migration `0004_smiling_harry_osborn.sql`,
      `enum: ['strength', 'hypertrophy', 'endurance']` — matches
      `scoring.ts`'s `Goal` type exactly, no translation needed unlike
      `fitnessLevel` -> `Level`), a segmented-control picker on the
      onboarding screen next to fitness level, and `buildWorkoutContext` now
      reads `user.goal` instead of the literal. Existing rows default to
      `'hypertrophy'` (same as the old hardcoded behavior) via the column
      default, so no backfill needed.
- [ ] **(Optional)** — still open, see §6 items 6-7.

**MVP scope reminder:** softmax sampling + `priority` + coverage (region/pattern)
+ equipment filter delivers ~80% of the value cheaply. Personalization is a
later phase.

---

## 5. Artifacts to reference

| File | Repo destination | Purpose |
|------|------------------|---------|
| `scoring.ts` | `src/features/workout/scoring.ts` | Scoring + softmax + MMR + `buildWorkout`; also the `WorkoutFeedback` type. |
| `enrichment.ts` | `src/db/seed/enrichment.ts` | Taxonomy + `STAPLES` + exclusion rules + `classifyExercise` / `enrichAll` / `poolExercises` / `assertEnrichment`. |
| `weightEstimation.ts` | `src/features/workout/weightEstimation.ts` | `estimateStartingWeightKg` / `estimateTargetSetsReps`, both feedback-autoregulated (see §1b). |

### Wiring example (seed script)

```typescript
import { enrichAll, assertEnrichment } from './enrichment';
const enriched = enrichAll(rawExercises);
assertEnrichment(enriched);           // CI gate; logs pool 584/873 + exclusion breakdown
await db.insert(exercises).values(enriched); // store all, including excluded (flagged)
```

### Wiring example (generating a session)

Per-group `count` comes from `distributeExerciseCounts`, not a fixed number —
see §1a. The actual call site (`workout/api.ts`) loops per DB muscle-group tag
rather than calling `buildWorkout` directly, but the shape is the same:

```typescript
import { buildWorkout, distributeExerciseCounts } from '@/features/workout/scoring';
import { poolExercises } from '@/db/seed/enrichment';

const selectable = poolExercises(allExercises); // drop excludeFromPool === true
const groups = [
  { group: 'chest', muscles: ['chest'] },
  { group: 'shoulders', muscles: ['shoulders'] },
  { group: 'triceps', muscles: ['triceps'] },
];
const counts = distributeExerciseCounts(groups.length); // e.g. [2, 2, 1] -> 5 total
const workout = buildWorkout(
  groups.map((g, i) => ({ ...g, count: counts[i] })),
  selectable,
  ctx,                                  // goal, level, equipment, history, likes, dislikes
  { temperature: 0.2, lambda: 0.7 },
);
```

---

### Open coupling note — resolved

`Region` / `Pattern` / `Priority` are centralized in
`src/features/workout/taxonomy.ts`. Both `scoring.ts` and `enrichment.ts`
import them directly from there — no re-export shim needed since nothing
imports these types via `enrichment.ts` anymore. The DB
columns (`region`, `pattern`) stay plain nullable `text` — `assertEnrichment`
at seed time is the guarantee that every stored value is a taxonomy member, so
call sites that read from the DB (e.g. `workout/api.ts`) cast once at the
read boundary instead of widening the schema's column types.

---

## 6. Known tech debt (exercise-selection algorithm)

Current, deduplicated list of what's actually left — supersedes the
individual `[ ]` items scattered through §4 (kept there as a decision log
with full context, not repeated here). Ordered roughly by product impact.

1. **Human review never happened.** Nobody has manually eyeballed the 45
   curated `STAPLES`, the `priority: 1` bucket, or the 289 excluded exercises
   end-to-end. There's a real chance a genuinely good exercise got excluded
   by an overzealous name-keyword rule, or a mediocre one got curated as a
   staple. Needs a human with training knowledge, not another engineering pass.
2. **`goalFit` / `levelFit` are constant stubs**, e.g.
   `strength: compound ? 0.6 : -0.2`. Directionally reasonable, never
   calibrated against training literature or real usage/outcome data.
3. **Equipment hard-filter is currently a no-op in production.**
   `buildWorkoutContext` sets `availableEquipment` to *every* equipment type
   present anywhere in the `exercises` table, not what the user actually has
   — so `scoreExercise`'s `-Infinity` equipment exclusion never fires for any
   real user today. The scoring logic supports per-user equipment
   constraints; nothing calls it with real constraints. See PRODUCT.md.
4. ~~Two independently-maintained constants must be kept in sync by hand~~ —
   **resolved.** `RECENT_SESSIONS_TO_EXCLUDE` in `workout/api.ts` is now
   `= RECENCY_HISTORY_LENGTH`, imported directly from `scoring.ts` rather than
   a separately hardcoded `3`, so the two can no longer drift apart. Kept as
   item 4 (not renumbered) so cross-references from ROADMAP.md stay valid.
5. **Zero automated test coverage for `workout/api.ts`.** Rotation-entry
   selection (`determineNextRotationEntry`), session/position creation, and
   preference persistence are only verified by hand (emulator + one-off
   simulation scripts in chat history) — confirmed structurally impossible
   under the current Jest setup as-is (`require('../src/features/workout/api')`
   fails immediately: no `@/` path-alias mapping and no `expo-sqlite` mock).
   Only the pure, DB-free `scoring.ts` / `enrichment.ts` layer is unit tested.
6. **~14–17 pooled exercises have `pattern: null`** (exotic movements like
   `Neck_Press`, `Isometric_Wipers`). MMR diversity for those falls back to
   `force` + muscle overlap only — weaker than pattern-based diversity for
   that small subset. Optional cleanup, not a correctness bug.
7. **`similarity()` is rule-based, not semantic** (pattern/region/force/
   shared-muscle matching). Could be replaced with embeddings for better
   diversity judgment post-MVP. Deliberately deferred, not a bug.
8. **Feedback autoregulation thresholds are uncalibrated** (see §1b) —
   `FEEDBACK_COMPOUND_BIAS`, `FEEDBACK_SET_ADJUSTMENT`, and
   `FEEDBACK_WEIGHT_MULTIPLIER` are initial guesses, not tuned against real
   outcome data, and only the single most-recent session's rating is
   considered (no smoothing across a streak of `poor` or `excellent`
   ratings). Same "directionally reasonable, never calibrated" caveat as
   item 2.
9. **Gender/age constants are uncalibrated literature midpoints** (see §1d)
   — `GENDER_MULTIPLIER`, `ageMultiplier`'s stepped bands,
   `AGE_SET_REDUCTION_THRESHOLD`, and `AGE_CAUTION_THRESHOLD`/
   `AGE_CAUTION_PENALTY` are coarse, single-figure approximations of
   population-level averages, not personalized or tuned against this app's
   own usage/outcome data. Same caveat as item 2/8.
