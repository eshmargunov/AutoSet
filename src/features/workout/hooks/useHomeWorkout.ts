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
  const [isLoading, setIsLoading] = useState(true);
  const [isStarting, setIsStarting] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setIsLoading(true);
    Promise.all([getInProgressSession(userId), getCompletedSessions(userId)]).then(
      ([inProgress, completed]) => {
        if (cancelled) return;
        setInProgressSessionId(inProgress?.id ?? null);
        setHistory(completed);
        setIsLoading(false);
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

  return { inProgressSessionId, history, isLoading, isStarting, start };
}
