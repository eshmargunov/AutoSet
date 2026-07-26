// src/db/seed/enrichment.ts
//
// Enrichment layer for free-exercise-db (~873 exercises, public domain).
// free-exercise-db ships: name, force, level, mechanic, equipment,
// primaryMuscles, secondaryMuscles, category, instructions, images, id.
// It does NOT ship priority / region / pattern — the fields our scoring
// (scoreExercise) and MMR (similarity) rely on. This module derives them
// deterministically at seed time so the join never silently drops rows.
//
// Strategy (curate what matters, auto-tag the long tail):
//   1. STAPLES  — hand-picked ids forced to priority 3 (the "internet best
//      practice" movements every general gym-goer should rotate through).
//   2. classify — keyword + field rules assign region/pattern/priority to
//      ALL exercises. Validated against the full 873-row dataset:
//      region coverage 100%, all 44 staples resolve to real ids, only ~14
//      exotic movements (landmine jammers, Car Drivers…) end up pattern:null
//      and fall back to force+muscle overlap in similarity().
//
// NOTE: free-exercise-db `level` is 'beginner' | 'intermediate' | 'expert'
// (NOT 'advanced'). Align the Level type in scoring.ts accordingly.

// ---------- Raw shape from free-exercise-db ----------

import { PATTERNS, REGIONS, type Pattern, type Priority, type Region } from '../../features/workout/taxonomy';
import { MANUAL_EXCLUDED, MANUAL_PRIORITY } from './manualReview.generated';

export interface RawExercise {
  id: string;
  name: string;
  force: 'push' | 'pull' | 'static' | null;
  level: 'beginner' | 'intermediate' | 'expert';
  mechanic: 'compound' | 'isolation' | null;
  equipment: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  category: string;
}

// Region/Pattern/Priority live in features/workout/taxonomy.ts — the single
// source of truth shared with scoring.ts (see ALGORITHM.md's "Open coupling
// note").

export type ExcludeReason = 'category' | 'technical_lift' | 'odd_object' | 'partner_required' | 'manual_review';

export interface Enrichment {
  priority: Priority;
  region: Region | null;
  pattern: Pattern | null;
  // Kept in the DB (detail pages / search still work) but removed from the
  // automatic-selection pool. See classifyExclusion + poolExercises.
  excludeFromPool: boolean;
  excludeReason: ExcludeReason | null;
}

// ---------- Curated staples (priority 3) ----------
// Keyed on real free-exercise-db ids. Rear-delt work is deliberately included
// (chronically under-trained). Verified: all 44 ids exist in the dataset.

// Human review (ALGORITHM.md §6 item 1) flagged Barbell_Glute_Bridge and
// Front_Barbell_Squat as redundant with an existing staple in the same slot
// (Barbell_Hip_Thrust covers the same hip-hinge-adjacent glute pattern with
// more range of motion; Barbell_Squat/Barbell_Full_Squat already cover back
// squat) — both removed rather than kept as a third/second near-duplicate.
// Hyperextensions_Back_Extensions added under back (lower-back/posterior
// chain accessory) per the same review. Hanging_Leg_Raise added under abs
// once abs joined the Push rotation slot (rotation.ts) — the reviewers'
// other ab-staple suggestions (Hanging_Pike, Knee_Hip_Raise_On_Parallel_Bars)
// were left out as near-duplicates of this one, same reasoning as the
// glute-bridge/front-squat removals above.
export const STAPLES: ReadonlySet<string> = new Set([
  // chest
  'Barbell_Bench_Press_-_Medium_Grip', 'Dumbbell_Bench_Press', 'Incline_Dumbbell_Press',
  'Barbell_Incline_Bench_Press_-_Medium_Grip', 'Pushups', 'Dips_-_Chest_Version',
  // abs
  'Hanging_Leg_Raise',
  // back
  'Barbell_Deadlift', 'Bent_Over_Barbell_Row', 'Bent_Over_Two-Dumbbell_Row', 'Pullups',
  'Chin-Up', 'Wide-Grip_Lat_Pulldown', 'Seated_Cable_Rows', 'One-Arm_Dumbbell_Row',
  'Hyperextensions_Back_Extensions',
  // shoulders
  'Seated_Barbell_Military_Press', 'Standing_Military_Press', 'Seated_Dumbbell_Press',
  'Dumbbell_Shoulder_Press', 'Side_Lateral_Raise', 'Face_Pull', 'Reverse_Flyes',
  // quads
  'Barbell_Squat', 'Barbell_Full_Squat', 'Leg_Press',
  'Dumbbell_Lunges', 'Leg_Extensions',
  // hamstrings
  'Romanian_Deadlift', 'Stiff-Legged_Barbell_Deadlift', 'Lying_Leg_Curls', 'Seated_Leg_Curl',
  // glutes
  'Barbell_Hip_Thrust',
  // biceps
  'Barbell_Curl', 'Dumbbell_Bicep_Curl', 'Hammer_Curls', 'EZ-Bar_Curl',
  // triceps
  'Close-Grip_Barbell_Bench_Press', 'Triceps_Pushdown', 'Dips_-_Triceps_Version',
  'Lying_Triceps_Press', 'Cable_Rope_Overhead_Triceps_Extension', 'Seated_Triceps_Press',
  // calves
  'Standing_Calf_Raises', 'Seated_Calf_Raise',
]);

