# AutoSet — Workout Generation Algorithm (Design Note)

> Handoff / decision log. Captures the exercise-selection algorithm, its
> rationale, current status, and the concrete artifacts to reference. English
> per this project's agent-first doc convention (`CLAUDE.md`, `PRODUCT.md`,
> `DATABASE.md`, `ROADMAP.md`).

---

## 1. The algorithm

### Core reframing

"Random vs. best" is a false dichotomy — collapsed into one mechanism:

> **Score every candidate → sample proportional to `exp(score / T)`.**

Temperature `T` is the dial: large `T` ≈ uniform random, `T → 0` ≈ greedy
best-pick. Good exercises come up more often but not always.

### The caveat that shapes everything

**Progressive overload drives results more than exercise choice.** Aggressive
rotation fights it — if every session swaps the movement, the user can never
add weight/reps on the same lift. So variety is dosed only enough to (a)
cover a muscle's sub-regions and (b) avoid boredom. A hard "exclude the last
3 sessions" rule was replaced by a **soft recency penalty** that decays over
a few sessions and degrades gracefully on small pools.

### Scoring inputs (`scoreExercise`)

- `priority` (1–3) — curated staple-ness (from enrichment).
- `mechanic` — compound gets a bonus, ordered first in the session.
- recency — soft penalty if used in the last ~3 sessions (decaying).
- user signal — `liked`/`less_preferred`/`disliked` (§1f).
- `goalFit` — strength favors compounds, endurance favors isolation.
- `levelFit` — penalizes exercises above the user's level.
- `recentFeedback` — smoothed poor/average/excellent trend nudges the
  compound bonus (§1b).
- `ageFit` — extra caution against `expert`-level lifts past a caution-age
  threshold (§1d).
- `recoveryFit` — penalizes exercises hitting a still-fatigued muscle (§1g).
- equipment — **hard filter** (`-Infinity`) when unavailable.

### Complementary second pick (MMR)

```
mmr = λ · normalizedRelevance − (1 − λ) · maxSimilarityToAlreadyPicked
```

