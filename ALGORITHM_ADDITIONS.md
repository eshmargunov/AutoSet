# Algorithm Additions — Proposal (Design Note)

> Companion to [ALGORITHM.md](./ALGORITHM.md) — that document is the current,
> shipped state of the workout-generation algorithm; this one is a proposal
> for what's next, not yet implemented. Once an item ships, its content
> should move into ALGORITHM.md proper (a new `§1f`/`§1g` etc., following the
> existing lettered-subsection convention) and be deleted from here, the same
> way §1a–§1e were written up individually rather than as one big dump.
>
> Each item: rationale (what gap it closes and why it matters more than what
> exists today), DB schema impact, and TypeScript pseudocode sketching the
> integration points (function signatures, where it plugs into `scoring.ts` /
> `weightEstimation.ts` / `api.ts`). Pseudocode is illustrative and written
> against the *actual* current signatures/constants in those files (additive
> scoring, not a multiplicative pipeline — see `scoreExercise` in
> `src/features/workout/scoring.ts`), not final code.

---

## 1. Muscle-group-level recovery — P0

### Rationale

Today there are exactly two anti-repetition signals, and both miss the same
gap:

- **`rotation.ts`** operates at the *session* level — which one of three
  fixed Push/Pull/Legs entries is next. It has no memory of *how recently* or
  *how hard* a muscle group was actually trained; it just cycles.
- **`scoring.ts`'s `recencyPenalty`** operates at the *exact exercise id*
  level (`RECENCY_PENALTY`, ALGORITHM.md §1) — it penalizes repeating
  *Barbell Bench Press* specifically, but a user who does *Barbell Bench
  Press*, then *Dumbbell Bench Press*, then *Machine Chest Press* across
  three consecutive Push days never trips it once, even though it's the same
  muscle group (chest) taking a compounding hit with ~0 recovery credit for
  variety it didn't need.

