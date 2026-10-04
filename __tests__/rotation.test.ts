// Unit tests for src/features/workout/rotation.ts: matchRotationKey (the
// display-only helper that maps a session's stored muscle-group names back
// to the Push/Pull/Legs entry that most likely produced it, see the active
// workout screen's short title heading), sessionPlanKey on top of it, and
// the full-body plan's slot template.

import {
  FULL_BODY_COMPOUND_SLOTS,
  FULL_BODY_MUSCLE_NAMES,
  FULL_BODY_RESIDUAL_SLOTS,
  FULL_BODY_SLOTS,
  matchRotationKey,
  MUSCLE_GROUP_ROTATION,
  sessionPlanKey,
} from '../src/features/workout/rotation';
import { FULL_BODY_SESSION_EXERCISES } from '../src/features/workout/scoring';

describe('matchRotationKey', () => {
  test('matches a push session', () => {
    expect(matchRotationKey(['chest', 'shoulders', 'triceps'])).toBe('push');
  });

  test('matches a pull session', () => {
    expect(matchRotationKey(['lats', 'biceps'])).toBe('pull');
  });

  test('matches a legs session with a partial subset of leg muscle groups', () => {
    expect(matchRotationKey(['quadriceps', 'hamstrings', 'glutes', 'calves'])).toBe('legs');
  });

  test('picks the entry with the highest overlap when names could ambiguously match more than one', () => {
    // 'biceps' alone overlaps only Pull; adding a second Pull-only name
    // should keep it Pull rather than flip to another entry.
    expect(matchRotationKey(['biceps', 'lats', 'middle back'])).toBe('pull');
  });

  test('returns null when no muscle group name overlaps any rotation entry', () => {
    expect(matchRotationKey(['forearms'])).toBeNull();
  });

  test('returns null for an empty list', () => {
    expect(matchRotationKey([])).toBeNull();
  });
});

describe('sessionPlanKey', () => {
  test('labels a full-body session by its mode, not its muscle groups', () => {
    // The exact case matchRotationKey can't handle: a full-body session
    // overlaps all three rotation entries by 4 muscle groups each, and the
    // first-best tie-break would call every one of them 'push'.
    const allRotationMuscles = MUSCLE_GROUP_ROTATION.flatMap((entry) => [...entry.muscleNames]);
    expect(matchRotationKey(allRotationMuscles)).toBe('push');
    expect(sessionPlanKey({ mode: 'full_body', muscleGroupNames: allRotationMuscles })).toBe('full_body');
  });

  test('falls back to muscle-group matching for a rotation session', () => {
    expect(sessionPlanKey({ mode: 'rotation', muscleGroupNames: ['lats', 'biceps'] })).toBe('pull');
  });

  test('returns null for a rotation session matching no entry', () => {
    expect(sessionPlanKey({ mode: 'rotation', muscleGroupNames: ['forearms'] })).toBeNull();
  });
});

describe('full-body plan', () => {
  test('has enough slots to fill the session budget', () => {
    // Residual slots beyond the budget are the fallback depth that lets an
    // unfillable compound slot pass its place down the queue.
    expect(FULL_BODY_SLOTS.length).toBeGreaterThan(FULL_BODY_SESSION_EXERCISES);
    expect(FULL_BODY_COMPOUND_SLOTS.length).toBeLessThan(FULL_BODY_SESSION_EXERCISES);
  });

  test('covers every major region with a compound slot', () => {
    const covered = new Set(FULL_BODY_COMPOUND_SLOTS.flatMap((slot) => slot.muscleGroupNames));
    // Legs (both knee- and hip-dominant), chest, back (vertical and
    // horizontal) and shoulders — the whole-body claim in one assertion.
    expect(covered).toEqual(
      new Set(['quadriceps', 'hamstrings', 'glutes', 'chest', 'lats', 'shoulders', 'middle back']),
    );
  });

  test('every compound slot names the patterns that define it', () => {
    for (const slot of FULL_BODY_COMPOUND_SLOTS) {
      expect(slot.patterns && slot.patterns.length).toBeGreaterThan(0);
      expect(slot.muscleGroupNames.length).toBeGreaterThan(0);
    }
  });

  test('ranks abs and arms ahead of the rest of the residual queue', () => {
    // The budget only reaches the first few residual slots, so this order is
    // the actual decision about what gets direct work (see rotation.ts).
    expect(FULL_BODY_RESIDUAL_SLOTS.slice(0, 3).map((slot) => slot.key)).toEqual(['abs', 'biceps', 'triceps']);
  });

  test('selects abs by muscle group rather than pattern', () => {
    // Abs exercises carry pattern: null by design (enrichment.ts's
    // PATTERNED_MUSCLES), so a pattern filter would make the slot unfillable.
    const abs = FULL_BODY_RESIDUAL_SLOTS.find((slot) => slot.key === 'abs');
    expect(abs?.patterns).toBeUndefined();
  });

  test('exposes each slot muscle group exactly once for the plan muscle list', () => {
    expect(new Set(FULL_BODY_MUSCLE_NAMES).size).toBe(FULL_BODY_MUSCLE_NAMES.length);
    expect(FULL_BODY_MUSCLE_NAMES).toContain('abdominals');
  });

  test('has unique slot keys', () => {
    const keys = FULL_BODY_SLOTS.map((slot) => slot.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
