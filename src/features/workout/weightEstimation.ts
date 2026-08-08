import type { FitnessLevel, Gender, Goal } from '@/features/profile/types';

// Relative, not '@/utils/date': this module is unit-tested directly under
// Jest, which has no '@/' alias mapper configured (only type-only '@/'
// imports survive Jest — they're elided at compile time; a runtime value
// import like calculateAge is not).
import { calculateAge } from '../../utils/date';

import type { WorkoutFeedback } from './scoring';
import type { Exercise } from './types';
import type { VolumeStatus } from './volumeLandmarks';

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
  // Only read by estimateTargetSetsReps (rep-range/set-count by goal) — the
  // weight/gender/age estimators above don't branch on it, same as gender
  // doesn't feed target sets (see the "gender does not feed target sets"
  // rationale below). Required (not optional) since every real caller reads
  // it straight off the users row, which has a non-null default.
  goal: Goal;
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

// Deload-week multipliers (ALGORITHM.md §1h) —
// applied on top of everything else, same mechanism as
// FEEDBACK_WEIGHT_MULTIPLIER, when the user has an *active* (accepted, not
// just recommended) deload in progress. A deliberately bigger cut than any
// single-session nudge in this file: a deload is a planned, week-long
// backoff, not a light autoregulation nudge.
const DELOAD_WEIGHT_MULTIPLIER = 0.9;
export const DELOAD_SET_MULTIPLIER = 0.6;

// Cold-start-only estimate: a demographic/equipment heuristic for an
// exercise the user has never logged a single set of. The moment real
// history exists for this exact exercise, estimateProgressedWeightKg below
// (real logged performance, projected via Epley) takes over entirely — see
// its doc comment. This function stays as the fallback for that first-ever
// set, since there's nothing real to project from yet.
export function estimateStartingWeightKg(
  exercise: EstimationInput,
  user: UserBody,
  lastFeedback: WorkoutFeedback | null = null,
  deloadActive = false,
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
  const deloadAdjustment = deloadActive ? DELOAD_WEIGHT_MULTIPLIER : 1;
  const raw =
    user.weightKg *
    baseFraction *
    LEVEL_MULTIPLIER[user.fitnessLevel] *
    buildAdjustment *
    feedbackAdjustment *
    genderAdjustment *
    ageAdjustment *
    deloadAdjustment;
  return roundToIncrement(raw, PLATE_INCREMENT_KG);
}

// ---------- Per-exercise progression from real logged history ----------
//
// Epley formula: 1RM ≈ weight × (1 + reps/30). Chosen over Brzycki
// (weight × 36 / (37 − reps)) because Brzycki's denominator approaches
// zero/negative as reps -> 37 — this app's rep ranges never get that high
// (max 12, see BASE_SETS_REPS below), but Epley is the more common default
// in training apps (Strong, Hevy, etc.) and, being a straight linear
// formula, its inverse (weightForTargetReps) gives one self-consistent
// round-trip instead of needing a separate %1RM-by-reps lookup table.
// Exported so deload.ts's regression-detection rule (declining best-1RM
// across sessions, see ALGORITHM.md §1h) can reuse the exact same
// projection this file's own progression estimate is built from, instead of
// duplicating the formula.
export function estimateOneRepMax(weight: number, reps: number): number {
  return weight * (1 + reps / 30);
}

// Inverse of estimateOneRepMax: the weight that should let the user hit
// exactly `targetReps` at the given estimated one-rep max.
function weightForTargetReps(oneRepMax: number, targetReps: number): number {
  return oneRepMax / (1 + targetReps / 30);
}

export type LoggedSet = { weight: number; reps: number };

/**
 * Narrows every completed-session set for an exercise (as api.ts's
 * getLastSessionSets queries them — every historical set, ordered
 * newest-session-first) down to just the sets from the single most recent
 * session, discarding older sessions entirely. Pulled out of api.ts as a
 * pure function (same reasoning as splitPreferences in scoring.ts) so this
 * "which session's history counts" rule is unit-testable without a real
 * database — api.ts can't be exercised in Jest as-is.
 */
