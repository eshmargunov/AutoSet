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

Compounds first, isolation after (`orderSession`) — applied *within* one
muscle group's picks. On top of that, a session-wide pass
(`finalizeSessionComposition`, added 2026-07-26 from on-device feedback)
runs once after every group's picks are in:

1. **Exactly `TARGET_STAPLE_COUNT` (2) staples per session.** If the natural
   per-group picks land on fewer, it swaps in the best available staple
   candidate from a group that has one, replacing that group's own
   lowest-relevance non-staple pick (never across groups — a chest slot only
   ever becomes a different chest exercise). If there are more than 2, the
   lowest-relevance excess staples get swapped back down the same way.
   Degrades gracefully if a session's pools genuinely can't reach 2 (e.g. an
   adductors/abductors-only slot has no staple candidate at all) — no error,
   just whatever count is achievable.
2. **Final order: staples first, then everything else** — except exercises
   from `ALWAYS_LAST_MUSCLE_GROUPS` (currently just abdominals, since it
   joined the Push rotation entry per §6 item 1's follow-up), which always
   sort last regardless of their own priority. That's a deliberate override:
   the more specific "abs always last" rule beats the general "staples
   first" rule for that one slot.

This fix also closed a latent ordering bug: `getMuscleGroupsByNames` (api.ts)
queried muscle groups with a plain `WHERE name IN (...)`, whose result order
isn't guaranteed to match the input array — in practice SQLite returned rows
by `muscle_groups.id` ascending, and `abdominals` is id 1 (seeded first),
so it silently sorted *first* in a Push session regardless of where it sat
in `rotation.ts`'s `muscleNames` array. Since `distributeExerciseCounts`
assigns its "+1" remainder slot to array index 0, this meant abs was
silently getting **2** exercises instead of 1, and appearing first instead
of last — exactly the two symptoms reported. Fixed by reordering the query
result to match the input `names` array explicitly before anything reads
group order.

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
| Target reps | `estimateTargetSetsReps` | `FEEDBACK_REP_ADJUSTMENT`: −1/0/+1 reps. |
| Starting weight | `estimateStartingWeightKg`/`estimateProgressedWeightKg` | `FEEDBACK_WEIGHT_MULTIPLIER`: 0.9×/1×/1.05×. |

**Feedback nudges reps, not sets** (changed 2026-08-08): originally
`FEEDBACK_SET_ADJUSTMENT` added/removed a whole *set*. Since rest is a flat
60s per set regardless of goal (§1f), and `recentFeedback` is session-wide
(every exercise in a good session picks up the same nudge at once), a whole
extra set on several exercises compounded into a noticeably longer session —
reported directly from real usage: an advanced/hypertrophy deadlift showing
7×6 instead of the base 5×6 (excellent-feedback `+1` stacked with an
under-MEV-volume `+1`, both landing on sets). Moving the feedback term to
reps keeps the same "you can handle a bit more" signal without adding a
rest-plus-working-time tax per exercise — the muscle-group weekly-volume
nudge (`VOLUME_SET_ADJUSTMENT`, §1g) still lands on sets, since MEV/MAV/MRV
landmarks are literally counted in sets, not reps.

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

For a muscle group with a small real-world candidate pool (e.g. "lower back"
has only a couple of eligible exercises app-wide once niche/duplicate
variants are excluded — see §6 item 1), that fallback can still come up
empty two swaps in: the same-tier subset is non-empty but every member of it
fails the equipment/dislike filter, so `candidatePool` never widens to the
full pool even though a different-tier candidate there would pass. Rather
than surface `NoReplacementAvailableError` in that case, `swapWorkoutExercise`
falls back to `workoutExercises.originalExerciseId` — the exercise this slot
was first assigned when the row was created, tracked separately from
`exerciseId` and never touched by later swaps — cycling back to it instead of
dead-ending. Only when that's already the exercise showing (nothing left to
offer) or the row predates the `originalExerciseId` column (pre-migration
rows, null) does the error still surface.

Two entry points: a standalone **swap** button on each exercise card in the
active workout screen, and the exercise detail screen's **dislike** button —
disliking an exercise in the *active* session both hard-excludes it going
forward and immediately swaps it in the current session.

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

**Rep ranges now read `users.goal`.** Previously `goal` only fed `goalFit`
(*which* exercises); `BASE_SETS_REPS` ignored it, so every goal got the same
hypertrophy-shaped rep range. `BASE_SETS_REPS` is now keyed
`Goal → FitnessLevel → mechanic` (the `hypertrophy` column is numerically
unchanged from before, so the onboarding-default goal shows no behavior
change; strength = low reps near maximal intensity, endurance = high
reps/lower load).

