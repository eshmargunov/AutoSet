import { useEffect, useState } from 'react';

import { getLastPerformance, type LastPerformance } from '../api';

// Feeds the pale "last time" reference on the active workout screen — the
// weight/reps actually logged the last time this exercise appeared in a
// completed session, as opposed to estimateStartingWeightKg's rough guess.
export function useLastPerformance(userId: number | undefined, exerciseId: string): LastPerformance {
  const [result, setResult] = useState<LastPerformance>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getLastPerformance(userId, exerciseId).then((value) => {
      if (!cancelled) setResult(value);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, exerciseId]);

  return result;
}
