// Flat rest duration regardless of training goal or exercise mechanic — a
// goal/mechanic-aware table (strength/hypertrophy/endurance x compound/
// isolation) was tried and reverted per user feedback 2026-07-26: a 3-minute
// rest for strength+compound read as broken/unfinished rather than
// intentional. See ALGORITHM.md §1f.
export const REST_SECONDS = 60;

export function estimateRestSeconds(): number {
  return REST_SECONDS;
}

// Rough working-time estimate for a single set (setup + the lift itself) —
// used only for the pre-session time estimate on the workout preview screen
// (app/workout/preview.tsx, previewWorkoutSession in api.ts), never for the
// rest timer itself.
export const ESTIMATED_SET_WORK_SECONDS = 30;

// Session-level time estimate for the preview screen: total target sets ×
// (working time + rest between sets). Deliberately rough (shown with "≈" in
// the UI) — doesn't account for warm-up sets or transitions between
// exercises.
export function estimateSessionMinutes(totalTargetSets: number): number {
  return Math.round((totalTargetSets * (ESTIMATED_SET_WORK_SECONDS + REST_SECONDS)) / 60);
}
