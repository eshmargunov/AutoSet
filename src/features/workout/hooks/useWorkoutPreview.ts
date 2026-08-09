import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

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
          const result = await previewWorkoutSession(userId);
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

  // Refetches on every focus (not just mount), same reasoning as
  // useHomeWorkout — e.g. coming back to this screen after the composition
  // may have gone stale.
  useFocusEffect(
    useCallback(() => {
      coordinator.refresh();
    }, [coordinator]),
  );

  useEffect(() => coordinator.subscribeAppState(AppState), [coordinator]);

  async function start(): Promise<number> {
    if (!userId) throw new Error('No current user');
    setIsStarting(true);
    try {
      return await startWorkoutSession(userId, composition ?? undefined);
    } finally {
      setIsStarting(false);
    }
  }

  const isLoading = userId === undefined || loadedUserId !== userId;
  return { preview, isLoading, isRefreshing, isStarting, start };
}
