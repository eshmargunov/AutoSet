import { useEffect, useState } from 'react';

import { getCompletedSessions } from '@/features/workout/api';

export type UseProfileStats = {
  totalWorkouts: number;
  isLoading: boolean;
};

export function useProfileStats(userId: number | undefined): UseProfileStats {
  const [totalWorkouts, setTotalWorkouts] = useState(0);
  // Loading is derived by comparing the userId a fetch resolved for against
  // the current one, rather than toggled imperatively — avoids an extra
  // synchronous render whenever userId changes (see useEffect below).
  const [loadedUserId, setLoadedUserId] = useState<number | undefined>(undefined);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getCompletedSessions(userId).then((sessions) => {
      if (!cancelled) {
        setTotalWorkouts(sessions.length);
        setLoadedUserId(userId);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return {
    totalWorkouts: userId ? totalWorkouts : 0,
    isLoading: !!userId && loadedUserId !== userId,
  };
}