// ---------- Pattern classification ----------
// Ordered rules, first match wins. Order matters: more specific (hinge, calf,
// incline) must precede generic ('squat', 'curl', 'extension', 'bench press').

const PATTERN_RULES: readonly [readonly string[], Pattern][] = [
  [['romanian', 'stiff-leg', 'stiff leg', 'good morning', 'rack pull', 'deficit deadlift', 'snatch pull'], 'hip_hinge'],
  [['deadlift'], 'hip_hinge'],
  [['hip thrust', 'glute bridge', 'hip bridge', 'hip lift', 'hip extension', 'pull through', 'pull-through'], 'hip_thrust'],
  [['kickback'], 'glute_kickback'],
  [['leg curl', 'ham raise', 'hamstring', 'leg-curl'], 'knee_flexion'],
  [['leg extension'], 'knee_extension'],
  [['leg press'], 'leg_press'],
  [['lunge', 'split squat', 'step up', 'step-up', 'step ups'], 'lunge'],
  [['squat'], 'squat'],
  [['calf raise', 'calf press', 'calf'], 'calf_raise'],
  [['incline'], 'incline_press'],
  [['decline'], 'decline_press'],
  [['fly', 'flye', 'crossover', 'cross over', 'iron cross', 'pec deck', 'butterfly'], 'chest_fly'],
  [['pullover'], 'straight_arm'],
  [['overhead', 'military', 'shoulder press', 'arnold', 'push press', 'handstand'], 'overhead_press'],
  [['lateral raise', 'side lateral', 'side later', 'deltoid raise', 'scaption'], 'lateral_raise'],
  [['front raise', 'front dumbbell', 'front cable', 'front plate', 'front two', 'front incline', 'front barbell raise'], 'front_raise'],
  [['rear delt', 'rear lateral', 'reverse fly', 'reverse flye', 'face pull', 'rear-delt', 'pull apart'], 'rear_delt'],
  [['rotation', 'rotator'], 'rear_delt'],
  [['upright row'], 'upright_row'],
  [['shrug'], 'shrug'],
  [['pulldown', 'pull-down', 'pull down', 'pullup', 'pull-up', 'pull up', 'chin', 'muscle up'], 'vertical_pull'],
  [['row'], 'horizontal_pull'],
  [['straight-arm'], 'straight_arm'],
  [['preacher'], 'preacher_curl'],
  [['hammer curl'], 'hammer_curl'],
  [['concentration'], 'concentration_curl'],
  [['curl'], 'curl'],
  [['skullcrusher', 'skull crusher', 'lying triceps', 'lying close-grip'], 'skullcrusher'],
  [['pushdown', 'push-down', 'push down'], 'pushdown'],
  [['close-grip', 'close grip', 'jm press', 'board press', 'pin press'], 'close_grip_press'],
  [['dip'], 'dip'],
  [['extension'], 'overhead_extension'],
  [['bench press', 'pushup', 'push-up', 'push up', 'chest press', 'floor press', 'svend'], 'horizontal_press'],
];