export function latestSessionSets(
  rows: { sessionId: number; weight: number; reps: number }[],
): LoggedSet[] {
  if (rows.length === 0) return [];
  const latestSessionId = rows[0].sessionId;
  return rows.filter((r) => r.sessionId === latestSessionId).map((r) => ({ weight: r.weight, reps: r.reps }));
}

/**
 * Real per-exercise progression from logged history — takes over from the
 * demographic estimateStartingWeightKg above the moment any history exists
 * for this exact exercise (see that function's doc comment). Projects the
 * best (highest estimated 1RM) set from the user's most recently completed
 * session that included this exercise up to an estimated one-rep max via
 * Epley, then back down to a suggested weight for `targetReps` via the same
 * formula's inverse — "best of that session" rather than a single set, so
 * one fatigued last set doesn't undercut the whole estimate.
 *
 * This is also what replaces a naive hit/miss check ("did they get all the
 * prescribed reps last time"): reps actually performed vs. reps prescribed
 * is exactly what the Epley formula is built from, so hitting (or
 * exceeding) the old target naturally raises the projected 1RM and
 * therefore the new suggested weight, and missing it lowers both —
 * continuously, proportional to how far off it was, rather than a flat
 * "+1 plate / repeat / -1 plate" branch.
 *
 * Returns null when there's no logged history yet (nothing to project
 * from) — the caller should fall back to estimateStartingWeightKg.
 */
export function estimateProgressedWeightKg(
  lastSessionSets: LoggedSet[],
  targetReps: number,
  lastFeedback: WorkoutFeedback | null = null,
  deloadActive = false,
): number | null {
  if (lastSessionSets.length === 0) return null;

  const bestOneRepMax = Math.max(...lastSessionSets.map((s) => estimateOneRepMax(s.weight, s.reps)));
  const feedbackAdjustment = FEEDBACK_WEIGHT_MULTIPLIER[lastFeedback ?? 'average'];
  const deloadAdjustment = deloadActive ? DELOAD_WEIGHT_MULTIPLIER : 1;
  const raw = weightForTargetReps(bestOneRepMax, targetReps) * feedbackAdjustment * deloadAdjustment;
  return roundToIncrement(raw, PLATE_INCREMENT_KG);
}

export type TargetSetsReps = { sets: number; reps: number };

// Baseline sets/reps by training goal, exercise type, and training level,
// replacing the flat 3x10 every exercise otherwise ships with. Goal is the
// primary axis (standard programming split: strength trains low reps near
// maximal intensity, hypertrophy trains a moderate range, endurance trains
// high reps at lower load), with the FitnessLevel x mechanic shape nested
// underneath — compound lifts get fewer, heavier reps and more sets as the
// lifter can recover faster with experience; isolation work stays in a
// higher, more fatigue-tolerant rep range and adds volume through sets
// instead. The 'hypertrophy' column is unchanged from the previous
// goal-agnostic table (see git history) so existing behavior for
// hypertrophy-goal users — the onboarding default — doesn't shift. Same
// "directionally reasonable, uncalibrated" caveat as goalFit/levelFit in
// scoring.ts (ALGORITHM.md §6 item 2).
const BASE_SETS_REPS: Record<Goal, Record<FitnessLevel, { compound: TargetSetsReps; isolation: TargetSetsReps }>> = {
  strength: {
    beginner: { compound: { sets: 3, reps: 5 }, isolation: { sets: 2, reps: 8 } },
    intermediate: { compound: { sets: 4, reps: 4 }, isolation: { sets: 3, reps: 8 } },
    advanced: { compound: { sets: 5, reps: 3 }, isolation: { sets: 4, reps: 8 } },
  },
  hypertrophy: {
    beginner: { compound: { sets: 3, reps: 10 }, isolation: { sets: 2, reps: 12 } },
    intermediate: { compound: { sets: 4, reps: 8 }, isolation: { sets: 3, reps: 12 } },
    advanced: { compound: { sets: 5, reps: 6 }, isolation: { sets: 4, reps: 12 } },
  },
  endurance: {
    beginner: { compound: { sets: 2, reps: 15 }, isolation: { sets: 2, reps: 18 } },
    intermediate: { compound: { sets: 3, reps: 15 }, isolation: { sets: 2, reps: 20 } },
    advanced: { compound: { sets: 3, reps: 18 }, isolation: { sets: 3, reps: 20 } },
  },
};

