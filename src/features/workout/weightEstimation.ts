import type { FitnessLevel } from '@/features/profile/types';

import type { WorkoutFeedback } from './scoring';
import type { Exercise } from './types';

// Rough starting-weight suggestion so a new exercise doesn't start from a
// blank input — never authoritative, always just a prefill the user edits.
// Modeled as a fraction of bodyweight, since that's the standard way strength
// benchmarks are expressed (e.g. "1x bodyweight squat"), scaled by how much
// external load a given equipment type typically carries relative to a
// compound barbell lift, then by training level.

export type EstimationInput = {
  equipment: Exercise['equipment'];
  mechanic: Exercise['mechanic'];
};

export type UserBody = {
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

// Autoregulation from the user's most recently completed session's
// self-reported feedback (see WorkoutFeedback in scoring.ts): a 'poor'
// session backs the next estimate off a bit (deload), 'excellent' pushes it
// up a bit (progressive overload), 'average'/no rating yet leaves it as-is.
const FEEDBACK_WEIGHT_MULTIPLIER: Record<WorkoutFeedback, number> = {
  poor: 0.9,
  average: 1,
  excellent: 1.05,
};

export function estimateStartingWeightKg(
  exercise: EstimationInput,
  user: UserBody,
  lastFeedback: WorkoutFeedback | null = null,
): number {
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

  const feedbackAdjustment = FEEDBACK_WEIGHT_MULTIPLIER[lastFeedback ?? 'average'];
  const raw = user.weightKg * baseFraction * LEVEL_MULTIPLIER[user.fitnessLevel] * buildAdjustment * feedbackAdjustment;
  return roundToIncrement(raw, PLATE_INCREMENT_KG);
}

export type TargetSetsReps = { sets: number; reps: number };

// Baseline sets/reps by exercise type and training level, replacing the flat
// 3x10 every exercise otherwise ships with. Compound lifts get fewer, heavier
// reps (strength-oriented, more sets as the lifter can recover faster with
// experience); isolation work stays in a higher, more fatigue-tolerant rep
// range and adds volume through sets instead. Mirrors the split strength
// coaching guides use for exercise-order/rep-range prescription.
const BASE_SETS_REPS: Record<FitnessLevel, { compound: TargetSetsReps; isolation: TargetSetsReps }> = {
  beginner: { compound: { sets: 3, reps: 10 }, isolation: { sets: 2, reps: 12 } },
  intermediate: { compound: { sets: 4, reps: 8 }, isolation: { sets: 3, reps: 12 } },
  advanced: { compound: { sets: 5, reps: 6 }, isolation: { sets: 4, reps: 12 } },
};

// Nudges the target set count by the same autoregulation signal as the
// weight estimate above: back off a set on a 'poor' last session, add one on
// 'excellent', clamped so a set count never drops below 1.
const FEEDBACK_SET_ADJUSTMENT: Record<WorkoutFeedback, number> = {
  poor: -1,
  average: 0,
  excellent: 1,
};

export function estimateTargetSetsReps(
  exercise: EstimationInput,
  user: UserBody,
  lastFeedback: WorkoutFeedback | null = null,
): TargetSetsReps {
  const isIsolation = exercise.mechanic === 'isolation';
  const base = BASE_SETS_REPS[user.fitnessLevel][isIsolation ? 'isolation' : 'compound'];
  const sets = Math.max(1, base.sets + FEEDBACK_SET_ADJUSTMENT[lastFeedback ?? 'average']);

  // Bodyweight-loaded movements (push-ups, pull-ups, dips...) get harder to
  // rep out the heavier a lifter is relative to their height, since there's
  // no external load to scale down the way estimateStartingWeightKg scales
  // one up — nudge reps for build instead, same coarse BMI proxy and clamp
  // band as the weight estimate above.
  const isBodyweight = exercise.equipment === null || exercise.equipment === 'body only';
  if (!isBodyweight) return { sets, reps: base.reps };

  const heightM = user.heightCm / 100;
  const bmi = user.weightKg / (heightM * heightM);
  const buildAdjustment = clamp(23 / bmi, 0.85, 1.15);
  return { sets, reps: Math.round(base.reps * buildAdjustment) };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundToIncrement(value: number, increment: number): number {
  return Math.round(value / increment) * increment;
}
