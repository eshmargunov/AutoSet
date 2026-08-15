import { useEffect, useState } from 'react';

import { isSameDay } from '@/utils/date';

import { getWorkoutHighlight, getWorkoutSession } from '../api';
import type { DeloadStatus } from '../deload';
import type { HomeState } from '../homeState';
import { selectHomeStateType } from '../homeState';
import { matchRotationKey } from '../rotation';
import { getCurrentSetDisplay, getSessionStats } from '../sessionStats';
import type { CompletedSessionSummary } from '../types';
import type { NextRotationPreview } from './useHomeWorkout';

export type UseHomeStateInput = {
  userId: number | undefined;
  inProgressSessionId: number | null;
  history: CompletedSessionSummary[];
  nextRotation: NextRotationPreview | null;
  deloadStatus: DeloadStatus;
  deloadActiveUntil: Date | null;
};

// Derives HomeStateHero's content from data the Home screen already fetches
// via useHomeWorkout/useDeloadStatus (design handoff §4/§5/§29) — the
// discriminant itself (selectHomeStateType, homeState.ts) is synchronous and
// pure; only in_progress and completed_today need an extra fetch, and only
// when that's the state actually selected, so ready/deload/neutral render
// immediately with no extra round-trip.
export function useHomeState(input: UseHomeStateInput): HomeState {
  const { userId, inProgressSessionId, history, nextRotation, deloadStatus, deloadActiveUntil } = input;
  const [state, setState] = useState<HomeState>({ type: 'neutral' });

  const mostRecent = history[0];
  const completedToday = mostRecent && isSameDay(mostRecent.startedAt, new Date()) ? mostRecent : null;

  const stateType = selectHomeStateType({
    hasInProgress: inProgressSessionId !== null,
    hasCompletedToday: completedToday !== null,
    deloadStatus,
    hasNextRotation: nextRotation !== null,
  });

  useEffect(() => {
    let cancelled = false;

    async function resolve() {
      if (stateType === 'in_progress' && inProgressSessionId !== null) {
        const detail = await getWorkoutSession(inProgressSessionId);
        if (cancelled || !detail || detail.exercises.length === 0) return;
        const activeIndex = detail.exercises.findIndex((e) => !e.completed);
        const resolvedIndex = activeIndex >= 0 ? activeIndex : detail.exercises.length - 1;
        const activeExercise = detail.exercises[resolvedIndex];
        const { current, total } = getCurrentSetDisplay(activeExercise);
        setState({
          type: 'in_progress',
          sessionId: detail.id,
          exerciseId: activeExercise.exerciseId,
          exerciseName: activeExercise.exercise.name,
          exerciseIndex: resolvedIndex + 1,
          exerciseTotal: detail.exercises.length,
          setIndex: current,
          setTotal: total,
          rotationKey: matchRotationKey(detail.muscleGroupNames),
          startedAt: detail.startedAt,
        });
        return;
      }

      if (stateType === 'completed_today' && completedToday && userId !== undefined) {
        const detail = await getWorkoutSession(completedToday.id);
        if (cancelled || !detail) return;
        const stats = getSessionStats(detail);
        const highlight = await getWorkoutHighlight(userId, detail);
        if (cancelled) return;
        setState({
          type: 'completed_today',
          sessionId: detail.id,
          rotationKey: matchRotationKey(detail.muscleGroupNames),
          durationMinutes: stats.durationMinutes,
          totalSets: stats.totalSets,
          totalVolumeKg: stats.totalVolumeKg,
          highlight,
        });
        return;
      }

      if (stateType === 'ready' && nextRotation) {
        setState({ type: 'ready', rotation: nextRotation });
        return;
      }
      if (stateType === 'deload_suggested' && nextRotation) {
        setState({ type: 'deload_suggested', rotation: nextRotation });
        return;
      }
      if (stateType === 'deload_active' && nextRotation) {
        setState({ type: 'deload_active', rotation: nextRotation, activeUntil: deloadActiveUntil });
        return;
      }
      setState({ type: 'neutral' });
    }

    resolve();
    return () => {
      cancelled = true;
    };
    // completedToday is a fresh object every render (derived from
    // history/new Date()); only its id should actually trigger a refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateType, inProgressSessionId, completedToday?.id, nextRotation, deloadActiveUntil, userId]);

  return state;
}
