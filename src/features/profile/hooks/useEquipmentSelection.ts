import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { getAllEquipmentTypes, getUserEquipment, setUserEquipment } from '../api';

export type UseEquipmentSelection = {
  options: string[];
  selected: Set<string>;
  isLoading: boolean;
  toggle: (equipment: string) => void;
  setAll: (next: Set<string>) => void;
};

// A user who's never opened this section has no user_equipment rows —
// buildWorkoutContext (workout/api.ts) treats that as "everything
// available," so the picker starts fully checked to match, rather than
// looking like the user has nothing.
export function useEquipmentSelection(userId: number | undefined): UseEquipmentSelection {
  const [options, setOptions] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);
  const hasLoadedRef = useRef(false);

  const reload = useCallback(async () => {
    if (!userId) return;
    const [allTypes, userTypes] = await Promise.all([getAllEquipmentTypes(), getUserEquipment(userId)]);
    setOptions(allTypes);
    setSelected(new Set(userTypes.length > 0 ? userTypes : allTypes));
    setIsLoading(false);
    hasLoadedRef.current = true;
  }, [userId]);

  // Refetches on every focus, not just mount — e.g. the profile screen stays
  // mounted underneath this one in the stack, so its own "N/12" summary row
  // would otherwise go stale the moment a chip is toggled here and the user
  // navigates back. Skips the loading flash after the very first load, same
  // as useWorkoutSession's identical reasoning.
  useFocusEffect(
    useCallback(() => {
      if (!hasLoadedRef.current) setIsLoading(true);
      reload();
    }, [reload]),
  );

  const toggle = useCallback(
    (equipment: string) => {
      if (!userId) return;
      setSelected((current) => {
        const next = new Set(current);
        if (next.has(equipment)) next.delete(equipment);
        else next.add(equipment);
        void setUserEquipment(userId, Array.from(next));
        return next;
      });
    },
    [userId],
  );

  // Bulk sibling to toggle() for "select all / clear all" — same
  // write-through-setUserEquipment pattern, just applied to the whole set in
  // one call instead of one item at a time.
  const setAll = useCallback(
    (next: Set<string>) => {
      if (!userId) return;
      setSelected(next);
      void setUserEquipment(userId, Array.from(next));
    },
    [userId],
  );

  return { options, selected, isLoading, toggle, setAll };
}
