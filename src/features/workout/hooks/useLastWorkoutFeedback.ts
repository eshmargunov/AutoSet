import { useEffect, useState } from 'react';

import { getLastWorkoutFeedback } from '../api';
import type { WorkoutFeedback } from '../api';

// Feeds the starting-weight prefill (estimateStartingWeightKg) on the active
// workout screen with the same autoregulation signal session generation
// uses — the rating on the user's most recently *completed* session, not
// this one (which has no feedback yet while in progress).
export function useLastWorkoutFeedback(userId?: number): WorkoutFeedback | null {
  const [feedback, setFeedback] = useState<WorkoutFeedback | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getLastWorkoutFeedback(userId).then((result) => {
      if (!cancelled) setFeedback(result);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return feedback;
}
