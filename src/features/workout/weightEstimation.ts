import type { FitnessLevel, Gender } from '@/features/profile/types';

// Relative, not '@/utils/date': this module is unit-tested directly under
// Jest, which has no '@/' alias mapper configured (only type-only '@/'
// imports survive Jest — they're elided at compile time; a runtime value
// import like calculateAge is not).
import { calculateAge } from '../../utils/date';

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
  gender: Gender;
  // Date of birth rather than a precomputed age, matching users.birthDate
  // (see schema.ts) — age is derived via calculateAge at the point of use so
  // callers can pass the DB row straight through without recomputing it.
  birthDate: Date;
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

// Average untrained-to-intermediate absolute-strength gap between sexes,
// commonly cited around 60-70% for upper-body pressing/pulling and 75-80%
// for lower-body/hip-dominant lifts (e.g. Miller et al. 1993 cross-sectional
// strength data). The estimator doesn't distinguish upper/lower body region,
// so this is a single coarse midpoint rather than per-lift figures — same
// "directional, not calibrated" caveat as the other multipliers here.
const GENDER_MULTIPLIER: Record<Gender, number> = {
  male: 1,
  female: 0.7,
};

const PLATE_INCREMENT_KG = 2.5;

// Rough age curve for the strength estimate: rises through the late teens,
// plateaus through the prime training decades, then gradually declines
// (sarcopenia-related strength loss accelerates past ~50-60 without
// continued heavy training). Coarse stepped bands rather than a continuous
// model — a nudge on the starting estimate, not a longitudinal prediction.
function ageMultiplier(age: number): number {
  if (age < 18) return 0.75;
  if (age < 40) return 1;
  if (age < 55) return 0.9;
  if (age < 70) return 0.8;
  return 0.65;
}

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
  const genderAdjustment = GENDER_MULTIPLIER[user.gender];
  const ageAdjustment = ageMultiplier(calculateAge(user.birthDate));
  const raw =
    user.weightKg *
    baseFraction *
    LEVEL_MULTIPLIER[user.fitnessLevel] *
    buildAdjustment *
    feedbackAdjustment *
    genderAdjustment *
    ageAdjustment;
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

// Inter-set and inter-session recovery capacity tends to decline with age,
// independent of trained fitness level — back the set count off by one past
// this threshold rather than trying to model a continuous decline. No
// gender term here: unlike absolute load capacity (see GENDER_MULTIPLIER
// above), volume tolerance isn't clearly differentiated by sex in the
// training literature, so set count is left gender-neutral.
const AGE_SET_REDUCTION_THRESHOLD = 55;

function ageSetAdjustment(age: number): number {
  return age >= AGE_SET_REDUCTION_THRESHOLD ? -1 : 0;
}

export function estimateTargetSetsReps(
  exercise: EstimationInput,
  user: UserBody,
  lastFeedback: WorkoutFeedback | null = null,
): TargetSetsReps {
  const isIsolation = exercise.mechanic === 'isolation';
  const base = BASE_SETS_REPS[user.fitnessLevel][isIsolation ? 'isolation' : 'compound'];
  const sets = Math.max(
    1,
    base.sets + FEEDBACK_SET_ADJUSTMENT[lastFeedback ?? 'average'] + ageSetAdjustment(calculateAge(user.birthDate)),
  );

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
