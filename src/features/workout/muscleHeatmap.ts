// Today's-plan muscle recovery status (ALGORITHM.md §7b) — a read-only view
// over api.ts's getMuscleGroupRecoveryContext, scoped to just the muscle
// groups in the day's rotation entry (3, per the Push/Pull/Legs split), not
// all 17. A first attempt at this covered every muscle group as a flat wall
// of same-colored/same-shaped pills and was reverted for reading as visual
// noise (see ALGORITHM.md §7b's history) — scoping to "today's muscles only"
// sidesteps that: with just 3 entries, a fresh install showing all-fresh is
// a small, honest default rather than 13 repeated pills.

// Same [0, 1] fatigue scale getMuscleGroupRecoveryContext produces (linear
// decay to 0 by RECOVERY_WINDOW_HOURS, scoring.ts). Tertile split — a
// first-guess threshold, not calibrated against outcome data, same caveat as
// every other constant in ALGORITHM.md §6 (recovery/volume/deload numbers).
export const RECOVERING_THRESHOLD = 1 / 3;
export const FATIGUED_THRESHOLD = 2 / 3;

export type RecoveryBucket = 'fresh' | 'recovering' | 'fatigued';

export function classifyRecovery(fatigue: number): RecoveryBucket {
  if (fatigue >= FATIGUED_THRESHOLD) return 'fatigued';
  if (fatigue >= RECOVERING_THRESHOLD) return 'recovering';
  return 'fresh';
}

export type MuscleHeatmapEntry = { muscleName: string; bucket: RecoveryBucket };

// muscleNames is the rotation entry's own ordered list (rotation.ts) — order
// is preserved so callers can render in the same order as the rest of the
// "today's plan" card. A muscle absent from recoveryByMuscle (untouched in
// the recovery window) is 'fresh' by construction, not a missing-data case.
export function buildMuscleHeatmap(
  muscleNames: string[],
  recoveryByMuscle: Map<string, number>,
): MuscleHeatmapEntry[] {
  return muscleNames.map((muscleName) => ({
    muscleName,
    bucket: classifyRecovery(recoveryByMuscle.get(muscleName) ?? 0),
  }));
}

// Display order for TodayPlanCard's muscle pills: 'fresh' first (the
// unremarkable, expected case — see MusclePill's comment on why it renders
// unchanged), 'recovering'/'fatigued' pushed to the end so the exceptions
// that need a second look don't crowd out the plain ones ahead of them.
// Relative order within each group is preserved (rotation.ts's own order).
export function orderMuscleNamesByStatus(muscleNames: string[], status: MuscleHeatmapEntry[]): string[] {
  const bucketByName = new Map(status.map((entry) => [entry.muscleName, entry.bucket]));
  const isFresh = (name: string) => (bucketByName.get(name) ?? 'fresh') === 'fresh';
  return [...muscleNames.filter(isFresh), ...muscleNames.filter((name) => !isFresh(name))];
}
