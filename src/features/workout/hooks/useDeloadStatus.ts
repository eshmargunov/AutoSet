import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { acceptDeload, dismissDeload, getDeloadState } from '../api';
import { DELOAD_ACTIVE_DURATION_DAYS } from '../deload';
import type { DeloadStatus } from '../deload';

export type UseDeloadStatus = {
  status: DeloadStatus;
  activeUntil: Date | null;
  isLoading: boolean;
  accept: () => Promise<void>;
  dismiss: () => Promise<void>;
};

// Surfaces the rule-based deload recommendation (ALGORITHM_ADDITIONS.md #3)
// as a dismissible banner rather than applying it silently — see
// getDeloadState's own doc comment in api.ts for the state machine this
// wraps. Refetches on every focus (not just mount), same reasoning as
// useHomeWorkout: accepting/dismissing elsewhere (or a session completing,
// which can flip 'none' -> 'recommended') should be reflected the moment
// this screen regains focus, not just on first mount.
export function useDeloadStatus(userId: number | undefined): UseDeloadStatus {
  const [status, setStatus] = useState<DeloadStatus>('none');
  const [activeUntil, setActiveUntil] = useState<Date | null>(null);
  const [loadedUserId, setLoadedUserId] = useState<number | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let cancelled = false;
      getDeloadState(userId).then((state) => {
        if (cancelled) return;
        setStatus(state.status);
        setActiveUntil(state.activeUntil);
        setLoadedUserId(userId);
      });
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

  async function accept(): Promise<void> {
    if (!userId) return;
    await acceptDeload(userId);
    setStatus('active');
    setActiveUntil(new Date(Date.now() + DELOAD_ACTIVE_DURATION_DAYS * 24 * 60 * 60 * 1000));
  }

  async function dismiss(): Promise<void> {
    if (!userId) return;
    await dismissDeload(userId);
    setStatus('none');
    setActiveUntil(null);
  }

  return { status, activeUntil, isLoading: userId === undefined || loadedUserId !== userId, accept, dismiss };
}
