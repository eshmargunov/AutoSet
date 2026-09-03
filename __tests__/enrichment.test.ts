// Unit tests for src/db/seed/enrichment.ts.

import {
  assertEnrichment,
  classifyExclusion,
  classifyExercise,
  classifyPriority,
  enrichAll,
  poolExercises,
  shouldRemoveFromDatabase,
  STAPLES,
  type RawExercise,
} from '../src/db/seed/enrichment';
import { MANUAL_EXCLUDED, MANUAL_PRIORITY } from '../src/db/seed/manualReview.generated';

function makeRaw(o: Partial<RawExercise> & { id: string; name: string }): RawExercise {
  return {
    id: o.id,
    name: o.name,
    force: o.force ?? null,
    level: o.level ?? 'beginner',
    mechanic: o.mechanic ?? null,
    equipment: o.equipment ?? 'barbell',
    primaryMuscles: o.primaryMuscles ?? ['chest'],
    secondaryMuscles: o.secondaryMuscles ?? [],
    category: o.category ?? 'strength',
  };
}

describe('classifyExercise — pattern', () => {
  // Regression test for the substring-collision bug documented in
  // ALGORITHM.md §2b: a bare `.includes('chin')` matched inside "machine",
  // mislabeling every Machine/Smith Machine press as vertical_pull.
  test('does not mistake "machine" for "chin" (word-boundary matcher)', () => {
    const e = makeRaw({
      id: 'Smith_Machine_Close-Grip_Bench_Press',
      name: 'Smith Machine Close-Grip Bench Press',
      primaryMuscles: ['chest'],
    });
    expect(classifyExercise(e).pattern).toBe('close_grip_press');
  });

  test('a plain machine bench press is a horizontal_press, not a vertical_pull', () => {
    const e = makeRaw({ id: 'Smith_Machine_Bench_Press', name: 'Smith Machine Bench Press' });
    expect(classifyExercise(e).pattern).toBe('horizontal_press');
  });

  test('a real chin-up is a vertical_pull', () => {
    const e = makeRaw({ id: 'Chin-Up', name: 'Chin-Up', primaryMuscles: ['lats'] });
    expect(classifyExercise(e).pattern).toBe('vertical_pull');
  });

  test('romanian deadlift is a hip_hinge, not a generic deadlift squat pattern', () => {
    const e = makeRaw({ id: 'Romanian_Deadlift', name: 'Romanian Deadlift', primaryMuscles: ['hamstrings'] });
    expect(classifyExercise(e).pattern).toBe('hip_hinge');
  });
});

describe('classifyExercise — region', () => {
  test('incline bench press is chest_upper', () => {
    const e = makeRaw({ id: 'Incline_Bench_Press', name: 'Incline Barbell Bench Press', primaryMuscles: ['chest'] });
    expect(classifyExercise(e).region).toBe('chest_upper');
  });

  test('flat bench press is chest_mid, not miscategorized by "flat" containing "lat"', () => {
    const e = makeRaw({ id: 'Flat_Bench_Press', name: 'Flat Barbell Bench Press', primaryMuscles: ['chest'] });
    expect(classifyExercise(e).region).toBe('chest_mid');
  });

  test('lying leg curl is ham_curl (knee flexion), not ham_hinge', () => {
    const e = makeRaw({ id: 'Lying_Leg_Curls', name: 'Lying Leg Curls', primaryMuscles: ['hamstrings'] });
    expect(classifyExercise(e).region).toBe('ham_curl');
  });
});

describe('classifyExercise — priority', () => {
  // Tests classifyPriority directly (not classifyExercise): every current
  // STAPLES id has a manual review override (see below), so classifyExercise
  // would no longer observe the algorithmic STAPLES rule on any real id.
  test('curated staples always get priority 3', () => {
    const id = [...STAPLES][0];
    const e = makeRaw({ id, name: id.replace(/_/g, ' ') });
    expect(classifyPriority(e)).toBe(3);
  });

  test('expert-level exercises are pushed down to priority 1 even off-staple', () => {
    const e = makeRaw({ id: 'Some_Expert_Lift', name: 'Some Expert Lift', level: 'expert' });
    expect(classifyExercise(e).priority).toBe(1);
  });

  test('olympic weightlifting / strongman categories are priority 1', () => {
    const olympic = makeRaw({ id: 'Snatch_Test', name: 'Snatch Test', category: 'olympic weightlifting' });
    const strongman = makeRaw({ id: 'Yoke_Walk_Test', name: 'Yoke Walk Test', category: 'strongman' });
    expect(classifyExercise(olympic).priority).toBe(1);
    expect(classifyExercise(strongman).priority).toBe(1);
  });

  test('standard well-equipped strength work defaults to priority 2', () => {
    const e = makeRaw({ id: 'Cable_Test_Row', name: 'Cable Test Row', equipment: 'cable', category: 'strength' });
    expect(classifyExercise(e).priority).toBe(2);
  });
});

describe('classifyExclusion', () => {
  test('excludes non-strength categories', () => {
    const e = makeRaw({ id: 'Some_Stretch', name: 'Some Stretch', category: 'stretching' });
    expect(classifyExclusion(e)).toBe('category');
  });

  test('excludes technical lifts by name even when tagged strength', () => {
    const e = makeRaw({ id: 'Dumbbell_Clean', name: 'Dumbbell Clean', category: 'strength' });
    expect(classifyExclusion(e)).toBe('technical_lift');
  });

  test('excludes odd-object / outdoor implements', () => {
    const e = makeRaw({ id: 'Farmer_Walk', name: "Farmer's Walk", category: 'strength' });
    expect(classifyExclusion(e)).toBe('odd_object');
  });

  test('excludes partner-required movements', () => {
    const e = makeRaw({ id: 'Prone_Manual_Hamstring', name: 'Prone Manual Hamstring', category: 'strength' });
    expect(classifyExclusion(e)).toBe('partner_required');
  });

  test('keeps optional-spotter lifts like the bench press', () => {
    const e = makeRaw({ id: 'Barbell_Bench_Press_-_Medium_Grip', name: 'Barbell Bench Press - Medium Grip' });
    expect(classifyExclusion(e)).toBeNull();
  });
});

