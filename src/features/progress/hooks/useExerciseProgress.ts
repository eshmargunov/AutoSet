import { useEffect, useState } from 'react';

import { getExerciseProgress } from '../api';
import type { ExerciseProgressPoint } from '../types';

export type UseExerciseProgress = {
  points: ExerciseProgressPoint[];
  isLoading: boolean;
};

export function useExerciseProgress(userId: number | undefined, exerciseId: string): UseExerciseProgress {
  const [points, setPoints] = useState<ExerciseProgressPoint[]>([]);
  // Same derived-loading trick as the rest of the progress feature: compare
  // the key a fetch resolved for against the current one instead of
  // toggling a flag imperatively, to avoid an extra synchronous render.
  const [loadedKey, setLoadedKey] = useState<string | undefined>(undefined);
  const key = userId !== undefined ? `${userId}:${exerciseId}` : undefined;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getExerciseProgress(userId, exerciseId).then((result) => {
      if (cancelled) return;
      setPoints(result);
      setLoadedKey(`${userId}:${exerciseId}`);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, exerciseId]);

  return {
    points: key !== undefined ? points : [],
    isLoading: key !== undefined && loadedKey !== key,
  };
}
