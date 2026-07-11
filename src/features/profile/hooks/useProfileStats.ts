import { useEffect, useState } from 'react';

import { getCompletedSessions } from '@/features/workout/api';

export type UseProfileStats = {
  totalWorkouts: number;
  isLoading: boolean;
};

export function useProfileStats(userId: number | undefined): UseProfileStats {
  const [totalWorkouts, setTotalWorkouts] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!userId) {
      setTotalWorkouts(0);
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    getCompletedSessions(userId).then((sessions) => {
      if (!cancelled) {
        setTotalWorkouts(sessions.length);
        setIsLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return { totalWorkouts, isLoading };
}
