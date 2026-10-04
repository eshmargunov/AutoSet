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

When a group's slot count is `>= 2`, `pickForGroup` reserves one of those
slots for a `mechanic: 'isolation'` candidate before running the normal MMR
draw for the rest — otherwise the flat compound bonus below makes an
isolation exercise tied at the same priority nearly unreachable (ALGORITHM.md
§6 item 15).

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
   Degrades gracefully if a session's pools genuinely can't reach 2 (e.g. a
   thin group with no staple candidate at all — historically adductors/
   abductors, before §1a's pool-merge folded them into glutes) — no error,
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

This is the **default** plan (`users.workout_mode = 'rotation'`); §1i covers
the full-body alternative for lifters training about once a week, where this
rotation would leave each muscle group three weeks between sessions.

`src/features/workout/rotation.ts`'s `MUSCLE_GROUP_ROTATION` groups by
**movement pattern**, not raw body part — shoulders sit on Push (heavily
recruited by bench/overhead press), not Legs:

| Day | DB muscle-group tags | Count |
|---|---|---|
| Push | chest, shoulders, triceps | 3 |
| Pull | lats, middle back, lower back, biceps | 4 |
| Legs | quadriceps, hamstrings, glutes, calves | 4 |

adductors/abductors used to be their own Legs tags (6 total) — each
guaranteed one exercise every session via `distributeExerciseCounts`, but
each had only one pool-eligible exercise app-wide after exclusions
(`Thigh_Adductor`/`Thigh_Abductor`), so that guaranteed slot made both
appear in literally every Legs session. Folded into glutes' pool instead
(`MUSCLE_GROUP_POOL_MERGES` in `rotation.ts`, applied in `api.ts`'s
`buildSessionComposition` and `swapWorkoutExercise`) so they compete with
the rest of the glutes pool for a slot rather than owning one — see §6 item
13 for the incident this fixed. They keep their own weekly-volume landmark
tracking regardless (`getWeeklyVolumeByMuscleGroup` reads from logged sets'
actual primary-muscle tags, not from which rotation slot picked them).

**Why PPL:** training a muscle 2×/week beats 1×/week at equal weekly volume
for hypertrophy (Schoenfeld et al. 2016 and follow-ups) — better than a
classic 5-day bro split. A 3-entry rotation delivers this naturally: used
~6×/week it's 2×/week per muscle; used ~3×/week it's still a clean 1×/week
full-body floor.

`api.ts`'s `determineNextRotationEntry` finds which entry the most recent
**completed** session best overlaps muscle-group-wise, then advances
(wrapping). No completed session yet → defaults to Push. A skipped/reordered
session just shifts the rotation, no calendar state to desync. Sessions built
by the full-body plan are excluded from that lookup (§1i) — they overlap all
three entries equally and would otherwise resolve the cycle arbitrarily.

### Session volume: always 5–7 exercises total

(In rotation mode. Full-body sessions use a fixed budget of 9 — §1i.)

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

## 1i. Full-body plan (the once-a-week case)

`users.workout_mode` picks which plan generates sessions: `rotation`
(default, §1a's Push/Pull/Legs) or `full_body`. A **"Workout plan" toggle**
on the Profile screen's Training section is the only way it changes, and it
applies to **new sessions only** — each session stores the plan it was built
with (`workout_sessions.mode`).

**Why it exists.** The rotation advances off completed-session history with
no calendar state (§1a), which is what makes it robust to skipped sessions —
but also means nothing in the data distinguishes a lifter training six times
a week from one training once. At one session per week, PPL gives each muscle
group **one session every three weeks**: far below MEV (8 weekly sets for a
large muscle at intermediate, see `volumeLandmarks.ts`), i.e. a stimulus that
barely counts. A whole-body session is the right structure at that frequency,
so this is a user choice rather than something inferred.

### It is not a fourth rotation entry

Two independent reasons:

1. `determineNextRotationEntry` advances through `MUSCLE_GROUP_ROTATION`
   cyclically, so a fourth `full_body` entry would come up once every four
   sessions — the opposite of the point.
2. `distributeExerciseCounts` can't allocate it. It spreads a `[5, 7]` budget
   evenly across the entry's muscle-group tags; for the 12 tags a whole-body
   session touches it computes `base = floor(7/12) = 0` and hands the whole
   budget to the **first 7 tags in the array**, silently dropping the last 5
   (every leg tag, in rotation order). No even per-tag split can cover the
   body in a sane number of exercises.

### Slots by movement pattern, not by muscle tag

`rotation.ts`'s `FULL_BODY_SLOTS` is one flat, ordered list: six compound
slots that cover the body, then a ranked residual queue. A slot draws from
its muscle groups' combined primary-muscle pool, narrowed to its `patterns`
(the `pattern` enrichment field, `taxonomy.ts`).

| # | Slot | Patterns | Pool |
|---|---|---|---|
| 1 | squat | `squat`, `leg_press`, `lunge` | quadriceps |
| 2 | hinge | `hip_hinge`, `hip_thrust` | hamstrings, glutes |
| 3 | horizontal press | `horizontal_press`, `incline_press`, `decline_press` | chest |
| 4 | vertical pull | `vertical_pull` | lats |
| 5 | overhead press | `overhead_press` | shoulders |
| 6 | horizontal pull | `horizontal_pull` | middle back, lats |
| 7+ | residual queue | — (by muscle group) | abs → biceps → triceps → calves → side delts |

There is no seventh fundamental pattern; a larger budget buys residual
isolation slots, not another compound. The residual **order is the decision**
about what gets direct work: the six compounds give abs nothing and the arms
only synergist work, while calves and side delts — genuinely uncovered too —
lose the tie-break for being small. Residual slots select by muscle group
rather than pattern because abs legitimately carry `pattern: null`
(`enrichment.ts`'s `PATTERNED_MUSCLES`), so a pattern filter can't see them.

**Budget: `FULL_BODY_SESSION_EXERCISES = 9`** (vs. `[5, 7]` for rotation) —
six compounds plus three residuals.

**Degradation.** `patterns` is a preference, not a filter: if nothing
survives it (a user with no barbell or rack has no squat-pattern exercise at
all), the slot falls back to its muscle group's whole pool, so it still
trains quads. If even that is empty, the slot contributes nothing and the
budget passes down the queue to the next residual — so the session comes back
at full size wherever the catalog allows it, instead of losing an exercise.

### What the full-body path deliberately skips

- **The staple quota.** `enforceStapleCount` targets *exactly*
  `TARGET_STAPLE_COUNT = 2` staples. A full-body session's compound slots are
  squat/hinge/press/pull movements, i.e. mostly priority-3 `STAPLES` by
  construction, so that pass would **swap the big basics out** for non-staple
  alternatives. `finalizeFullBodyComposition` replaces it: slot order, with
  `ALWAYS_LAST_MUSCLE_GROUPS` (abs) still forced to the end.
- **"Staples first" ordering**, for the same reason — slot order *is* the
  session plan (heaviest compounds first), and sorting by staple-ness could
  put a staple curl ahead of the squat.
- **The under-MEV set bonus.** A once-a-week session is permanently under MEV
  for every muscle group, so `VOLUME_SET_ADJUSTMENT`'s `+1` (§1g) would apply
  to all nine exercises every single session. Stacked with the larger
  exercise count that is 6×5 + 3×4 = **42 sets ≈ 63 min** by
  `estimateSessionMinutes` *before* warm-ups or transitions. The full-body
  path passes `volumeStatus: null` instead: at nine exercises the volume
  comes from the exercise count (6×4 + 3×3 = 33 sets ≈ 50 min).

The rest of the algorithm is untouched — `scoreExercise`, softmax sampling,
MMR, recency/recovery penalties, preferences and equipment filtering all run
exactly as in rotation mode, just per slot with `count: 1`.

### Consequences elsewhere

- **Session muscle groups** are derived from the picks' own primary muscles,
  not the slot template (a hinge slot can land on a glute-primary movement),
  so history and `swapWorkoutExercise` see what was actually trained.
- **Labelling.** `sessionPlanKey(session)` reads `mode` first and only falls
  back to `matchRotationKey`; without it every full-body session renders as
  "Push" (4/4/4 overlap, first-best tie-break).
- **Rotation continuity.** `determineNextRotationEntry` filters to
  `mode = 'rotation'`, so flipping the toggle off resumes Push/Pull/Legs from
  the last session that was actually part of it.
- **Weekly consistency highlight** uses `goalPerWeek = 1` for a full-body
  session instead of `MUSCLE_GROUP_ROTATION.length` (3), keyed off the
  finished session's own mode.
- **MEV/MAV/MRV display** (`app/profile/trends.tsx`) keeps measuring against
  the rotation-sized weekly landmarks — they are *not* rescaled — but in
  full-body mode the "add a set or two to these groups" recommendation is
  replaced by a note explaining that being under target is expected at this
  frequency. Advice the user can't act on is worse than no advice.
- **Home hero** shows six coarse body regions (`FULL_BODY_DISPLAY_CLUSTERS`,
  reusing the Exercises filter sheet's `catalog:muscleClusters.*` labels)
  rather than naming nine muscle groups, and collapses recovery exceptions
  into a single count — naming all nine is the same "wall of identical chips"
  §7b reverted. The "Why this workout" sheet's page 1 drops the cycle diagram
  and per-day rest list (both rotation-specific) for a description of the
  plan.
- **Deload**: the volume rule (`isMajorityOverMrv`) can never fire in
  full-body mode; the feedback-streak and 1RM-regression rules work normally.

**Honest expectation**: at one session a week, full body is the best
available structure, not a route to fast progress — maintenance plus slow
gains on the compounds (more for a beginner). The app says so rather than
letting permanently-under-MEV metrics read as "you're doing it wrong".

**Status:** shipped 2026-10-04 — `rotation.test.ts` (slot template,
`sessionPlanKey`), `scoring.test.ts` (`finalizeFullBodyComposition`),
`workoutApi.test.ts`'s `full-body plan` describe (integration, real DB:
budget, persisted mode, pattern coverage, set targets, pattern fallback, slot
degradation, rotation continuity, consistency goal).

**Not built (deliberately):** A/B variants of the template (alternating
squat/horizontal-press and hinge/vertical-press emphasis), which would also
cover 2×/week properly — the slot machinery already supports it, but
distinguishing variant A from B in history needs a variant key on the session
row, since their muscle groups are identical. Frequency-scaled volume
landmarks are the other open follow-up.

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

Validated: **343/873 remain in pool**, 530 excluded (254 category, 67
technical, 11 odd-object, 3 partner, 195 manual_review — see §6 item 1 for
the 2026-07-25 human-review additions and §6 item 2 for the 2026-07-26 full
pool review on top of the original rules above; §6 item 14 for why
`manual_review` dropped from 197 to 195). `poolExercises(enriched)`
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
- **Pool exclusion** (§2a) — 343/873 selectable, 45/45 staples survive (see
  §6 item 14 — the last excluded staple, Barbell_Hip_Thrust, was re-included
  2026-08-25, along with the also-excluded Barbell_Glute_Bridge).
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
13. ~~adductors/abductors appeared in literally every Legs session~~ —
    **resolved (2026-08-25).** User feedback after 3 weeks of daily use: the
    same two exercises (`Thigh_Adductor`, `Thigh_Abductor`) showed up in
    every single Legs session. Root cause: `MUSCLE_GROUP_ROTATION`'s Legs
    entry gave adductors/abductors each their own rotation slot (6 tags
    total), and `distributeExerciseCounts` guarantees every slot at least 1
    exercise — but after excluding stretches/plyometrics/manual-review
    exclusions (item 2 above), each tag was down to exactly **one**
    pool-eligible exercise app-wide, so the guaranteed slot + single
    candidate combination made selection 100% deterministic, not a scoring
    or "important exercise" effect. Fixed by dropping both from
    `MUSCLE_GROUP_ROTATION`'s Legs entry and folding their pools into
    glutes' instead (`MUSCLE_GROUP_POOL_MERGES`/`resolvePoolGroupNames` in
    `rotation.ts`, consumed by `api.ts`'s `buildSessionComposition` and
    `swapWorkoutExercise`) — see §1a. They now compete for a slot instead of
    owning one outright (glutes' own pool-eligible count was thin too at the
    time — see item 14); weekly volume tracking for both is unaffected since
    it reads from logged sets' actual muscle tags, not rotation-slot
    membership.
14. ~~Step-up with Knee Raise appeared in every Legs session~~ — **resolved
    (2026-08-25), same-day follow-up to item 13.** Same user, same 3-week
    report: `Step-up_with_Knee_Raise` showed up 3/3 sessions. Different root
    cause this time — not a single-candidate pool, but a **thin pool +
    scoring bias**: `glutes` (DB muscle group 8) has 22 primary-tagged
    exercises, but the 2026-07-26 manual review (item 2) excluded 19 of
    them, leaving only 3 pool-eligible — `Butt_Lift_Bridge` (isolation),
    `Leg_Lift` (isolation), `Step-up_with_Knee_Raise` (**compound**). Both
    barbell hip-thrust variants were among the 19 excluded, including
    `Barbell_Hip_Thrust` itself — one of the 45 curated `STAPLES`, priority
    3 regardless (`classifyExercise` computes `priority` before checking
    `MANUAL_EXCLUDED`), just unavailable for selection. With the only two
    isolation alternatives lacking `scoreExercise`'s compound bonus,
    Step-up won the temperature-0.2 softmax draw for the glutes slot most
    of the time — not deterministic like item 13, but heavily favored by a
    3-candidate pool with exactly one compound option. Fixed by changing
    `Barbell_Hip_Thrust`'s decision in
    `scripts/exercise-review-2026-07-26.json` from `excluded` to
    `priority1` (moot for its actual priority — STAPLES membership already
    forces 3 — but keeps the source-of-truth JSON and the regenerated
    `manualReview.generated.ts` honest) and regenerating
    `manualReview.generated.ts` via `scripts/apply-exercise-review.ts`.
    `Barbell_Glute_Bridge` (also excluded that review, as a near-duplicate
    of hip thrust per item 1 — same pattern, less range of motion) was
    initially left excluded on the reasoning that it'd just add a
    near-duplicate rather than real variety, but the user asked for it back
    too as a same-day follow-up — given priority1 (not a staple; demoted
    from `STAPLES` in item 1 specifically for the hip-thrust redundancy,
    but that's a priority/curation call, independent of whether it's
    pool-eligible at all). Pool: 341 → 343/873; `manual_review` exclusions:
    197 → 195; glutes' pool-eligible count: 3 → 5 (7 combined with item 13's
    adductors/abductors merge) — `Barbell_Hip_Thrust`/`Barbell_Glute_Bridge`
    now give the glutes slot two real hip-hinge compound options alongside
    `Step-up_with_Knee_Raise`, not just one. No image-map change needed for
    either — `Barbell_Hip_Thrust` was already in `STAPLES` and thus already
    locally bundled regardless of pool membership (see item 2's note on the
    two axes being independent); `Barbell_Glute_Bridge` loads remotely like
    any other priority 1-2 exercise. `__tests__/enrichment.test.ts`'s
    old regression test for "a manually-excluded STAPLES id still reports
    priority 3" depended on this exact case being the one real example in
    the data; replaced with a positive invariant ("no staple exercise is
    excluded from the pool") that would catch a future recurrence instead.
15. ~~Leg_Extensions/Lying_Leg_Curls never once appeared~~ — **resolved
    (2026-08-26), same investigation thread as items 13/14.** Same user:
    `Leg_Extensions` (quadriceps, isolation, `STAPLES`) and `Lying_Leg_Curls`
    (hamstrings, isolation, `STAPLES`) never appeared once in 3 weeks of
    daily use, despite priority 3 and no exclusion. Equipment
    (`availableEquipment`) and per-exercise dislikes were both confirmed
    not at fault — a third, more fundamental cause: `scoreExercise` gives a
    flat `+0.5` bonus for `mechanic === 'compound'` (ALGORITHM.md's scoring
    inputs). Quadriceps' `STAPLES` pool has 4 compound exercises
    (`Barbell_Squat`, `Barbell_Full_Squat`, `Dumbbell_Lunges`, `Leg_Press`,
    all score 3.8) and 1 isolation (`Leg_Extensions`, score 3.2); hamstrings
    has 2 compound (`Romanian_Deadlift`, `Stiff-Legged_Barbell_Deadlift`,
    3.8) and 2 isolation (`Lying_Leg_Curls`, `Seated_Leg_Curl`, 3.2). At the
    default `temperature=0.2`, that 0.6-point gap is enough for compound to
    win the softmax draw ~98% of the time (measured via 2000-draw Monte
    Carlo: `Leg_Extensions` won 26/2000, `Lying_Leg_Curls` 52/2000) — over
    6–9 leg sessions in 3 weeks, close to a 90%/80% chance of literally zero
    appearances. Not a data/pool bug like items 13/14 — a genuine
    consequence of the documented compound-bonus + low-temperature design,
    which is otherwise reasonable (compounds *should* usually win) but
    leaves same-priority isolation staples essentially unreachable whenever
    a compound alternative exists in the same pool. Fixed in `pickForGroup`
    (scoring.ts): when a muscle-group slot has `count >= 2`, one slot is now
    reserved for an isolation-mechanic candidate (picked via the same
    MMR/softmax draw, just restricted to `mechanic === 'isolation'`
    candidates) before the remaining `count - 1` slots run the normal
    unrestricted draw; groups with no isolation candidate at all fall
    through unchanged. Verified: `Leg_Extensions` now appears in 496/500
    simulated quadriceps count=2 draws.

    **Correction (same day, caught when the user asked whether this also
    covers chest/back/arms):** the original version of this entry claimed
    quadriceps was the *only* `count >= 2` slot app-wide — wrong; every
    current rotation entry has exactly 4 DB muscle-group tags today (Push:
    chest/shoulders/triceps/abdominals; Pull: lats/middle back/lower
    back/biceps; Legs: quadriceps/hamstrings/glutes/calves), and
    `distributeExerciseCounts(4)` = `[2, 1, 1, 1]` for all three — so
    **chest** (Push index 0) and **lats** (Pull index 0) have *always* had 2
    slots, same mechanism, predating today's fix entirely. The reservation
    fix therefore already applies to chest and lats too, not just legs:
    chest's own staples are all-compound (`Barbell_Bench_Press`,
    `Incline_Dumbbell_Press`, etc. — zero isolation staples), same for lats
    (`Pullups`, `Chin-Up`, `Wide-Grip_Lat_Pulldown`), but both have real
    non-staple isolation candidates in the pool (chest: `Butterfly`,
    `Cable_Crossover`, `Dumbbell_Flyes`, `Incline_Cable_Flye`,
    `Cable_Iron_Cross`, `Low_Cable_Crossover`, priority 1-2; lats:
    `Straight-Arm_Pulldown`, `Rope_Straight-Arm_Pulldown`,
    `Cable_Incline_Pushdown`, priority 2) — the reservation draws among
    those instead of leaving them permanently outcompeted by 6 (chest) or 3
    (lats) all-compound staples. Middle back / lower back / shoulders /
    triceps / biceps (and hamstrings/glutes/calves) all stay at `count = 1`
    — none of them are their entry's array-index-0 remainder recipient — so
    they're unaffected the same way hamstrings is: reserving a slot at
    `count = 1` would mean *always* isolation there instead of balancing it,
    which nobody asked for. New tests in `__tests__/scoring.test.ts`'s
    `pickForGroup > isolation-slot reservation (count >= 2)` block.
16. ~~Pull day's biceps slot only ever showed "Preacher_Curl" or
    "Drag_Curl"~~ — **resolved (2026-09-19), same user, new mechanism (not
    items 13-15's).** Biceps has 4 `STAPLES` (priority 3) plus ~36 other
    pool-eligible candidates — a large, varied pool. Equipment and
    per-exercise dislikes were both already ruled out by this point in the
    thread. Root cause: `enforceStapleCount` (the `TARGET_STAPLE_COUNT = 2`
    corrective pass, item in the section comment above item 13) picked its
    swap-in/swap-out replacement via `.sort((a,b) => scoreExercise(b,ctx) -
    scoreExercise(a,ctx))[0]` — a strict greedy best-score pick, the one
    place in the whole selection pipeline that wasn't a softmax draw. Pull
    sessions reliably hit 2 staples from `lats` + `middle back` alone
    (`middle back`'s pool has zero isolation `STAPLES` at all, so its slot
    is staple-or-nothing) before biceps is even considered, so biceps'
    own likely-staple pick is consistently the "excess" one swapped back
    down. Among biceps' non-staple candidates, `Drag_Curl` is the *only*
    compound-mechanic exercise, so `scoreExercise`'s `+0.5` compound bonus
    makes it the single strict highest scorer under every goal
    (2.6 vs. 2.2 for ~15 tied isolation candidates including
    `Preacher_Curl`) — greedy `.sort()[0]` therefore picked it essentially
    every time a swap triggered, with `Preacher_Curl` (first among the tied
    2.2s in stable-sort order) surfacing only on the sessions where
    `Drag_Curl`'s own recency penalty (`RECENCY_PENALTY`, item in
    scoring.ts) had just dropped it below 2.2. A 30+ exercise pool
    collapsed to exactly 2 reachable outcomes. Fixed by replacing both
    `.sort()[0]` picks in `enforceStapleCount` (swap-in when short of the
    target, swap-out replacement when over it) with `softmaxSample` at the
    same default temperature (0.2) `pickForGroup` uses — `finalizeSessionComposition`
    now takes an optional `PickOptions` (`temperature`/`rng`) and forwards
    it, mirroring `pickForGroup`'s own signature, so tests can inject a
    seeded rng the same way. *Which slot* gets swapped first stays a
    deterministic worst-score choice on purpose (minimizing damage to the
    session isn't a place variety is wanted); only *which candidate* fills
    it is now randomized. New test in `__tests__/scoring.test.ts`'s
    `finalizeSessionComposition` block ("excess-staple replacement is a
    softmax draw, not always the single best-scoring candidate") — 200
    seeded runs against a pool shaped like the real one (one outlier
    slightly ahead of several tied candidates) must produce more than one
    outcome while keeping the outlier reachable.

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
