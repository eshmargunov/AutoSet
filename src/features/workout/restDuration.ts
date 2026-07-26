// Flat rest duration regardless of training goal or exercise mechanic — a
// goal/mechanic-aware table (strength/hypertrophy/endurance x compound/
// isolation) was tried and reverted per user feedback 2026-07-26: a 3-minute
// rest for strength+compound read as broken/unfinished rather than
// intentional. See ALGORITHM.md §1f.
export const REST_SECONDS = 60;

export function estimateRestSeconds(): number {
  return REST_SECONDS;
}
