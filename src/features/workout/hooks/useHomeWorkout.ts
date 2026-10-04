import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { usePlannedSessionStore } from '@/store/plannedSessionStore';

import { getCompletedSessions, getInProgressSession, previewNextRotation, startWorkoutSession } from '../api';
import type { MuscleHeatmapEntry } from '../muscleHeatmap';
import { createRefreshCoordinator } from '../refreshCoordinator';
import type { SessionPlanKey } from '../rotation';
import type { CompletedSessionSummary } from '../types';

export type NextRotationPreview = { key: SessionPlanKey; muscleNames: string[]; muscleStatus: MuscleHeatmapEntry[] };

export type UseHomeWorkout = {
  inProgressSessionId: number | null;
  history: CompletedSessionSummary[];
  nextRotation: NextRotationPreview | null;
  isLoading: boolean;
  // True while a refresh is in flight, from either trigger (navigation
  // focus or the app returning to the foreground) — both now fire the fetch
  // without any navigation transition or user action to hang a loading
  // state off of, so the screen needs this to show its own indicator for a
  // refresh that's taking a while. Not gated by any delay itself — see
  // WorkoutsScreen, which only surfaces this after it's stayed true for a
  // bit, so a normal fast refresh doesn't flash a spinner.
  isRefreshing: boolean;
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
  const [isRefreshing, setIsRefreshing] = useState(false);

  // The dedup-against-out-of-order-responses and AppState wiring live in
  // createRefreshCoordinator (framework-free, unit-tested on its own in
  // refreshCoordinator.test.ts) since this hook can no longer assume a
  // single in-flight fetch at a time — see the AppState effect below.
  const coordinator = useMemo(
    () =>
      createRefreshCoordinator(
        async () => {
          if (!userId) return null;
          const [inProgress, completed, preview] = await Promise.all([
            getInProgressSession(userId),
            getCompletedSessions(userId),
            previewNextRotation(userId),
          ]);
          return { userId, inProgress, completed, preview };
        },
        (data) => {
          if (!data) return;
          setInProgressSessionId(data.inProgress?.id ?? null);
          setHistory(data.completed);
          setNextRotation(data.preview);
          setLoadedUserId(data.userId);
        },
        { onRefreshingChange: setIsRefreshing },
      ),
    [userId],
  );

  // Refetches on every focus (not just mount) — e.g. pausing an in-progress
  // workout navigates back here, and the "Start"/"Resume" button needs to
  // reflect that a session now exists instead of the stale pre-workout
  // state. Mirrors useWorkoutSession's own useFocusEffect for the same reason.
  useFocusEffect(
    useCallback(() => {
      coordinator.refresh();
    }, [coordinator]),
  );

  // Refetches when the app returns to the foreground, in addition to on
  // navigation focus — locking the phone mid-workout and reopening later
  // resumes the same still-mounted Home screen without ever firing a
  // navigation focus event (nothing was pushed/popped), so without this the
  // history list kept showing whatever it last fetched (e.g. before that
  // day's workout) until the app was fully force-closed and relaunched.
  useEffect(() => coordinator.subscribeAppState(AppState), [coordinator]);

  async function start(): Promise<number> {
    if (!userId) throw new Error('No current user');
    setIsStarting(true);
    try {
      // If "View plan" already primed the plannedSessionStore for this user,
      // reuse that exact composition instead of resampling — otherwise a
      // user who checked the plan and then hit this quick-start button
      // (rather than the preview screen's own) could get a different
      // session than the one they just looked at. See the store's doc
      // comment and api.ts's buildSessionComposition for why a fresh call
      // isn't guaranteed to agree with a prior one.
      const stored = usePlannedSessionStore.getState();
      const precomputed = stored.userId === userId ? (stored.composition ?? undefined) : undefined;
      const sessionId = await startWorkoutSession(userId, precomputed);
      usePlannedSessionStore.getState().clearPlanned();
      return sessionId;
    } finally {
      setIsStarting(false);
    }
  }

  const isLoading = userId === undefined || loadedUserId !== userId;
  return { inProgressSessionId, history, nextRotation, isLoading, isRefreshing, isStarting, start };
}
