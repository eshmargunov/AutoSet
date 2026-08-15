import { useEffect, useState } from 'react';

import type { FitnessLevel } from '@/features/profile/types';
import { getCompletedSessions } from '@/features/workout/api';

import { getStrengthTrends, getVolumeTrend } from '../api';
import { computeConsistencyPerWeek, computeStrengthDeltaPercent, computeWorkoutsInWindow } from '../overview';
import type { ExerciseStrengthTrend, MuscleVolumeTrendEntry, ProgressOverview } from '../types';

// Splits this week's volume into the two groups the "priorities first"
// layout renders separately (design_handoff_progress): muscles that need
// more/less volume, worst-first, vs. muscles already in range — instead of
// one flat list a reader has to scan for the outliers themselves.
// under_mev is sorted by deficit (mev - weeklySets) descending, over_mrv by
// how far past mrv, also descending — both read as "most off-target first".
// Exported for the same direct-unit-testing reason as deload.ts's pure
// helpers: no database needed to verify the ordering.
export function splitVolumeTrend(volumeTrend: MuscleVolumeTrendEntry[]): {
  needsAttention: MuscleVolumeTrendEntry[];
  onTarget: MuscleVolumeTrendEntry[];
} {
  const underMev = volumeTrend
    .filter((e) => e.status === 'under_mev')
    .sort((a, b) => b.landmark.mev - b.weeklySets - (a.landmark.mev - a.weeklySets));
  const overMrv = volumeTrend
    .filter((e) => e.status === 'over_mrv')
    .sort((a, b) => b.weeklySets - b.landmark.mrv - (a.weeklySets - a.landmark.mrv));
  const onTarget = volumeTrend.filter((e) => e.status === 'in_range' || e.status === 'near_mrv');
  return { needsAttention: [...underMev, ...overMrv], onTarget };
}

// The week's recommendation card names the worst `RECOMMENDATION_GROUP_COUNT`
// under-target muscles specifically — over_mrv isn't a "add volume" fix, so
// it's excluded here even though it's part of needsAttention.
const RECOMMENDATION_GROUP_COUNT = 3;

export function buildRecommendationGroupNames(needsAttention: MuscleVolumeTrendEntry[]): string[] {
  return needsAttention
    .filter((e) => e.status === 'under_mev')
    .slice(0, RECOMMENDATION_GROUP_COUNT)
    .map((e) => e.muscleGroupName);
}

export type UseProgressDashboard = {
  strengthTrends: ExerciseStrengthTrend[];
  needsAttention: MuscleVolumeTrendEntry[];
  onTarget: MuscleVolumeTrendEntry[];
  recommendationGroupNames: string[];
  overview: ProgressOverview;
  isLoading: boolean;
};

const EMPTY_OVERVIEW: ProgressOverview = {
  strengthDeltaPercent: null,
  workoutsCount: 0,
  consistencyPerWeek: 0,
  onTarget: 0,
  onTargetTotal: 0,
};

export function useProgressDashboard(
  userId: number | undefined,
  fitnessLevel: FitnessLevel | undefined,
): UseProgressDashboard {
  const [strengthTrends, setStrengthTrends] = useState<ExerciseStrengthTrend[]>([]);
  const [volumeTrend, setVolumeTrend] = useState<MuscleVolumeTrendEntry[]>([]);
  const [workoutsCount, setWorkoutsCount] = useState(0);
  // Same derived-loading trick as useExerciseProgress: compare the key a
  // fetch resolved for against the current one instead of toggling a flag
  // imperatively, to avoid an extra synchronous render.
  const [loadedKey, setLoadedKey] = useState<string | undefined>(undefined);
  const key = userId !== undefined && fitnessLevel !== undefined ? `${userId}:${fitnessLevel}` : undefined;

  useEffect(() => {
    if (userId === undefined || fitnessLevel === undefined) return;
    let cancelled = false;
    Promise.all([getStrengthTrends(userId), getVolumeTrend(userId, fitnessLevel), getCompletedSessions(userId)]).then(
      ([strength, volume, history]) => {
        if (cancelled) return;
        setStrengthTrends(strength);
        setVolumeTrend(volume);
        setWorkoutsCount(computeWorkoutsInWindow(history, new Date()));
        setLoadedKey(`${userId}:${fitnessLevel}`);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [userId, fitnessLevel]);

  const { needsAttention, onTarget } = key !== undefined ? splitVolumeTrend(volumeTrend) : { needsAttention: [], onTarget: [] };

  const overview: ProgressOverview =
    key === undefined
      ? EMPTY_OVERVIEW
      : {
          strengthDeltaPercent: computeStrengthDeltaPercent(strengthTrends, new Date()),
          workoutsCount,
          consistencyPerWeek: computeConsistencyPerWeek(workoutsCount),
          onTarget: onTarget.length,
          onTargetTotal: onTarget.length + needsAttention.length,
        };

  return {
    strengthTrends: key !== undefined ? strengthTrends : [],
    needsAttention,
    onTarget,
    recommendationGroupNames: buildRecommendationGroupNames(needsAttention),
    overview,
    isLoading: key !== undefined && loadedKey !== key,
  };
}
