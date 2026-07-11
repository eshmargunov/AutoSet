import { useTranslation } from 'react-i18next';

import type { FitnessLevel, Goal } from '@/features/profile/types';

type Option<T extends string> = { value: T; label: string };

const FITNESS_LEVELS: FitnessLevel[] = ['beginner', 'intermediate', 'advanced'];
const GOALS: Goal[] = ['strength', 'hypertrophy', 'endurance'];

export function useFitnessLevelOptions(): Option<FitnessLevel>[] {
  const { t } = useTranslation('enums');
  return FITNESS_LEVELS.map((value) => ({ value, label: t(`fitnessLevel.${value}`) }));
}

export function useGoalOptions(): Option<Goal>[] {
  const { t } = useTranslation('enums');
  return GOALS.map((value) => ({ value, label: t(`goal.${value}`) }));
}
