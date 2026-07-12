import { useEffect, useState } from 'react';

import { getExerciseDetail } from '../api';
import type { ExerciseWithMuscles } from '../types';

export type UseExerciseDetail = {
  exercise: ExerciseWithMuscles | null;
  isLoading: boolean;
};

export function useExerciseDetail(exerciseId: string): UseExerciseDetail {
  const [exercise, setExercise] = useState<ExerciseWithMuscles | null>(null);
  // Loading is derived by comparing the exerciseId a fetch resolved for
  // against the current one, rather than toggled imperatively — avoids an
  // extra synchronous render whenever exerciseId changes (see effect below).
  const [loadedExerciseId, setLoadedExerciseId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getExerciseDetail(exerciseId).then((result) => {
      if (!cancelled) {
        setExercise(result);
        setLoadedExerciseId(exerciseId);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [exerciseId]);

  return { exercise, isLoading: loadedExerciseId !== exerciseId };
}
