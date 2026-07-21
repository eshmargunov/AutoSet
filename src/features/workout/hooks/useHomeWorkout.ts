import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { getCompletedSessions, getInProgressSession, previewNextRotation, startWorkoutSession } from '../api';
import type { RotationKey } from '../rotation';
import type { CompletedSessionSummary } from '../types';

export type NextRotationPreview = { key: RotationKey; muscleNames: string[] };

export type UseHomeWorkout = {
  inProgressSessionId: number | null;
  history: CompletedSessionSummary[];
  nextRotation: NextRotationPreview | null;
  isLoading: boolean;
  isStarting: boolean;
  start: () => Promise<number>;
};

export function useHomeWorkout(userId: number | undefined): UseHomeWorkout {
  const [inProgressSessionId, setInProgressSessionId] = useState<number | null>(null);
  const [history, setHistory] = useState<CompletedSessionSummary[]>([]);
  const [nextRotation, setNextRotation] = useState<NextRotationPreview | null>(null);
  // Loading is derived by comparing the userId a fetch resolved for against
  // the current one, rather than toggled imperatively — avoids an extra
  // synchronous render whenever userId changes (see the focus effect below).
  const [loadedUserId, setLoadedUserId] = useState<number | undefined>(undefined);
  const [isStarting, setIsStarting] = useState(false);

  // Refetches on every focus (not just mount) — e.g. pausing an in-progress
  // workout navigates back here, and the "Start"/"Resume" button needs to
  // reflect that a session now exists instead of the stale pre-workout
  // state. Mirrors useWorkoutSession's own useFocusEffect for the same reason.
  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let cancelled = false;
      Promise.all([
        getInProgressSession(userId),
        getCompletedSessions(userId),
        previewNextRotation(userId),
      ]).then(([inProgress, completed, preview]) => {
        if (cancelled) return;
        setInProgressSessionId(inProgress?.id ?? null);
        setHistory(completed);
        setNextRotation(preview);
        setLoadedUserId(userId);
      });
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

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
  return { inProgressSessionId, history, nextRotation, isLoading, isStarting, start };
}