/**
 * Match a keyword at a WORD BOUNDARY, not as a bare substring. Critical:
 * plain `"machine".includes("chin")` is true, which mislabeled every "Machine"
 * / "Smith Machine" press as a vertical pull; likewise "flat" contains "lat".
 * The leading \b blocks those while still allowing suffixes (Curls, Chins).
 */
function has(name: string, kw: string): boolean {
  const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}`).test(name);
}

function classifyPattern(e: RawExercise): Pattern | null {
  const n = e.name.toLowerCase();
  const pm = e.primaryMuscles;
  for (const [kws, pat] of PATTERN_RULES) {
    if (kws.some((k) => has(n, k))) return pat;
  }
  // Muscle-aware fallbacks for movements whose names lack an obvious keyword.
  if (pm.includes('shoulders') && has(n, 'press')) return 'overhead_press';
  if (pm.includes('triceps') && has(n, 'press')) {
    return has(n, 'seated') || has(n, 'overhead') ? 'overhead_extension' : 'close_grip_press';
  }
  if (pm.includes('hamstrings') && (has(n, 'clean') || has(n, 'swing'))) return 'hip_hinge';
  if (pm.includes('glutes') && (has(n, 'bridge') || has(n, 'lift'))) return 'hip_thrust';
  return null; // ~14 exotic movements land here by design
}

// ---------- Region classification ----------
// Depends on primary muscle + the resolved pattern.

function classifyRegion(e: RawExercise, pattern: Pattern | null): Region | null {
  const pm = e.primaryMuscles;
  const n = e.name.toLowerCase();

  if (pm.includes('chest')) {
    if (pattern === 'incline_press' || has(n, 'incline')) return 'chest_upper';
    if (pattern === 'decline_press' || has(n, 'decline')) return 'chest_lower';
    return 'chest_mid';
  }
  if (pm.some((m) => m === 'lats' || m === 'middle back' || m === 'lower back')) {
    if (pattern === 'hip_hinge') return 'posterior_chain';
    if (pattern === 'vertical_pull' || pattern === 'straight_arm') return 'back_vertical';
    if (pattern === 'horizontal_pull') return 'back_horizontal';
    if (pm.includes('lower back') || has(n, 'hyperext')) return 'back_lower';
    if (pattern === 'shrug') return 'traps';
    return 'back_horizontal';
  }
  if (pm.includes('shoulders')) {
    if (pattern === 'lateral_raise' || pattern === 'upright_row') return 'delt_side';
    if (pattern === 'front_raise' || pattern === 'overhead_press') return 'delt_front';
    if (pattern === 'rear_delt') return 'delt_rear';
    return 'delt_side';
  }
  if (pm.includes('quadriceps')) {
    if (pattern === 'knee_extension') return 'quad_isolation';
    if (pattern === 'lunge') return 'quad_unilateral';
    if (pattern === 'hip_hinge') return 'posterior_chain';
    return 'quad';
  }
  if (pm.includes('hamstrings')) return pattern === 'knee_flexion' ? 'ham_curl' : 'ham_hinge';
  if (pm.includes('glutes')) return 'glute';
  if (pm.includes('biceps')) return has(n, 'incline') ? 'bicep_stretch' : 'bicep';
  if (pm.includes('triceps')) return pattern === 'overhead_extension' ? 'tricep_longhead' : 'tricep';
  if (pm.includes('calves')) return has(n, 'seated') ? 'calf_soleus' : 'calf_gastroc';
  return null;
}

// ---------- Priority classification ----------

// 'bands' deliberately excluded: human review (ALGORITHM.md §6 item 1) found
// band-equipment exercises are overwhelmingly prehab/activation work (Monster
// Walk, Band Hip Adductions, rotator-cuff band work) rather than main-session
// material, and letting them compete at priority 2 meant they got picked for
// real workout slots — e.g. Monster Walk was selected (and flagged as unwanted)
// in 5 of 6 reviewed leg-day sessions across different user profiles.
const KEEP_EQUIPMENT = new Set([
  'barbell', 'dumbbell', 'cable', 'machine', 'body only', 'e-z curl bar', 'kettlebells',
]);
const TECHNICAL_KB = ['jerk', 'snatch', 'clean', 'turkish', 'pirate', 'seesaw', 'see-saw', 'windmill'];

export function classifyPriority(e: RawExercise): Priority {
  if (STAPLES.has(e.id)) return 3;

  const name = e.name.toLowerCase();
  const technical = has(name, 'kettlebell') && TECHNICAL_KB.some((k) => has(name, k));

  // Push niche / high-skill / non-hypertrophy categories down to optional.
  if (e.category === 'strongman' || e.category === 'olympic weightlifting') return 1;
  if (technical || e.level === 'expert') return 1;
  if (e.category !== 'strength' && e.category !== 'powerlifting') return 1; // stretching, plyo, cardio
  if (e.equipment === 'other' && has(name, 'sled')) return 1;

  // Standard, well-equipped strength work → solid accessory.
  if (e.equipment && KEEP_EQUIPMENT.has(e.equipment)) return 2;
  return 1;
}

// ---------- Pool exclusion ----------
// The auto-selection pool targets a general gym-goer training solo. We keep
// exercises in the DB but flag out anything that isn't "load it and lift it in
// a commercial gym, by yourself." Validated on the full dataset: 335/873 flagged
// (254 category, 67 technical, 11 odd-object, 3 partner) after the human-review
// pass (ALGORITHM.md §6 item 1) added accommodating-resistance variants,
// kettlebell-flow moves, and a curated niche list on top of the original rules;
// all 44 staples survive.

// Non-strength categories. Powerlifting stays; everything else goes (this alone
// removes stretching, cardio, plyometric partner-throws, strongman, olympic).
const EXCLUDE_CATEGORIES = new Set([
  'stretching', 'cardio', 'plyometrics', 'strongman', 'olympic weightlifting',
]);

// Olympic-style / high-skill lifts by NAME — catches the ~30 that are mislabeled
// 'strength' (kettlebell cleans, Dumbbell_Clean, Power_Clean, Muscle_Up, …).
// Also covers accommodating-resistance variants (chains/bands added to a main
// barbell lift) and kettlebell "flow" skill work — both confirmed by human
// review (ALGORITHM.md §6 item 1): reviewers consistently said these duplicate
// a plain version of the lift that's already in the pool ("можно оставить
// обычный жим", "оставим обычную становую тягу") or require skill/coaching
// most solo gym-goers don't have (windmill/pirate ship/seesaw/pistol).
const TECHNICAL_NAME = [
  'clean', 'snatch', 'jerk', 'muscle up', 'muscle_up', 'turkish', 'get-up', 'get_up',
  'with bands', 'with chains', 'reverse band',
];
const KETTLEBELL_FLOW_NAME = ['windmill', 'pirate', 'seesaw', 'pistol'];

// Odd-object / outdoor / not-a-standard-gym implements. Most are already caught
// by the strongman category; these cover the few tagged 'strength' (sled, rope
// climb) plus belt-and-suspenders coverage. 'chain' covers accommodating-
// resistance accessories (Chain Press, Chain Handle Extension) that aren't
// standard commercial-gym equipment, same reasoning as sled/yoke/farmer's walk.
const ODD_OBJECT_NAME = [
  'sled', 'rope_climb', 'rope climb', 'atlas', 'tire_flip', 'tire flip', 'keg',
  'log_lift', 'log lift', 'yoke', 'sandbag', 'farmer', 'prowler', 'wheelbarrow',
  'rickshaw', 'conans', 'circus_bell', 'power_stairs', 'axle', 'chain',
  'battling rope', 'battling_rope', 'neck resistance', 'neck_resistance',
];

// Movements that genuinely REQUIRE a second person (manual resistance / a partner
// holding the other end). Optional-spotter lifts (bench, military press) are NOT
// here — a spotter is safety, not a requirement. Curated because the instruction
// text "a partner" appears in many optional contexts. Donkey Calf Raises' classic
// form needs a partner sitting on your lower back (or a dedicated machine most
// commercial gyms don't have).
const PARTNER_REQUIRED = new Set([
  'Prone_Manual_Hamstring',            // "you will need a partner"
  'Standing_Towel_Triceps_Extension',  // partner grips the other side of the towel
  'Donkey_Calf_Raises',
]);

// One-off exclusions from human review (ALGORITHM.md §6 item 1) that don't
// share a clean keyword with a broader rule: extreme unilateral variants
// (One_Arm_Chin-Up, One-Arm_Side_Deadlift), an old-school high-skill lift
// (Bent_Press), a kettlebell-flow move without "kettlebell" in its name
// (London_Bridges), a floor-space/skill-heavy calisthenics move (Handstand
// Push-Ups), a knee-risk niche squat variant (Weighted_Sissy_Squat), a
// redundant target-height squat variant of the plain back squat
// (Barbell_Squat_To_A_Bench — "можно оставить просто приседание").
const CURATED_TECHNICAL = new Set([
  'One_Arm_Chin-Up', 'One-Arm_Side_Deadlift', 'Bent_Press', 'London_Bridges',
  'Handstand_Push-Ups', 'Weighted_Sissy_Squat', 'Barbell_Squat_To_A_Bench',
]);

/** Why (if at all) an exercise is kept out of the auto-selection pool. */
export function classifyExclusion(e: RawExercise): ExcludeReason | null {
  const n = e.name.toLowerCase();
  if (EXCLUDE_CATEGORIES.has(e.category)) return 'category';
  if (TECHNICAL_NAME.some((k) => has(n, k))) return 'technical_lift';
  if (has(n, 'kettlebell') && KETTLEBELL_FLOW_NAME.some((k) => has(n, k))) return 'technical_lift';
  if (CURATED_TECHNICAL.has(e.id)) return 'technical_lift';
  if (ODD_OBJECT_NAME.some((k) => has(n, k))) return 'odd_object';
  if (PARTNER_REQUIRED.has(e.id) || has(n, 'manual')) return 'partner_required';
  return null;
}

// ---------- Database removal (stricter than pool exclusion) ----------
// poolExercises() above keeps excluded exercises in the DB deliberately —
// stretching/cardio/plyometrics stay browsable in the Exercises tab (detail
// page, search) even though they're never auto-selected. Strongman/olympic
// weightlifting and everything tagged 'technical_lift' (olympic-style lifts
// by name, accommodating-resistance bands/chains variants, kettlebell-flow
// moves, the curated niche list) are a stricter product decision — per
// explicit request following the same human review as ALGORITHM.md §6 item
// 1, these are removed from the seed entirely, not just deprioritized: not
// searchable, no detail page. 123/873 affected (56 category + 67
// technical_lift). Only applies at seed-insert time (see seed.ts) — doesn't
// retroactively touch an already-seeded install; see ROADMAP.md.
const REMOVE_FROM_DB_CATEGORIES = new Set(['strongman', 'olympic weightlifting']);

export function shouldRemoveFromDatabase(e: {
  category: string;
  excludeReason: ExcludeReason | null;
}): boolean {
  if (e.excludeReason === 'technical_lift') return true;
  if (e.excludeReason === 'category' && REMOVE_FROM_DB_CATEGORIES.has(e.category)) return true;
  return false;
}

// ---------- Public API ----------

/**
 * Deterministically derive full enrichment for one raw exercise.
 *
 * MANUAL_EXCLUDED / MANUAL_PRIORITY (manualReview.generated.ts) capture a
 * full human review pass over the rotation pool (2026-07-26, see
 * scripts/exercise-review-2026-07-26.json) and take precedence over the
 * keyword/category rules below for pool membership. Priority is layered
 * MANUAL_PRIORITY-over-algorithmic, except STAPLES always wins outright
 * (priority 3) regardless of what the review assigned — per explicit
 * follow-up decision, the 45 curated staples keep top priority even though
 * the reviewer graded most of them lower; only pool membership (excluded
 * or not) reflects the reviewer's per-staple call. Ids the reviewer left
 * undecided fall through to the algorithmic rules unchanged.
 */
export function classifyExercise(e: RawExercise): Enrichment {
  const pattern = classifyPattern(e);
  const region = classifyRegion(e, pattern);
  const priority = STAPLES.has(e.id) ? 3 : (MANUAL_PRIORITY.get(e.id) ?? classifyPriority(e));

  if (MANUAL_EXCLUDED.has(e.id)) {
    return { priority, region, pattern, excludeFromPool: true, excludeReason: 'manual_review' };
  }

  const excludeReason = classifyExclusion(e);
  return {
    priority,
    region,
    pattern,
    excludeFromPool: excludeReason !== null,
    excludeReason,
  };
}

/** Exercises eligible for automatic selection (drop the flagged ones). */
export function poolExercises<T extends Enrichment>(rows: T[]): T[] {
  return rows.filter((e) => !e.excludeFromPool);
}

/** Enrich a full dataset, e.g. inside the Drizzle seed script. */
export function enrichAll(raw: RawExercise[]): (RawExercise & Enrichment)[] {
  return raw.map((e) => ({ ...e, ...classifyExercise(e) }));
}

/**
 * Optional integrity gate for the seed script — call before inserting.
 * Fails loudly if a rule ever emits a value outside the taxonomy, and reports
 * how many exercises came out fully untagged so regressions are visible in CI.
 */
export function assertEnrichment(rows: (RawExercise & Enrichment)[]): void {
  const regions = new Set<string>(REGIONS);
  const patterns = new Set<string>(PATTERNS);
  for (const r of rows) {
    if (r.region !== null && !regions.has(r.region)) {
      throw new Error(`Unknown region "${r.region}" for ${r.id}`);
    }
    if (r.pattern !== null && !patterns.has(r.pattern)) {
      throw new Error(`Unknown pattern "${r.pattern}" for ${r.id}`);
    }
    if (![1, 2, 3].includes(r.priority)) {
      throw new Error(`Bad priority ${r.priority} for ${r.id}`);
    }
  }
  const pool = rows.filter((r) => !r.excludeFromPool);

  // Muscles the pattern taxonomy actually covers. Others (abs, forearms, neck,
  // adductors/abductors) legitimately have no pattern, so they don't count here.
  const PATTERNED_MUSCLES = new Set([
    'chest', 'lats', 'middle back', 'lower back', 'shoulders', 'traps',
    'quadriceps', 'hamstrings', 'glutes', 'biceps', 'triceps', 'calves',
  ]);
  const untagged = pool.filter(
    (r) =>
      r.pattern === null &&
      r.priority >= 2 &&
      r.primaryMuscles.some((m) => PATTERNED_MUSCLES.has(m)),
  );
  if (untagged.length > 20) {
    // Soft guard: a jump here means a pattern rule broke. Tune to taste.
    console.warn(`[enrichment] ${untagged.length} pooled priority>=2 exercises have no pattern`);
  }

  if (pool.length === 0) throw new Error('Enrichment excluded every exercise — rule bug.');
  const byReason = rows.reduce<Record<string, number>>((acc, r) => {
    if (r.excludeReason) acc[r.excludeReason] = (acc[r.excludeReason] ?? 0) + 1;
    return acc;
  }, {});
  console.info(
    `[enrichment] pool ${pool.length}/${rows.length} ` +
      `(excluded ${rows.length - pool.length}: ${JSON.stringify(byReason)})`,
  );
}