`similarity()` penalizes same `pattern`/`region`/`force`/shared muscles —
this is where movement-coverage conventions live implicitly: back = one
vertical + one horizontal pull; shoulders = press + side raise + rear delt
(kept as a staple since it's chronically under-trained); hamstrings = hinge
+ curl; calves = standing + seated.

### Session ordering

Compounds first, isolation after (`orderSession`).

### The three knobs

| Knob | Meaning | Default |
|------|---------|---------|
| `temperature` | randomness ↔ optimality | `0.2` |
| `lambda` | relevance ↔ within-group diversity | `0.7` |
| `priority`/`region`/`pattern` (data) | the "effectiveness" signal MMR & scoring read | from enrichment |

`temperature` is scale-sensitive (relevance is min-max normalized to `[0,1]`
inside MMR), so useful values are small (~0.15–0.3).

---

## 1a. Muscle-group rotation & session volume

`src/features/workout/rotation.ts`'s `MUSCLE_GROUP_ROTATION` groups by
**movement pattern**, not raw body part — shoulders sit on Push (heavily
recruited by bench/overhead press), not Legs:

| Day | DB muscle-group tags | Count |
|---|---|---|
| Push | chest, shoulders, triceps | 3 |
| Pull | lats, middle back, lower back, biceps | 4 |
| Legs | quadriceps, hamstrings, glutes, calves, adductors, abductors | 6 |

**Why PPL:** training a muscle 2×/week beats 1×/week at equal weekly volume
for hypertrophy (Schoenfeld et al. 2016 and follow-ups) — better than a
classic 5-day bro split. A 3-entry rotation delivers this naturally: used
~6×/week it's 2×/week per muscle; used ~3×/week it's still a clean 1×/week
full-body floor.

`api.ts`'s `determineNextRotationEntry` finds which entry the most recent
**completed** session best overlaps muscle-group-wise, then advances
(wrapping). No completed session yet → defaults to Push. A skipped/reordered
session just shifts the rotation, no calendar state to desync.

### Session volume: always 5–7 exercises total

Regardless of how many DB muscle-group tags the entry touches (this replaced
a fixed "2 per tag" rule that swung sessions from 4 to 14 exercises purely
based on how many tags a body region happens to use). `distributeExerciseCounts(groupCount)`
in `scoring.ts`:

```
total = clamp(groupCount, MIN=5, MAX=7)
base  = floor(total / groupCount)
remainder = total - base * groupCount   // first `remainder` groups get +1
```

Guarantees every touched muscle-group tag gets **at least one** exercise
(holds for all three rotation entries today) while the total stays in
`[5, 7]`.

---

## 1b. Session feedback autoregulation

After finishing a workout the user picks 🙁 poor / 😐 average / 🙂 excellent,
persisted as `workout_sessions.feedback`. A **recency-weighted trend across
the last 3 completed sessions** (`scoring.ts`'s `smoothFeedback`) feeds back
into the *next* session:

| Signal | Where | Effect |
|---|---|---|
| Exercise selection | `scoreExercise` via `ctx.recentFeedback` | `FEEDBACK_COMPOUND_BIAS`: `poor` −0.3, `excellent` +0.3, on the compound bonus. |
| Target sets | `estimateTargetSetsReps` | `FEEDBACK_SET_ADJUSTMENT`: −1/0/+1, floored at 1 set. |
| Starting weight | `estimateStartingWeightKg`/`estimateProgressedWeightKg` | `FEEDBACK_WEIGHT_MULTIPLIER`: 0.9×/1×/1.05×. |

**Trend smoothing:** the last `RECENCY_HISTORY_LENGTH` (3) rated sessions are
scored (`poor: -1, average: 0, excellent: 1`), recency-weighted
(`FEEDBACK_TREND_WEIGHTS = [0.5, 0.3, 0.2]`, renormalized when fewer than 3
exist), and bucketed back at a `±1/3` threshold. Unrated sessions are dropped,
not counted as neutral. A single rating reproduces the old single-session
behavior exactly; a lone recent `poor` after two `excellent`s settles on
`average` instead of flipping the next session — a short bad streak needs to
be a streak, not one noisy point.

`buildWorkoutContext` computes this once and threads it through both
selection and target calculation, so `startWorkoutSession` and
`swapWorkoutExercise` agree. The active workout screen and exercise detail
screen independently fetch the same signal (`getLastWorkoutFeedback` /
`useLastWorkoutFeedback`) over the identical window, so they can't disagree.

A **light nudge, not a hard rule** — same philosophy as temperature/softmax
in §1. All thresholds here are initial estimates, not calibrated against
outcome data (§6).

---

## 1c. Exercise substitution (swap)

`swapWorkoutExercise` replaces one exercise in an **in-progress** session:
targets the same muscle group (preferring whichever primary muscle the
session was built around), excludes exercises already in the session, and
picks an "equal cost" candidate — same `priority` tier — via `pickForGroup`,
falling back to the full pool if no same-tier candidate survives equipment/
dislike filters. Logged sets on the replaced row are discarded.
`NoReplacementAvailableError` when the pool is exhausted.

Only entry point: the exercise detail screen's **dislike** button — disliking
an exercise in the *active* session both hard-excludes it going forward and
immediately swaps it in the current session. No standalone "swap" button
independent of disliking.

---

## 1d. Gender & age

`users.gender`/`birthDate` were collected at onboarding but purely
informational until wired in, asymmetrically by design:

| Signal | Where | Effect |
|---|---|---|
| Age | `scoreExercise` via `ctx.age` | `ageFit`: past `AGE_CAUTION_THRESHOLD` (55), `expert`-level exercises get an extra `-0.4` (technique breakdown under fatigue is riskier for an older lifter). Beginner/intermediate unaffected at any age. |
| Age | `estimateStartingWeightKg` | `ageMultiplier`: `<18` 0.75×, `18-39` 1×, `40-54` 0.9×, `55-69` 0.8×, `70+` 0.65×. |
| Age | `estimateTargetSetsReps` | `ageSetAdjustment`: `-1` set at 55+ (reduced recovery capacity), floored at 1. |
| Gender | `estimateStartingWeightKg` | `GENDER_MULTIPLIER`: female 0.7× vs male 1× (average absolute-strength gap, ~60-80% depending on region — one blended figure since the estimator doesn't split by body region). |

**Deliberately excluded:** gender doesn't feed exercise selection (no
evidence-based reason to bias *which* exercises by sex, unlike *how much
load*) or target sets (volume tolerance isn't clearly sex-differentiated,
unlike load capacity).

Both multipliers only apply inside `estimateStartingWeightKg`, the
cold-start estimator. The moment real history exists, `estimateProgressedWeightKg`
(§1e) takes over and neither applies — logged history beats a demographic
proxy.

---

## 1e. Per-exercise weight progression from logged history

`estimateStartingWeightKg` (§1d) is a cold-start fallback for an exercise
never logged before. **`estimateProgressedWeightKg`** takes over the moment
real history exists:

1. Reads every set from the most recent **completed** session that included
   this exercise.
2. Projects each set to an estimated 1RM via **Epley**: `1RM ≈ weight × (1 + reps/30)`,
   takes the **best** (highest) across that session's sets.
3. Projects back down for the *current* target rep count:
   `weight = 1RM / (1 + targetReps/30)`.
4. Scales by `FEEDBACK_WEIGHT_MULTIPLIER` (§1b).

Epley over **Brzycki** (`weight × 36 / (37 − reps)`): Brzycki's denominator
approaches zero as reps → 37 (not relevant here, max rep target is 12), but
Epley is the more common default in training apps and its linear inverse
gives one self-consistent round-trip.

**This is also the hit/miss signal**, continuously: reps performed vs.
prescribed is exactly what Epley is built from, so hitting/missing the old
target raises/lowers the projected 1RM proportionally — no flat
"+1 plate / repeat / −1 plate" branch needed.

`ActiveExerciseCard` gives a synchronous cold-start guess first, then
upgrades to the real projection once history loads — only if the user
hasn't edited the stepper and hasn't logged a set yet this session.
`useLastPerformance` (a single most-recent set) stays separate — it drives
only the literal "last time" reference, not the projected suggestion.

---

## 1f. Goal-driven rep ranges/rest, and three-tier exercise feedback

**Rep ranges and rest now read `users.goal`.** Previously `goal` only fed
`goalFit` (*which* exercises); `BASE_SETS_REPS` and the rest timer ignored
it, so every goal got the same hypertrophy-shaped rep range and a flat 60s
rest. `BASE_SETS_REPS` is now keyed `Goal → FitnessLevel → mechanic` (the
`hypertrophy` column is numerically unchanged from before, so the
onboarding-default goal shows no behavior change; strength = low reps near
maximal intensity, endurance = high reps/lower load). Rest duration is a new
module, `restDuration.ts`'s `estimateRestSeconds(goal, mechanic)` — compound
rests longer than isolation for `strength` and `endurance`, but `hypertrophy`
is pinned flat to the old 60s regardless of mechanic (splitting it by
mechanic pushed the common case, hypertrophy + compound, up to 90s — a
regression from the old default that most users would hit).

**Exercise feedback gained a third tier: "Recommend Less."** `liked`/
`disliked` were a hard binary. `exercise_preferences.preference` now also
accepts `less_preferred` — a **soft** `-0.5` penalty (mirroring `liked`'s
`+0.7`) that stays fully eligible for selection, deliberately *not* added to
`pickForGroup`'s hard-exclusion filter. (This codebase's `text(enum)`
columns don't emit a SQL `CHECK` constraint, so widening the enum needed no
migration.) UI: the exercise detail screen's Like/Dislike controls gained a
middle "Recommend Less" toggle — no confirmation, no active-session swap
(unlike disliking), since it's a signal for future sessions only.

---

## 1g. Muscle-group recovery and weekly volume landmarks (MEV/MAV/MRV)

**Muscle-group-level recovery.** The pre-existing signals both operate below
the muscle level: rotation cycles at the *session* level, and `recencyPenalty`
at the *exact exercise id* level — neither catches the same muscle trained
via different exercise ids across sessions, or secondary-muscle overlap
(e.g. triceps hit as a secondary mover on every pressing movement, plus a
dedicated triceps exercise, in the same session). `api.ts`'s
`getMuscleGroupRecoveryContext(userId, now)` computes, per muscle group, a
fatigue value in `[0, 1]` over the last `RECOVERY_WINDOW_HOURS` (48h),
reusing the existing `sets → workoutExercises → workoutSessions → exercises
→ exerciseMuscles` join chain, aggregated in JS. Each `(session, exercise)`
contributes `timeDecay × roleWeight × setVolumeWeight`: linear decay to 0 by
48h, `roleWeight` 1 for primary / `SECONDARY_MUSCLE_WEIGHT` (0.5) for
secondary, `setVolumeWeight` capping at 1 once an exercise hits
`TYPICAL_SETS_FOR_FULL_FATIGUE` (3) sets. Per muscle, the *maximum*
contribution wins (a bottleneck), same principle `recoveryFit` uses across
an exercise's own muscles. `WorkoutContext.muscleRecovery` is optional (like
`age`), so it's a light nudge (`RECOVERY_PENALTY_WEIGHT` 0.6) correcting
cases PPL's ~48–72h cadence can't see, not replacing it.

