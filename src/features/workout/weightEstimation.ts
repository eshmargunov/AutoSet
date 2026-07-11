import type { FitnessLevel } from '@/features/profile/types';

import type { Exercise } from './types';

// Rough starting-weight suggestion so a new exercise doesn't start from a
// blank input — never authoritative, always just a prefill the user edits.
// Modeled as a fraction of bodyweight, since that's the standard way strength
// benchmarks are expressed (e.g. "1x bodyweight squat"), scaled by how much
// external load a given equipment type typically carries relative to a
// compound barbell lift, then by training level.

type EstimationInput = {
  equipment: Exercise['equipment'];
  mechanic: Exercise['mechanic'];
};

type UserBody = {
  heightCm: number;
  weightKg: number;
  fitnessLevel: FitnessLevel;
};

// Fraction of bodyweight an intermediate lifter moves per set, by equipment.
// Dumbbell/kettlebell figures are per-hand (lower than a barbell moving the
// same total load), machine/cable are stack-based so pinned to a lower,
// safer default than free weights.
const EQUIPMENT_BASE_FRACTION: Record<string, { compound: number; isolation: number }> = {
  barbell: { compound: 0.5, isolation: 0.25 },
  dumbbell: { compound: 0.2, isolation: 0.1 },
  kettlebells: { compound: 0.2, isolation: 0.1 },
  cable: { compound: 0.35, isolation: 0.15 },
  machine: { compound: 0.35, isolation: 0.15 },
  'e-z curl bar': { compound: 0.25, isolation: 0.2 },
};
const DEFAULT_FRACTION = { compound: 0.25, isolation: 0.15 };

const LEVEL_MULTIPLIER: Record<FitnessLevel, number> = {
  beginner: 0.6,
  intermediate: 1,
  advanced: 1.5,
};

const PLATE_INCREMENT_KG = 2.5;

export function estimateStartingWeightKg(exercise: EstimationInput, user: UserBody): number {
  // Bodyweight-only movements (push-ups, pull-ups, dips, planks, etc.) and
  // band work aren't loaded in kg by default — start at 0, the user adds a
  // weighted vest/belt value themselves if applicable.
  if (exercise.equipment === null || exercise.equipment === 'body only' || exercise.equipment === 'bands') {
    return 0;
  }

  const fractions = EQUIPMENT_BASE_FRACTION[exercise.equipment] ?? DEFAULT_FRACTION;
  const baseFraction = exercise.mechanic === 'isolation' ? fractions.isolation : fractions.compound;

  // BMI as a rough proxy for build/leverage on top of pure bodyweight
  // scaling — a heavier-for-height frame typically moves more absolute load
  // on compound lifts than a lighter-for-height one at the same training
  // level. Deliberately clamped to a small ±15% band since it's a coarse
  // proxy, not a real strength predictor.
  const heightM = user.heightCm / 100;
  const bmi = user.weightKg / (heightM * heightM);
  const buildAdjustment = clamp(bmi / 23, 0.85, 1.15);

  const raw = user.weightKg * baseFraction * LEVEL_MULTIPLIER[user.fitnessLevel] * buildAdjustment;
  return roundToIncrement(raw, PLATE_INCREMENT_KG);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundToIncrement(value: number, increment: number): number {
  return Math.round(value / increment) * increment;
}