Neither signal tracks **secondary-muscle involvement** either — triceps get
hit as a secondary mover on every Push-day pressing movement *and* on a
dedicated triceps isolation exercise in the same session, and none of that
accumulated fatigue is visible to anything. Real recovery is a property of
the muscle, not the exercise label used to train it. This is the single
highest-leverage gap: it sits upstream of volume landmarks (#2) and deload
detection (#3) — both need *some* notion of "how fatigued is muscle X right
now," and none exists yet.

Deliberately still a **light nudge, not a hard block** — same softmax
philosophy as everything else in `scoring.ts` (see ALGORITHM.md "The
caveat that shapes everything"): PPL rotation already provides ~48–72h
between hits on a given muscle group in the common case, so this is a
*corrective* signal for the cases rotation can't see (secondary-muscle
overlap, a user manually training out of rotation order, skipped rest days),
not a replacement for it.

### DB schema impact

**None required.** The exact join chain DATABASE.md already documents
("How this supports the selection algorithm": `sets → workout_exercises →
workout_sessions → exercises → exercise_muscles`) is sufficient to compute
per-muscle-group set counts and timestamps for recent sessions. No new table,
no new column — this is a new *query* (`getMuscleGroupRecoveryContext`) plus
a new *scoring term*, following the same "derive at read time, don't
denormalize" precedent as `getLastSessionSets` (ALGORITHM.md §1e).

### Pseudocode

```typescript
// src/features/workout/api.ts — new query, alongside buildWorkoutContext's
// existing history fetch. Reuses the same join chain DATABASE.md documents.

type MuscleFatigueRow = {
  muscleGroupName: string;
  role: 'primary' | 'secondary';
  setCount: number;
  sessionEndedAt: number; // epoch ms, workout_sessions.ended_at
};

async function getMuscleGroupRecoveryContext(
  userId: number,
  now: number,
): Promise<Map<string, number>> {
  // Widen the lookback window past RECENCY_HISTORY_LENGTH (3) sessions —
  // recovery decays by wall-clock time, not session count, so an infrequent
  // user's "3 sessions ago" could still be well within the recovery window.
  const rows: MuscleFatigueRow[] = await db /* the join chain above, filtered
    to workout_sessions.status = 'completed' and sessionEndedAt within
    RECOVERY_LOOKBACK_HOURS of `now` */;

  const fatigueByMuscle = new Map<string, number>();
  for (const row of rows) {
    const hoursSince = (now - row.sessionEndedAt) / (1000 * 60 * 60);
    const timeDecay = Math.max(0, 1 - hoursSince / RECOVERY_WINDOW_HOURS);
    const roleWeight = row.role === 'primary' ? 1 : SECONDARY_MUSCLE_WEIGHT;
    const contribution = timeDecay * roleWeight * setVolumeWeight(row.setCount);
    fatigueByMuscle.set(
      row.muscleGroupName,
      Math.max(fatigueByMuscle.get(row.muscleGroupName) ?? 0, contribution),
    );
  }
  return fatigueByMuscle; // muscleGroupName -> fatigue in [0, 1], 1 = just trained hard
}
```

```typescript
// src/features/workout/scoring.ts — additive term, same shape as ageFit/
// goalFit/levelFit, not a multiplier on the final score.

const RECOVERY_WINDOW_HOURS = 48; // full recovery credit by this point
const SECONDARY_MUSCLE_WEIGHT = 0.5; // secondary involvement counts, but less
const RECOVERY_PENALTY_WEIGHT = 0.6; // tunable; same order of magnitude as
                                      // FEEDBACK_COMPOUND_BIAS's ±0.3

export interface WorkoutContext {
  // ...existing fields (goal, level, availableEquipment, history, likes,
  // dislikes, recentFeedback, age)...
  muscleRecovery?: Map<string, number>; // optional, like `age` — existing
                                          // tests/contexts built without it
                                          // keep behaving exactly as before
}

function recoveryFit(e: Exercise, ctx: WorkoutContext): number {
  if (!ctx.muscleRecovery) return 0;
  // Bottleneck, not sum: the worst-recovered primary muscle gates the pick —
  // an exercise isn't "less fatiguing" just because it also happens to train
  // an already-fresh muscle alongside a hammered one.
  const worst = Math.max(
    0,
    ...e.primaryMuscles.map((m) => ctx.muscleRecovery!.get(m) ?? 0),
  );
  return -worst * RECOVERY_PENALTY_WEIGHT;
}

// scoreExercise (see current implementation in scoring.ts) gains one line,
// alongside the existing s += ageFit(e, ctx.age):
//   s += recoveryFit(e, ctx);
```

`buildWorkoutContext` (api.ts) computes `muscleRecovery` once per session
generation — same "compute once, thread through" pattern already used for
`recentFeedback` — and passes it through to both `pickForGroup` (selection,
here) and, per #2 below, `estimateTargetSetsReps` (volume).

---

## 2. MEV/MAV/MRV volume landmarks — P1

### Rationale

`distributeExerciseCounts` (ALGORITHM.md §1a) guarantees a session is 5–7
exercises and every touched muscle-group tag gets ≥1 exercise — but that's a
**session-shape** rule, not a **weekly-volume** one. Nothing today tracks
whether a muscle group's actual weekly set count lands in an
evidence-based effective range. A user could sit chronically under **MEV**
(Minimum Effective Volume — below this, adaptation barely happens) for a
muscle only reached via secondary involvement, or ride at/above **MRV**
(Maximum Recoverable Volume — beyond this, more sets stop helping and start
digging a recovery hole) for a muscle that happens to get 2 exercises every
single session regardless of what it actually needs. This is the standard
Renaissance-Periodization-style landmark framework (MEV / MAV — Maximum
Adaptive Volume, the "sweet spot" — / MRV), expressed in weekly sets.

This item is P1 (not P0) because it's a refinement on top of #1: without
per-muscle fatigue tracking, "weekly sets" is just a count with no fatigue
context, and it's also the direct prerequisite for #3 (rule-based deload
detection needs *some* volume-vs-landmark signal to reason about).

### DB schema impact

**No new table for the landmarks themselves** — they're literature-derived
constants, not user data, same precedent as `BASE_SETS_REPS` /
`EQUIPMENT_BASE_FRACTION` in `weightEstimation.ts` (code constants, not DB
rows, because nothing here is user-specific or needs to be queried/joined).

**No schema change for volume tracking either** — weekly volume is computed
the same way #1's recovery context is: a query over the existing
`sets → workout_exercises → workout_sessions → exercises → exercise_muscles`
join chain, windowed to the last 7 days instead of `RECOVERY_WINDOW_HOURS`.

### Pseudocode

```typescript
// src/features/workout/volumeLandmarks.ts (new module)

// Weekly set landmarks by muscle group and training level — beginners need
// less volume to grow and recover slower from excess than advanced lifters
// (standard RP-style landmark tables). Same "directionally reasonable,
// uncalibrated" caveat as goalFit/levelFit (ALGORITHM.md §6 item 2) — a
// literature midpoint, not tuned against this app's own outcome data.
export const VOLUME_LANDMARKS: Record<
  FitnessLevel,
  Record<string /* muscle_groups.name, e.g. 'chest' */, { mev: number; mav: number; mrv: number }>
> = {
  beginner:     { chest: { mev: 6, mav: 10, mrv: 14 }, /* ...17 muscle groups */ },
  intermediate: { chest: { mev: 8, mav: 14, mrv: 20 }, /* ... */ },
  advanced:     { chest: { mev: 10, mav: 18, mrv: 24 }, /* ... */ },
};

export type VolumeStatus = 'under_mev' | 'in_range' | 'near_mrv' | 'over_mrv';

export function classifyVolume(
  weeklySets: number,
  landmark: { mev: number; mav: number; mrv: number },
): VolumeStatus {
  if (weeklySets < landmark.mev) return 'under_mev';
  if (weeklySets > landmark.mrv) return 'over_mrv';
  if (weeklySets >= landmark.mav) return 'near_mrv';
  return 'in_range';
}
```

```typescript
// src/features/workout/api.ts

async function getWeeklyVolumeByMuscleGroup(
  userId: number,
  since: number,
): Promise<Map<string, number>> {
  // Same join chain as #1's getMuscleGroupRecoveryContext, windowed to the
  // last 7 days, grouped/summed by muscle_group_id, role = 'primary' only
  // (weekly volume landmarks are conventionally primary-mover sets — unlike
  // #1's recovery fatigue, which deliberately also counts secondary
  // involvement).
}
```

```typescript
// src/features/workout/weightEstimation.ts — extends estimateTargetSetsReps
// with an optional volume-aware adjustment, same shape as the existing
// ageSetAdjustment.

const VOLUME_SET_ADJUSTMENT: Record<VolumeStatus, number> = {
  under_mev: 1,   // nudge up toward MEV
  in_range: 0,
  near_mrv: 0,    // no penalty yet — near_mrv is still adaptive (MAV..MRV)
  over_mrv: -1,   // back off, floored at 1 set same as every other adjustment
};

export function estimateTargetSetsReps(
  exercise: EstimationInput,
  user: UserBody,
  lastFeedback: WorkoutFeedback | null = null,
  volumeStatus: VolumeStatus | null = null, // new, optional — existing callers unaffected
): TargetSetsReps {
  // ...existing base/feedback/age logic (see current implementation)...
  const volumeAdjustment = volumeStatus ? VOLUME_SET_ADJUSTMENT[volumeStatus] : 0;
  const sets = Math.max(1, base.sets + feedbackAdjustment + ageAdjustment + volumeAdjustment);
  // ...
}
```

`volumeStatus` for a given exercise is derived from its *worst-off* primary
muscle group (same bottleneck logic as #1's `recoveryFit`), computed once in
`buildWorkoutContext` from `getWeeklyVolumeByMuscleGroup` +
`VOLUME_LANDMARKS[user.fitnessLevel]`.

---

## 3. Deload detection (rule-based) — P1, depends on #2

### Rationale

Progressive overload without a release valve eventually stalls or reverses —
standard periodization practice is a planned deload (reduced volume/intensity
week) every 4–8 weeks, or reactively when fatigue markers say so. Nothing in
this app currently detects that need; `FEEDBACK_WEIGHT_MULTIPLIER` /
`FEEDBACK_SET_ADJUSTMENT` (ALGORITHM.md §1b) already autoregulate
*session-to-session* off self-reported feedback, but that's a single-session
nudge, not a *week-scale* "you need a break" signal. Explicitly **rule-based,
not ML** per the brief — this app has nowhere near the data volume (single
local user, MVP-stage) to fit anything, and a transparent rule is something
the user can understand and override, which matters more for a
fatigue/injury-adjacent recommendation than raw predictive accuracy would.

### Proposed rule

Trigger a deload recommendation when **any** of:

1. **Volume-based** (needs #2): a majority of actively-trained muscle groups
   sit at `over_mrv` for `DELOAD_VOLUME_STREAK_WEEKS` (2) consecutive weeks.
2. **Feedback-based** (already available today): `smoothFeedback`
   (ALGORITHM.md §1b) resolves to `'poor'` for `DELOAD_FEEDBACK_STREAK`
   (2) consecutive completed sessions — i.e., the trend, not a single bad
   session, since `smoothFeedback` already filters out one-off noise.
3. **Performance-regression-based**: the Epley-projected best 1RM
   (`estimateProgressedWeightKg`'s internal `estimateOneRepMax`, ALGORITHM.md
   §1e) for a tracked compound lift has *declined* across
   `DELOAD_REGRESSION_STREAK` (3) consecutive sessions of that exercise —
   the "stall/reversal" signal independent of self-report.

Rule 1 needs #2 (hence "depends on"); rules 2–3 could actually ship
standalone before #2 lands, if sequencing wants a cheaper first cut.

Deliberately **surfaced, not silently applied** — unlike the session-level
feedback nudge (a ±5–10% weight change is invisible in normal use), a
week-long volume/intensity cut is a big enough change in what the user sees
that it should be an explicit banner ("Your recent sessions suggest a deload
week — reduce volume for the next 7 days?") with an opt-in action, not
something that silently changes next session's numbers out from under them.

### DB schema impact

New table needed — the recommendation/active-state has to persist across
session-generation calls (so it doesn't silently re-trigger or vanish
mid-week), which a pure derived query can't do on its own since "did the user
already dismiss/accept this" is genuine user state, not something
re-derivable from workout history.

```typescript
// src/db/schema.ts — new table, migration 0011_<generated-name>.sql
// One row per user (like `users` itself) — MVP is single-user, so no
// composite key needed, matching the `users` table's own precedent.
export const userDeloadState = sqliteTable('user_deload_state', {
  userId: integer('user_id').primaryKey().references(() => users.id),
  status: text('status', { enum: ['none', 'recommended', 'active'] })
    .notNull()
    .default('none'),
  recommendedAt: integer('recommended_at', { mode: 'timestamp' }),
  activeUntil: integer('active_until', { mode: 'timestamp' }), // set when the
    // user accepts; deload multipliers apply until this timestamp, then the
    // row resets to 'none' — same "compute once, don't need a cron" pattern
    // as everything else here (checked lazily at next session-build time).
});
```

### Pseudocode

```typescript
// src/features/workout/deload.ts (new module)

function detectDeloadNeed(
  volumeTrend: VolumeStatus[][], // last N weeks, per muscle group
  feedbackHistory: (WorkoutFeedback | null)[], // newest first
  oneRmTrend: number[], // newest first, per tracked compound
): boolean {
  const volumeFlag = /* rule 1 */;
  const feedbackFlag = feedbackHistory
    .slice(0, DELOAD_FEEDBACK_STREAK)
    .every((f) => f === 'poor');
  const regressionFlag = isMonotonicDecline(oneRmTrend.slice(0, DELOAD_REGRESSION_STREAK));
  return volumeFlag || feedbackFlag || regressionFlag;
}
```

```typescript
// weightEstimation.ts — deload multiplier, same mechanism as
// FEEDBACK_WEIGHT_MULTIPLIER, gated on ctx.deloadActive instead of a per-
// session rating.
const DELOAD_SET_MULTIPLIER = 0.6;
const DELOAD_WEIGHT_MULTIPLIER = 0.9;
```

---

## 4. Rep ranges / rest by training goal — SHIPPED

Moved to [ALGORITHM.md §1f](./ALGORITHM.md#1f-goal-driven-rep-rangesrest-and-three-tier-exercise-feedback)
per this document's own convention (see intro). `weightEstimation.ts`'s
`BASE_SETS_REPS` now reads `users.goal`; rest duration lives in the new
`restDuration.ts`.

---

## 5. Persistent user feedback: Recommend More / Less / Never Again — SHIPPED

Moved to [ALGORITHM.md §1f](./ALGORITHM.md#1f-goal-driven-rep-rangesrest-and-three-tier-exercise-feedback)
per this document's own convention (see intro). `exercise_preferences.preference`
now has a third `less_preferred` state; `WorkoutContext.lessPreferred` feeds
a soft penalty in `scoreExercise`.

---

## 6. Substitution chains for exercise progression — P2, deferred

### Rationale

`swapWorkoutExercise` (ALGORITHM.md §1c) already substitutes one exercise
for another *within a session*, but it picks a same-priority-tier candidate
from the whole muscle-group pool — there's no notion of a **progression
chain** (assisted pull-up → pull-up → weighted pull-up; incline push-up →
push-up → archer push-up) that would let the app proactively suggest "you've
hit the rep ceiling on X three sessions running — ready to progress to Y?"
the way dedicated progression-tracking apps do. This is explicitly deferred:
it needs a curated substitution graph (which exercise progresses to which),
and that's **human curation work**, not an engineering task — the exact same
blocker as the still-open "Human review never happened" item in
ALGORITHM.md §6 item 1 (the 45 `STAPLES` and 289 exclusions have never been
manually reviewed end-to-end either). Building the mechanism before the data
exists to back it would be premature; the existing `pattern`/`region`
taxonomy fields (`src/features/workout/taxonomy.ts`) capture movement
*similarity* for MMR diversity, but not a *difficulty ordering* within a
movement family, so they can't be reused as-is for this.

### DB schema impact (sketch only — not committing to this until curation work is scoped)

```typescript
// A new table would be needed — this is a graph, not something derivable
// from existing exercise fields.
export const exerciseSubstitutions = sqliteTable('exercise_substitutions', {
  exerciseId: text('exercise_id').notNull().references(() => exercises.id),
  substituteExerciseId: text('substitute_exercise_id').notNull().references(() => exercises.id),
  relationship: text('relationship', { enum: ['progression', 'regression'] }).notNull(),
}, (table) => [primaryKey({ columns: [table.exerciseId, table.substituteExerciseId] })]);
```

### Pseudocode (sketch)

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

---

## 7. Muscle heatmap UI — P2, deferred

### Rationale

A body-map visualization (front/back silhouette, color-coded by
recovery/volume state) is purely presentational — it's a read-only view over
data #1 (`muscleRecovery`) and #2 (`weeklyVolumeByMuscleGroup` vs.
`VOLUME_LANDMARKS`) would already produce once built, not a new algorithm
concern. It would live alongside the existing per-exercise "History" tab
(ALGORITHM.md's progress feature, `src/features/progress`) rather than as a
revived standalone Progress tab — see PRODUCT.md on why that tab was folded
into the exercise detail screen. Correctly deferred until #1/#2 land:
building the UI first would mean either mocking the data model twice (once
for the UI, once for real) or guessing at a shape that #1/#2's actual
implementation might not match.

### DB schema impact

None — presentational only, reads existing query outputs.

### Pseudocode (sketch)

```typescript
// src/features/progress/hooks/useMuscleHeatmap.ts (new)
export type MuscleHeatmapEntry = {
  muscleGroupName: string;
  recovery: number;       // from #1's getMuscleGroupRecoveryContext
  volumeStatus: VolumeStatus; // from #2's classifyVolume
};

export function useMuscleHeatmap(userId: number): MuscleHeatmapEntry[] {
  // combine the two existing queries into one view-model, no new logic
}
```

---

## Recommended implementation order

1. ~~**#4 (rep ranges/rest by goal) and #5 (persistent More/Less/Never
   feedback) first.**~~ **Shipped** (see ALGORITHM.md §1f) — neither touched
   `scoring.ts`'s core `scoreExercise` / `pickForGroup` / MMR path.
2. **#1 (muscle-group recovery) and #2 (MEV/MAV/MRV volume landmarks)
   next** — these are the real algorithm upgrades, and #2 depends on the
   fatigue-tracking groundwork #1 lays (both read the same underlying
   per-muscle-group join query, just windowed differently — recovery in
   hours, volume in a 7-day window). **Re-run the full validation suite
   against the 584/873-exercise pool after each of these two lands**, the
   same way ALGORITHM.md §2a/§4 validated `excludeFromPool` and the
   substring-collision fix against the real dataset — a new scoring term
   changing exercise-selection distributions is exactly the kind of change
   that needs `__tests__/scoring.test.ts`'s existing "recency/temperature
   tuning" simulation re-checked (dominant-but-not-deterministic /
   no-total-dominance bounds), not just unit tests of the new function in
   isolation.
3. **#3 (deload detection) after #2**, since it depends on #2's
   volume-vs-landmark classification for its strongest rule (rule 1); rules
   2–3 (feedback-streak, 1RM-regression) could ship earlier as a cheaper
   partial cut if sequencing wants deload signal sooner, but the full
   three-rule design waits on #2.
4. **#6 (substitution chains) and #7 (muscle heatmap) stay backlog** — #6 is
   blocked on human curation work (not an engineering task), #7 is blocked on
   #1/#2's data model actually existing to visualize. Revisit both once the
   above ships and it's clear what #1/#2's real output shapes look like.
