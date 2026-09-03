import { useEffect, useMemo, useState } from 'react';

import { usePlannedSessionStore } from '@/store/plannedSessionStore';

import { previewWorkoutSession, startWorkoutSession, type WorkoutPreview, type WorkoutSessionComposition } from '../api';
import { createRefreshCoordinator } from '../refreshCoordinator';

export type UseWorkoutPreview = {
  preview: WorkoutPreview | null;
  isLoading: boolean;
  isRefreshing: boolean;
  isStarting: boolean;
  // Persists the exact composition this hook last previewed (see api.ts's
  // previewWorkoutSession doc comment) rather than letting startWorkoutSession
  // reselect — a fresh selection is not guaranteed to match what was shown.
  start: () => Promise<number>;
};

export function useWorkoutPreview(userId: number | undefined): UseWorkoutPreview {
  const [preview, setPreview] = useState<WorkoutPreview | null>(null);
  const [composition, setComposition] = useState<WorkoutSessionComposition | null>(null);
  // Loading is derived by comparing the userId a fetch resolved for against
  // the current one, rather than toggled imperatively — same pattern as
  // useHomeWorkout.
  const [loadedUserId, setLoadedUserId] = useState<number | undefined>(undefined);
  const [isStarting, setIsStarting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const coordinator = useMemo(
    () =>
      createRefreshCoordinator(
        async () => {
          if (!userId) return null;
          // Reuse the plannedSessionStore entry if one already exists for
          // this user (e.g. Home's own load already primed it, or this is a
          // re-visit of this screen) instead of resampling — see the
          // store's doc comment for why a fresh call isn't guaranteed to
          // agree with what's already been shown/planned.
          const stored = usePlannedSessionStore.getState();
          if (stored.userId === userId && stored.preview && stored.composition) {
            return { userId, result: { preview: stored.preview, composition: stored.composition } };
          }
          const result = await previewWorkoutSession(userId);
          usePlannedSessionStore.getState().setPlanned(userId, result.preview, result.composition);
          return { userId, result };
        },
        (data) => {
          if (!data) return;
          setPreview(data.result.preview);
          setComposition(data.result.composition);
          setLoadedUserId(data.userId);
        },
        { onRefreshingChange: setIsRefreshing },
      ),
    [userId],
  );

  // Deliberately fetched once per userId, NOT on every focus/foreground like
  // useHomeWorkout — previewWorkoutSession's selection samples with
  // Math.random (see api.ts's buildSessionComposition doc comment), so
  // refetching on focus would silently swap in a different exercise list
  // every time the user navigates back from an exercise's detail screen,
  // even though nothing about their session changed. The preview is meant to
  // be a stable snapshot: even navigating away to Home and reopening "View
  // plan" (a fresh mount) reuses the plannedSessionStore entry above rather
  // than rerolling — the point is that this screen always shows the exact
  // plan "Start workout" (from here or Home) is about to create.
  useEffect(() => {
    coordinator.refresh();
  }, [coordinator]);

  async function start(): Promise<number> {
    if (!userId) throw new Error('No current user');
    setIsStarting(true);
    try {
      const sessionId = await startWorkoutSession(userId, composition ?? undefined);
      // The plan has now been persisted as a real session — clear it so the
      // *next* preview reflects the rotation advancing instead of repeating
      // what was just started.
      usePlannedSessionStore.getState().clearPlanned();
      return sessionId;
    } finally {
      setIsStarting(false);
    }
  }

  const isLoading = userId === undefined || loadedUserId !== userId;
  return { preview, isLoading, isRefreshing, isStarting, start };
}
