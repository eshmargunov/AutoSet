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
`workout_sessions.feedback` (migration `0005_loose_blink.sql`). A
**recency-weighted trend across the last few completed sessions'** ratings
(`scoring.ts`'s `smoothFeedback`, see below) feeds back into the *next*
session as an autoregulation signal, on the same three axes the rest of this
document already covers:

| Signal | Where | Effect |
|---|---|---|
| Exercise selection | `scoring.ts`'s `scoreExercise`, via `WorkoutContext.recentFeedback` | `FEEDBACK_COMPOUND_BIAS` nudges the compound-exercise bonus: `poor` (−0.3) leans toward lower-fatigue isolation work, `excellent` (+0.3) leans further into compounds, `average`/no rating yet is a no-op. |
| Target sets | `weightEstimation.ts`'s `estimateTargetSetsReps` | `FEEDBACK_SET_ADJUSTMENT` shifts the base set count by −1 / 0 / +1, floored at 1 set. |
| Starting weight | `weightEstimation.ts`'s `estimateStartingWeightKg` / `estimateProgressedWeightKg` | `FEEDBACK_WEIGHT_MULTIPLIER` scales the estimate by 0.9× / 1× / 1.05× — applied on top of whichever of the two estimators is in play, see §1e. |

**Trend smoothing** (`scoring.ts`'s `smoothFeedback`, resolves the tech-debt
item formerly at §6 item 8): rather than reading only `ratings[0]` (the single
most-recent session), the last `RECENCY_HISTORY_LENGTH` (3) completed
sessions' ratings are mapped to a score (`poor: -1, average: 0, excellent: 1`),
recency-weighted (`FEEDBACK_TREND_WEIGHTS = [0.5, 0.3, 0.2]`, newest first,
renormalized when fewer than 3 rated sessions exist), and bucketed back to
`poor`/`average`/`excellent` at a `±1/3` threshold — so every existing
consumer above keeps working with the same tri-state type, only *which*
rating it receives changed. Unrated sessions (`feedback === null`, e.g. the
user skipped the summary prompt) are dropped before weighting rather than
counted as a neutral `average` data point. A single available rating
reproduces the old single-session behavior exactly. Concretely: a lone recent
`poor` after two `excellent` sessions now settles on `average` instead of
flipping the whole next session to `poor` — a short bad streak still needs to
be a streak, not one noisy data point, to move the signal.

`api.ts`'s `buildWorkoutContext` computes this once (reusing the same
`RECENT_SESSIONS_TO_EXCLUDE`-limited query already fetched for the exercise-
recency penalty, see §1) and threads it through `ctx.recentFeedback` for both
selection (`pickForGroup`) and target calculation (`targetsFor`), so
`startWorkoutSession` and `swapWorkoutExercise` apply the same trend
consistently. The weight/target estimators are pure functions evaluated
client-side rather than persisted outright (only
`workoutExercises.targetSets`/`targetReps` are stored), so the active workout
screen (`app/workout/[id]/index.tsx`) and exercise detail screen
(`app/workout/[id]/exercise/[exerciseId].tsx`) independently fetch the same
signal via `getLastWorkoutFeedback` / `useLastWorkoutFeedback` — both now
query the same `RECENT_SESSIONS_TO_EXCLUDE`-sized window and run it through
`smoothFeedback`, so they can't disagree with `buildWorkoutContext` about
what "recent feedback" currently is.

Deliberately a **light nudge, not a hard rule** — same philosophy as the
temperature/softmax mechanism in §1: even the smoothed trend shouldn't swing
a session wildly on its own. The thresholds (±0.3 score bias, ±1 set, ±5–10%
weight, the `±1/3` bucketing threshold, the `[0.5, 0.3, 0.2]` weights) are
initial estimates, not calibrated against outcome data — same caveat as
`goalFit`/`levelFit` in §6.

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

Note: `ageMultiplier`/`GENDER_MULTIPLIER` only apply inside
`estimateStartingWeightKg`, the cold-start estimator for an exercise with no
logged history yet. The moment real history exists, `estimateProgressedWeightKg`
(§1e) takes over and neither multiplier applies — the user's own logged
weight for that exact exercise already reflects their build/sex/age far more
precisely than a demographic proxy ever could.

---

## 1e. Per-exercise weight progression from logged history

`weightEstimation.ts`'s `estimateStartingWeightKg` (§1d) is a cold-start
heuristic — a demographic/equipment-fraction estimate for an exercise the
user has never logged a single set of. It stays that: a fallback, not the
weight-suggestion engine, the moment real logs for that exact exercise exist.

**`estimateProgressedWeightKg`** takes over at that point. It:

