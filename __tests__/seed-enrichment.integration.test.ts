// Integration check: runs the same reconstruction + enrichment pipeline as
// src/db/seed.ts against the real generated free-exercise-db dataset (873
// exercises), not synthetic fixtures. Catches regressions that only show up
// against real data — e.g. a primaryMuscles reconstruction bug that unit
// tests with hand-built exercises wouldn't surface. Expected numbers are
// from ALGORITHM.md §2a/§3 (measured against the same dataset).

import { exerciseMusclesSeed, exercisesSeed, muscleGroupsSeed } from '../src/db/seed/data.generated';
import {
  assertEnrichment,
  classifyPriority,
  enrichAll,
  poolExercises,
  shouldRemoveFromDatabase,
  STAPLES,
  type RawExercise,
} from '../src/db/seed/enrichment';

function buildRawExercises(): RawExercise[] {
  const muscleNameById = new Map(muscleGroupsSeed.map((m) => [m.id, m.name]));
  const primaryMuscles = new Map<string, string[]>();
  for (const link of exerciseMusclesSeed) {
    if (link.role !== 'primary') continue;
    const name = muscleNameById.get(link.muscleGroupId);
    if (!name) continue;
    const list = primaryMuscles.get(link.exerciseId) ?? [];
    list.push(name);
    primaryMuscles.set(link.exerciseId, list);
  }

  return exercisesSeed.map((e) => ({
    id: e.id!,
    name: e.name!,
    force: e.force as RawExercise['force'],
    level: e.level as RawExercise['level'],
    mechanic: e.mechanic as RawExercise['mechanic'],
    equipment: e.equipment ?? null,
    category: e.category!,
    primaryMuscles: primaryMuscles.get(e.id!) ?? [],
    secondaryMuscles: [],
  }));
}

describe('seed enrichment pipeline vs the real free-exercise-db dataset', () => {
  const raw = buildRawExercises();

  test('reconstructs primaryMuscles for every exercise (no silent join gaps)', () => {
    expect(raw.every((e) => e.primaryMuscles.length > 0)).toBe(true);
  });

  test('enrichAll + assertEnrichment runs clean on the full dataset', () => {
    expect(() => assertEnrichment(enrichAll(raw))).not.toThrow();
  });

  test('pool size and exclusion breakdown match ALGORITHM.md §2a', () => {
    const enriched = enrichAll(raw);
    const pool = poolExercises(enriched);
    expect(raw.length).toBe(873);
    expect(pool.length).toBe(343);

    const byReason: Record<string, number> = {};
    for (const e of enriched) {
      if (e.excludeReason) byReason[e.excludeReason] = (byReason[e.excludeReason] ?? 0) + 1;
    }
    // manual_review: the 2026-07-26 full human review pass (see
    // manualReview.generated.ts) excluded 197 pool exercises, minus
    // Barbell_Hip_Thrust and Barbell_Glute_Bridge re-included 2026-08-25
    // (ALGORITHM.md §6 item 14) = 195.
    expect(byReason).toEqual({
      category: 254,
      technical_lift: 67,
      odd_object: 11,
      partner_required: 3,
      manual_review: 195,
    });
  });

  // The 2026-07-26 manual review pass (manualReview.generated.ts) graded
  // most staples down to priority 1/2, but classifyExercise() special-cases
  // STAPLES to always win priority 3 regardless — so the full pipeline
  // still resolves every staple to 3, even though classifyPriority alone
  // (the pure algorithmic rule) would agree for a different, more basic
  // reason: STAPLES.has(id) is its own first check too.
  test('all 45 curated staples resolve to priority 3, through both the pure rule and the full pipeline', () => {
    const rawById = new Map(raw.map((e) => [e.id, e]));
    const enrichedById = new Map(enrichAll(raw).map((e) => [e.id, e]));
    for (const id of STAPLES) {
      const e = rawById.get(id);
      expect(e).toBeDefined();
      expect(classifyPriority(e!)).toBe(3);
      expect(enrichedById.get(id)?.priority).toBe(3);
    }
    expect(STAPLES.size).toBe(45);
  });

  test('pattern coverage matches ALGORITHM.md §3 (only exotic oddballs untagged)', () => {
    const pool = poolExercises(enrichAll(raw));
    const PATTERNED_MUSCLES = new Set([
      'chest', 'lats', 'middle back', 'lower back', 'shoulders', 'traps',
      'quadriceps', 'hamstrings', 'glutes', 'biceps', 'triceps', 'calves',
    ]);
    const untagged = pool.filter(
      (e) => e.pattern === null && e.priority >= 2 && e.primaryMuscles.some((m) => PATTERNED_MUSCLES.has(m)),
    );
    // ALGORITHM.md quotes "~14 exotic movements"; assertEnrichment's own CI
    // gate treats >20 as a regression signal, so match that threshold here.
    expect(untagged.length).toBeLessThanOrEqual(20);
  });

  test('database-removal scope matches ALGORITHM.md §6 item 1 (123/873: strongman + olympic weightlifting categories + all technical_lift)', () => {
    const enriched = enrichAll(raw);
    const removed = enriched.filter(shouldRemoveFromDatabase);
    expect(removed.length).toBe(123);
    // Spot-check one exercise from each of the three removed buckets.
    const removedIds = new Set(removed.map((e) => e.id));
    expect(removedIds.has('Farmers_Walk')).toBe(true); // strongman category
    expect(removedIds.has('Snatch')).toBe(true); // olympic weightlifting category
    expect(removedIds.has('Deadlift_with_Bands')).toBe(true); // technical_lift
    // Other excluded-but-kept categories must survive.
    expect(removedIds.has('90_90_Hamstring')).toBe(false); // stretching
  });
});
