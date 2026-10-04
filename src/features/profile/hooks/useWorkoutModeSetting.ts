import { useState } from 'react';

import { usePlannedSessionStore } from '@/store/plannedSessionStore';

import { updateUserWorkoutMode } from '../api';
import type { User, WorkoutMode } from '../types';

export type UseWorkoutModeSetting = {
  mode: WorkoutMode;
  setMode: (mode: WorkoutMode) => Promise<void>;
  isSaving: boolean;
};

/**
 * The Profile screen's workout-mode toggle (Push/Pull/Legs rotation vs. one
 * whole-body session). Saves on tap — there's no form to submit — then
 * refetches the user so the screen renders the persisted value rather than
 * optimistic local state.
 *
 * The change only affects sessions created *after* it: a session stores the
 * mode it was built with (schema.ts's workout_sessions.mode), so history and
 * any in-progress session keep reading the way they were generated.
 */
export function useWorkoutModeSetting(user: User | null, refetch: () => void): UseWorkoutModeSetting {
  const [isSaving, setIsSaving] = useState(false);
  const mode = user?.workoutMode ?? 'rotation';

  async function setMode(next: WorkoutMode) {
    if (!user || next === mode) return;
    setIsSaving(true);
    try {
      await updateUserWorkoutMode(user.id, next);
      // A plan cached by "View plan" was built by the *old* plan, and Home's
      // quick-start button consumes that cached composition as-is — so
      // without this, switching the toggle and starting from Home would
      // create one more session of the plan the user just switched away
      // from. Clearing it makes the next preview/start re-select.
      usePlannedSessionStore.getState().clearPlanned();
      refetch();
    } finally {
      setIsSaving(false);
    }
  }

  return { mode, setMode, isSaving };
}