1. Reads every set from the user's most recently **completed** session that
   included this exact exercise (`api.ts`'s `getLastSessionSets` —
   `src/features/workout/hooks/useLastSessionSets.ts` on the client side,
   parallel to `useLastPerformance` but returning the whole session's sets
   instead of a single row).
2. Projects each set to an estimated one-rep max via the **Epley formula**:
   `1RM ≈ weight × (1 + reps/30)`, and takes the **best** (highest) 1RM
   across that session's sets — so one fatigued last set doesn't undercut a
   strong first set.
3. Projects that 1RM back down to a suggested weight for the *current*
   session's target rep count via the same formula's inverse:
   `weight = 1RM / (1 + targetReps/30)`.
4. Scales the result by `FEEDBACK_WEIGHT_MULTIPLIER` (§1b's smoothed trend),
   same as `estimateStartingWeightKg`.

Epley was chosen over **Brzycki** (`weight × 36 / (37 − reps)`) because
Brzycki's denominator approaches zero/negative as reps → 37 — this app's rep
ranges never get that high (max 12, see `BASE_SETS_REPS`), but Epley is the
more common default in training apps (Strong, Hevy, etc.), and being a
straight linear formula, its algebraic inverse gives one self-consistent
round-trip instead of needing a separate %1RM-by-reps lookup table.

**This also *is* the hit/miss signal**, continuously rather than as a
separate branch: reps actually performed vs. reps prescribed is exactly what
Epley is built from. Hitting (or exceeding) the old target naturally raises
the projected 1RM and therefore the new suggested weight; missing it lowers
both, proportionally to how far short it was — no flat "+1 plate / repeat
weight / −1 plate" branching logic needed on top.

`app/workout/[id]/index.tsx`'s `ActiveExerciseCard` wires this into the same
"history-first prefill" pattern §1d's predecessor already used: `initialWeight`
gives a synchronous first guess via `estimateStartingWeightKg` before
`useLastSessionSets` resolves (it's async), then a render-time effect upgrades
the prefill to `estimateProgressedWeightKg`'s result the moment history
loads — but only if the user hasn't already edited the stepper and hasn't
logged a set yet this session. `useLastPerformance` (a single most-recent
set) is kept separately and unchanged — it drives only the "last time" UI
reference and the weight delta shown next to the stepper, which should stay
literal, not projected.

Same "directionally reasonable, uncalibrated" caveat as the rest of this
document: the flat plate-round-off, the "best set of the session" choice
over e.g. an average or a longer multi-session window, and the Epley formula
itself are all standard, sensible defaults — not tuned against this app's
own outcome data.

---

## 1f. Goal-driven rep ranges/rest, and three-tier exercise feedback

Two independent, additive changes.

**Rep ranges and rest now read `users.goal`.** Previously `users.goal`
(`strength | hypertrophy | endurance`) fed only `scoring.ts`'s `goalFit`
(*which* exercises get picked); `weightEstimation.ts`'s `BASE_SETS_REPS` and
the rest timer both ignored it, so every goal got the same hypertrophy-shaped
rep range and a flat 60s rest regardless of goal or exercise type.
`BASE_SETS_REPS` is now keyed `Goal -> FitnessLevel -> mechanic`, with the
`hypertrophy` column left numerically identical to the old goal-agnostic
table (so the onboarding-default goal shows no behavior change) and
`strength`/`endurance` columns added (strength: low reps near maximal
intensity; endurance: high reps, lower load — standard programming splits).
`UserBody` (`weightEstimation.ts`) gained a required `goal: Goal` field.
Rest duration gets its own new module, `restDuration.ts`'s
`estimateRestSeconds(goal, mechanic)` — compound work rests longer than
isolation, and the `hypertrophy`/`isolation` cell is pinned to the old flat
60s default for the same "no behavior change for the default goal" reason.
`useRestTimer.ts`'s `start()` now takes `(goal, mechanic)` instead of reading
a bare constant; the call site (`app/workout/[id]/index.tsx`) already had
both `user.goal` and `workoutExercise.exercise.mechanic` in scope. Same
"directionally reasonable, uncalibrated" caveat as `goalFit`/`levelFit` (§6
item 2). Unit tested: `__tests__/weightEstimation.test.ts`'s goal-ordering
case plus an exact-value regression pinning the `hypertrophy` column to the
pre-change table; `__tests__/restDuration.test.ts`.

**Exercise feedback gained a third tier: "Recommend Less."** `liked` /
`disliked` (§1, "user signal") were a hard binary — full scoring bonus or
hard exclusion + immediate swap, nothing in between. `exercise_preferences.preference`
now also accepts `less_preferred` ("Recommend Less" in the UI, alongside
renamed "Recommend more"/"Recommending more" for the existing like state):
a **soft** penalty (`-0.5` in `scoreExercise`, roughly mirroring `liked`'s
`+0.7`) that stays fully eligible for selection — deliberately *not* added
to `pickForGroup`'s hard-exclusion filter, unlike `dislikes`. Because this
codebase's `text(..., { enum: [...] })` columns don't emit a SQL `CHECK`
constraint (confirmed against `drizzle/0003_boring_lifeguard.sql`'s plain
`text NOT NULL`), widening the enum needed no SQL migration — `npm run
db:generate` confirmed a no-op diff. `WorkoutContext` gained a required
`lessPreferred: Set<string>` alongside `likes`/`dislikes`; `splitPreferences`
now returns three sets instead of two. UI: the exercise detail screen's
existing Like/Dislike controls gained a middle "Recommend Less" text toggle
(`useExercisePreference`'s new `recommendLess()`), with no confirmation
dialog and no active-session swap — unlike disliking, it's a signal for
*future* sessions only. Unit tested: `__tests__/scoring.test.ts`'s
`lessPreferred` cases in both the `scoreExercise` and `pickForGroup` describe
blocks, plus `splitPreferences`'s three-way split.

---

## 1g. Muscle-group recovery and weekly volume landmarks (MEV/MAV/MRV)

Two related additions.

**Muscle-group-level recovery.** The pre-existing anti-repetition signals
both operate below the muscle level: `rotation.ts` cycles at the *session*
level (which of Push/Pull/Legs is next), and `recencyPenalty` (§1) operates
at the *exact exercise id* level — neither catches a user training the same
muscle group via different exercise ids across consecutive sessions (e.g.
Barbell Bench Press, then Dumbbell Bench Press, then Machine Chest Press —
three different ids, the same chest fatigue), and neither accounts for
secondary-muscle overlap (triceps hit as a secondary mover on every pressing
movement *and* a dedicated triceps isolation exercise in the same session).
`api.ts`'s new `getMuscleGroupRecoveryContext(userId, now)` computes, per
muscle group, a fatigue value in `[0, 1]` over the last `RECOVERY_WINDOW_HOURS`
(48h, exported from `scoring.ts`) — reusing the same
`sets -> workoutExercises -> workoutSessions -> exercises -> exerciseMuscles`
join chain DATABASE.md already documents, aggregated in JS (same
flat-rows-then-group pattern as `getCompletedSessions`' volume sum), no new
table. Each contributing `(session, exercise)` pair contributes
`timeDecay * roleWeight * setVolumeWeight`: linear time decay to 0 by
`RECOVERY_WINDOW_HOURS`, `roleWeight` is 1 for a primary mover and
`SECONDARY_MUSCLE_WEIGHT` (0.5) for a secondary one, and `setVolumeWeight`
caps at 1 once a single exercise hits `TYPICAL_SETS_FOR_FULL_FATIGUE` (3)
sets. Per muscle, the *maximum* contribution wins, not a sum — a bottleneck,
same principle as `scoring.ts`'s new `recoveryFit(e, ctx)` term, which takes
the worst-recovered of an exercise's own `primaryMuscles` rather than
averaging or summing across them. `WorkoutContext.muscleRecovery` is
optional (like `age`), so contexts built without it — every existing test,
and any future caller that doesn't need this — behave exactly as before.
Deliberately still a light nudge (`RECOVERY_PENALTY_WEIGHT` 0.6, similar
order of magnitude to `FEEDBACK_COMPOUND_BIAS`'s ±0.3), correcting the cases
PPL rotation's own ~48–72h cadence can't see rather than replacing it.

**MEV/MAV/MRV weekly volume landmarks.** `distributeExerciseCounts` (§1a)
guarantees session *shape* (5–7 exercises, every touched group covered) but
never tracked whether a muscle group's actual weekly set count sits in an
evidence-based effective range. `volumeLandmarks.ts` (new module) implements
the standard Renaissance-Periodization-style landmark framework — MEV
(Minimum Effective Volume), MAV (Maximum Adaptive Volume, the sweet spot),
MRV (Maximum Recoverable Volume) — as weekly-set targets. Rather than one
hand-authored row per muscle group per level (17 × 3 × 3 = 153 numbers),
`getVolumeLandmark(muscleGroupName, level)` classifies each of the 17 seeded
muscle groups into a `large`/`medium`/`small` size tier (large: chest, lats,
middle back, quadriceps, hamstrings, glutes; small: calves, forearms,
abdominals, neck; medium: everything else) and looks up one
`FitnessLevel`-keyed landmark per tier — simpler to maintain and no less
honest about being an uncalibrated midpoint than a fully-expanded table
would be. `classifyVolume(weeklySets, landmark)` buckets into
`under_mev | in_range | near_mrv | over_mrv`. `api.ts`'s new
`getWeeklyVolumeByMuscleGroup(userId, since)` sums logged sets per muscle
group (role = `'primary'` only, unlike recovery's fatigue signal above,
which deliberately also counts secondary involvement) over the trailing
`WEEKLY_VOLUME_WINDOW_DAYS` (7) — same join-chain/aggregate-in-JS pattern,
summed rather than maxed since weekly volume is genuinely additive across
every exercise/session in the window, unlike recovery's single-worst-
contributor bottleneck.

Volume status feeds `weightEstimation.ts`'s `estimateTargetSetsReps` via a
new optional `volumeStatus` parameter and `VOLUME_SET_ADJUSTMENT` (`+1` /
`0` / `0` / `-1` for under/in-range/near/over, same shape and floor-at-1 as
`FEEDBACK_SET_ADJUSTMENT`/`ageSetAdjustment`) — **not** exercise selection:
unlike recovery, which biases *which* exercise scores better, volume status
only nudges *how many sets* the picked exercise gets. `startWorkoutSession`
and `swapWorkoutExercise` (`api.ts`) each compute volume status **once per
muscle group being built**, not per exercise — every exercise selected for
a given DB muscle group shares that group's weekly-volume standing, which
sidesteps the ambiguity of a single exercise having multiple primary
muscles pulling `under_mev` and `over_mrv` in opposite directions at once.
`startWorkoutSession` needed a new `getMuscleGroupsByNames` query (paired
id+name, unlike the existing `getMuscleGroupIdsByNames`) since `inArray`'s
row order isn't guaranteed to match the input names array, and the per-group
volume lookup needs the name while `selectExercisesForMuscleGroup` needs the
id.

**Known gap:** the exercise detail screen's standalone `estimateTargetSetsReps`
preview call (shown before an exercise is even in a session) doesn't fetch
weekly volume and so always sees `volumeStatus: null` (→ `in_range`,
no-op) — the *actual* stored `targetSets` a generated session assigns can
differ from what that screen previews. Acceptable for now since it's
explicitly a preview/estimate, not authoritative, and adding a client-side
weekly-volume hook for a single preview number is more plumbing than the
gap currently justifies.

Unit tested: `__tests__/volumeLandmarks.test.ts` (tier ordering, `mev <= mav
<= mrv`, `classifyVolume` boundaries), `__tests__/weightEstimation.test.ts`'s
`volumeStatus` cases (including stacking with feedback/age and the floor at
1), `__tests__/scoring.test.ts`'s `recoveryFit` cases (no-op when absent,
bottleneck-not-sum, penalty magnitude) plus a `pickForGroup` case showing a
fresher muscle group's exercise winning over a fatigued one,
`__tests__/workoutApi.test.ts`'s direct integration coverage of both new
queries against a real DB (window boundaries, in-progress-session exclusion)
and one full end-to-end case confirming a muscle group pushed well past its
weekly MRV gets a reduced `targetSets` on its next real generated session.

---

## 1h. Rule-based deload detection

Explicitly **rule-based, not ML** — this app has nowhere near the data volume (single
local user, MVP-stage) to fit anything, and a transparent rule is something
the user can understand and override, which matters more for a
fatigue/injury-adjacent recommendation than raw predictive accuracy would.

**Detection** (`src/features/workout/deload.ts`'s pure `detectDeloadNeed`,
combining three rules with OR):

1. **Volume-based** (needs §1g's landmarks): a majority of actively-trained
   muscle groups sit at `over_mrv` for `DELOAD_VOLUME_STREAK_WEEKS` (2)
   consecutive weeks — `api.ts`'s `getWeeklyVolumeStatusTrend` buckets
   `getWeeklyVolumeByMuscleGroup` (§1g) into non-overlapping 7-day windows,
   newest first.
2. **Feedback-based**: the last `DELOAD_FEEDBACK_STREAK` (2) completed
   sessions were *all* rated `'poor'` — the literal streak (`api.ts`'s new
   `getRecentRawFeedback`), not `smoothFeedback`'s recency-weighted trend
   (§1b) — one non-`'poor'` session genuinely breaks it, since this rule is
   deliberately stricter than the lighter per-session autoregulation nudge.
3. **Performance-regression-based**: any tracked compound exercise's
   Epley-projected best 1RM (`weightEstimation.ts`'s now-exported
   `estimateOneRepMax`, §1e) has declined across `DELOAD_REGRESSION_STREAK`
   (3) consecutive sessions of that exercise. `api.ts`'s
   `getCompoundOneRepMaxTrends` fetches every logged set for every
   `mechanic: 'compound'` exercise the user has trained; `deload.ts`'s
   `oneRepMaxTrendsByExercise` (pure, unit-tested without a DB — same
   reasoning as `latestSessionSets`/`splitPreferences`) groups it into one
   best-1RM-per-session trend per exercise, and `isMonotonicDecline` checks
   each for a strict decline.

**State machine, not a one-shot check** (`user_deload_state`, one row per
user — see schema.ts): a deload recommendation has to persist across
app opens/session-generation calls, since "did the user already act on
this" is genuine user state, not something re-derivable from workout
history. `api.ts`'s `getDeloadState` resolves it lazily (no cron, same
"check on read" pattern `activeUntil`'s own expiry already uses elsewhere in
this app):

| Current status | Behavior |
|---|---|
| `'active'`, past `activeUntil` | Resets to `'none'` first. |
| `'active'`, still within window | Returned as-is — no re-detection. |
| `'recommended'` | Returned as-is — already surfaced, awaiting accept/dismiss. |
| `'none'`, `dismissedUntil` still in the future | Returned as `'none'` — a dismiss snoozes detection for `DELOAD_DISMISS_SNOOZE_DAYS` (3) rather than letting the same still-true rule immediately re-flag. |
| `'none'`, no snooze | Runs `detectDeloadNeed` fresh; upgrades to `'recommended'` if triggered. |

`acceptDeload` moves `'recommended'` → `'active'` for
`DELOAD_ACTIVE_DURATION_DAYS` (7); `dismissDeload` moves it back to `'none'`
with the snooze set.

**Deliberately surfaced, not silently applied** — unlike the session-level
feedback nudge (a ±5–10% weight change is invisible in normal use), a
week-long cut is big enough that it needs an explicit opt-in. The Home
screen (`app/(tabs)/index.tsx`'s new `DeloadBanner`, backed by the new
`useDeloadStatus` hook) shows a dismissible "Consider a deload week" card
when `'recommended'`, and a lighter "Deload week active" notice through
`activeUntil` when `'active'` — renders nothing for `'none'`.

**Multipliers, applied only while `'active'`** — bigger, planned cuts than
any single-session nudge elsewhere in this file, so multiplicative rather
than another additive term, same reasoning as the existing
`FEEDBACK_WEIGHT_MULTIPLIER`:

- `DELOAD_SET_MULTIPLIER` (0.6×) — `weightEstimation.ts`'s
  `estimateTargetSetsReps` applies it *after* the existing additive
  feedback/age/volume stack, floored at 1 set same as everything else. Flows
  through `api.ts`'s `targetsFor` into both `startWorkoutSession` and
  `swapWorkoutExercise`, so it's baked into `targetSets` at generation time.
- `DELOAD_WEIGHT_MULTIPLIER` (0.9×) — `estimateStartingWeightKg` /
  `estimateProgressedWeightKg` multiply it in alongside the existing
  feedback/gender/age factors. Unlike target sets, weight suggestions are
  computed **client-side, live** (§1e — `app/workout/[id]/index.tsx`'s
  `ActiveExerciseCard`, not persisted to `workoutExercises`), so this needed
  its own `useDeloadStatus(user?.id)` call in the workout screen and a new
  `deloadActive` prop threaded into `ActiveExerciseCard`'s `initialWeight`
  and progressed-weight upgrade effect, rather than flowing through the
  session-generation pipeline the way `DELOAD_SET_MULTIPLIER` does.

Unit tested: `__tests__/deload.test.ts` (`isMonotonicDecline`,
`detectDeloadNeed`'s three rules individually and combined via OR,
`oneRepMaxTrendsByExercise`'s grouping/ordering), `__tests__/weightEstimation.test.ts`'s
`deloadActive` cases across all three estimators, `__tests__/workoutApi.test.ts`'s
state-machine describe block (fresh-user `'none'`, feedback-streak trigger,
broken-streak non-trigger, `'recommended'` staying stable on re-check,
accept → `'active'` with a future `activeUntil`, the resulting session's
reduced `targetSets`, dismiss → snoozed `'none'`, and `'active'`
auto-expiry).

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
- **Feedback trend smoothing** (see §1b, resolves former §6 item 8's
  smoothing half) — `scoring.ts`'s `smoothFeedback` recency-weights the last
  `RECENCY_HISTORY_LENGTH` completed sessions' ratings instead of reading
  only the most recent one; `api.ts`'s `buildWorkoutContext` and
  `getLastWorkoutFeedback` both call it over the same window so they can't
  disagree. Unit tested: `__tests__/scoring.test.ts`'s `smoothFeedback`
  describe block (single-rating parity with the old behavior, streak
  resolution, unrated-session handling, window-length cutoff).
- **Per-exercise weight progression from logged history** (see §1e) —
  `weightEstimation.ts`'s `estimateProgressedWeightKg` replaces the
  demographic/equipment-fraction cold-start estimate the moment real history
  exists for an exercise: best-set-of-the-last-session projected to an
  estimated 1RM via Epley, then back down to a suggested weight for the
  current target rep count via the same formula's inverse — which is also
  what makes "did they hit the prescribed reps last time" matter
  continuously, without a separate hit/miss branch. `api.ts`'s
  `getLastSessionSets` / `useLastSessionSets` feed it, parallel to
  `getLastPerformance` / `useLastPerformance` (kept unchanged, still the
  literal single-set "last time" UI reference). The "which session's sets
  count" narrowing inside `getLastSessionSets` is pulled out as a pure,
  exported `latestSessionSets` (`weightEstimation.ts`) — same reasoning as
  `splitPreferences` — so that rule is unit-tested without a database, not
  just implied by the untestable `api.ts` query. Unit tested:
  `__tests__/weightEstimation.test.ts`'s `estimateProgressedWeightKg` and
  `latestSessionSets` describe blocks, plus boundary-exact coverage of the
  gender/age multipliers in the `estimateStartingWeightKg` block (band edges
  at 18/40/55/70, exact `GENDER_MULTIPLIER` values, multiplicative
  stacking), `__tests__/scoring.test.ts`'s added `ageFit` flatness/stacking
  cases, and a new `__tests__/date.test.ts` for `calculateAge`'s
  birthday-boundary logic (now load-bearing for all three age-driven
  behaviors, not just profile display).
- **Goal-driven rep ranges/rest, and three-tier exercise feedback** (see
  §1f) — `weightEstimation.ts`'s
  `BASE_SETS_REPS` and the new `restDuration.ts` now read `users.goal`
  instead of ignoring it; `exercise_preferences.preference` gained a soft
  `less_preferred` ("Recommend Less") tier between `liked` and `disliked`.
  Both were additive changes that didn't touch `scoring.ts`'s core
  temperature/MMR pipeline. Unit tested: `__tests__/weightEstimation.test.ts`,
  `__tests__/restDuration.test.ts` (new), `__tests__/scoring.test.ts`'s
  `lessPreferred` and `splitPreferences` cases.
- **Muscle-group recovery and MEV/MAV/MRV volume landmarks** (see §1g) —
  `scoring.ts` gained a `recoveryFit`
  term (`WorkoutContext.muscleRecovery`, fed by `api.ts`'s new
  `getMuscleGroupRecoveryContext`) biasing exercise *selection* toward
  fresher muscle groups; `weightEstimation.ts`'s `estimateTargetSetsReps`
  gained a `volumeStatus` parameter (fed by the new `volumeLandmarks.ts` +
  `api.ts`'s `getWeeklyVolumeByMuscleGroup`) nudging *target set count*
  toward each muscle group's weekly MEV/MAV/MRV band. Unlike the goal/
  feedback-tier item above, this one does touch `scoring.ts`'s core scoring
  path (`recoveryFit` is one more
  additive term in `scoreExercise`) — re-validated against the existing
  `__tests__/scoring.test.ts` "recency/temperature tuning" dominance
  simulation (unaffected, since `muscleRecovery` is optional and every
  pre-existing context/test omits it). Unit + integration tested:
  `__tests__/volumeLandmarks.test.ts` (new), `__tests__/scoring.test.ts`'s
  `recoveryFit` cases, `__tests__/weightEstimation.test.ts`'s `volumeStatus`
  cases, `__tests__/workoutApi.test.ts`'s direct-DB coverage of both new
  queries plus one full end-to-end generated-session case.
- **Rule-based deload detection** (see §1h) — new `deload.ts` module
  (`detectDeloadNeed`: volume/feedback/1RM-
  regression rules combined via OR) plus a new `user_deload_state` table
  (migration `0011_ambitious_wrecker.sql`) persisting a `none` /
  `recommended` / `active` state machine, resolved lazily by `api.ts`'s
  `getDeloadState`. `DELOAD_SET_MULTIPLIER`/`DELOAD_WEIGHT_MULTIPLIER`
  (both in `weightEstimation.ts`) apply only while `'active'`, threaded
  through `targetsFor` (session generation) and a new `useDeloadStatus` hook
  (client-side weight prefill in `ActiveExerciseCard`, since that estimate
  is computed live rather than persisted — see §1e). Surfaced as a
  dismissible Home-screen banner (`DeloadBanner`), never applied silently.
  Unit + integration tested: `__tests__/deload.test.ts` (new),
  `__tests__/weightEstimation.test.ts`'s `deloadActive` cases,
  `__tests__/workoutApi.test.ts`'s state-machine describe block covering
  every transition (trigger, stability, accept, reduced `targetSets`,
  dismiss-snooze, auto-expiry).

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
| `weightEstimation.ts` | `src/features/workout/weightEstimation.ts` | `estimateStartingWeightKg` (cold-start) / `estimateProgressedWeightKg` (real-history, Epley-based — see §1e) / `estimateTargetSetsReps`, all feedback-autoregulated (see §1b). |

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
3. ~~Equipment hard-filter is currently a no-op in production~~ — **resolved
   (2026-07-18).** A new `user_equipment` table (migration
   `0008_regular_joseph.sql`) stores which equipment the user has, editable
   via a chip picker on the profile screen (`useEquipmentSelection`,
   `profile/api.ts`'s `getUserEquipment`/`setUserEquipment`). A user with zero
   rows there (never opened the picker) still gets every equipment type
   treated as available — `buildWorkoutContext` falls back to the old
   "distinct equipment in the `exercises` table" query in that case — so this
   doesn't regress existing installs; the picker itself starts fully checked
   to match. Kept as item 3 (not renumbered) so cross-references from
   ROADMAP.md stay valid.
4. ~~Two independently-maintained constants must be kept in sync by hand~~ —
   **resolved.** `RECENT_SESSIONS_TO_EXCLUDE` in `workout/api.ts` is now
   `= RECENCY_HISTORY_LENGTH`, imported directly from `scoring.ts` rather than
   a separately hardcoded `3`, so the two can no longer drift apart. Kept as
   item 4 (not renumbered) so cross-references from ROADMAP.md stay valid.
5. ~~Zero automated test coverage for `workout/api.ts`~~ — **resolved.**
   `jest.config.js` now maps `@/` path aliases and redirects `@/db/client` to
   an in-memory `better-sqlite3` instance (`__tests__/testUtils/dbClient.ts`,
   migrated via the real `drizzle/` SQL files), so `api.ts` runs against real
   SQL instead of the native `expo-sqlite` client. `__tests__/workoutApi.test.ts`
   covers session creation, muscle-group rotation across sessions,
   `swapWorkoutExercise` (including the exhausted-pool error case), and
   `logSet`/`undoLastSet`. Writing this surfaced a real tie-break bug —
   `determineNextRotationEntry` and every other `orderBy(desc(startedAt))` /
   `orderBy(desc(completedAt))` query in `api.ts` had no secondary sort key,
   so two sessions/sets created within the same millisecond could be ordered
   ambiguously by SQLite; fixed by adding `desc(id)` as a tiebreaker
   everywhere "most recent" matters. Kept as item 5 (not renumbered) so
   cross-references from ROADMAP.md stay valid.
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
   outcome data. Same "directionally reasonable, never calibrated" caveat as
   item 2. ~~Only the single most-recent session's rating is considered (no
   smoothing across a streak of `poor` or `excellent` ratings)~~ —
   **resolved**: `scoring.ts`'s `smoothFeedback` now recency-weights the last
   `RECENCY_HISTORY_LENGTH` (3) rated sessions instead of reading only
   `ratings[0]`, see §1b. The *weights* it uses (`[0.5, 0.3, 0.2]`) and the
   `±1/3` bucketing threshold are themselves uncalibrated, same caveat as the
   rest of this item.
9. **Gender/age constants are uncalibrated literature midpoints** (see §1d)
   — `GENDER_MULTIPLIER`, `ageMultiplier`'s stepped bands,
   `AGE_SET_REDUCTION_THRESHOLD`, and `AGE_CAUTION_THRESHOLD`/
   `AGE_CAUTION_PENALTY` are coarse, single-figure approximations of
   population-level averages, not personalized or tuned against this app's
   own usage/outcome data. Same caveat as item 2/8.
10. **`estimateProgressedWeightKg`'s Epley projection is a standard estimate,
    not a personalized one** (see §1e) — it only looks at the single most
    recent completed session for this exercise (no smoothing across several
    sessions the way §1b's feedback trend now does), "best set of that
    session" is a reasonable but unvalidated choice over e.g. an average, and
    Epley itself is a population-level regression that's known to be less
    accurate at very low reps (1-3) or on a near-failure/highly fatigued set
    — neither of which the estimator detects or corrects for. Same
    "directionally reasonable, uncalibrated" caveat as the rest of this list.

---

## 7. Backlog — proposed additions, not yet built

Two items remain proposed but unimplemented. Unlike §6 (calibration/debt in
*shipped* code), these are net-new features. Each entry: rationale, DB
schema impact, and illustrative TypeScript (signatures only, not final
code) — same format §1f–§1h used before they shipped.

### 7a. Substitution chains for exercise progression

**Rationale.** `swapWorkoutExercise` (§1c) already substitutes one exercise
for another *within a session*, but it picks a same-priority-tier candidate
from the whole muscle-group pool — there's no notion of a **progression
chain** (assisted pull-up → pull-up → weighted pull-up; incline push-up →
push-up → archer push-up) that would let the app proactively suggest "you've
hit the rep ceiling on X three sessions running — ready to progress to Y?"
the way dedicated progression-tracking apps do. Explicitly deferred: it
needs a curated substitution graph (which exercise progresses to which),
and that's **human curation work**, not an engineering task — the exact same
blocker as the still-open "Human review never happened" item in §6 item 1
(the 45 `STAPLES` and 289 exclusions have never been manually reviewed
end-to-end either). Building the mechanism before the data exists to back
it would be premature; the existing `pattern`/`region` taxonomy fields
(`src/features/workout/taxonomy.ts`) capture movement *similarity* for MMR
diversity, but not a *difficulty ordering* within a movement family, so
they can't be reused as-is for this.

**DB schema impact** (sketch only — not committing to this until curation
work is scoped):

```typescript
// A new table would be needed — this is a graph, not something derivable
// from existing exercise fields.
export const exerciseSubstitutions = sqliteTable('exercise_substitutions', {
  exerciseId: text('exercise_id').notNull().references(() => exercises.id),
  substituteExerciseId: text('substitute_exercise_id').notNull().references(() => exercises.id),
  relationship: text('relationship', { enum: ['progression', 'regression'] }).notNull(),
}, (table) => [primaryKey({ columns: [table.exerciseId, table.substituteExerciseId] })]);
```

**Pseudocode** (sketch):

```typescript
function suggestProgression(
  exerciseId: string,
  recentSets: LoggedSet[][], // last few sessions' sets for this exercise
  chain: { substituteExerciseId: string; relationship: 'progression' | 'regression' }[],
): string | null {
  const hitRepCeilingStreak = recentSets
    .slice(0, PROGRESSION_STREAK_THRESHOLD)
    .every((sessionSets) => sessionSets.every((s) => s.reps >= REP_CEILING));
  if (!hitRepCeilingStreak) return null;
  return chain.find((c) => c.relationship === 'progression')?.substituteExerciseId ?? null;
}
```

**Status:** blocked on human curation work, not engineering. Needs either
concrete exercise pairs supplied for review, or stays in the backlog as-is.

### 7b. Muscle heatmap UI (data ready, UI reverted)

**Rationale.** A body-map visualization (front/back silhouette, color-coded
by recovery/volume state) is purely presentational — it's a read-only view
over data §1g's `getMuscleGroupRecoveryContext` and `getWeeklyVolumeByMuscleGroup`
(vs. landmarks) already produce, not a new algorithm concern. Both of those
are shipped, so this isn't blocked on missing data — it's deferred on
**design**, not engineering.

A first attempt shipped and was reverted: a Home-screen card of flat `Pill`
chips (one per muscle, "Chest · Fresh") read as a visually noisy wall of
same-colored, same-shaped chips — worst for a fresh/new user, where every
one of the 13 muscles shows identical "Fresh" status and the card is just
13 repeated green pills eating vertical space above the history list with
zero information density. Needs an actual visual form (see the `dataviz`
skill's "choosing a form" step, skipped the first time around) — a real
body-map silhouette, a compact grid/matrix, or folding it into an existing
surface (e.g. a small inline strip on `TodayPlanCard` scoped to just that
day's 3 muscle groups, not all 13 at once) — before trying again, not just
a restyle of the same chip-wall.

**DB schema impact:** none — presentational only, reads existing query
outputs.

**Pseudocode** (sketch — data plumbing only; treat the previous UI attempt
as what *not* to do):

```typescript
// src/features/workout/muscleHeatmap.ts — the data-shaping half is fine to
// reuse as-is if this is revisited; it's the *rendering* that needs a
// different form, not the underlying entries.
export type MuscleHeatmapEntry = {
  muscleName: string;
  bucket: 'fresh' | 'recovering' | 'fatigued'; // from getMuscleGroupRecoveryContext
};
```

**Status:** data dependency satisfied; UI needs a real design pass before
trying again.
