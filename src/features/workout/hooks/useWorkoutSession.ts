import { useCallback, useEffect, useState } from 'react';

import { finishWorkoutSession, getWorkoutSession, logSet, setExerciseCompleted } from '../api';
import type { WorkoutSessionDetail } from '../types';

export type UseWorkoutSession = {
  session: WorkoutSessionDetail | null;
  isLoading: boolean;
  logSet: (workoutExerciseId: number, weight: number, reps: number) => Promise<void>;
  toggleCompleted: (workoutExerciseId: number, completed: boolean) => Promise<void>;
  finish: () => Promise<void>;
};

export function useWorkoutSession(sessionId: number): UseWorkoutSession {
  const [session, setSession] = useState<WorkoutSessionDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const reload = useCallback(async () => {
    const result = await getWorkoutSession(sessionId);
    setSession(result);
    setIsLoading(false);
  }, [sessionId]);

  useEffect(() => {
    setIsLoading(true);
    reload();
  }, [reload]);

  async function handleLogSet(workoutExerciseId: number, weight: number, reps: number) {
    await logSet(workoutExerciseId, weight, reps);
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

  return { session, isLoading, logSet: handleLogSet, toggleCompleted, finish };
}
