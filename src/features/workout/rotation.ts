import type { Pattern } from './taxonomy';

// Push/Pull/Legs, grouped by movement pattern rather than raw body part —
// e.g. shoulders sit on Push (heavily recruited by bench/overhead press,
// research consistently shows synergist-first ordering trains better),
// not Legs. Each muscle gets hit 2x/week if the app is used ~6x/week and
// 1x/week at 3x/week — both within the frequency range shown to beat
// classic 1x/week "bro splits" for hypertrophy at equal volume (Schoenfeld
// et al., 2016 meta-analysis and later work). See ALGORITHM.md.
//
// Abs added to Push (2026-07-25, ALGORITHM.md §6 item 1 human review) rather
// than a dedicated rotation entry or every session — it has no strong
// synergist link to any of the three days (unlike shoulders/push), so any
// placement is somewhat arbitrary; Push was picked simply to give it a home
// without adding a 4th rotation entry or touching per-session frequency
// logic. `abdominals` already had a volume-landmark size tier
// (volumeLandmarks.ts) and a pattern/region fallback for untagged movements
// (enrichment.ts) before this — it was only ever missing from rotation.
export const MUSCLE_GROUP_ROTATION = [
  {
    key: 'push',
    label: 'Push (Chest, Shoulders, Triceps, Abs)',
    muscleNames: ['chest', 'shoulders', 'triceps', 'abdominals'],
  },
  {
    key: 'pull',
    label: 'Pull (Back, Biceps)',
    muscleNames: ['lats', 'middle back', 'lower back', 'biceps'],
  },
  {
    key: 'legs',
    label: 'Legs',
    muscleNames: ['quadriceps', 'hamstrings', 'glutes', 'calves'],
  },
] as const;

export type RotationKey = (typeof MUSCLE_GROUP_ROTATION)[number]['key'];

// ---------- Full-body plan (users.workoutMode === 'full_body') ----------
//
// The alternative to the Push/Pull/Legs rotation above, for a lifter who
// trains ~once a week: the rotation is derived from completed-session
// history with no calendar state, so at one session per week PPL trains
// each muscle group once every *three* weeks — far below any useful
// stimulus (MEV for a large muscle is 8 weekly sets, see volumeLandmarks.ts).
// This plan builds every session from the same whole-body template instead,
// so one session covers the whole body. See ALGORITHM.md 1i.
//
// Two things make this a different *kind* of composition, not just a fourth
// rotation entry with more muscle names:
//
//  1. It can't be a fourth entry. determineNextRotationEntry advances
//     through MUSCLE_GROUP_ROTATION cyclically, so a 'full_body' entry
//     would come up once every four sessions — the opposite of the point.
//     It's selected by the user's mode, outside the cycle.
//  2. distributeExerciseCounts can't allocate it. That function guarantees
//     every muscle-group tag at least one exercise with a total in [5, 7];
//     for the 12 tags a whole-body session touches it computes
//     base = floor(7/12) = 0 and hands the whole budget to the first 7 tags
//     in the array, silently dropping the last 5 (every leg tag, given the
//     order below). Slots keyed by *movement pattern* allocate it instead:
//     six fundamental compound patterns cover the body in six exercises,
//     which no even per-tag split can do.

// A slot draws from `muscleGroupNames`' combined primary-muscle pool,
// narrowed to `patterns` when set. `patterns` is an ordered preference list:
// selectForFullBodySlot tries the pool filtered to these patterns first and
// falls back to the group's whole pool if that comes back empty, so a user
// without a barbell/rack still gets *a* quad exercise rather than an
// exercise-less slot (exercise pattern coverage is good but not total —
// enrichment.ts leaves ~14 exotic movements, plus every abs/forearm/neck
// exercise, with pattern: null by design).
export type FullBodySlot = {
  key: string;
  muscleGroupNames: string[];
  patterns?: Pattern[];
};

// The compound skeleton: six patterns, in session order (largest/most
// systemically demanding first — legs, then the horizontal and vertical
// press/pull pairs). There is no seventh fundamental pattern to add; a
// bigger budget buys residual isolation slots below, not a seventh compound.
export const FULL_BODY_COMPOUND_SLOTS: readonly FullBodySlot[] = [
  { key: 'squat', muscleGroupNames: ['quadriceps'], patterns: ['squat', 'leg_press', 'lunge'] },
  { key: 'hinge', muscleGroupNames: ['hamstrings', 'glutes'], patterns: ['hip_hinge', 'hip_thrust'] },
  { key: 'horizontal_press', muscleGroupNames: ['chest'], patterns: ['horizontal_press', 'incline_press', 'decline_press'] },
  { key: 'vertical_pull', muscleGroupNames: ['lats'], patterns: ['vertical_pull'] },
  { key: 'overhead_press', muscleGroupNames: ['shoulders'], patterns: ['overhead_press'] },
  { key: 'horizontal_pull', muscleGroupNames: ['middle back', 'lats'], patterns: ['horizontal_pull'] },
] as const;

