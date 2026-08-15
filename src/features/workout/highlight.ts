// A single "earned" highlight for a finished workout (design handoff §16/
// §17/§18/§31) — shown on the post-workout Summary screen and again on
// Home's completed_today state (same data, same computation, computed once
// per session by getWorkoutHighlight in api.ts). Deliberately at most one:
// a personal best beats a smaller progression beats a consistency note
// beats nothing, so a session that hits several of these doesn't turn into
// a wall of badges. Types carry the raw exerciseId/exerciseName (matching
// this codebase's existing translate-at-render-time convention, e.g.
// ActiveExerciseCard's PR banner) rather than a pre-formatted string.

export type WorkoutHighlightData =
  | { type: 'personal_best'; exerciseId: string; exerciseName: string; weightKg: number; deltaKg: number }
  | { type: 'progression'; exerciseId: string; exerciseName: string; weightKg: number; deltaKg: number }
  | { type: 'consistency'; workoutsThisWeek: number; goalPerWeek: number };

export type HighlightCandidate =
  | { type: 'personal_best'; exerciseId: string; exerciseName: string; weightKg: number; deltaKg: number }
  | { type: 'progression'; exerciseId: string; exerciseName: string; weightKg: number; deltaKg: number };

export type ConsistencyInput = { workoutsThisWeek: number; goalPerWeek: number };

function pickLargestDelta<T extends { deltaKg: number }>(items: T[]): T {
  return items.reduce((best, item) => (item.deltaKg > best.deltaKg ? item : best));
}

// Pure selection so the priority order is unit-testable without a database
// — see __tests__/highlight.test.ts. getWorkoutHighlight (api.ts) is the
// only caller: it builds `candidates` from real PR/last-performance
// comparisons and `consistency` from the user's completed-session history.
export function selectHighlight(
  candidates: HighlightCandidate[],
  consistency: ConsistencyInput | null,
): WorkoutHighlightData | null {
  const personalBests = candidates.filter((c): c is Extract<HighlightCandidate, { type: 'personal_best' }> =>
    c.type === 'personal_best',
  );
  if (personalBests.length > 0) return pickLargestDelta(personalBests);

  const progressions = candidates.filter((c): c is Extract<HighlightCandidate, { type: 'progression' }> =>
    c.type === 'progression',
  );
  if (progressions.length > 0) return pickLargestDelta(progressions);

  // Exactly the session that crosses the goal, not "at or above" it — a
  // reward has to be earned once, not become a standing state for every
  // remaining session that week (design handoff §84: "reward must be
  // earned"). workoutsThisWeek only ever increments by one session at a
  // time, so this is the single week-numbered session where the goal is
  // first met; the 4th/5th session that same week no longer qualifies.
  if (consistency && consistency.workoutsThisWeek === consistency.goalPerWeek) {
    return { type: 'consistency', workoutsThisWeek: consistency.workoutsThisWeek, goalPerWeek: consistency.goalPerWeek };
  }

  return null;
}
