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
