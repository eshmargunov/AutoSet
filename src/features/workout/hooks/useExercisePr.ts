import { useEffect, useState } from 'react';

import { getExercisePr } from '../api';

// Feeds the active workout screen's "new PR" moment — the heaviest weight
// logged for this exercise before the current in-progress session, so a
// just-logged set can be compared against it. Same fetch-on-mount pattern as
// useLastPerformance.
export function useExercisePr(userId: number | undefined, exerciseId: string): number | null {
  const [result, setResult] = useState<number | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getExercisePr(userId, exerciseId).then((value) => {
      if (!cancelled) setResult(value);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, exerciseId]);

  return result;
}