// Nudges target reps (not sets) by the same autoregulation signal as the
// weight estimate above: -1 rep on a 'poor' last session, +1 on 'excellent'.
// Deliberately on the reps axis rather than sets: rest is a flat 60s per set
// regardless of goal (restDuration.ts), so an extra *set* is a fixed
// rest-plus-working-time tax on every exercise that catches the signal —
// and since feedback is session-wide, a good session nudges every exercise
// in it at once, compounding noticeably on a multi-exercise session. An
// extra rep in the existing sets delivers the same "handle a bit more"
// signal without that per-exercise time cost.
const FEEDBACK_REP_ADJUSTMENT: Record<WorkoutFeedback, number> = {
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

// Nudges the target set count toward the muscle group's weekly MEV/MAV/MRV
// landmark (see volumeLandmarks.ts, ALGORITHM.md §1g): push up when
// this week's logged volume for the group hasn't reached MEV yet, back off
// once it's past MRV. 'near_mrv' (the MAV..MRV sweet-spot band) is a no-op —
// still adaptive, nothing to correct for. Same shape/magnitude as
// FEEDBACK_REP_ADJUSTMENT and ageSetAdjustment above.
const VOLUME_SET_ADJUSTMENT: Record<VolumeStatus, number> = {
  under_mev: 1,
  in_range: 0,
  near_mrv: 0,
  over_mrv: -1,
};

export function estimateTargetSetsReps(
  exercise: EstimationInput,
  user: UserBody,
  lastFeedback: WorkoutFeedback | null = null,
  volumeStatus: VolumeStatus | null = null,
  deloadActive = false,
): TargetSetsReps {
  const isIsolation = exercise.mechanic === 'isolation';
  const base = BASE_SETS_REPS[user.goal][user.fitnessLevel][isIsolation ? 'isolation' : 'compound'];
  const beforeDeload =
    base.sets + ageSetAdjustment(calculateAge(user.birthDate)) + VOLUME_SET_ADJUSTMENT[volumeStatus ?? 'in_range'];
  // Deload is a bigger, planned cut (~40%) on top of the small ±1 nudges
  // above, so it's multiplicative rather than another additive term — same
  // reasoning as DELOAD_WEIGHT_MULTIPLIER vs. the additive age/volume terms
  // in this file.
  const sets = Math.max(1, deloadActive ? Math.round(beforeDeload * DELOAD_SET_MULTIPLIER) : beforeDeload);
  const targetReps = base.reps + FEEDBACK_REP_ADJUSTMENT[lastFeedback ?? 'average'];

  // Bodyweight-loaded movements (push-ups, pull-ups, dips...) get harder to
  // rep out the heavier a lifter is relative to their height, since there's
  // no external load to scale down the way estimateStartingWeightKg scales
  // one up — nudge reps for build on top of the feedback adjustment, same
  // coarse BMI proxy and clamp band as the weight estimate above.
  const isBodyweight = exercise.equipment === null || exercise.equipment === 'body only';
  if (!isBodyweight) return { sets, reps: targetReps };

  const heightM = user.heightCm / 100;
  const bmi = user.weightKg / (heightM * heightM);
  const buildAdjustment = clamp(23 / bmi, 0.85, 1.15);
  return { sets, reps: Math.round(targetReps * buildAdjustment) };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundToIncrement(value: number, increment: number): number {
  return Math.round(value / increment) * increment;
}
