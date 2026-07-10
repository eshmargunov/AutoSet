import { useEffect, useState } from 'react';

import { clearExercisePreference, getExercisePreference, setExercisePreference } from '../api';
import type { ExercisePreference } from '../api';

export type UseExercisePreference = {
  preference: ExercisePreference;
  isLoading: boolean;
  like: () => Promise<void>;
  dislike: () => Promise<void>;
  clear: () => Promise<void>;
};

export function useExercisePreference(userId: number | undefined, exerciseId: string): UseExercisePreference {
  const [preference, setPreference] = useState<ExercisePreference>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setIsLoading(true);
    getExercisePreference(userId, exerciseId).then((result) => {
      if (!cancelled) {
        setPreference(result);
        setIsLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId, exerciseId]);

  async function apply(next: 'liked' | 'disliked'): Promise<void> {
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
    isLoading,
    like: () => apply('liked'),
    dislike: () => apply('disliked'),
    clear,
  };
}