**Rest duration is a flat 60s**, regardless of goal or mechanic —
`restDuration.ts`'s `estimateRestSeconds()`. A goal/mechanic-aware table
(strength/hypertrophy/endurance × compound/isolation, strength+compound up
to 180s) was tried and reverted per user feedback 2026-07-26: a 3-minute
rest timer read as broken/unfinished rather than intentional, so simplicity
won out over the exercise-science case for longer strength rests.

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
`'active'`, nothing for `'none'`. The same two ingredients that feed this
gate — weekly volume-vs-landmark status (§1g) and per-compound-exercise 1RM
trend — are also reshaped for direct display (not just a binary gate) on the
**Progress trends** screen pushed from Profile (2026-08-09,
`app/profile/trends.tsx`, `src/features/progress/api.ts`'s
`getVolumeTrend`/`getStrengthTrends`) — see PRODUCT.md "Progress trends".

**Multipliers, only while `'active'`** (bigger, planned cuts, so
multiplicative rather than additive):
- `DELOAD_SET_MULTIPLIER` (0.6×) — applied after the additive age/volume
  stack in `estimateTargetSetsReps`, floored at 1 (feedback no longer feeds
  this stack — see §1b).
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
- **Manual review** (`manual_review`): a curated per-id override — see §6
  item 2 for the 2026-07-26 full pool review.

Validated: **341/873 remain in pool**, 532 excluded (254 category, 67
technical, 11 odd-object, 3 partner, 197 manual_review — see §6 item 1 for
the 2026-07-25 human-review additions and §6 item 2 for the 2026-07-26 full
pool review on top of the original rules above). `poolExercises(enriched)`
returns the selectable set. Note: `priority` (§6 item 2) and pool membership
are classified independently — a `manual_review` exclusion doesn't imply a
particular priority, and vice versa.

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
- **Pool exclusion** (§2a) — 341/873 selectable, 44/45 staples survive (see
  §6 item 2 for the one exclusion).
- **Push/Pull/Legs rotation + 5–7 exercise volume** (§1a).
- **Session feedback autoregulation + trend smoothing** (§1b).
- **Exercise substitution (swap)** (§1c).
- **Gender & age wired into selection/sets/weight** (§1d).
- **Per-exercise weight progression from logged history** (§1e) — `latestSessionSets`
  pulled out as a pure, unit-tested function.
- **Goal-driven rep ranges/rest, three-tier exercise feedback** (§1f).
- **Muscle-group recovery + MEV/MAV/MRV volume landmarks** (§1g) —
  re-validated against the "recency/temperature tuning" dominance simulation
  and the pool (§2a) after landing, since `recoveryFit` touches
  `scoring.ts`'s core scoring path.
- **Rule-based deload detection** (§1h) — migration `0011_ambitious_wrecker.sql`.
- **Today's-plan muscle recovery status** (§7b) — `TodayPlanCard` on Home
  surfaces recovering/fatigued muscles from the day's own rotation entry.

All covered by unit/integration tests (`__tests__/`) — `scoring.test.ts`,
`weightEstimation.test.ts`, `volumeLandmarks.test.ts`, `deload.test.ts`,
`muscleHeatmap.test.ts`, `restDuration.test.ts`, `enrichment.test.ts`,
`seed-enrichment.integration.test.ts`, `workoutApi.test.ts` (against a real
in-memory SQLite DB), `date.test.ts`.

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

