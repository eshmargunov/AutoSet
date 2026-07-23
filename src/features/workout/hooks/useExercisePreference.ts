import { useEffect, useState } from 'react';

import { clearExercisePreference, getExercisePreference, setExercisePreference } from '../api';
import type { ExercisePreference } from '../api';

export type UseExercisePreference = {
  preference: ExercisePreference;
  isLoading: boolean;
  like: () => Promise<void>;
  recommendLess: () => Promise<void>;
  dislike: () => Promise<void>;
  clear: () => Promise<void>;
};

export function useExercisePreference(userId: number | undefined, exerciseId: string): UseExercisePreference {
  const [preference, setPreference] = useState<ExercisePreference>(null);
  // Loading is derived by comparing the (userId, exerciseId) pair a fetch
  // resolved for against the current one, rather than toggled imperatively —
  // avoids an extra synchronous render on dependency changes (see below).
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const currentKey = userId !== undefined ? `${userId}:${exerciseId}` : null;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getExercisePreference(userId, exerciseId).then((result) => {
      if (!cancelled) {
        setPreference(result);
        setLoadedKey(`${userId}:${exerciseId}`);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId, exerciseId]);

  async function apply(next: 'liked' | 'less_preferred' | 'disliked'): Promise<void> {
    if (!userId) return;
    if (preference === next) {
      await clearExercisePreference(userId, exerciseId);
      setPreference(null);
    } else {
      await setExercisePreference(userId, exerciseId, next);
      setPreference(next);
    }
  }

  async function clear(): Promise<void> {
    if (!userId) return;
    await clearExercisePreference(userId, exerciseId);
    setPreference(null);
  }

  return {
    preference,
    isLoading: currentKey === null || loadedKey !== currentKey,
    like: () => apply('liked'),
    recommendLess: () => apply('less_preferred'),
    dislike: () => apply('disliked'),
    clear,
  };
}