**MEV/MAV/MRV weekly volume landmarks.** `distributeExerciseCounts` (§1a)
guarantees session *shape* but never tracked whether weekly volume per
muscle sits in an evidence-based range. `volumeLandmarks.ts` implements the
Renaissance-Periodization-style landmark framework (MEV/MAV/MRV, weekly-set
targets). Rather than one row per muscle per level (153 numbers),
`getVolumeLandmark(muscleGroupName, level)` classifies each of the 17
muscles into a `large`/`medium`/`small` tier (large: chest, lats, middle
back, quadriceps, hamstrings, glutes; small: calves, forearms, abdominals,
neck; medium: everything else). `classifyVolume` buckets into
`under_mev | in_range | near_mrv | over_mrv`. `getWeeklyVolumeByMuscleGroup`
sums logged sets per muscle (primary-mover only) over `WEEKLY_VOLUME_WINDOW_DAYS`
(7).

Volume status feeds `estimateTargetSetsReps` via `VOLUME_SET_ADJUSTMENT`
(+1/0/0/−1) — **not** selection: it nudges *how many sets*, not *which*
exercise. Computed **once per muscle group being built**, not per exercise,
sidestepping an exercise with multiple primary muscles pulling
`under_mev`/`over_mrv` at once.

**Known gap:** the exercise detail screen's standalone preview call doesn't
fetch weekly volume (always `in_range`), so the previewed number can differ
from what a generated session actually assigns — acceptable since it's
explicitly a non-authoritative preview.