1. ~~Human review never happened~~ — **resolved (2026-07-25).** Reviewed all
   422 relevant exercises (45 `STAPLES` + 88 pooled `priority: 1` + 289
   excluded) via a one-off HTML survey artifact generated from the real
   `enrichAll()` output, plus 18 real generated sessions (`startWorkoutSession`)
   across 6 varied profiles (level × goal × gender). 42/422 disagreements
   surfaced concrete fixes, all applied to `enrichment.ts`:
   - `'bands'` removed from `KEEP_EQUIPMENT` — band-equipment exercises are
     overwhelmingly prehab/activation work (Monster Walk, Band Hip
     Adductions, rotator-cuff band work), not main-session material; letting
     them sit at priority 2 meant they competed for real workout slots (e.g.
     Monster Walk was picked, and flagged as unwanted, in 5 of 6 reviewed
     leg-day sessions).
   - `classifyExclusion` extended: accommodating-resistance lift variants
     (name contains "with bands" / "with chains" / "reverse band" — 26
     exercises, duplicate a plain lift already in the pool), kettlebell-flow
     skill moves (windmill/pirate ship/seesaw press/pistol squat), `'chain'`
     added to `ODD_OBJECT_NAME`, plus a small curated list for one-off cases
     (extreme unilateral variants, Handstand Push-Ups, etc.) — see
     `CURATED_TECHNICAL` and its comment in `enrichment.ts` for the full
     reasoning per exercise. Pool exclusions: 289 → 335/873.
   - `STAPLES`: removed `Barbell_Glute_Bridge` (redundant with
     `Barbell_Hip_Thrust`, same pattern, less range of motion) and
     `Front_Barbell_Squat` (redundant with `Barbell_Squat`/`Barbell_Full_Squat`);
     added `Hyperextensions_Back_Extensions` under back. 45 → 44 staples.
   - **Follow-up (2026-07-25, same day)**: reviewers also flagged ab/core
     exercises (`Hanging_Leg_Raise`, `Knee_Hip_Raise_On_Parallel_Bars`,
     `Hanging_Pike`) as staple-worthy, but `abdominals` wasn't a muscle group
     in `MUSCLE_GROUP_ROTATION` at all — promoting them would've been
     cosmetic only. Resolved by adding `abdominals` to the Push rotation
     entry (rotation.ts) and promoting `Hanging_Leg_Raise` to `STAPLES` (the
     other two left out as near-duplicates, same reasoning as the glute-bridge/
     front-squat removals). 44 → 45 staples net. See rotation.ts's comment for
     why Push specifically (no strong synergist link either way — arbitrary
     but had to land somewhere without adding a 4th rotation entry).
     `abdominals` already had a volume-landmark size tier
     (`volumeLandmarks.ts`) and tolerated a null pattern/region gracefully
     (same fallback as the ~14 already-untagged exotic movements) — genuinely
     just missing from rotation, nothing else needed changing.
   - **Follow-up (2026-07-25, same day)**: explicit product decision to go
     further than pool-exclusion for strongman, olympic weightlifting, and
     "technically complex" lifts — remove them from the seeded database
     entirely rather than keep them browsable-but-unselectable like
     stretching/cardio/plyometrics. `shouldRemoveFromDatabase()` in
     `enrichment.ts` covers both DB `category` values (strongman, olympic
     weightlifting — 56 exercises) and every `technical_lift`-reason exercise
     (67 — olympic-style lifts by name, accommodating-resistance variants,
     kettlebell-flow, the curated list), wired into `seed.ts` so `exercises`
     and `exercise_muscles` never get those 123/873 rows at seed-insert time.
     Deliberately *not* implemented by filtering `scripts/generate-exercise-
     seed.mjs`'s output — that would need a full `seed:fetch` re-run; doing
     it in `seed.ts` instead needs no regeneration and takes effect on the
     next fresh install or dev DB reset (see `reset_local_dev_db` procedure).
     Only applies going forward: doesn't retroactively delete rows from an
     already-seeded install (`seedDatabase` no-ops if `exercises` is
     non-empty).
