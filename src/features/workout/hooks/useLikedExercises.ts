import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { clearExercisePreference, getLikedExerciseIds, setExercisePreference } from '../api';

export type UseLikedExercises = {
  likedIds: Set<string>;
  isLoading: boolean;
  toggle: (exerciseId: string) => void;
};

// Backs the Exercises tab catalog's favorite heart (src/features/exercises) —
// deliberately the *same* signal as the exercise detail screen's "Recommend
// more" button (useExercisePreference's `like`), not a separate bookmark
// list: liking an exercise from either place favorites it in the other.
// Mirrors useEquipmentSelection's shape: optimistic Set update on toggle,
// refetched on focus (not just mount) so returning to this tab after liking
// an exercise from the detail screen doesn't show stale state.
export function useLikedExercises(userId: number | undefined): UseLikedExercises {
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);
  const hasLoadedRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      if (!userId) {
        setIsLoading(false);
        return;
      }
      if (!hasLoadedRef.current) setIsLoading(true);
      let cancelled = false;
      getLikedExerciseIds(userId).then((ids) => {
        if (cancelled) return;
        setLikedIds(ids);
        setIsLoading(false);
        hasLoadedRef.current = true;
      });
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

  // Toggle-liked, same semantics as useExercisePreference's `like`: an
  // exercise that was disliked/less-preferred becomes liked on first tap
  // (a preference is one or the other, not both), and a second tap clears it
  // entirely rather than cycling to another preference.
  const toggle = useCallback(
    (exerciseId: string) => {
      if (!userId) return;
      setLikedIds((current) => {
        const next = new Set(current);
        if (next.has(exerciseId)) {
          next.delete(exerciseId);
          void clearExercisePreference(userId, exerciseId);
        } else {
          next.add(exerciseId);
          void setExercisePreference(userId, exerciseId, 'liked');
        }
        return next;
      });
    },
    [userId],
  );

  return { likedIds, isLoading, toggle };
}