describe('classifyExercise — manual review overrides (2026-07-26 pass)', () => {
  test('a manually-excluded id is kept in the DB but pulled from the pool', () => {
    const [id] = [...MANUAL_EXCLUDED];
    const e = makeRaw({ id, name: id.replace(/_/g, ' ') });
    const result = classifyExercise(e);
    expect(result.excludeFromPool).toBe(true);
    expect(result.excludeReason).toBe('manual_review');
  });

  test('STAPLES always wins priority 3, even over a manual priority override', () => {
    const staple = [...STAPLES].find((id) => MANUAL_PRIORITY.has(id));
    expect(staple).toBeDefined();
    const e = makeRaw({ id: staple!, name: staple!.replace(/_/g, ' ') });
    expect(classifyExercise(e).priority).toBe(3);
  });

  // Regression guard, not just a unit test: a staple excluded from the pool
  // defeats the point of TARGET_STAPLE_COUNT's staple-quota pass
  // (scoring.ts's finalizeSessionComposition) for whichever muscle group it
  // was the only strong compound option for — this is exactly what
  // happened to Barbell_Hip_Thrust (excluded 2026-07-26, re-included
  // 2026-08-25 once it surfaced as the reason the glutes pool had only one
  // real compound candidate, ALGORITHM.md §6 item 13/14). If this ever
  // fails again, `classifyExercise` itself still keeps priority and pool
  // membership independent (priority is computed once, before the
  // MANUAL_EXCLUDED branch) — but the DB-real-data question this test
  // guards is "should any staple be excluded at all", not "does the code
  // handle it correctly if one is".
  test('no staple exercise is excluded from the pool', () => {
    const excludedStaples = [...STAPLES].filter((id) => MANUAL_EXCLUDED.has(id));
    expect(excludedStaples).toEqual([]);
  });

  test('an id absent from both manual maps falls through to the algorithmic rules', () => {
    const e = makeRaw({ id: 'Not_A_Reviewed_Id', name: 'Not A Reviewed Id', equipment: 'cable' });
    expect(MANUAL_EXCLUDED.has(e.id)).toBe(false);
    expect(MANUAL_PRIORITY.has(e.id)).toBe(false);
    expect(classifyExercise(e).priority).toBe(classifyPriority(e));
  });
});

describe('shouldRemoveFromDatabase', () => {
  test('removes strongman-category exercises', () => {
    expect(shouldRemoveFromDatabase({ category: 'strongman', excludeReason: 'category' })).toBe(true);
  });

  test('removes olympic-weightlifting-category exercises', () => {
    expect(shouldRemoveFromDatabase({ category: 'olympic weightlifting', excludeReason: 'category' })).toBe(true);
  });

  test('removes anything tagged technical_lift', () => {
    expect(shouldRemoveFromDatabase({ category: 'strength', excludeReason: 'technical_lift' })).toBe(true);
  });

  test('keeps other excluded categories (stretching/cardio/plyometrics stay browsable)', () => {
    expect(shouldRemoveFromDatabase({ category: 'stretching', excludeReason: 'category' })).toBe(false);
    expect(shouldRemoveFromDatabase({ category: 'cardio', excludeReason: 'category' })).toBe(false);
    expect(shouldRemoveFromDatabase({ category: 'plyometrics', excludeReason: 'category' })).toBe(false);
  });

  test('keeps odd_object / partner_required exclusions in the database', () => {
    expect(shouldRemoveFromDatabase({ category: 'strength', excludeReason: 'odd_object' })).toBe(false);
    expect(shouldRemoveFromDatabase({ category: 'strength', excludeReason: 'partner_required' })).toBe(false);
  });

  test('keeps non-excluded exercises', () => {
    expect(shouldRemoveFromDatabase({ category: 'strength', excludeReason: null })).toBe(false);
  });
});

describe('enrichAll / assertEnrichment / poolExercises', () => {
  const raw: RawExercise[] = [
    makeRaw({ id: 'Barbell_Bench_Press_-_Medium_Grip', name: 'Barbell Bench Press - Medium Grip' }),
    makeRaw({ id: 'Dumbbell_Clean', name: 'Dumbbell Clean' }),
    makeRaw({ id: 'Some_Stretch', name: 'Some Stretch', category: 'stretching' }),
  ];

  test('enrichAll + assertEnrichment does not throw on well-formed data', () => {
    expect(() => assertEnrichment(enrichAll(raw))).not.toThrow();
  });

  test('assertEnrichment throws on an out-of-taxonomy region/pattern', () => {
    const bad = enrichAll(raw);
    // @ts-expect-error deliberately corrupting a value to test the CI gate
    bad[0].region = 'not_a_real_region';
    expect(() => assertEnrichment(bad)).toThrow(/Unknown region/);
  });

  test('poolExercises drops everything flagged excludeFromPool', () => {
    const enriched = enrichAll(raw);
    const pool = poolExercises(enriched);
    expect(pool.some((e) => e.id === 'Dumbbell_Clean')).toBe(false); // technical_lift
    expect(pool.some((e) => e.id === 'Some_Stretch')).toBe(false); // category
    expect(pool.some((e) => e.id === 'Barbell_Bench_Press_-_Medium_Grip')).toBe(true);
  });
});