2. **Full manual review of the rotation pool — resolved (2026-07-26).** User
   reviewed all 538 pool exercises by hand via a generated HTML tool
   (`scripts/generate-exercise-review.ts`), assigning each a decision —
   priority 1 / priority 2 / exclude from rotation — independent of the
   algorithmic `priority`/`STAPLES` classification. 536/538 decided (2 left
   undecided, keep their algorithmic result: `Decline_Reverse_Crunch`,
   `Wind_Sprints`). Decisions captured in
   `scripts/exercise-review-2026-07-26.json`, compiled by
   `scripts/apply-exercise-review.ts` into
   `src/db/seed/manualReview.generated.ts` (`MANUAL_EXCLUDED` /
   `MANUAL_PRIORITY`), which `classifyExercise()` layers on top of the
   existing rules with unconditional precedence (see its docstring in
   `enrichment.ts`).
   - 197 exercises newly excluded from the pool (`excludeReason:
     'manual_review'`) — kept in the DB/browsable, same as other pool
     exclusions. Pool: 538 → 341.
   - 339 priority overrides from the review (68 → priority 1, 271 →
     priority 2). **Follow-up (same day)**: explicit decision to keep the
     45 `STAPLES` at priority 3 regardless of what the review graded them
     — `classifyExercise()` special-cases `STAPLES` to win outright over
     `MANUAL_PRIORITY`, so priority and pool membership are independent
     axes: a staple's *priority* always stays 3, but its *pool membership*
     still follows the reviewer's call (`Barbell_Hip_Thrust` — the one
     staple graded "exclude" — is out of the pool despite being priority
     3). Net: 44/45 staples in the pool at priority 3, 1 excluded (still
     priority 3, just moot for scoring); the 339 overrides apply to the
     other, non-staple pool exercises (297 of them after removing the 44
     staple entries that got overridden then re-won).
   - Does **not** retroactively update an already-seeded install, same
     caveat as item 1's DB-removal change — needs a fresh install or dev DB
     reset (`reset_local_dev_db` procedure).
   - The local/remote image-bundling split (`scripts/generate-exercise-
     seed.mjs`'s own `STAPLES` duplicate, `imageMap.generated.ts`) needed no
     changes from this review — `STAPLES` priority is preserved regardless of
     pool membership, so the bundled set already matched `STAPLES`. The
     *committed* `imageMap.generated.ts` had separately drifted from an
     earlier `STAPLES` edit (2026-07-25) until a regeneration fixed it
     2026-08-07 — see ROADMAP.md's Stage 5 entry.
3. **`goalFit`/`levelFit` are constant stubs** — directionally reasonable,
   never calibrated against training literature or outcome data.
4. ~~Equipment hard-filter no-op~~ — **resolved.** `user_equipment` table +
   profile chip picker; zero rows still means "every equipment type
   available" (no regression for existing installs).
5. ~~Recency-length constants duplicated~~ — **resolved.** `RECENT_SESSIONS_TO_EXCLUDE`
   now `= RECENCY_HISTORY_LENGTH`, imported from `scoring.ts`.
6. ~~Zero test coverage for `workout/api.ts`~~ — **resolved.** Runs against
   a real in-memory SQLite DB (`__tests__/testUtils/dbClient.ts`). Surfaced
   and fixed a real tie-break bug (`orderBy(desc(startedAt))` queries had no
   secondary sort key; added `desc(id)` everywhere "most recent" matters).
7. **~14–17 pooled exercises have `pattern: null`** (exotic movements) —
   MMR diversity falls back to force + muscle overlap. Optional cleanup.
8. **`similarity()` is rule-based, not semantic** — could use embeddings
   post-MVP. Deliberately deferred.
9. **Feedback autoregulation thresholds are uncalibrated** (§1b) — initial
   guesses, not tuned against outcome data.
10. **Gender/age constants are uncalibrated literature midpoints** (§1d).
11. **`estimateProgressedWeightKg`'s Epley projection is unpersonalized**
    (§1e) — single most recent session only, "best set" over e.g. an
    average is unvalidated, and Epley is known less accurate at very low
    reps or near-failure sets.
12. **Volume/recovery/deload constants are uncalibrated** (§1g/§1h) —
    `RECOVERY_PENALTY_WEIGHT`, the size-tier MEV/MAV/MRV numbers, and every
    `DELOAD_*` threshold are literature-adjacent guesses, same caveat as
    items 3/9/10.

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

### 7b. Muscle heatmap UI — done (2026-08-07), scoped to `TodayPlanCard`

A first attempt (Home-screen card of flat `Pill` chips, one per muscle,
"Chest · Fresh", across all 13 muscle groups) was reverted for reading as a
visually noisy wall of same-colored chips — worst for a new user, where all
13 muscles show identical "Fresh" and the card was just 13 repeated green
pills with zero information density.

Rebuilt scoped to **just the day's own rotation muscles (3, or 4 with
`abdominals` on Push)**, inside the existing `TodayPlanCard` on Home, instead
of a standalone 13-muscle card or a body-map silhouette:
`src/features/workout/muscleHeatmap.ts`'s `buildMuscleHeatmap` classifies
each of `previewNextRotation`'s muscle names into `'fresh' | 'recovering' |
'fatigued'` off the existing `getMuscleGroupRecoveryContext` fatigue value
(tertile split — `RECOVERING_THRESHOLD`/`FATIGUED_THRESHOLD`, an
uncalibrated first guess like every other constant in §6).
`previewNextRotation` now returns `muscleStatus: MuscleHeatmapEntry[]`
alongside `muscleNames`. `orderMuscleNamesByStatus` reorders the pills for
display — fresh muscles first, recovering/fatigued pushed to the end — so
the exceptions don't crowd out the plain ones ahead of them.

**What actually fixed the noise problem, not just the scoping:** `'fresh'`
still renders as the same plain neutral `Pill` as before this feature
existed — the status word is only appended (`"Chest · Recovering"`,
warning/danger `Pill` tone) for the two *exception* buckets. A fresh
install's card is byte-for-byte what it was before; existing users only see
new information exactly when it's actionable. New `warning`/`danger` `Pill`
tones and `colors.warning`/`warningMuted`/`dangerMuted` theme tokens (WCAG
text contrast checked against `colors.surface`, all ≥ 6.2:1) support this.
Weekly volume status (MEV/MAV/MRV) was deliberately left out of this pass to
keep the signal to one dimension — recovery is the more directly actionable
"should I expect this to feel off today" signal for a same-day plan card.

**Status:** shipped — `muscleHeatmap.test.ts` (pure) +
`workoutApi.test.ts`'s `previewNextRotation.muscleStatus` describe block
(integration, real DB).
