import { useEffect, useState } from 'react';

import { dislikeExercise, isExerciseDisliked, undislikeExercise } from '../api';

export type UseExerciseDislike = {
  isDisliked: boolean;
  isLoading: boolean;
  toggle: () => Promise<void>;
};

export function useExerciseDislike(userId: number | undefined, exerciseId: string): UseExerciseDislike {
  const [isDisliked, setIsDisliked] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setIsLoading(true);
    isExerciseDisliked(userId, exerciseId).then((result) => {
      if (!cancelled) {
        setIsDisliked(result);
        setIsLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId, exerciseId]);

  async function toggle(): Promise<void> {
    if (!userId) return;
    if (isDisliked) {
      await undislikeExercise(userId, exerciseId);
      setIsDisliked(false);
    } else {
      await dislikeExercise(userId, exerciseId);
      setIsDisliked(true);
    }
  }

  return { isDisliked, isLoading, toggle };
}
