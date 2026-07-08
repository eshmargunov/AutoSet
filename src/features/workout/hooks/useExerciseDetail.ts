import { useEffect, useState } from 'react';

import { getExerciseDetail } from '../api';
import type { Exercise } from '../types';

export type UseExerciseDetail = {
  exercise: Exercise | null;
  isLoading: boolean;
};

export function useExerciseDetail(exerciseId: string): UseExerciseDetail {
  const [exercise, setExercise] = useState<Exercise | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    getExerciseDetail(exerciseId).then((result) => {
      if (!cancelled) {
        setExercise(result);
        setIsLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [exerciseId]);

  return { exercise, isLoading };
}
