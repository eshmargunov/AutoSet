import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import {
  addWorkoutExercises,
  finishWorkoutSession,
  getWorkoutSession,
  logSet,
  NoReplacementAvailableError,
  removeWorkoutExercise,
  setExerciseCompleted,
  setWorkoutSessionFeedback,
  swapWorkoutExercise,
  undoLastSet,
} from '../api';
import type { WorkoutFeedback } from '../api';
import type { WorkoutSessionDetail } from '../types';

export type UseWorkoutSession = {
  session: WorkoutSessionDetail | null;
  isLoading: boolean;
  logSet: (workoutExerciseId: number, weight: number, reps: number) => Promise<void>;
  undoLastSet: (workoutExerciseId: number) => Promise<void>;
  toggleCompleted: (workoutExerciseId: number, completed: boolean) => Promise<void>;
  finish: () => Promise<void>;
  swapExercise: (workoutExerciseId: number) => Promise<{ ok: true } | { ok: false; reason: string }>;
  setFeedback: (feedback: WorkoutFeedback) => Promise<void>;
  addExercises: (exerciseIds: string[]) => Promise<void>;
  removeExercise: (workoutExerciseId: number) => Promise<void>;
};

export function useWorkoutSession(sessionId: number, userId?: number): UseWorkoutSession {
  const [session, setSession] = useState<WorkoutSessionDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const hasLoadedRef = useRef(false);

  const reload = useCallback(async () => {
    const result = await getWorkoutSession(sessionId);
    setSession(result);
    setIsLoading(false);
    hasLoadedRef.current = true;
  }, [sessionId]);

  // Refetches whenever this screen regains focus (not just on mount) — e.g.
  // returning from the exercise-detail screen after a swap there should show
  // the swapped-in exercise, not the stale list captured before navigating
  // away. Skips the loading spinner on refocus (only shown before the very
  // first successful load) so returning to the screen doesn't flash.
  useFocusEffect(
    useCallback(() => {
      if (!hasLoadedRef.current) setIsLoading(true);
      reload();
    }, [reload]),
  );

  async function handleLogSet(workoutExerciseId: number, weight: number, reps: number) {
    await logSet(workoutExerciseId, weight, reps);
    await reload();
  }

  async function handleUndoLastSet(workoutExerciseId: number) {
    await undoLastSet(workoutExerciseId);
    await reload();
  }

  async function toggleCompleted(workoutExerciseId: number, completed: boolean) {
    await setExerciseCompleted(workoutExerciseId, completed);
    await reload();
  }

  async function finish() {
    await finishWorkoutSession(sessionId);
    await reload();
  }

  async function swapExercise(
    workoutExerciseId: number,
  ): Promise<{ ok: true } | { ok: false; reason: string }> {
    if (!userId) return { ok: false, reason: 'No current user' };
    try {
      await swapWorkoutExercise(userId, sessionId, workoutExerciseId);
      await reload();
      return { ok: true };
    } catch (error) {
      if (error instanceof NoReplacementAvailableError) {
        return { ok: false, reason: error.message };
      }
      throw error;
    }
  }

  async function setFeedback(feedback: WorkoutFeedback) {
    await setWorkoutSessionFeedback(sessionId, feedback);
    await reload();
  }

  async function addExercises(exerciseIds: string[]) {
    if (!userId) return;
    await addWorkoutExercises(userId, sessionId, exerciseIds);
    await reload();
  }

  // No userId gate, unlike addExercises/swapExercise — removal doesn't
  // consult the user's profile/preferences, it only touches this session's
  // own rows. The "last exercise" guard is the caller's to check up front
  // (removeWorkoutExercise throws as a backstop, see api.ts).
  async function removeExercise(workoutExerciseId: number) {
    await removeWorkoutExercise(sessionId, workoutExerciseId);
    await reload();
  }

  return {
    session,
    isLoading,
    logSet: handleLogSet,
    undoLastSet: handleUndoLastSet,
    toggleCompleted,
    finish,
    swapExercise,
    setFeedback,
    addExercises,
    removeExercise,
  };
}
