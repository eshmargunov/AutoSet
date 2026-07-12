import { useEffect, useState } from 'react';

import { getExerciseProgress, getTrackedExercises } from '../api';
import type { ExerciseProgressPoint, TrackedExercise } from '../types';

export type UseProgress = {
  exercises: TrackedExercise[];
  selectedExerciseId: string | null;
  selectExercise: (exerciseId: string) => void;
  points: ExerciseProgressPoint[];
  isLoading: boolean;
};

export function useProgress(userId: number | undefined): UseProgress {
  const [exercises, setExercises] = useState<TrackedExercise[]>([]);
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(null);
  const [points, setPoints] = useState<ExerciseProgressPoint[]>([]);
  // Loading is derived by comparing the userId a fetch resolved for against
  // the current one, rather than toggled imperatively — avoids an extra
  // synchronous render whenever userId changes (see useEffect below).
  const [loadedUserId, setLoadedUserId] = useState<number | undefined>(undefined);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getTrackedExercises(userId).then((list) => {
      if (cancelled) return;
      setExercises(list);
      setSelectedExerciseId(list[0]?.exerciseId ?? null);
      setLoadedUserId(userId);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId || !selectedExerciseId) return;
    let cancelled = false;
    getExerciseProgress(userId, selectedExerciseId).then((result) => {
      if (!cancelled) setPoints(result);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, selectedExerciseId]);

  const hasUser = userId !== undefined;
  return {
    exercises: hasUser ? exercises : [],
    selectedExerciseId: hasUser ? selectedExerciseId : null,
    selectExercise: setSelectedExerciseId,
    points: hasUser && selectedExerciseId ? points : [],
    isLoading: hasUser && loadedUserId !== userId,
  };
}
