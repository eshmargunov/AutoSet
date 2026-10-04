// Unit tests for src/features/workout/scoring.ts.
// Uses a seeded PRNG everywhere so results are deterministic and reproducible
// across runs/machines, per ALGORITHM.md's "Unit tests — deterministic
// selection via injected rng" item.

import { MUSCLE_GROUP_ROTATION } from '../src/features/workout/rotation';
import {
  ALWAYS_LAST_MUSCLE_GROUPS,
  buildWorkout,
  distributeExerciseCounts,
  finalizeFullBodyComposition,
  finalizeSessionComposition,
  FULL_BODY_SESSION_EXERCISES,
  MAX_SESSION_EXERCISES,
  MIN_SESSION_EXERCISES,
  orderSession,
  pickForGroup,
  scoreExercise,
  smoothFeedback,
  softmaxSample,
  splitPreferences,
  TARGET_STAPLE_COUNT,
  type Exercise,
  type GroupSelection,
  type MuscleGroupRequest,
  type WorkoutContext,
} from '../src/features/workout/scoring';

function mulberry32(seed: number): () => number {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeExercise(o: Partial<Exercise> & { id: string }): Exercise {
  return {
    id: o.id,
    name: o.name ?? o.id,
    force: o.force ?? null,
    level: o.level ?? 'beginner',
    mechanic: o.mechanic ?? null,
    equipment: o.equipment ?? null,
    primaryMuscles: o.primaryMuscles ?? ['chest'],
    secondaryMuscles: o.secondaryMuscles ?? [],
    category: o.category ?? 'strength',
    priority: o.priority,
    region: o.region,
    pattern: o.pattern,
  };
}

function makeContext(o: Partial<WorkoutContext> = {}): WorkoutContext {
  return {
    goal: 'hypertrophy',
    level: 'intermediate',
    availableEquipment: new Set(['barbell', 'dumbbell', 'body only']),
    history: [],
    likes: new Set(),
    lessPreferred: new Set(),
    dislikes: new Set(),
    ...o,
  };
}

describe('scoreExercise', () => {
  test('hard-filters equipment the user does not have', () => {
    const e = makeExercise({ id: 'a', equipment: 'cable' });
    const ctx = makeContext({ availableEquipment: new Set(['barbell']) });
    expect(scoreExercise(e, ctx)).toBe(-Infinity);
  });

  test('never filters bodyweight (equipment: null) exercises', () => {
    const e = makeExercise({ id: 'a', equipment: null });
    const ctx = makeContext({ availableEquipment: new Set() });
    expect(Number.isFinite(scoreExercise(e, ctx))).toBe(true);
  });

  test('higher priority scores higher, all else equal', () => {
    const ctx = makeContext();
    const low = scoreExercise(makeExercise({ id: 'a', priority: 1 }), ctx);
    const high = scoreExercise(makeExercise({ id: 'a', priority: 3 }), ctx);
    expect(high).toBeGreaterThan(low);
    expect(high - low).toBeCloseTo(2, 5);
  });

  test('compound mechanic scores higher than isolation (flat bonus + hypertrophy goalFit)', () => {
    const ctx = makeContext({ goal: 'hypertrophy' });
    const compound = scoreExercise(makeExercise({ id: 'a', mechanic: 'compound' }), ctx);
    const isolation = scoreExercise(makeExercise({ id: 'a', mechanic: 'isolation' }), ctx);
    // +0.5 flat compound bonus, +0.1 from goalFit favoring compound under hypertrophy.
    expect(compound - isolation).toBeCloseTo(0.6, 5);
  });

  test('recency penalty decays by how many sessions ago the exercise appeared', () => {
    const e = makeExercise({ id: 'a' });
    const scoreAt = (idx: number | null) =>
      scoreExercise(
        e,
        makeContext({
          history:
            idx === null
              ? []
              : Array.from({ length: idx + 1 }, (_, i) => ({
                  date: 0,
                  exerciseIds: i === idx ? ['a'] : [],
                })),
        }),
      );
    const baseline = scoreAt(null);
    expect(baseline - scoreAt(0)).toBeCloseTo(1.5, 5); // last session
    expect(baseline - scoreAt(1)).toBeCloseTo(0.8, 5); // 2 sessions ago
    expect(baseline - scoreAt(2)).toBeCloseTo(0.35, 5); // 3 sessions ago
    expect(scoreAt(3)).toBe(baseline); // beyond the penalty window: no effect
  });

  test('liked exercises get a +0.7 bonus', () => {
    const e = makeExercise({ id: 'a' });
    const liked = scoreExercise(e, makeContext({ likes: new Set(['a']) }));
    const neutral = scoreExercise(e, makeContext());
    expect(liked - neutral).toBeCloseTo(0.7, 5);
  });

  test('less-preferred ("Recommend Less") exercises get a -0.5 penalty, softer than a hard exclusion', () => {
    const e = makeExercise({ id: 'a' });
    const lessPreferred = scoreExercise(e, makeContext({ lessPreferred: new Set(['a']) }));
    const neutral = scoreExercise(e, makeContext());
    expect(lessPreferred - neutral).toBeCloseTo(-0.5, 5);
    expect(Number.isFinite(lessPreferred)).toBe(true); // never a hard filter like dislikes' -Infinity
  });

  test('goalFit rewards isolation relatively more under endurance than under strength', () => {
    // Isolated via the same exercise across goals, since scoreExercise also
    // applies a flat +0.5 compound bonus that goalFit alone doesn't control.
    const compound = makeExercise({ id: 'a', mechanic: 'compound' });
    const isolation = makeExercise({ id: 'a', mechanic: 'isolation' });
    const strengthCtx = makeContext({ goal: 'strength' });
    const enduranceCtx = makeContext({ goal: 'endurance' });

    expect(scoreExercise(isolation, enduranceCtx)).toBeGreaterThan(scoreExercise(isolation, strengthCtx));
    expect(scoreExercise(compound, strengthCtx)).toBeGreaterThan(scoreExercise(compound, enduranceCtx));
  });

  test('levelFit penalizes exercises above the user level, more for a bigger gap', () => {
    const ctx = makeContext({ level: 'beginner' });
    const atLevel = scoreExercise(makeExercise({ id: 'a', level: 'beginner' }), ctx);
    const oneAbove = scoreExercise(makeExercise({ id: 'a', level: 'intermediate' }), ctx);
    const twoAbove = scoreExercise(makeExercise({ id: 'a', level: 'expert' }), ctx);
    expect(atLevel - oneAbove).toBeCloseTo(0.5, 5);
    expect(atLevel - twoAbove).toBeCloseTo(1.5, 5);
  });

  test('recentFeedback nudges the compound bonus down on poor, up on excellent', () => {
    const compound = makeExercise({ id: 'a', mechanic: 'compound' });
    const poor = scoreExercise(compound, makeContext({ recentFeedback: 'poor' }));
    const average = scoreExercise(compound, makeContext({ recentFeedback: 'average' }));
    const excellent = scoreExercise(compound, makeContext({ recentFeedback: 'excellent' }));
    expect(average - poor).toBeCloseTo(0.3, 5);
    expect(excellent - average).toBeCloseTo(0.3, 5);
  });

  test('recentFeedback: undefined and null behave like "average" (no bias)', () => {
    const compound = makeExercise({ id: 'a', mechanic: 'compound' });
    const average = scoreExercise(compound, makeContext({ recentFeedback: 'average' }));
    const undefinedFeedback = scoreExercise(compound, makeContext());
    const nullFeedback = scoreExercise(compound, makeContext({ recentFeedback: null }));
    expect(undefinedFeedback).toBe(average);
    expect(nullFeedback).toBe(average);
  });

  test('recentFeedback bias only applies to the compound bonus, not isolation exercises', () => {
    const isolation = makeExercise({ id: 'a', mechanic: 'isolation' });
    const poor = scoreExercise(isolation, makeContext({ recentFeedback: 'poor' }));
    const excellent = scoreExercise(isolation, makeContext({ recentFeedback: 'excellent' }));
    expect(poor).toBe(excellent);
  });

  test('ageFit penalizes expert-level exercises past the caution threshold (55)', () => {
    const expertExercise = makeExercise({ id: 'a', level: 'expert' });
    const under = scoreExercise(expertExercise, makeContext({ age: 54 }));
    const over = scoreExercise(expertExercise, makeContext({ age: 55 }));
    expect(under - over).toBeCloseTo(0.4, 5);
  });

  test('ageFit does not touch beginner/intermediate exercises regardless of age', () => {
    const beginnerExercise = makeExercise({ id: 'a', level: 'beginner' });
    const intermediateExercise = makeExercise({ id: 'b', level: 'intermediate' });
    const young = makeContext({ age: 25 });
    const old = makeContext({ age: 80 });
    expect(scoreExercise(beginnerExercise, young)).toBe(scoreExercise(beginnerExercise, old));
    expect(scoreExercise(intermediateExercise, young)).toBe(scoreExercise(intermediateExercise, old));
  });

  test('ageFit: undefined and null age behave like "under threshold" (no penalty)', () => {
    const expertExercise = makeExercise({ id: 'a', level: 'expert' });
    const noAge = scoreExercise(expertExercise, makeContext());
    const nullAge = scoreExercise(expertExercise, makeContext({ age: null }));
    const youngAge = scoreExercise(expertExercise, makeContext({ age: 30 }));
    expect(noAge).toBe(youngAge);
    expect(nullAge).toBe(youngAge);
  });

  test('ageFit is a flat threshold penalty, not a continuous per-year scale', () => {
    // Age 0 (falsy, treated as "no age") isn't representative here — compare
    // two ages both past the threshold instead: the penalty must be
    // identical, not grow further with age.
    const expertExercise = makeExercise({ id: 'a', level: 'expert' });
    const justOverThreshold = scoreExercise(expertExercise, makeContext({ age: 55 }));
    const wellOverThreshold = scoreExercise(expertExercise, makeContext({ age: 90 }));
    expect(justOverThreshold).toBe(wellOverThreshold);
  });

  test('ageFit stacks additively with levelFit rather than replacing it', () => {
    // An expert exercise for an over-threshold beginner user should carry
    // both the existing levelFit gap penalty (-1.5, two levels above
    // beginner) and the extra ageFit penalty (-0.4) — not just one or the
    // other.
    const expertExercise = makeExercise({ id: 'a', level: 'expert' });
    const beginnerCtx = makeContext({ level: 'beginner' });
    const withoutAge = scoreExercise(expertExercise, beginnerCtx);
    const withAge = scoreExercise(expertExercise, { ...beginnerCtx, age: 60 });
    expect(withoutAge - withAge).toBeCloseTo(0.4, 5);
  });

  test('recoveryFit is a no-op when muscleRecovery is absent from the context', () => {
    const e = makeExercise({ id: 'a', primaryMuscles: ['chest'] });
    const withoutField = scoreExercise(e, makeContext());
    const withEmptyMap = scoreExercise(e, makeContext({ muscleRecovery: new Map() }));
    expect(withoutField).toBe(withEmptyMap);
  });

  test('recoveryFit penalizes proportionally to the worst-recovered primary muscle, weighted by RECOVERY_PENALTY_WEIGHT (0.6)', () => {
    const e = makeExercise({ id: 'a', primaryMuscles: ['chest'] });
    const fresh = scoreExercise(e, makeContext({ muscleRecovery: new Map([['chest', 0]]) }));
    const halfFatigued = scoreExercise(e, makeContext({ muscleRecovery: new Map([['chest', 0.5]]) }));
    const fullyFatigued = scoreExercise(e, makeContext({ muscleRecovery: new Map([['chest', 1]]) }));
    expect(fresh - halfFatigued).toBeCloseTo(0.3, 5);
    expect(fresh - fullyFatigued).toBeCloseTo(0.6, 5);
  });

  test('recoveryFit is a bottleneck (max), not a sum, across an exercise\'s primary muscles', () => {
    const e = makeExercise({ id: 'a', primaryMuscles: ['chest', 'triceps'] });
    const oneFresh = scoreExercise(
      e,
      makeContext({ muscleRecovery: new Map([['chest', 1], ['triceps', 0]]) }),
    );
    const bothFatigued = scoreExercise(
      e,
      makeContext({ muscleRecovery: new Map([['chest', 1], ['triceps', 1]]) }),
    );
    // Same penalty either way — a fresh secondary-listed primary muscle
    // doesn't dilute the fatigued one's penalty, and a second fatigued
    // muscle doesn't stack an additional penalty on top.
    expect(oneFresh).toBe(bothFatigued);
  });

  test('recoveryFit ignores muscles the exercise does not train', () => {
    const e = makeExercise({ id: 'a', primaryMuscles: ['chest'] });
    const neutral = scoreExercise(e, makeContext());
    const irrelevantFatigue = scoreExercise(e, makeContext({ muscleRecovery: new Map([['legs', 1]]) }));
    expect(neutral).toBe(irrelevantFatigue);
  });
});

describe('softmaxSample', () => {
  test('throws when no item is eligible', () => {
    const ctx = makeContext({ availableEquipment: new Set() });
    const items = [makeExercise({ id: 'a', equipment: 'cable' })];
    expect(() => softmaxSample(items, (e) => scoreExercise(e, ctx), 0.2)).toThrow();
  });

  test('near-zero temperature is effectively greedy regardless of rng draw', () => {
    const items = [
      makeExercise({ id: 'best', priority: 3 }),
      makeExercise({ id: 'mid', priority: 2 }),
      makeExercise({ id: 'worst', priority: 1 }),
    ];
    const ctx = makeContext();
    for (let seed = 1; seed <= 20; seed++) {
      const rng = mulberry32(seed);
      const picked = softmaxSample(items, (e) => scoreExercise(e, ctx), 0.001, rng);
      expect(picked.id).toBe('best');
    }
  });

  test('is deterministic for a fixed seed', () => {
    const items = [
      makeExercise({ id: 'a', priority: 2 }),
      makeExercise({ id: 'b', priority: 2 }),
      makeExercise({ id: 'c', priority: 1 }),
    ];
    const ctx = makeContext();
    const pick = () => softmaxSample(items, (e) => scoreExercise(e, ctx), 0.3, mulberry32(42)).id;
    expect(pick()).toBe(pick());
  });
});

describe('pickForGroup', () => {
  test('returns exactly `count` exercises from a large-enough pool', () => {
    const pool = Array.from({ length: 6 }, (_, i) => makeExercise({ id: `e${i}`, priority: 2 }));
    const picked = pickForGroup(pool, makeContext(), 2, { rng: mulberry32(1) });
    expect(picked).toHaveLength(2);
    expect(new Set(picked.map((e) => e.id)).size).toBe(2); // no duplicates
  });

  test('MMR prefers a distinct pattern over a same-pattern duplicate for the 2nd pick', () => {
    // "top" is the unambiguous 1st pick. "same" and "different" are tied on
    // raw relevance, so without diversity either could be the 2nd pick; but
    // "same" duplicates top's pattern/region while "different" doesn't, so
    // MMR should break the tie in favor of "different". Near-zero temperature
    // makes the softmax step effectively greedy, so this is deterministic.
    const top = makeExercise({ id: 'top', priority: 3, mechanic: 'compound', pattern: 'horizontal_press', region: 'chest_mid' });
    const same = makeExercise({ id: 'same', priority: 2, mechanic: 'compound', pattern: 'horizontal_press', region: 'chest_mid' });
    const different = makeExercise({ id: 'different', priority: 2, mechanic: 'compound', pattern: 'incline_press', region: 'chest_upper' });
    const picked = pickForGroup([top, same, different], makeContext(), 2, {
      temperature: 0.001,
      lambda: 0.7,
      rng: mulberry32(1),
    });
    expect(picked.map((e) => e.id)).toEqual(['top', 'different']);
  });

  test('excludes disliked exercises when the pool is large enough without them', () => {
    const pool = [
      makeExercise({ id: 'liked-a', priority: 2 }),
      makeExercise({ id: 'liked-b', priority: 2 }),
      makeExercise({ id: 'disliked', priority: 3 }),
    ];
    const ctx = makeContext({ dislikes: new Set(['disliked']) });
    const picked = pickForGroup(pool, ctx, 2, { rng: mulberry32(1) });
    expect(picked.some((e) => e.id === 'disliked')).toBe(false);
  });

  test('falls back to disliked exercises when the pool is too small without them', () => {
    const pool = [makeExercise({ id: 'liked', priority: 2 }), makeExercise({ id: 'disliked', priority: 1 })];
    const ctx = makeContext({ dislikes: new Set(['disliked']) });
    const picked = pickForGroup(pool, ctx, 2, { rng: mulberry32(1) });
    expect(picked).toHaveLength(2);
  });

  test('never picks an exercise whose equipment is unavailable', () => {
    const pool = [
      makeExercise({ id: 'available', priority: 1, equipment: 'barbell' }),
      makeExercise({ id: 'unavailable', priority: 3, equipment: 'cable' }),
    ];
    const ctx = makeContext({ availableEquipment: new Set(['barbell']) });
    for (let seed = 1; seed <= 10; seed++) {
      const picked = pickForGroup(pool, ctx, 1, { rng: mulberry32(seed) });
      expect(picked.map((e) => e.id)).toEqual(['available']);
    }
  });

  test('a liked exercise wins over an otherwise-identical unliked one', () => {
    const liked = makeExercise({ id: 'liked', priority: 2 });
    const plain = makeExercise({ id: 'plain', priority: 2 });
    const ctx = makeContext({ likes: new Set(['liked']) });
    // Near-zero temperature makes the +0.7 like bonus deterministic (no tie).
    for (let seed = 1; seed <= 10; seed++) {
      const picked = pickForGroup([liked, plain], ctx, 1, { temperature: 0.001, rng: mulberry32(seed) });
      expect(picked.map((e) => e.id)).toEqual(['liked']);
    }
  });

  test('a freshly-recovered exercise wins over an otherwise-identical fatigued one', () => {
    const legDay = makeExercise({ id: 'legs', priority: 2, primaryMuscles: ['quadriceps'] });
    const chestDay = makeExercise({ id: 'chest', priority: 2, primaryMuscles: ['chest'] });
    const ctx = makeContext({ muscleRecovery: new Map([['chest', 1]]) }); // chest just trained, legs untouched
    for (let seed = 1; seed <= 10; seed++) {
      const picked = pickForGroup([legDay, chestDay], ctx, 1, { temperature: 0.001, rng: mulberry32(seed) });
      expect(picked.map((e) => e.id)).toEqual(['legs']);
    }
  });

  test('a less-preferred exercise loses to an otherwise-identical unmarked one, but stays eligible', () => {
    const lessPreferred = makeExercise({ id: 'less-preferred', priority: 2 });
    const plain = makeExercise({ id: 'plain', priority: 2 });
    const ctx = makeContext({ lessPreferred: new Set(['less-preferred']) });
    // Near-zero temperature makes the -0.5 penalty deterministic (no tie).
    for (let seed = 1; seed <= 10; seed++) {
      const picked = pickForGroup([lessPreferred, plain], ctx, 1, { temperature: 0.001, rng: mulberry32(seed) });
      expect(picked.map((e) => e.id)).toEqual(['plain']);
    }
    // Unlike dislikes, a less-preferred exercise is still selectable at all
    // when it's the only candidate — it's a soft penalty, not a hard filter.
    const solo = pickForGroup([lessPreferred], ctx, 1, { rng: mulberry32(1) });
    expect(solo.map((e) => e.id)).toEqual(['less-preferred']);
  });

  test('dislike hard-exclusion takes precedence even if the same exercise is also liked', () => {
    // Not reachable via the app's own DB layer (exercise_preferences has one
    // row per exercise per user — see schema.ts), but WorkoutContext itself
    // doesn't enforce that, so this pins down which signal wins if a caller
    // ever builds a context with both set for the same id.
    const conflicted = makeExercise({ id: 'conflicted', priority: 3 });
    const plain = makeExercise({ id: 'plain', priority: 1 });
    const ctx = makeContext({ likes: new Set(['conflicted']), dislikes: new Set(['conflicted']) });
    const picked = pickForGroup([conflicted, plain], ctx, 1, { rng: mulberry32(1) });
    expect(picked.map((e) => e.id)).toEqual(['plain']);
  });

  // ALGORITHM.md §6 item 15: a same-priority compound normally wins the
  // softmax draw almost every time (the +0.5 compound bonus in scoreExercise
  // dwarfs the difference at low temperature), so a tied-priority isolation
  // staple could go unpicked indefinitely whenever a group has both. Reported
  // in practice as Leg_Extensions/Lying_Leg_Curls never once appearing.
  describe('isolation-slot reservation (count >= 2)', () => {
    test('guarantees an isolation pick even though the compound would win every unconstrained draw', () => {
      const compound = makeExercise({ id: 'compound', priority: 3, mechanic: 'compound' });
      const isolation = makeExercise({ id: 'isolation', priority: 3, mechanic: 'isolation' });
      // Near-zero temperature: without the reservation, softmax would pick
      // "compound" first and then have nothing else to choose from a
      // 2-exercise pool anyway — the real regression is a 3+-candidate pool
      // where compound sweeps every slot, modeled here with two compounds
      // competing for the non-reserved slot.
      const compound2 = makeExercise({ id: 'compound2', priority: 3, mechanic: 'compound', pattern: 'incline_press' });
      for (let seed = 1; seed <= 10; seed++) {
        const picked = pickForGroup([compound, compound2, isolation], makeContext(), 2, {
          temperature: 0.001,
          rng: mulberry32(seed),
        });
        expect(picked.some((e) => e.id === 'isolation')).toBe(true);
      }
    });

    test('does not force an isolation pick when the group is single-slot (count 1)', () => {
      const compound = makeExercise({ id: 'compound', priority: 3, mechanic: 'compound' });
      const isolation = makeExercise({ id: 'isolation', priority: 3, mechanic: 'isolation' });
      for (let seed = 1; seed <= 10; seed++) {
        const picked = pickForGroup([compound, isolation], makeContext(), 1, { temperature: 0.001, rng: mulberry32(seed) });
        expect(picked.map((e) => e.id)).toEqual(['compound']);
      }
    });

    test('falls through to the normal draw when the pool has no isolation candidate at all', () => {
      const compound = makeExercise({ id: 'compound', priority: 2, mechanic: 'compound' });
      const compound2 = makeExercise({ id: 'compound2', priority: 2, mechanic: 'compound', pattern: 'incline_press' });
      const picked = pickForGroup([compound, compound2], makeContext(), 2, { rng: mulberry32(1) });
      expect(picked).toHaveLength(2);
      expect(new Set(picked.map((e) => e.id))).toEqual(new Set(['compound', 'compound2']));
    });
  });
});

describe('orderSession', () => {
  // Regression coverage for a bug where workout/api.ts picked exercises via
  // pickForGroup directly (bypassing buildWorkout, hence bypassing this
  // function entirely), so real sessions were never actually compounds-first
  // despite ALGORITHM.md documenting that ordering. api.ts now calls
  // orderSession explicitly — this test pins down the exported function's
  // own contract regardless of which call site uses it.
  test('sorts compounds before isolation, otherwise preserving input order', () => {
    const iso1 = makeExercise({ id: 'iso1', mechanic: 'isolation' });
    const comp1 = makeExercise({ id: 'comp1', mechanic: 'compound' });
    const iso2 = makeExercise({ id: 'iso2', mechanic: 'isolation' });
    const comp2 = makeExercise({ id: 'comp2', mechanic: 'compound' });
    expect(orderSession([iso1, comp1, iso2, comp2]).map((e) => e.id)).toEqual([
      'comp1',
      'comp2',
      'iso1',
      'iso2',
    ]);
  });

  test('exercises with no mechanic (null) sort with isolation', () => {
    const comp = makeExercise({ id: 'comp', mechanic: 'compound' });
    const none = makeExercise({ id: 'none', mechanic: null });
    expect(orderSession([none, comp]).map((e) => e.id)).toEqual(['comp', 'none']);
  });

  test('does not mutate the input array', () => {
    const input = [makeExercise({ id: 'iso', mechanic: 'isolation' }), makeExercise({ id: 'comp', mechanic: 'compound' })];
    const inputIds = input.map((e) => e.id);
    orderSession(input);
    expect(input.map((e) => e.id)).toEqual(inputIds);
  });
});

describe('buildWorkout', () => {
  test('orders each group compounds-first, then isolation', () => {
    const pool = [
      makeExercise({ id: 'iso', mechanic: 'isolation', priority: 3, primaryMuscles: ['chest'] }),
      makeExercise({ id: 'comp', mechanic: 'compound', priority: 1, primaryMuscles: ['chest'] }),
    ];
    const groups: MuscleGroupRequest[] = [{ group: 'chest', muscles: ['chest'], count: 2 }];
    const result = buildWorkout(groups, pool, makeContext(), { temperature: 0.001, rng: mulberry32(1) });
    expect(result.get('chest')?.map((e) => e.id)).toEqual(['comp', 'iso']);
  });

  test('pools each group by its own muscle list', () => {
    const pool = [
      makeExercise({ id: 'chest-ex', primaryMuscles: ['chest'] }),
      makeExercise({ id: 'back-ex', primaryMuscles: ['lats'] }),
    ];
    const groups: MuscleGroupRequest[] = [
      { group: 'chest', muscles: ['chest'], count: 1 },
      { group: 'back', muscles: ['lats'], count: 1 },
    ];
    const result = buildWorkout(groups, pool, makeContext(), { rng: mulberry32(1) });
    expect(result.get('chest')?.map((e) => e.id)).toEqual(['chest-ex']);
    expect(result.get('back')?.map((e) => e.id)).toEqual(['back-ex']);
  });
});

describe('distributeExerciseCounts', () => {
  test('every real rotation entry lands within [MIN, MAX] and covers every group', () => {
    for (const entry of MUSCLE_GROUP_ROTATION) {
      const counts = distributeExerciseCounts(entry.muscleNames.length);
      const total = counts.reduce((a, b) => a + b, 0);
      expect(counts).toHaveLength(entry.muscleNames.length);
      expect(counts.every((c) => c >= 1)).toBe(true);
      expect(total).toBeGreaterThanOrEqual(MIN_SESSION_EXERCISES);
      expect(total).toBeLessThanOrEqual(MAX_SESSION_EXERCISES);
    }
  });

  test('a single muscle group gets the full minimum budget', () => {
    expect(distributeExerciseCounts(1)).toEqual([MIN_SESSION_EXERCISES]);
  });

  test('exactly MAX_SESSION_EXERCISES groups get exactly one exercise each', () => {
    expect(distributeExerciseCounts(MAX_SESSION_EXERCISES)).toEqual(Array(MAX_SESSION_EXERCISES).fill(1));
  });

  test('zero groups yields an empty distribution', () => {
    expect(distributeExerciseCounts(0)).toEqual([]);
  });

  test('for every groupCount in the documented-safe range [1, MAX], the split is as even as possible', () => {
    for (let groupCount = 1; groupCount <= MAX_SESSION_EXERCISES; groupCount++) {
      const counts = distributeExerciseCounts(groupCount);
      const total = counts.reduce((a, b) => a + b, 0);

      expect(counts).toHaveLength(groupCount);
      expect(total).toBeGreaterThanOrEqual(MIN_SESSION_EXERCISES);
      expect(total).toBeLessThanOrEqual(MAX_SESSION_EXERCISES);
      expect(counts.every((c) => c >= 1)).toBe(true); // every group covered
      // "as even as possible": no two groups differ by more than one exercise.
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    }
  });

  // Documents a real limitation rather than hiding it: the docstring on
  // distributeExerciseCounts says full coverage "holds as long as groupCount
  // <= MAX_SESSION_EXERCISES" — no rotation entry exceeds that today (max is
  // Legs at 6), but if one ever grows past 7 muscle-group tags, the total
  // stays capped at MAX and the excess groups silently get 0 exercises. This
  // pins down that exact behavior so a future change is a deliberate choice,
  // not a surprise.
  test('beyond MAX_SESSION_EXERCISES groups, the total stays capped and the excess groups get 0', () => {
    const groupCount = MAX_SESSION_EXERCISES + 3;
    const counts = distributeExerciseCounts(groupCount);
    const total = counts.reduce((a, b) => a + b, 0);

    expect(counts).toHaveLength(groupCount);
    expect(total).toBe(MAX_SESSION_EXERCISES);
    expect(counts.filter((c) => c === 0)).toHaveLength(groupCount - MAX_SESSION_EXERCISES);
  });
});

describe('splitPreferences', () => {
  test('empty rows yield empty likes, lessPreferred and dislikes', () => {
    const { likes, lessPreferred, dislikes } = splitPreferences([]);
    expect(likes.size).toBe(0);
    expect(lessPreferred.size).toBe(0);
    expect(dislikes.size).toBe(0);
  });

  test('sorts liked, less_preferred and disliked rows into the matching set', () => {
    const { likes, lessPreferred, dislikes } = splitPreferences([
      { exerciseId: 'a', preference: 'liked' },
      { exerciseId: 'b', preference: 'disliked' },
      { exerciseId: 'c', preference: 'liked' },
      { exerciseId: 'd', preference: 'less_preferred' },
    ]);
    expect(likes).toEqual(new Set(['a', 'c']));
    expect(lessPreferred).toEqual(new Set(['d']));
    expect(dislikes).toEqual(new Set(['b']));
  });

  test('likes, lessPreferred and dislikes are independent sets, never overlapping for well-formed input', () => {
    const { likes, lessPreferred, dislikes } = splitPreferences([
      { exerciseId: 'a', preference: 'liked' },
      { exerciseId: 'b', preference: 'disliked' },
      { exerciseId: 'c', preference: 'less_preferred' },
    ]);
    for (const id of likes) {
      expect(dislikes.has(id)).toBe(false);
      expect(lessPreferred.has(id)).toBe(false);
    }
  });
});

describe('smoothFeedback', () => {
  test('no rated sessions in the window yields null', () => {
    expect(smoothFeedback([])).toBeNull();
    expect(smoothFeedback([null, null, undefined])).toBeNull();
  });

  test('a single rating reproduces the pre-smoothing behavior exactly (full weight, renormalized to 1)', () => {
    expect(smoothFeedback(['excellent'])).toBe('excellent');
    expect(smoothFeedback(['poor'])).toBe('poor');
    expect(smoothFeedback(['average'])).toBe('average');
  });

  test('null/undefined entries (unrated sessions) are dropped, not treated as a neutral data point', () => {
    // If the null counted as 'average', the trend would soften toward
    // average instead of matching the single real rating exactly.
    expect(smoothFeedback([null, 'excellent', undefined])).toBe('excellent');
  });

  test('a recent poor rating can outweigh two older excellents, unlike "just the most recent"', () => {
    // Newest-first: poor, excellent, excellent. Weighted score = 0.5*(-1) +
    // 0.3*1 + 0.2*1 = 0, which lands on 'average' — the streak of good
    // sessions tempers the one recent bad one, rather than flipping the
    // whole next session to 'poor' the way reading only ratings[0] would.
    expect(smoothFeedback(['poor', 'excellent', 'excellent'])).toBe('average');
  });

  test('a consistent streak (not just the latest) still resolves to that rating', () => {
    expect(smoothFeedback(['excellent', 'excellent', 'excellent'])).toBe('excellent');
    expect(smoothFeedback(['poor', 'poor', 'poor'])).toBe('poor');
  });

  test('two excellents outweigh one poor, and vice versa', () => {
    expect(smoothFeedback(['excellent', 'excellent', 'poor'])).toBe('excellent');
    expect(smoothFeedback(['poor', 'poor', 'excellent'])).toBe('poor');
  });

  test('fewer than the full window renormalizes weights rather than diluting toward average', () => {
    // Newest-first, only 2 ratings: weighted score = (0.5*1 + 0.3*(-1)) /
    // (0.5 + 0.3) = 0.25, inside the +-1/3 'average' band — distinct from
    // what a 3-slot dilution (treating the missing 3rd as 'average') would
    // give (0.2), which is also 'average' here, but the renormalized score
    // is what a longer streak of just these two ratings should converge to.
    expect(smoothFeedback(['excellent', 'poor'])).toBe('average');
  });

  test('only the most recent entries within the window are considered', () => {
    // A 4th (oldest) entry beyond the 3-session window must not affect the
    // result — three 'excellent's dominate regardless of what's further back.
    expect(smoothFeedback(['excellent', 'excellent', 'excellent', 'poor'])).toBe('excellent');
  });
});

// ---------- Recency / temperature tuning ----------
//
// ALGORITHM.md flags RECENCY_PENALTY / temperature as "just a dial" to
// retune if repeats feel too frequent. Rather than guessing new numbers,
// this simulates the worst case for repetition (a 3-exercise pool with a
// dominant staple, the fewest alternatives an in-app group ever has) across
// many seeded timelines and asserts the two properties the design doc cares
// about: progressive overload (the staple should dominate) and real variety
// (it should not be a guaranteed repeat next time, and should recover after
// a break). Measured with the current defaults (RECENCY_PENALTY =
// [1.5, 0.8, 0.35], temperature = 0.2): staple picked in session 1 ~87% of
// the time, immediate repeat rate ~16%, staple back by session 3 ~85% of the
// time — comfortably inside the bounds below, so no constant change was
// needed. If this test ever fails after touching those constants, it means
// the new values pushed the algorithm to either "always the same exercise"
// or "no progressive overload," not that the bounds themselves are wrong.
describe('recency/temperature tuning', () => {
  function threeExercisePool(): Exercise[] {
    return [
      makeExercise({ id: 'staple', priority: 3, mechanic: 'compound', pattern: 'horizontal_press', region: 'chest_mid' }),
      makeExercise({ id: 'secondary', priority: 2, mechanic: 'compound', pattern: 'incline_press', region: 'chest_upper' }),
      makeExercise({ id: 'optional', priority: 1, mechanic: 'isolation', pattern: 'chest_fly', region: 'chest_mid' }),
    ];
  }

  test('dominant staple: frequent but not deterministic, and recovers after a break', () => {
    const N = 2000;
    let stapleFirst = 0;
    let followUps = 0;
    let immediateRepeats = 0;
    let stapleSession3 = 0;

    for (let i = 0; i < N; i++) {
      const rng = mulberry32(i + 1);
      const ctx = makeContext();
      const pool = threeExercisePool();

      const [s1] = pickForGroup(pool, ctx, 1, { rng });
      if (s1.id === 'staple') stapleFirst++;

      ctx.history = [{ date: 0, exerciseIds: [s1.id] }];
      const [s2] = pickForGroup(pool, ctx, 1, { rng });
      if (s1.id === 'staple') {
        followUps++;
        if (s2.id === 'staple') immediateRepeats++;
      }

      ctx.history = [
        { date: 0, exerciseIds: [s2.id] },
        { date: 0, exerciseIds: [s1.id] },
      ];
      const [s3] = pickForGroup(pool, ctx, 1, { rng });
      if (s3.id === 'staple') stapleSession3++;
    }

    const stapleFirstRate = stapleFirst / N;
    const immediateRepeatRate = immediateRepeats / followUps;
    const stapleSession3Rate = stapleSession3 / N;

    // Progressive overload: the staple should clearly dominate cold-start picks.
    expect(stapleFirstRate).toBeGreaterThan(0.55);
    // ...but never so hard it becomes a guaranteed pick (that would defeat
    // the point of softmax sampling).
    expect(stapleFirstRate).toBeLessThan(0.98);
    // Recency penalty must have a real, measurable effect on an immediate repeat...
    expect(immediateRepeatRate).toBeGreaterThan(0.03);
    expect(immediateRepeatRate).toBeLessThan(0.35);
    // ...but the penalty decays: by 2 sessions later the staple should be
    // back in favor, close to its unconditional rate.
    expect(stapleSession3Rate).toBeGreaterThan(0.5);
  });
});

describe('finalizeSessionComposition', () => {
  const ctx = makeContext();

  test('swaps in staples until the session hits TARGET_STAPLE_COUNT, from groups that have one', () => {
    const chestNonStaple = makeExercise({ id: 'chest-iso', priority: 2, mechanic: 'isolation' });
    const chestStaple = makeExercise({ id: 'chest-staple', priority: 3, mechanic: 'compound' });
    const shouldersNonStaple = makeExercise({ id: 'shoulders-iso', priority: 2, primaryMuscles: ['shoulders'] });
    const shouldersStaple = makeExercise({ id: 'shoulders-staple', priority: 3, primaryMuscles: ['shoulders'] });
    const tricepsOnly = makeExercise({ id: 'triceps-only', priority: 2, primaryMuscles: ['triceps'] });

    const groups: GroupSelection[] = [
      { groupName: 'chest', picked: [chestNonStaple], candidates: [chestNonStaple, chestStaple] },
      { groupName: 'shoulders', picked: [shouldersNonStaple], candidates: [shouldersNonStaple, shouldersStaple] },
      { groupName: 'triceps', picked: [tricepsOnly], candidates: [tricepsOnly] }, // no staple candidate at all
    ];

    const result = finalizeSessionComposition(groups, ctx);
    const staples = result.filter((e) => e.priority === 3);
    expect(staples).toHaveLength(TARGET_STAPLE_COUNT);
    expect(staples.map((e) => e.id).sort()).toEqual(['chest-staple', 'shoulders-staple']);
    // The group with no staple candidate keeps its original pick untouched.
    expect(result.some((e) => e.id === 'triceps-only')).toBe(true);
  });

  test('demotes excess staples back down to TARGET_STAPLE_COUNT', () => {
    const chestStaple = makeExercise({ id: 'chest-staple', priority: 3 });
    const chestIso = makeExercise({ id: 'chest-iso', priority: 2 });
    const shouldersStaple = makeExercise({ id: 'shoulders-staple', priority: 3, primaryMuscles: ['shoulders'] });
    const shouldersIso = makeExercise({ id: 'shoulders-iso', priority: 2, primaryMuscles: ['shoulders'] });
    const tricepsStaple = makeExercise({ id: 'triceps-staple', priority: 3, primaryMuscles: ['triceps'] });
    const tricepsIso = makeExercise({ id: 'triceps-iso', priority: 2, primaryMuscles: ['triceps'] });

    const groups: GroupSelection[] = [
      { groupName: 'chest', picked: [chestStaple], candidates: [chestStaple, chestIso] },
      { groupName: 'shoulders', picked: [shouldersStaple], candidates: [shouldersStaple, shouldersIso] },
      { groupName: 'triceps', picked: [tricepsStaple], candidates: [tricepsStaple, tricepsIso] },
    ];

    const result = finalizeSessionComposition(groups, ctx);
    expect(result.filter((e) => e.priority === 3)).toHaveLength(TARGET_STAPLE_COUNT);
  });

  // Regression for ALGORITHM.md §6 item 16: the excess-staple swap used to
  // pick the single highest-scoring non-staple candidate via `.sort()[0]`,
  // a strict greedy pick — real biceps data has ~15 isolation candidates
  // tied at the same score plus one compound outlier a hair above them, and
  // that determinism collapsed the swap-in outcome to essentially one or
  // two exercises regardless of pool size. Mirrors that shape: one outlier
  // slightly ahead, several tied behind it.
  test('excess-staple replacement is a softmax draw, not always the single best-scoring candidate', () => {
    const chestStaple = makeExercise({ id: 'chest-staple', priority: 3 });
    const outlier = makeExercise({ id: 'chest-outlier', priority: 2, mechanic: 'compound' }); // scores a bit higher
    const tied = Array.from({ length: 6 }, (_, i) => makeExercise({ id: `chest-tied-${i}`, priority: 2, mechanic: 'isolation' }));
    const shouldersStaple = makeExercise({ id: 'shoulders-staple', priority: 3, primaryMuscles: ['shoulders'] });
    const tricepsStaple = makeExercise({ id: 'triceps-staple', priority: 3, primaryMuscles: ['triceps'] });
    const tricepsIso = makeExercise({ id: 'triceps-iso', priority: 2, primaryMuscles: ['triceps'] });

    const groups: GroupSelection[] = [
      { groupName: 'chest', picked: [chestStaple], candidates: [chestStaple, outlier, ...tied] },
      { groupName: 'shoulders', picked: [shouldersStaple], candidates: [shouldersStaple] },
      { groupName: 'triceps', picked: [tricepsStaple], candidates: [tricepsStaple, tricepsIso] },
    ];

    const outcomes = new Set<string>();
    for (let seed = 0; seed < 200; seed++) {
      const rng = mulberry32(seed);
      const result = finalizeSessionComposition(groups, ctx, { rng });
      const chestPick = result.find((e) => e.id.startsWith('chest-'))!;
      outcomes.add(chestPick.id);
    }

    // Not deterministic: more than just the single top-scoring outlier shows up.
    expect(outcomes.size).toBeGreaterThan(1);
    // But not pure noise either: the higher-scoring outlier should still be
    // reachable, i.e. genuinely still in the running (softmax, not uniform).
    expect(outcomes.has('chest-outlier')).toBe(true);
  });

  test('leaves the count as-is when it already matches (no unnecessary swaps)', () => {
    const chestStaple = makeExercise({ id: 'chest-staple', priority: 3 });
    const shouldersStaple = makeExercise({ id: 'shoulders-staple', priority: 3, primaryMuscles: ['shoulders'] });
    const tricepsIso = makeExercise({ id: 'triceps-iso', priority: 2, primaryMuscles: ['triceps'] });

    const groups: GroupSelection[] = [
      { groupName: 'chest', picked: [chestStaple], candidates: [chestStaple] },
      { groupName: 'shoulders', picked: [shouldersStaple], candidates: [shouldersStaple] },
      { groupName: 'triceps', picked: [tricepsIso], candidates: [tricepsIso] },
    ];

    const result = finalizeSessionComposition(groups, ctx);
    expect(result.map((e) => e.id).sort()).toEqual(['chest-staple', 'shoulders-staple', 'triceps-iso']);
  });

  test('orders staples first, non-staples second', () => {
    const chestIso = makeExercise({ id: 'chest-iso', priority: 2 });
    const chestStaple = makeExercise({ id: 'chest-staple', priority: 3 });
    const shouldersStaple = makeExercise({ id: 'shoulders-staple', priority: 3, primaryMuscles: ['shoulders'] });

    const groups: GroupSelection[] = [
      { groupName: 'chest', picked: [chestIso, chestStaple], candidates: [chestIso, chestStaple] },
      { groupName: 'shoulders', picked: [shouldersStaple], candidates: [shouldersStaple] },
    ];

    const result = finalizeSessionComposition(groups, ctx);
    expect(result.map((e) => e.id)).toEqual(['chest-staple', 'shoulders-staple', 'chest-iso']);
  });

  test('abs (ALWAYS_LAST_MUSCLE_GROUPS) always sorts last, even when it is a staple', () => {
    expect(ALWAYS_LAST_MUSCLE_GROUPS.has('abdominals')).toBe(true);

    const chestIso = makeExercise({ id: 'chest-iso', priority: 2 });
    const chestStaple = makeExercise({ id: 'chest-staple', priority: 3 });
    const abStaple = makeExercise({ id: 'ab-staple', priority: 3, primaryMuscles: ['abdominals'] });

    const groups: GroupSelection[] = [
      { groupName: 'chest', picked: [chestIso, chestStaple], candidates: [chestIso, chestStaple] },
      { groupName: 'abdominals', picked: [abStaple], candidates: [abStaple] },
    ];

    const result = finalizeSessionComposition(groups, ctx);
    // ab-staple is a staple but must still land last, "always last" beating "staples first".
    expect(result[result.length - 1].id).toBe('ab-staple');
    expect(result.map((e) => e.id)).toEqual(['chest-staple', 'chest-iso', 'ab-staple']);
  });

  test('never swaps a staple in from a different muscle group', () => {
    const legsIso = makeExercise({ id: 'legs-iso', priority: 2, primaryMuscles: ['quadriceps'] });
    const chestStaple = makeExercise({ id: 'chest-staple', priority: 3 });

    // Only the chest group has a staple candidate; legs' own pool has none.
    const groups: GroupSelection[] = [
      { groupName: 'legs', picked: [legsIso], candidates: [legsIso] },
      { groupName: 'chest', picked: [], candidates: [chestStaple] },
    ];

    const result = finalizeSessionComposition(groups, ctx);
    // Can't reach TARGET_STAPLE_COUNT without crossing groups — degrades
    // gracefully (0 staples) rather than borrowing chest's staple for legs.
    expect(result.filter((e) => e.priority === 3)).toHaveLength(0);
    expect(result.map((e) => e.id)).toEqual(['legs-iso']);
  });
});

describe('finalizeFullBodyComposition', () => {
  const slot = (groupName: string, exercise: Exercise): GroupSelection => ({
    groupName,
    picked: [exercise],
    candidates: [exercise],
  });

  test('keeps slot order instead of sorting staples first', () => {
    // The rotation path deliberately hoists staples; for a full-body session
    // slot order *is* the plan (heaviest compounds first), so a staple curl
    // must not jump ahead of a non-staple squat.
    const squat = makeExercise({ id: 'squat', priority: 1, mechanic: 'compound', primaryMuscles: ['quadriceps'] });
    const curl = makeExercise({ id: 'curl', priority: 3, mechanic: 'isolation', primaryMuscles: ['biceps'] });

    const result = finalizeFullBodyComposition([slot('quadriceps', squat), slot('biceps', curl)]);
    expect(result.map((e) => e.id)).toEqual(['squat', 'curl']);
  });

  test('never drops staples to hit the staple quota', () => {
    // enforceStapleCount would cut a six-compound session down to
    // TARGET_STAPLE_COUNT staples — exactly the big basics this plan is for.
    const staples = ['squat', 'bench', 'row', 'press', 'pull', 'hinge'].map((id, i) =>
      slot(`group-${i}`, makeExercise({ id, priority: 3, mechanic: 'compound', primaryMuscles: [`group-${i}`] })),
    );

    const result = finalizeFullBodyComposition(staples);
    expect(result).toHaveLength(6);
    expect(result.filter((e) => e.priority === 3)).toHaveLength(6);
  });

  test('still forces abs to the end of the session', () => {
    const abs = makeExercise({ id: 'crunch', priority: 3, mechanic: 'isolation', primaryMuscles: ['abdominals'] });
    const squat = makeExercise({ id: 'squat', priority: 1, mechanic: 'compound', primaryMuscles: ['quadriceps'] });
    const curl = makeExercise({ id: 'curl', priority: 1, mechanic: 'isolation', primaryMuscles: ['biceps'] });

    // Abs sits in the middle of the input (its slot order), and comes out last.
    const result = finalizeFullBodyComposition([slot('quadriceps', squat), slot('abdominals', abs), slot('biceps', curl)]);
    expect(result.map((e) => e.id)).toEqual(['squat', 'curl', 'crunch']);
  });

  test('returns an empty session for no slots', () => {
    expect(finalizeFullBodyComposition([])).toEqual([]);
  });

  test('budgets more exercises than a rotation session', () => {
    expect(FULL_BODY_SESSION_EXERCISES).toBeGreaterThan(MAX_SESSION_EXERCISES);
  });
});
