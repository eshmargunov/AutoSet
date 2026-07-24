import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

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
  // Guards against an older, slower-resolving fetch overwriting a newer one
  // — the focus-triggered and AppState-triggered refreshes below can now
  // both be in flight around the same time, so a boolean "cancelled" flag
  // (scoped to a single effect run) isn't enough on its own.
  const requestIdRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const requestId = ++requestIdRef.current;
    const [inProgress, completed, preview] = await Promise.all([
      getInProgressSession(userId),
      getCompletedSessions(userId),
      previewNextRotation(userId),
    ]);
    if (requestId !== requestIdRef.current) return;
    setInProgressSessionId(inProgress?.id ?? null);
    setHistory(completed);
    setNextRotation(preview);
    setLoadedUserId(userId);
  }, [userId]);

  // Refetches on every focus (not just mount) — e.g. pausing an in-progress
  // workout navigates back here, and the "Start"/"Resume" button needs to
  // reflect that a session now exists instead of the stale pre-workout
  // state. Mirrors useWorkoutSession's own useFocusEffect for the same reason.
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  // Refetches when the app returns to the foreground, in addition to on
  // navigation focus — locking the phone mid-workout and reopening later
  // resumes the same still-mounted Home screen without ever firing a
  // navigation focus event (nothing was pushed/popped), so without this the
  // history list kept showing whatever it last fetched (e.g. before that
  // day's workout) until the app was fully force-closed and relaunched.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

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
