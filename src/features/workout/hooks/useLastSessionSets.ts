import { useEffect, useState } from 'react';

import { getLastSessionSets } from '../api';
import type { LoggedSet } from '../weightEstimation';

// Feeds estimateProgressedWeightKg's real-history weight suggestion (see
// weightEstimation.ts) — distinct from useLastPerformance, which is a single
// set for the "last time" UI reference/delta only. null while loading, []
// once loaded with no history yet for this exercise.
export function useLastSessionSets(userId: number | undefined, exerciseId: string): LoggedSet[] | null {
  const [result, setResult] = useState<LoggedSet[] | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getLastSessionSets(userId, exerciseId).then((value) => {
      if (!cancelled) setResult(value);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, exerciseId]);

  return result;
}
