// MEV/MAV/MRV weekly-set volume landmarks per muscle group and training
// level (ALGORITHM_ADDITIONS.md #2) — the standard Renaissance-
// Periodization-style framework:
//   MEV (Minimum Effective Volume) — below this, adaptation barely happens.
//   MAV (Maximum Adaptive Volume)  — the "sweet spot" range.
//   MRV (Maximum Recoverable Volume) — beyond this, more sets stop helping
//   and start digging a recovery hole.
// Same "directionally reasonable, uncalibrated" caveat as goalFit/levelFit
// in scoring.ts (ALGORITHM.md §6 item 2) — literature midpoints, not tuned
// against this app's own outcome data.

import type { FitnessLevel } from '@/features/profile/types';

export type VolumeLandmark = { mev: number; mav: number; mrv: number };

// Muscle groups tolerate different volumes by size/recovery capacity (large,
// multi-joint-adjacent muscles like chest/back/quads/hamstrings/glutes
// tolerate and need more weekly sets than small, fast-recovering ones like
// calves/forearms/abs/neck) — a size tier rather than one hand-authored row
// per muscle (17 muscle groups x 3 levels x 3 landmarks = 153 numbers) is
// simpler to maintain and keeps the "uncalibrated midpoint" nature honest:
// these aren't independently researched per-muscle figures anyway.
type MuscleSize = 'large' | 'medium' | 'small';

// Matches muscle_groups.name (DATABASE.md's 17 seeded values). Any name not
// listed here (there shouldn't be one) falls back to 'medium' — see
// getVolumeLandmark.
const MUSCLE_SIZE: Record<string, MuscleSize> = {
  chest: 'large',
  lats: 'large',
  'middle back': 'large',
  quadriceps: 'large',
  hamstrings: 'large',
  glutes: 'large',

  shoulders: 'medium',
  'lower back': 'medium',
  biceps: 'medium',
  triceps: 'medium',
  traps: 'medium',
  adductors: 'medium',
  abductors: 'medium',

  calves: 'small',
  forearms: 'small',
  abdominals: 'small',
  neck: 'small',
};

const BASE_LANDMARKS: Record<MuscleSize, Record<FitnessLevel, VolumeLandmark>> = {
  large: {
    beginner: { mev: 6, mav: 12, mrv: 16 },
    intermediate: { mev: 8, mav: 16, mrv: 22 },
    advanced: { mev: 10, mav: 20, mrv: 26 },
  },
  medium: {
    beginner: { mev: 5, mav: 10, mrv: 14 },
    intermediate: { mev: 7, mav: 13, mrv: 19 },
    advanced: { mev: 9, mav: 16, mrv: 23 },
  },
  small: {
    beginner: { mev: 3, mav: 7, mrv: 10 },
    intermediate: { mev: 5, mav: 9, mrv: 14 },
    advanced: { mev: 6, mav: 11, mrv: 17 },
  },
};

export function getVolumeLandmark(muscleGroupName: string, level: FitnessLevel): VolumeLandmark {
  const size = MUSCLE_SIZE[muscleGroupName] ?? 'medium';
  return BASE_LANDMARKS[size][level];
}

export type VolumeStatus = 'under_mev' | 'in_range' | 'near_mrv' | 'over_mrv';

export function classifyVolume(weeklySets: number, landmark: VolumeLandmark): VolumeStatus {
  if (weeklySets < landmark.mev) return 'under_mev';
  if (weeklySets > landmark.mrv) return 'over_mrv';
  if (weeklySets >= landmark.mav) return 'near_mrv';
  return 'in_range';
}
