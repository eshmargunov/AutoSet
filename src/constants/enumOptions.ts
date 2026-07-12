import { useTranslation } from 'react-i18next';

import type { FitnessLevel, Gender, Goal } from '@/features/profile/types';

type Option<T extends string> = { value: T; label: string };

const FITNESS_LEVELS: FitnessLevel[] = ['beginner', 'intermediate', 'advanced'];
const GOALS: Goal[] = ['strength', 'hypertrophy', 'endurance'];
const GENDERS: Gender[] = ['male', 'female'];

export function useFitnessLevelOptions(): Option<FitnessLevel>[] {
  const { t } = useTranslation('enums');
  return FITNESS_LEVELS.map((value) => ({ value, label: t(`fitnessLevel.${value}`) }));
}

export function useGoalOptions(): Option<Goal>[] {
  const { t } = useTranslation('enums');
  return GOALS.map((value) => ({ value, label: t(`goal.${value}`) }));
}

export function useGenderOptions(): Option<Gender>[] {
  const { t } = useTranslation('enums');
  return GENDERS.map((value) => ({ value, label: t(`gender.${value}`) }));
}