// Ranked queue for whatever budget is left after the compounds. Taken in
// order until the session's exercise budget is spent, so the ordering *is*
// the priority call: abs get no work at all from the six compounds above and
// the arms only indirect (synergist) work, while calves and side delts —
// genuinely uncovered too — lose the tie-break for being small. Selected by
// muscle group, not pattern: abs legitimately carry pattern: null
// (enrichment.ts's PATTERNED_MUSCLES), so a pattern filter can't see them.
export const FULL_BODY_RESIDUAL_SLOTS: readonly FullBodySlot[] = [
  { key: 'abs', muscleGroupNames: ['abdominals'] },
  { key: 'biceps', muscleGroupNames: ['biceps'] },
  { key: 'triceps', muscleGroupNames: ['triceps'] },
  { key: 'calves', muscleGroupNames: ['calves'] },
  { key: 'side_delts', muscleGroupNames: ['shoulders'], patterns: ['lateral_raise'] },
] as const;

export const FULL_BODY_SLOTS: readonly FullBodySlot[] = [
  ...FULL_BODY_COMPOUND_SLOTS,
  ...FULL_BODY_RESIDUAL_SLOTS,
];

// Every muscle group a full-body session can touch, in slot order — the
// equivalent of a rotation entry's `muscleNames` for the Home card's
// "today's muscles" summary and recovery heatmap.
export const FULL_BODY_MUSCLE_NAMES: string[] = [
  ...new Set(FULL_BODY_SLOTS.flatMap((slot) => slot.muscleGroupNames)),
];

// Coarse labels for the Home hero's muscle summary in full-body mode:
// listing all nine of FULL_BODY_MUSCLE_NAMES there is exactly the "wall of
// identical chips" ALGORITHM.md 7b reverted. Keys match the existing
// `catalog:muscleClusters.*` strings the Exercises filter sheet already uses,
// so the two screens name body regions the same way.
export const FULL_BODY_DISPLAY_CLUSTERS = ['legs', 'chest', 'back', 'shoulders', 'arms', 'abdominals'] as const;

// ---------- Plan keys ----------

// users.workoutMode / workout_sessions.mode.
export type WorkoutMode = 'rotation' | 'full_body';

// What a session (or the next planned one) is: one of the three rotation
// entries, or the full-body plan. The display label for either is
// `workout:rotationLabel.${key}`.
export type SessionPlanKey = RotationKey | 'full_body';

/**
 * The display key for an already-created session. Reads `mode` rather than
 * inferring from muscle groups because matchRotationKey *can't* recognize a
 * full-body session: it overlaps all three rotation entries by exactly 4
 * muscle groups, and the first-best tie-break would label every one of them
 * 'push'. Rotation-mode sessions still go through matchRotationKey, which is
 * the only thing that can tell Push from Pull from Legs after the fact.
 */
export function sessionPlanKey(session: {
  mode: WorkoutMode;
  muscleGroupNames: readonly string[];
}): SessionPlanKey | null {
  return session.mode === 'full_body' ? 'full_body' : matchRotationKey(session.muscleGroupNames);
}

// adductors/abductors used to be their own Legs rotation slots (6 total),
// each guaranteed one exercise every session via distributeExerciseCounts.
// But after excluding stretches/plyometrics/manually-reviewed duplicates,
// each tag was down to exactly one pool-eligible exercise (Thigh_Adductor,
// Thigh_Abductor) — a "guaranteed slot, single candidate" combination that
// made both appear in literally every Legs session, not because they're
// unusually important but because there was nothing else to pick. Folded
// into glutes' pool instead (closest synergist — hip abduction/adduction
// heavily recruits glute medius/minimus) so they now compete with the rest
// of the glutes pool for a slot rather than owning one outright. See
// resolvePoolGroupNames (used by workout/api.ts's buildSessionComposition
// and swapWorkoutExercise) for where this is applied.
export const MUSCLE_GROUP_POOL_MERGES: Record<string, string[]> = {
  glutes: ['glutes', 'adductors', 'abductors'],
};

// Given any DB muscle-group name, returns the full set of names whose
// exercise pools should be combined when selecting for it — itself alone if
// it isn't part of any merge above.
export function resolvePoolGroupNames(muscleGroupName: string): string[] {
  for (const names of Object.values(MUSCLE_GROUP_POOL_MERGES)) {
    if (names.includes(muscleGroupName)) return names;
  }
  return [muscleGroupName];
}

// Maps a session's stored muscle-group names back to the rotation entry that
// most likely produced it, for display only (e.g. a short "Legs" heading
// instead of joining all 6 leg-day muscle group names into one giant title).
// Not used by session generation — determineNextRotationEntry in api.ts picks
// the *next* entry from completed-session history, this just labels an
// already-built session's muscle group set after the fact.
export function matchRotationKey(muscleGroupNames: readonly string[]): RotationKey | null {
  const nameSet = new Set(muscleGroupNames);
  let bestKey: RotationKey | null = null;
  let bestOverlap = 0;

  for (const entry of MUSCLE_GROUP_ROTATION) {
    const overlap = entry.muscleNames.filter((name) => nameSet.has(name)).length;
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      bestKey = entry.key;
    }
  }

  return bestKey;
}