---

## 1h. Rule-based deload detection

Explicitly **rule-based, not ML** — nowhere near enough data (single local
user, MVP-stage) to fit anything, and a transparent rule is something the
user can understand and override.

**Detection** (`deload.ts`'s `detectDeloadNeed`, OR of three rules):

1. **Volume-based** (needs §1g): a majority of trained muscle groups sit at
   `over_mrv` for `DELOAD_VOLUME_STREAK_WEEKS` (2) consecutive weeks.
2. **Feedback-based**: the last `DELOAD_FEEDBACK_STREAK` (2) sessions were
   *all* rated `'poor'` — the literal streak, not `smoothFeedback`'s
   weighted trend (§1b) — deliberately stricter than the per-session nudge.
3. **Performance-regression**: any tracked compound exercise's
   Epley-projected best 1RM declined across `DELOAD_REGRESSION_STREAK` (3)
   consecutive sessions.

**State machine** (`user_deload_state`, one row per user), resolved lazily
(no cron):

| Current status | Behavior |
|---|---|
| `'active'`, past `activeUntil` | Resets to `'none'` first. |
| `'active'`, still within window | Returned as-is. |
| `'recommended'` | Returned as-is — awaiting accept/dismiss. |
| `'none'`, `dismissedUntil` in the future | Stays `'none'` (dismiss snoozes `DELOAD_DISMISS_SNOOZE_DAYS`, 3 days). |
| `'none'`, no snooze | Runs `detectDeloadNeed` fresh. |

`acceptDeload` → `'active'` for `DELOAD_ACTIVE_DURATION_DAYS` (7);
`dismissDeload` → `'none'` with the snooze set.

**Surfaced, not silently applied** — a week-long cut needs explicit opt-in.
Home screen `DeloadBanner`: dismissible "Consider a deload week" when
`'recommended'`, a lighter "active" notice through `activeUntil` when
`'active'`, nothing for `'none'`.

**Multipliers, only while `'active'`** (bigger, planned cuts, so
multiplicative rather than additive):
- `DELOAD_SET_MULTIPLIER` (0.6×) — applied after the additive feedback/age/
  volume stack in `estimateTargetSetsReps`, floored at 1.
- `DELOAD_WEIGHT_MULTIPLIER` (0.9×) — in `estimateStartingWeightKg`/
  `estimateProgressedWeightKg`. Unlike sets, weight suggestions are computed
  **client-side, live** (§1e), so this needed its own `useDeloadStatus` hook
  in the workout screen rather than flowing through session generation.

---

## 2. Data source

- **free-exercise-db** (`yuhonas/free-exercise-db`, `dist/exercises.json`),
  ~**873 exercises**, public domain.
- Ships: `name, force, level, mechanic, equipment, primaryMuscles,
  secondaryMuscles, category, instructions, images, id`.
- **Does NOT ship** `priority`/`region`/`pattern` → derived at seed time.
- Vocabulary gotchas: `level` is `beginner | intermediate | **expert**` (NOT
  `advanced`); `equipment` includes `null` and `"other"`; `category`
  includes `strength, powerlifting, stretching, plyometrics, strongman,
  olympic weightlifting, cardio`.

---

## 2a. Pool exclusion (`excludeFromPool`)

Targets a general solo gym-goer. Exercises stay in the DB (detail
pages/search still work) but are flagged out of automatic selection:

- **Non-strength category** → out: stretching, cardio, plyometrics,
  strongman, olympic weightlifting.
- **Technical lifts by name** (even if tagged strength): clean, snatch,
  jerk, muscle up, turkish, get-up.
- **Non-gym implements**: sled, rope climb, odd-object keywords.
- **Partner-required**: any name containing `manual`. Optional-spotter
  lifts (bench, military press) are kept — a spotter is safety, not a
  requirement.

Validated: **584/873 remain in pool**, 289 excluded (254 category, 28
technical, 5 odd-object, 2 partner). All 45 staples survive.
`poolExercises(enriched)` returns the selectable set.

---

## 2b. Bugs found & fixed

- **`Level` type** — was `advanced`; free-exercise-db uses `expert`.
- **Substring keyword collision** — pattern rules matched bare substrings
  (`"machine"` contains `"chin"` → mislabeled `vertical_pull`; `"flat"`
  contains `"lat"`). Fixed with a word-boundary matcher; 27 patterns
  corrected.
- **Untagged-pattern guard** — scoped to pooled exercises in patterned
  muscle groups, so excluded oddballs and abs/forearms/neck don't inflate it.

---

## 3. What's done

- **Algorithm** — `scoring.ts`: `scoreExercise`, `softmaxSample`,
  `pickForGroup` (MMR), `buildWorkout`.
- **Enrichment layer** — closed taxonomies, curated 45-id `STAPLES`,
  deterministic `classifyExercise`, `assertEnrichment` CI gate. Validated
  end-to-end: 100% region coverage, ~14 exotic movements with `pattern: null`
  (fall back to force + muscle overlap), priority split 45/rest.
- **Pool exclusion** (§2a) — 584/873 selectable, all staples survive.
- **Push/Pull/Legs rotation + 5–7 exercise volume** (§1a).
- **Session feedback autoregulation + trend smoothing** (§1b).
- **Exercise substitution (swap)** (§1c).
- **Gender & age wired into selection/sets/weight** (§1d).
- **Per-exercise weight progression from logged history** (§1e) — `latestSessionSets`
  pulled out as a pure, unit-tested function.
- **Goal-driven rep ranges/rest, three-tier exercise feedback** (§1f).
- **Muscle-group recovery + MEV/MAV/MRV volume landmarks** (§1g) —
  re-validated against the "recency/temperature tuning" dominance simulation
  and the 584/873 pool after landing, since `recoveryFit` touches
  `scoring.ts`'s core scoring path.
- **Rule-based deload detection** (§1h) — migration `0011_ambitious_wrecker.sql`.

All covered by unit/integration tests (`__tests__/`) — `scoring.test.ts`,
`weightEstimation.test.ts`, `volumeLandmarks.test.ts`, `deload.test.ts`,
`restDuration.test.ts`, `enrichment.test.ts`, `seed-enrichment.integration.test.ts`,
`workoutApi.test.ts` (against a real in-memory SQLite DB), `date.test.ts`.

**MVP scope reminder:** softmax sampling + `priority` + coverage
(region/pattern) + equipment filter delivers ~80% of the value cheaply.
Personalization is a later phase.

---

## 4. What's to do

The chronological decision log this section used to hold is superseded by
§3 (what's done) and §6 (deduplicated open items) — see git history for the
blow-by-blow if needed.

---

## 5. Artifacts to reference

| File | Repo destination | Purpose |
|------|------------------|---------|
| `scoring.ts` | `src/features/workout/scoring.ts` | Scoring + softmax + MMR + `buildWorkout`. |
| `enrichment.ts` | `src/db/seed/enrichment.ts` | Taxonomy + `STAPLES` + exclusion rules + `classifyExercise`/`enrichAll`/`poolExercises`/`assertEnrichment`. |
| `weightEstimation.ts` | `src/features/workout/weightEstimation.ts` | `estimateStartingWeightKg` (cold-start) / `estimateProgressedWeightKg` (Epley, §1e) / `estimateTargetSetsReps`, all feedback-autoregulated (§1b). |
| `deload.ts` | `src/features/workout/deload.ts` | `detectDeloadNeed` and its pure helpers (§1h). |
| `volumeLandmarks.ts` | `src/features/workout/volumeLandmarks.ts` | MEV/MAV/MRV tiers + `classifyVolume` (§1g). |

`Region`/`Pattern`/`Priority` are centralized in
`src/features/workout/taxonomy.ts`, imported by both `scoring.ts` and
`enrichment.ts`. The DB columns (`region`, `pattern`) stay plain nullable
`text` — `assertEnrichment` at seed time guarantees every stored value is a
taxonomy member.

---

## 6. Known tech debt (exercise-selection algorithm)

Ordered roughly by product impact.

1. **Human review never happened.** Nobody has manually eyeballed the 45
   curated `STAPLES`, the `priority: 1` bucket, or the 289 excluded
   exercises end-to-end. Needs a human with training knowledge.
2. **`goalFit`/`levelFit` are constant stubs** — directionally reasonable,
   never calibrated against training literature or outcome data.
3. ~~Equipment hard-filter no-op~~ — **resolved.** `user_equipment` table +
   profile chip picker; zero rows still means "every equipment type
   available" (no regression for existing installs).
4. ~~Recency-length constants duplicated~~ — **resolved.** `RECENT_SESSIONS_TO_EXCLUDE`
   now `= RECENCY_HISTORY_LENGTH`, imported from `scoring.ts`.
5. ~~Zero test coverage for `workout/api.ts`~~ — **resolved.** Runs against
   a real in-memory SQLite DB (`__tests__/testUtils/dbClient.ts`). Surfaced
   and fixed a real tie-break bug (`orderBy(desc(startedAt))` queries had no
   secondary sort key; added `desc(id)` everywhere "most recent" matters).
6. **~14–17 pooled exercises have `pattern: null`** (exotic movements) —
   MMR diversity falls back to force + muscle overlap. Optional cleanup.
7. **`similarity()` is rule-based, not semantic** — could use embeddings
   post-MVP. Deliberately deferred.
8. **Feedback autoregulation thresholds are uncalibrated** (§1b) — initial
   guesses, not tuned against outcome data.
9. **Gender/age constants are uncalibrated literature midpoints** (§1d).
10. **`estimateProgressedWeightKg`'s Epley projection is unpersonalized**
    (§1e) — single most recent session only, "best set" over e.g. an
    average is unvalidated, and Epley is known less accurate at very low
    reps or near-failure sets.
11. **Volume/recovery/deload constants are uncalibrated** (§1g/§1h) —
    `RECOVERY_PENALTY_WEIGHT`, the size-tier MEV/MAV/MRV numbers, and every
    `DELOAD_*` threshold are literature-adjacent guesses, same caveat as
    items 2/8/9.

---

## 7. Backlog — proposed additions, not yet built

Unlike §6 (calibration/debt in *shipped* code), these are net-new features.

### 7a. Substitution chains for exercise progression

`swapWorkoutExercise` (§1c) already substitutes within a session, but picks
a same-priority-tier candidate from the whole pool — no notion of a
**progression chain** (assisted pull-up → pull-up → weighted pull-up) that
would let the app suggest "ready to progress?" after a rep-ceiling streak.
Blocked on **human curation work** (a curated exercise-progression graph),
not engineering — same blocker as tech-debt item 1. The existing
`pattern`/`region` taxonomy captures movement *similarity*, not a
*difficulty ordering*, so it can't be reused as-is.

Sketch: a new `exercise_substitutions` table (`exerciseId`,
`substituteExerciseId`, `relationship: 'progression' | 'regression'`), and a
`suggestProgression(exerciseId, recentSets, chain)` that checks a rep-ceiling
streak before returning the next link in the chain.

**Status:** needs concrete exercise pairs supplied for review, or stays
backlogged.

### 7b. Muscle heatmap UI (data ready, UI reverted)

A body-map visualization (color-coded by recovery/volume state) is purely
presentational — a read-only view over §1g's `getMuscleGroupRecoveryContext`/
`getWeeklyVolumeByMuscleGroup`, both shipped. Not blocked on data — deferred
on **design**.

A first attempt shipped and was reverted: a Home-screen card of flat `Pill`
chips (one per muscle, "Chest · Fresh") read as a visually noisy wall of
same-colored chips — worst for a new user, where all 13 muscles show
identical "Fresh" and the card is just 13 repeated green pills with zero
information density. Needs an actual visual form before trying again (real
body-map silhouette, compact grid, or folding into `TodayPlanCard` scoped to
just that day's 3 muscles) — not a restyle of the same chip-wall.

**Status:** data dependency satisfied; UI needs a real design pass.
