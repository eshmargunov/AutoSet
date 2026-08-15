import { useMemo } from 'react';

import { getLastCompletedRotationKey, getRestDaysByRotationKey, type RestDaysByRotationKey } from '../rotationExplanation';
import type { RotationKey } from '../rotation';
import type { CompletedSessionSummary } from '../types';

export type RotationExplanation = {
  lastKey: RotationKey | null;
  restDaysByKey: RestDaysByRotationKey;
};

// Thin useMemo wrapper around rotationExplanation.ts's pure functions — kept
// as its own hook (rather than folded into useHomeWorkout) so the "Why this
// workout" sheet's data has no bearing on the rest of Home's fetch/refresh
// coordination, mirroring homeState.ts (pure) + useHomeState.ts (hook) split.
export function useRotationExplanation(history: CompletedSessionSummary[]): RotationExplanation {
  return useMemo(
    () => ({
      lastKey: getLastCompletedRotationKey(history),
      restDaysByKey: getRestDaysByRotationKey(history, new Date()),
    }),
    [history],
  );
}
