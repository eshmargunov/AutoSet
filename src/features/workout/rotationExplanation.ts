// Derives the display-only data behind the "Why this workout" sheet
// (design_handoff_algo_why_rotation) from data the Home screen already
// fetches — no new selection logic, just reshaping `history` for display.
// The rotation choice itself stays entirely in api.ts's
// determineNextRotationEntry/previewNextRotation; this module never
// influences it.

import { daysAgo } from '@/utils/date';

import { MUSCLE_GROUP_ROTATION, sessionPlanKey, type RotationKey } from './rotation';
import type { CompletedSessionSummary } from './types';

export type RestDaysByRotationKey = Record<RotationKey, number | null>;

// The rotation entry of the most recently completed session — the "prev"
// chip in the cycle diagram and the subject of the sheet's "last time was
// {{last}}" sentence. null when the user has no completed sessions yet
// (nothing to honestly claim happened "last time").
export function getLastCompletedRotationKey(history: readonly CompletedSessionSummary[]): RotationKey | null {
  const mostRecent = history[0];
  return mostRecent ? asRotationKey(sessionPlanKey(mostRecent)) : null;
}

// The sheet this module feeds explains the Push/Pull/Legs cycle, so a
// full-body session (which belongs to no cycle entry) reads the same as
// "no rotation session yet" rather than being forced into one of the three.
function asRotationKey(key: ReturnType<typeof sessionPlanKey>): RotationKey | null {
  return key === null || key === 'full_body' ? null : key;
}

// For each of the three rotation entries, how many days ago its most recent
// completed session ended (or started, if never marked ended — same
// fallback as isSessionCompletedToday). null means the group has never been
// trained, which the sheet renders as "not yet" rather than a fabricated
// day count.
export function getRestDaysByRotationKey(history: readonly CompletedSessionSummary[], now: Date): RestDaysByRotationKey {
  const mostRecentByKey = new Map<RotationKey, CompletedSessionSummary>();
  for (const session of history) {
    const key = asRotationKey(sessionPlanKey(session));
    if (key && !mostRecentByKey.has(key)) mostRecentByKey.set(key, session);
  }

  const result = {} as RestDaysByRotationKey;
  for (const entry of MUSCLE_GROUP_ROTATION) {
    const session = mostRecentByKey.get(entry.key);
    result[entry.key] = session ? daysAgo(session.endedAt ?? session.startedAt, now) : null;
  }
  return result;
}
