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
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!userId) {
      setExercises([]);
      setSelectedExerciseId(null);
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    getTrackedExercises(userId).then((list) => {
      if (cancelled) return;
      setExercises(list);
      setSelectedExerciseId(list[0]?.exerciseId ?? null);
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId || !selectedExerciseId) {
      setPoints([]);
      return;
    }
    let cancelled = false;
    getExerciseProgress(userId, selectedExerciseId).then((result) => {
      if (!cancelled) setPoints(result);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, selectedExerciseId]);

  return { exercises, selectedExerciseId, selectExercise: setSelectedExerciseId, points, isLoading };
}
