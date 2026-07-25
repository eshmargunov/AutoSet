// The filter sheet's "Muscles" section shows 6 coarse groups instead of the
// DB's 17 raw muscle_groups rows (design handoff: "можно укрупнить до 6
// групп в UI, маппинг на 17 мышц БД") — every raw name appears in exactly
// one cluster below so no muscle group silently disappears from the filter.
export type MuscleCluster = 'chest' | 'back' | 'legs' | 'shoulders' | 'arms' | 'abdominals';

export const MUSCLE_CLUSTER_ORDER: MuscleCluster[] = [
  'chest',
  'back',
  'legs',
  'shoulders',
  'arms',
  'abdominals',
];

export const MUSCLE_CLUSTER_MEMBERS: Record<MuscleCluster, string[]> = {
  chest: ['chest'],
  back: ['lats', 'lower back', 'middle back', 'traps', 'neck'],
  legs: ['quadriceps', 'hamstrings', 'calves', 'glutes', 'abductors', 'adductors'],
  shoulders: ['shoulders'],
  arms: ['biceps', 'triceps', 'forearms'],
  abdominals: ['abdominals'],
};
