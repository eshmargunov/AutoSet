import { useEffect, useState } from 'react';

import { getCompletedSessions, getInProgressSession, startWorkoutSession } from '../api';
import type { CompletedSessionSummary } from '../types';

export type UseHomeWorkout = {
  inProgressSessionId: number | null;
  history: CompletedSessionSummary[];
  isLoading: boolean;
  isStarting: boolean;
  start: () => Promise<number>;
};

export function useHomeWorkout(userId: number | undefined): UseHomeWorkout {
  const [inProgressSessionId, setInProgressSessionId] = useState<number | null>(null);
  const [history, setHistory] = useState<CompletedSessionSummary[]>([]);
  // Loading is derived by comparing the userId a fetch resolved for against
  // the current one, rather than toggled imperatively — avoids an extra
  // synchronous render whenever userId changes (see useEffect below).
  const [loadedUserId, setLoadedUserId] = useState<number | undefined>(undefined);
  const [isStarting, setIsStarting] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    Promise.all([getInProgressSession(userId), getCompletedSessions(userId)]).then(
      ([inProgress, completed]) => {
        if (cancelled) return;
        setInProgressSessionId(inProgress?.id ?? null);
        setHistory(completed);
        setLoadedUserId(userId);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function start(): Promise<number> {
    if (!userId) throw new Error('No current user');
    setIsStarting(true);
    try {
      return await startWorkoutSession(userId);
    } finally {
      setIsStarting(false);
    }
  }

  const isLoading = userId === undefined || loadedUserId !== userId;
  return { inProgressSessionId, history, isLoading, isStarting, start };
}
