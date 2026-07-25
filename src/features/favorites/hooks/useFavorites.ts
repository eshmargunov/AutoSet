import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { addFavorite, getFavoriteExerciseIds, removeFavorite } from '../api';

export type UseFavorites = {
  favoriteIds: Set<string>;
  isLoading: boolean;
  toggle: (exerciseId: string) => void;
};

// Mirrors useEquipmentSelection's shape: optimistic Set update on toggle,
// refetched on focus (not just mount) so returning to this tab after
// favoriting an exercise elsewhere doesn't show stale state.
export function useFavorites(userId: number | undefined): UseFavorites {
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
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
      getFavoriteExerciseIds(userId).then((ids) => {
        if (cancelled) return;
        setFavoriteIds(ids);
        setIsLoading(false);
        hasLoadedRef.current = true;
      });
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

  const toggle = useCallback(
    (exerciseId: string) => {
      if (!userId) return;
      setFavoriteIds((current) => {
        const next = new Set(current);
        if (next.has(exerciseId)) {
          next.delete(exerciseId);
          void removeFavorite(userId, exerciseId);
        } else {
          next.add(exerciseId);
          void addFavorite(userId, exerciseId);
        }
        return next;
      });
    },
    [userId],
  );

  return { favoriteIds, isLoading, toggle };
}
