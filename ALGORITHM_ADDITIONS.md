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

## 1. Muscle-group-level recovery — SHIPPED

Moved to [ALGORITHM.md §1g](./ALGORITHM.md#1g-muscle-group-recovery-and-weekly-volume-landmarks-mevmavmrv)
per this document's own convention (see intro). `scoring.ts` gained a
`recoveryFit` term fed by `api.ts`'s new `getMuscleGroupRecoveryContext`.

---

## 2. MEV/MAV/MRV volume landmarks — SHIPPED

Moved to [ALGORITHM.md §1g](./ALGORITHM.md#1g-muscle-group-recovery-and-weekly-volume-landmarks-mevmavmrv)
per this document's own convention (see intro). New `volumeLandmarks.ts` +
`api.ts`'s `getWeeklyVolumeByMuscleGroup` feed a `volumeStatus` parameter on
`weightEstimation.ts`'s `estimateTargetSetsReps`.

---

## 3. Deload detection (rule-based) — SHIPPED

Moved to [ALGORITHM.md §1h](./ALGORITHM.md#1h-rule-based-deload-detection)
per this document's own convention (see intro). New `deload.ts` module
(`detectDeloadNeed`, all three originally-proposed rules implemented) plus a
`user_deload_state` table (migration `0011_ambitious_wrecker.sql`, matching
the schema sketched below almost exactly — one addition: a `dismissedUntil`
column not in the original sketch, added so a dismissed recommendation is
snoozed instead of immediately re-triggering on the very next check).
`DELOAD_SET_MULTIPLIER`/`DELOAD_WEIGHT_MULTIPLIER` both shipped as proposed.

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
2. ~~**#1 (muscle-group recovery) and #2 (MEV/MAV/MRV volume landmarks)
   next.**~~ **Shipped** (see ALGORITHM.md §1g) — unlike #4/#5, these did
   touch `scoring.ts`'s core scoring path (`recoveryFit` is an additive term
   in `scoreExercise`); re-validated against `__tests__/scoring.test.ts`'s
   existing "recency/temperature tuning" dominance simulation and the
   584/873-exercise pool (`seed-enrichment.integration.test.ts`), both
   unaffected since `muscleRecovery` is optional and no existing context
   sets it.
3. ~~**#3 (deload detection) next.**~~ **Shipped** (see ALGORITHM.md §1h) —
   all three rules implemented (not just the #2-dependent volume one), plus
   the persisted `none`/`recommended`/`active` state machine and the
   Home-screen banner UI the original proposal called for but didn't scope
   in detail.
4. **#6 (substitution chains) and #7 (muscle heatmap) remain backlog** — #6
   is blocked on human curation work (not an engineering task); #7's data
   dependency (#1/#2, and now #3's own detection queries) is fully
   satisfied, so it's unblocked but still lower priority — a pure UI layer
   over `getMuscleGroupRecoveryContext` + `getWeeklyVolumeByMuscleGroup`'s
   real output shapes. With #1–#5 all shipped, this is the only remaining
   open item in this document besides #6.
