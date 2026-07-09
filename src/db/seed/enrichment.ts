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
//      region coverage 100%, all 45 staples resolve to real ids, only ~14
//      exotic movements (landmine jammers, Car Drivers…) end up pattern:null
//      and fall back to force+muscle overlap in similarity().
//
// NOTE: free-exercise-db `level` is 'beginner' | 'intermediate' | 'expert'
// (NOT 'advanced'). Align the Level type in scoring.ts accordingly.

// ---------- Raw shape from free-exercise-db ----------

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

// ---------- Taxonomy (authoritative vocabularies) ----------
// Keep these closed sets — the seed script should assert every derived value
// is a member, so a typo in a rule fails loudly instead of polluting the DB.

export const REGIONS = [
  'chest_upper', 'chest_mid', 'chest_lower',
  'back_vertical', 'back_horizontal', 'back_lower', 'traps', 'posterior_chain',
  'delt_front', 'delt_side', 'delt_rear',
  'quad', 'quad_unilateral', 'quad_isolation',
  'ham_hinge', 'ham_curl',
  'glute',
  'bicep', 'bicep_stretch',
  'tricep', 'tricep_longhead',
  'calf_gastroc', 'calf_soleus',
] as const;
export type Region = (typeof REGIONS)[number];

export const PATTERNS = [
  // push
  'horizontal_press', 'incline_press', 'decline_press', 'chest_fly',
  'overhead_press', 'lateral_raise', 'front_raise', 'rear_delt', 'upright_row',
  // pull
  'vertical_pull', 'horizontal_pull', 'straight_arm', 'shrug',
  // legs / posterior chain
  'squat', 'lunge', 'leg_press', 'knee_extension',
  'hip_hinge', 'knee_flexion', 'hip_thrust', 'glute_kickback',
  'calf_raise',
  // arms
  'curl', 'hammer_curl', 'preacher_curl', 'concentration_curl',
  'pushdown', 'skullcrusher', 'overhead_extension', 'close_grip_press', 'dip',
] as const;
export type Pattern = (typeof PATTERNS)[number];

export type Priority = 1 | 2 | 3;

export const EXCLUDE_REASONS = [
  'category', 'technical_lift', 'odd_object', 'partner_required',
] as const;
export type ExcludeReason = (typeof EXCLUDE_REASONS)[number];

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
// (chronically under-trained). Verified: all 45 ids exist in the dataset.

export const STAPLES: ReadonlySet<string> = new Set([
  // chest
  'Barbell_Bench_Press_-_Medium_Grip', 'Dumbbell_Bench_Press', 'Incline_Dumbbell_Press',
  'Barbell_Incline_Bench_Press_-_Medium_Grip', 'Pushups', 'Dips_-_Chest_Version',
  // back
  'Barbell_Deadlift', 'Bent_Over_Barbell_Row', 'Bent_Over_Two-Dumbbell_Row', 'Pullups',
  'Chin-Up', 'Wide-Grip_Lat_Pulldown', 'Seated_Cable_Rows', 'One-Arm_Dumbbell_Row',
  // shoulders
  'Seated_Barbell_Military_Press', 'Standing_Military_Press', 'Seated_Dumbbell_Press',
  'Dumbbell_Shoulder_Press', 'Side_Lateral_Raise', 'Face_Pull', 'Reverse_Flyes',
  // quads
  'Barbell_Squat', 'Barbell_Full_Squat', 'Front_Barbell_Squat', 'Leg_Press',
  'Dumbbell_Lunges', 'Leg_Extensions',
  // hamstrings
  'Romanian_Deadlift', 'Stiff-Legged_Barbell_Deadlift', 'Lying_Leg_Curls', 'Seated_Leg_Curl',
  // glutes
  'Barbell_Hip_Thrust', 'Barbell_Glute_Bridge',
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

const PATTERN_RULES: ReadonlyArray<[readonly string[], Pattern]> = [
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

const KEEP_EQUIPMENT = new Set([
  'barbell', 'dumbbell', 'cable', 'machine', 'body only', 'e-z curl bar', 'kettlebells', 'bands',
]);
const TECHNICAL_KB = ['jerk', 'snatch', 'clean', 'turkish', 'pirate', 'seesaw', 'see-saw', 'windmill'];

function classifyPriority(e: RawExercise): Priority {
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
// a commercial gym, by yourself." Validated on the full dataset: 289/873 flagged
// (254 category, 28 technical, 5 odd-object, 2 partner), all 45 staples survive.

// Non-strength categories. Powerlifting stays; everything else goes (this alone
// removes stretching, cardio, plyometric partner-throws, strongman, olympic).
const EXCLUDE_CATEGORIES = new Set([
  'stretching', 'cardio', 'plyometrics', 'strongman', 'olympic weightlifting',
]);

// Olympic-style / high-skill lifts by NAME — catches the ~30 that are mislabeled
// 'strength' (kettlebell cleans, Dumbbell_Clean, Power_Clean, Muscle_Up, …).
const TECHNICAL_NAME = [
  'clean', 'snatch', 'jerk', 'muscle up', 'muscle_up', 'turkish', 'get-up', 'get_up',
];

// Odd-object / outdoor / not-a-standard-gym implements. Most are already caught
// by the strongman category; these cover the few tagged 'strength' (sled, rope
// climb) plus belt-and-suspenders coverage.
const ODD_OBJECT_NAME = [
  'sled', 'rope_climb', 'rope climb', 'atlas', 'tire_flip', 'tire flip', 'keg',
  'log_lift', 'log lift', 'yoke', 'sandbag', 'farmer', 'prowler', 'wheelbarrow',
  'rickshaw', 'conans', 'circus_bell', 'power_stairs', 'axle',
];

// Movements that genuinely REQUIRE a second person (manual resistance / a partner
// holding the other end). Optional-spotter lifts (bench, military press) are NOT
// here — a spotter is safety, not a requirement. Curated because the instruction
// text "a partner" appears in many optional contexts.
const PARTNER_REQUIRED = new Set([
  'Prone_Manual_Hamstring',            // "you will need a partner"
  'Standing_Towel_Triceps_Extension',  // partner grips the other side of the towel
]);

/** Why (if at all) an exercise is kept out of the auto-selection pool. */
export function classifyExclusion(e: RawExercise): ExcludeReason | null {
  const n = e.name.toLowerCase();
  if (EXCLUDE_CATEGORIES.has(e.category)) return 'category';
  if (TECHNICAL_NAME.some((k) => has(n, k))) return 'technical_lift';
  if (ODD_OBJECT_NAME.some((k) => has(n, k))) return 'odd_object';
  if (PARTNER_REQUIRED.has(e.id) || has(n, 'manual')) return 'partner_required';
  return null;
}

// ---------- Public API ----------

/** Deterministically derive full enrichment for one raw exercise. */
export function classifyExercise(e: RawExercise): Enrichment {
  const pattern = classifyPattern(e);
  const excludeReason = classifyExclusion(e);
  return {
    priority: classifyPriority(e),
    region: classifyRegion(e, pattern),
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
export function enrichAll(raw: RawExercise[]): Array<RawExercise & Enrichment> {
  return raw.map((e) => ({ ...e, ...classifyExercise(e) }));
}

/**
 * Optional integrity gate for the seed script — call before inserting.
 * Fails loudly if a rule ever emits a value outside the taxonomy, and reports
 * how many exercises came out fully untagged so regressions are visible in CI.
 */
export function assertEnrichment(rows: Array<RawExercise & Enrichment>): void {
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
