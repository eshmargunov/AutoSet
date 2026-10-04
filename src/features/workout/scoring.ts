// src/features/workout/scoring.ts
// Weighted scoring + softmax sampling + MMR diversity for exercise selection.
//
// Reframes "random vs most-effective" as a single mechanism: score every
// candidate, then sample proportional to exp(score / T). Temperature T is the
// knob between pure randomness (large T) and greedy best-pick (T -> 0).
// A second exercise per group is chosen with Maximal Marginal Relevance so it
// complements rather than duplicates the first.
//
// region / pattern / priority are enrichment fields (derived at seed time by
// src/db/seed/enrichment.ts). Region/Pattern/Priority themselves live in
// ./taxonomy.ts — the single source of truth shared by both modules.

import type { Pattern, Priority, Region } from './taxonomy';

// ---------- Types ----------

// NOTE: matches free-exercise-db, which uses 'expert' (NOT 'advanced').
export type Level = 'beginner' | 'intermediate' | 'expert';
type Goal = 'strength' | 'hypertrophy' | 'endurance';

// Self-reported rating of the user's most recently *completed* session
// ('workout_sessions.feedback' in schema.ts). Used to autoregulate the next
// session: 'poor' backs off intensity/variety, 'excellent' pushes a bit
// harder, 'average' (or no rating yet) is a no-op.
export type WorkoutFeedback = 'poor' | 'average' | 'excellent';

export interface Exercise {
  id: string;
  name: string;
  force: 'push' | 'pull' | 'static' | null;
  level: Level;
  mechanic: 'compound' | 'isolation' | null;
  equipment: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  category: string;

  // Enrichment fields (derived at seed time by enrichment.ts).
  priority?: Priority;   // 3 = staple movement, 1 = optional. Default 1.
  region?: Region | null;
  pattern?: Pattern | null;
}

export interface SessionRecord {
  date: number;          // epoch ms
  exerciseIds: string[];
}

export interface WorkoutContext {
  goal: Goal;
  level: Level;
  availableEquipment: Set<string>;
  history: SessionRecord[]; // recent sessions, NEWEST FIRST
  likes: Set<string>;
  lessPreferred: Set<string>; // "Recommend Less" — soft penalty, stays eligible (unlike dislikes)
  dislikes: Set<string>;    // "Never Again" — hard-excluded / swapped-away
  recentFeedback?: WorkoutFeedback | null; // most recent completed session's rating
  // User's age in years (derived from users.birthDate — see calculateAge in
  // src/utils/date.ts), optional so existing contexts/tests built without it
  // keep behaving exactly as before. Feeds ageFit below. There is
  // deliberately no `gender` field here: gender feeds the starting-weight
  // and BMI-based rep estimates in weightEstimation.ts (real absolute-
  // strength differences), but there's no evidence-based reason to bias
  // *which* exercises get selected by sex, so it stays out of scoring.
  age?: number | null;
  // Per-muscle-group fatigue in [0, 1] (1 = just trained hard), computed by
  // api.ts's getMuscleGroupRecoveryContext over the last RECOVERY_WINDOW_HOURS.
  // Optional, like `age` above, so existing contexts/tests built without it
  // keep behaving exactly as before. Feeds recoveryFit below — see
  // ALGORITHM.md §1g for the full rationale.
  muscleRecovery?: Map<string, number>;
}

export interface MuscleGroupRequest {
  group: string;      // display group, e.g. 'back'
  muscles: string[];  // free-exercise-db muscles it maps to, e.g. ['lats','middle back']
  count: number;      // how many exercises to pick for this group
}

// ---------- Tunable constants ----------

const LEVEL_RANK: Record<Level, number> = { beginner: 0, intermediate: 1, expert: 2 };

// How strongly recency suppresses an exercise, by how many sessions ago it
// appeared. Index 0 = last session. Softer than a hard "exclude last 3" and
// degrades gracefully on small pools.
const RECENCY_PENALTY = [1.5, 0.8, 0.35];

// Exported so api.ts's history-fetch limit can derive from this array's
// length instead of duplicating it as a separate magic number.
export const RECENCY_HISTORY_LENGTH = RECENCY_PENALTY.length;

// Nudges the compound-exercise bonus up/down based on how the user's last
// completed session felt. 'poor' (overreaching/rough session) backs off
// toward the comparatively lower-fatigue isolation work; 'excellent' leans
// further into compounds, since progressive overload is the primary driver
// of results (see "The caveat that shapes everything" in ALGORITHM.md).
const FEEDBACK_COMPOUND_BIAS: Record<WorkoutFeedback, number> = {
  poor: -0.3,
  average: 0,
  excellent: 0.3,
};

// Similarity weights used by MMR to avoid two near-identical movements.
const SIM_PATTERN = 0.5;
const SIM_REGION = 0.4;
const SIM_FORCE = 0.2;
const SIM_SHARED_MUSCLE = 0.15;

// Muscle-group recovery (see recoveryFit below, ALGORITHM.md §1g):
// a *muscle*-level fatigue signal that complements the exercise-id-level
// recencyPenalty above — catches secondary-muscle overlap and out-of-
// rotation repeats that recencyPenalty's exact-id matching can't see.
// Exported so api.ts's getMuscleGroupRecoveryContext query computes fatigue
// on the same clock/weighting this file scores it with — one source of
// truth for both halves of the computation.
export const RECOVERY_WINDOW_HOURS = 48; // full recovery credit by this point
export const SECONDARY_MUSCLE_WEIGHT = 0.5; // secondary involvement counts, but less
const RECOVERY_PENALTY_WEIGHT = 0.6; // tunable; same order of magnitude as FEEDBACK_COMPOUND_BIAS's ±0.3

// ---------- Scoring ----------

function recencyPenalty(id: string, history: SessionRecord[]): number {
  const idx = history.findIndex((s) => s.exerciseIds.includes(id));
  if (idx === -1) return 0;
  return -(RECENCY_PENALTY[idx] ?? 0);
}

function goalFit(e: Exercise, goal: Goal): number {
  switch (goal) {
    case 'strength':    return e.mechanic === 'compound' ? 0.6 : -0.2;
    case 'hypertrophy': return e.mechanic === 'compound' ? 0.3 : 0.2;
    case 'endurance':   return e.mechanic === 'isolation' ? 0.2 : 0.1;
  }
}

function levelFit(e: Exercise, userLevel: Level): number {
  const gap = LEVEL_RANK[e.level] - LEVEL_RANK[userLevel];
  if (gap <= 0) return 0;
  return gap === 1 ? -0.5 : -1.5;
}

// Extra caution on top of levelFit for 'expert'-tier (highest skill-demand)
// movements once the user is past AGE_CAUTION_THRESHOLD: technique breakdown
// under fatigue on a max-skill-demand lift carries more injury risk for an
// older lifter than the same slip on a beginner/intermediate movement.
// Beginner/intermediate exercises are unaffected regardless of age. Same
// "directionally reasonable, uncalibrated" caveat as goalFit/levelFit (see
// ALGORITHM.md §6) — a light nudge, not a hard rule.
const AGE_CAUTION_THRESHOLD = 55;
const AGE_CAUTION_PENALTY = -0.4;

function ageFit(e: Exercise, age: number | null | undefined): number {
  if (!age || age < AGE_CAUTION_THRESHOLD) return 0;
  return e.level === 'expert' ? AGE_CAUTION_PENALTY : 0;
}

// Muscle-group recovery penalty (ALGORITHM.md §1g) — complements
// recencyPenalty's exact-exercise-id matching with a muscle-level signal, so
// e.g. Barbell Bench Press right after Dumbbell Bench Press still gets
// penalized even though they're different exercise ids (same chest fatigue).
// Bottleneck, not sum: the worst-recovered primary muscle gates the pick —
// an exercise isn't "less fatiguing" just because it also happens to train
// an already-fresh muscle alongside a hammered one.
function recoveryFit(e: Exercise, ctx: WorkoutContext): number {
  if (!ctx.muscleRecovery) return 0;
  const worst = Math.max(0, ...e.primaryMuscles.map((m) => ctx.muscleRecovery!.get(m) ?? 0));
  return -worst * RECOVERY_PENALTY_WEIGHT;
}

/** Raw relevance. Higher = better fit. -Infinity for hard constraints. */
export function scoreExercise(e: Exercise, ctx: WorkoutContext): number {
  if (e.equipment && !ctx.availableEquipment.has(e.equipment)) return -Infinity;

  let s = e.priority ?? 1;
  if (e.mechanic === 'compound') s += 0.5 + FEEDBACK_COMPOUND_BIAS[ctx.recentFeedback ?? 'average'];
  s += recencyPenalty(e.id, ctx.history);
  if (ctx.likes.has(e.id)) s += 0.7;
  // "Recommend Less" — soft negative, roughly mirrors the 'liked' bonus but
  // deliberately NOT a hard filter like dislikes (see pickForGroup below):
  // stays eligible for selection, just less likely under softmax.
  if (ctx.lessPreferred.has(e.id)) s -= 0.5;
  s += goalFit(e, ctx.goal);
  s += levelFit(e, ctx.level);
  s += ageFit(e, ctx.age);
  s += recoveryFit(e, ctx);
  return s;
}

// ---------- Softmax sampling with temperature ----------

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/**
 * Sample one item with probability proportional to exp(score / T).
 * T -> 0  : greedy (almost always the best)
 * T large : nearly uniform random
 * After MMR normalization scores sit ~[-0.3, 0.7], so useful T ~ 0.15..0.3.
 */
export function softmaxSample<T>(
  items: T[],
  scoreOf: (t: T) => number,
  temperature: number,
  rng: () => number = Math.random,
): T {
  const scored = items
    .map((it) => ({ it, s: scoreOf(it) }))
    .filter((x) => Number.isFinite(x.s));

  if (scored.length === 0) throw new Error('softmaxSample: no eligible items');

  const max = Math.max(...scored.map((x) => x.s)); // stability: prevent overflow
  const weights = scored.map((x) => Math.exp((x.s - max) / temperature));
  const total = weights.reduce((a, b) => a + b, 0);

  let r = rng() * total;
  for (let i = 0; i < scored.length; i++) {
    r -= weights[i];
    if (r <= 0) return scored[i].it;
  }
  return scored[scored.length - 1].it;
}

// ---------- MMR: pick a complementary set ----------

/** Rough 0..1 similarity: penalizes duplicate pattern/region/force/muscles. */
function similarity(a: Exercise, b: Exercise): number {
  let sim = 0;
  if (a.pattern && a.pattern === b.pattern) sim += SIM_PATTERN;
  if (a.region && a.region === b.region) sim += SIM_REGION;
  if (a.force && a.force === b.force) sim += SIM_FORCE;
  const shared = a.primaryMuscles.filter((m) => b.primaryMuscles.includes(m)).length;
  sim += SIM_SHARED_MUSCLE * shared;
  return clamp01(sim);
}

export interface PickOptions {
  temperature?: number; // randomness knob (default 0.2)
  lambda?: number;      // 1 = pure relevance, 0 = pure diversity (default 0.7)
  rng?: () => number;
}

/**
 * Pick `count` exercises for one muscle-group pool.
 * Each pick uses softmax over an MMR-adjusted score:
 *   mmr = λ * normalizedRelevance - (1 - λ) * maxSimilarityToAlreadyPicked
 */
export function pickForGroup(
  pool: Exercise[],
  ctx: WorkoutContext,
  count: number,
  opts: PickOptions = {},
): Exercise[] {
  const temperature = opts.temperature ?? 0.2;
  const lambda = opts.lambda ?? 0.7;
  const rng = opts.rng ?? Math.random;

  let eligible = pool.filter(
    (e) => Number.isFinite(scoreExercise(e, ctx)) && !ctx.dislikes.has(e.id),
  );
  // Small-pool fallback: allow disliked back if we can't hit the target count.
  if (eligible.length < count) {
    eligible = pool.filter((e) => Number.isFinite(scoreExercise(e, ctx)));
  }

  const relevance = new Map(eligible.map((e) => [e.id, scoreExercise(e, ctx)]));
  const picked: Exercise[] = [];

  // One MMR-adjusted softmax draw from `candidates` (a subset of `eligible`,
  // normalized independently of the wider pool so e.g. an isolation-only
  // draw compares isolation exercises against each other, not against the
  // compound scores it was carved out to avoid).
  const pickOneFrom = (candidates: Exercise[]): Exercise | undefined => {
    const remaining = candidates.filter((e) => !picked.includes(e));
    if (remaining.length === 0) return undefined;

    const rels = remaining.map((e) => relevance.get(e.id)!);
    const lo = Math.min(...rels);
    const hi = Math.max(...rels);
    const norm = (r: number) => (hi > lo ? (r - lo) / (hi - lo) : 1);

    const mmrScore = (e: Exercise): number => {
      const rel = norm(relevance.get(e.id)!);
      if (picked.length === 0) return rel;
      const maxSim = Math.max(...picked.map((p) => similarity(e, p)));
      return lambda * rel - (1 - lambda) * maxSim;
    };

    return softmaxSample(remaining, mmrScore, temperature, rng);
  };

  // Reserve one slot for an isolation movement when the group has room for
  // more than one pick and an isolation candidate actually exists — without
  // this, a same-priority compound staple wins the softmax draw for nearly
  // every pick (scoreExercise's flat +0.5 compound bonus dominates at the
  // default temperature=0.2), so an isolation staple tied at the same
  // priority can go effectively unpicked forever even though it's
  // top-priority. See ALGORITHM.md §6 item 15.
  if (count >= 2) {
    const isolationPick = pickOneFrom(eligible.filter((e) => e.mechanic === 'isolation'));
    if (isolationPick) picked.push(isolationPick);
  }

  while (picked.length < count) {
    const next = pickOneFrom(eligible);
    if (!next) break;
    picked.push(next);
  }

  return picked;
}

// ---------- Top-level: build a full session ----------

/** Compounds first, then isolation — standard session ordering. */
export function orderSession(exercises: Exercise[]): Exercise[] {
  return [...exercises].sort((a, b) => {
    const rank = (e: Exercise) => (e.mechanic === 'compound' ? 0 : 1);
    return rank(a) - rank(b);
  });
}

export function buildWorkout(
  groups: MuscleGroupRequest[],
  allExercises: Exercise[],
  ctx: WorkoutContext,
  opts?: PickOptions,
): Map<string, Exercise[]> {
  const result = new Map<string, Exercise[]>();
  for (const g of groups) {
    const pool = allExercises.filter((e) =>
      e.primaryMuscles.some((m) => g.muscles.includes(m)),
    );
    result.set(g.group, orderSession(pickForGroup(pool, ctx, g.count, opts)));
  }
  return result;
}

// ---------- Session exercise budget ----------
//
// A session always has between MIN and MAX exercises total, regardless of
// how many distinct muscle-group tags it touches (e.g. a "legs" day may span
// 7 DB muscle-group rows — quads, hamstrings, glutes, calves, adductors,
// abductors — while a "chest" day spans only 1-2).

export const MIN_SESSION_EXERCISES = 5;
export const MAX_SESSION_EXERCISES = 7;

// Full-body sessions (rotation.ts's FULL_BODY_SLOTS, users.workoutMode ===
// 'full_body') get their own fixed budget instead of the [5, 7] band above:
// six of those nine are the compound skeleton that makes the session
// whole-body at all, leaving three residual isolation slots. Deliberately
// *not* paid for with extra sets per exercise — api.ts's full-body branch
// passes volumeStatus: null to targetsFor for the same reason. A once-a-week
// session is permanently under MEV, so weightEstimation.ts's
// VOLUME_SET_ADJUSTMENT would otherwise add its +1 to all nine exercises
// every single time, stacking with the larger exercise count: 6x5 + 3x4 = 42
// sets, which estimateSessionMinutes puts at 63 minutes before warm-ups or
// transitions. At 9 exercises the volume comes from the exercise count.
export const FULL_BODY_SESSION_EXERCISES = 9;

/**
 * Spreads a session's exercise budget across `groupCount` muscle groups as
 * evenly as possible, so every group gets at least one exercise (this holds
 * as long as groupCount <= MAX_SESSION_EXERCISES, true for every rotation
 * entry today) while the total stays within [MIN_SESSION_EXERCISES,
 * MAX_SESSION_EXERCISES].
 */
export function distributeExerciseCounts(groupCount: number): number[] {
  if (groupCount === 0) return [];
  const total = Math.min(MAX_SESSION_EXERCISES, Math.max(MIN_SESSION_EXERCISES, groupCount));
  const base = Math.floor(total / groupCount);
  const remainder = total - base * groupCount;
  return Array.from({ length: groupCount }, (_, i) => base + (i < remainder ? 1 : 0));
}

// ---------- Session-wide composition (staple quota + fixed ordering) -----
//
// Per-group selection above (pickForGroup/orderSession) treats each muscle
// group independently — priority is just one factor among several in
// scoreExercise, so there's no guarantee on how many priority-3 STAPLES land
// in a session, and ordering only sorts compound-before-isolation *within* a
// group. On-device feedback (2026-07-26) asked for two session-wide
// guarantees on top of that: exactly TARGET_STAPLE_COUNT staples per
// session, sorted first; and exercises from ALWAYS_LAST_MUSCLE_GROUPS
// (currently just abs, added to Push that same day) always sorted last
// regardless of their own priority. This runs once per session, after all
// per-group picks are in, as a corrective pass — not a rewrite of the
// per-group scoring/sampling above.

export const TARGET_STAPLE_COUNT = 2;

// Exercises from these DB muscle groups always sort last in the session,
// even if one happens to be a staple (the "always last" placement rule wins
// over "staples first" for this specific slot — it's a stronger, more
// specific rule). Currently just abs: trained every session regardless of
// Push/Pull/Legs rotation day would be the natural next step for a group
// here, but today abs only ever appears on Push (rotation.ts), so this set
// only ever matches that one slot.
export const ALWAYS_LAST_MUSCLE_GROUPS = new Set(['abdominals']);

const isStaple = (e: Exercise): boolean => e.priority === 3;

export interface GroupSelection {
  groupName: string;   // DB muscle_groups.name, e.g. 'abdominals'
  picked: Exercise[];   // this group's chosen exercises (pre-finalization)
  candidates: Exercise[]; // this group's full eligible-by-equipment pool (superset of picked), for swap-in/out
}

interface Slot {
  groupIdx: number;
  exercise: Exercise;
}

/**
 * Swaps picks (never across groups — a chest slot can only become a
 * different chest exercise) until the session has exactly
 * TARGET_STAPLE_COUNT staples, preferring to touch the lowest-relevance
 * slot/staple first. Falls short gracefully (doesn't throw) if a session's
 * pools genuinely can't reach the target — e.g. a muscle group with no
 * staple exercise at all (adductors/abductors have none) just contributes
 * nothing to the swap-in search, same as if its pool were exhausted.
 *
 * The replacement candidate itself is a softmax draw (same temperature as
 * pickForGroup), not a greedy best-score pick — see ALGORITHM.md §6 item 16.
 * A strict `.sort()[0]` here made this pass the one place in the whole
 * algorithm that picked deterministically: whichever non-staple candidate
 * had the single highest score (e.g. the sole compound exercise in an
 * otherwise-all-isolation pool, which always gets scoreExercise's +0.5
 * compound bonus) won *every* session a swap triggered in, with a second
 * candidate only ever surfacing via that top pick's own recency penalty —
 * collapsing a 30+ exercise pool down to 1-2 outcomes regardless of how
 * varied the underlying pool actually was. Which *slot* gets touched first
 * stays a deterministic worst-first choice on purpose (minimize damage to
 * the session, not a place variety is wanted); only the candidate that
 * fills it is randomized.
 */
function enforceStapleCount(slots: Slot[], groups: GroupSelection[], ctx: WorkoutContext, opts: PickOptions = {}): Slot[] {
  const temperature = opts.temperature ?? 0.2;
  const rng = opts.rng ?? Math.random;
  const next = [...slots];
  const usedIds = () => new Set(next.map((s) => s.exercise.id));
  const eligible = (e: Exercise) => Number.isFinite(scoreExercise(e, ctx)) && !ctx.dislikes.has(e.id);

  let stapleCount = next.filter((s) => isStaple(s.exercise)).length;

  if (stapleCount < TARGET_STAPLE_COUNT) {
    for (let gi = 0; gi < groups.length && stapleCount < TARGET_STAPLE_COUNT; gi++) {
      const used = usedIds();
      const stapleCandidates = groups[gi].candidates.filter((c) => isStaple(c) && eligible(c) && !used.has(c.id));
      if (stapleCandidates.length === 0) continue;
      const bestStapleCandidate = softmaxSample(stapleCandidates, (e) => scoreExercise(e, ctx), temperature, rng);

      const groupNonStapleSlots = next
        .map((s, i) => ({ s, i }))
        .filter(({ s }) => s.groupIdx === gi && !isStaple(s.exercise));
      if (groupNonStapleSlots.length === 0) continue; // whole group already staples-only

      const worst = groupNonStapleSlots.sort((a, b) => scoreExercise(a.s.exercise, ctx) - scoreExercise(b.s.exercise, ctx))[0];
      next[worst.i] = { groupIdx: gi, exercise: bestStapleCandidate };
      stapleCount++;
    }
  } else if (stapleCount > TARGET_STAPLE_COUNT) {
    const stapleSlotsByRelevance = next
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => isStaple(s.exercise))
      .sort((a, b) => scoreExercise(a.s.exercise, ctx) - scoreExercise(b.s.exercise, ctx));

    let excess = stapleCount - TARGET_STAPLE_COUNT;
    for (const { s, i } of stapleSlotsByRelevance) {
      if (excess <= 0) break;
      const used = usedIds();
      const nonStapleCandidates = groups[s.groupIdx].candidates.filter((c) => !isStaple(c) && eligible(c) && !used.has(c.id));
      if (nonStapleCandidates.length === 0) continue; // group has no non-staple alternative; leave it
      const bestNonStapleCandidate = softmaxSample(nonStapleCandidates, (e) => scoreExercise(e, ctx), temperature, rng);

      next[i] = { groupIdx: s.groupIdx, exercise: bestNonStapleCandidate };
      excess--;
    }
  }

  return next;
}

/**
 * Session-wide finalization pass — see the section comment above. Call once
 * per session, after every muscle group's picks are in. `opts` (temperature/
 * rng) is forwarded to enforceStapleCount's softmax draw; defaults match
 * pickForGroup's so the swap step and the initial picks vary consistently.
 */
export function finalizeSessionComposition(groups: GroupSelection[], ctx: WorkoutContext, opts: PickOptions = {}): Exercise[] {
  const initialSlots: Slot[] = groups.flatMap((g, gi) => g.picked.map((exercise) => ({ groupIdx: gi, exercise })));
  const finalSlots = enforceStapleCount(initialSlots, groups, ctx, opts);

  const rank = (s: Slot): number => {
    if (ALWAYS_LAST_MUSCLE_GROUPS.has(groups[s.groupIdx].groupName)) return 2;
    return isStaple(s.exercise) ? 0 : 1;
  };

  return [...finalSlots].sort((a, b) => rank(a) - rank(b)).map((s) => s.exercise);
}

/**
 * Full-body counterpart to finalizeSessionComposition: flattens one pick per
 * slot in slot order, with ALWAYS_LAST_MUSCLE_GROUPS (abs) still forced to
 * the end.
 *
 * Deliberately skips both of the session-wide corrections above, because
 * each of them actively fights a full-body session:
 *
 *  - The staple quota would *remove* staples. A full-body session's six
 *    compound slots are squat/hinge/press/pull movements, i.e. mostly
 *    priority-3 STAPLES by construction, so enforceStapleCount would see 5-6
 *    staples against TARGET_STAPLE_COUNT = 2 and swap the big basics out for
 *    whatever non-staple alternatives their pools happen to hold.
 *  - "Staples first" would reorder the slots. Slot order is the session
 *    plan (legs and the heaviest compounds first, isolation last); sorting
 *    by staple-ness instead could put a staple curl ahead of the squat.
 *
 * `groups` is one GroupSelection per slot, already in slot order.
 */
export function finalizeFullBodyComposition(groups: GroupSelection[]): Exercise[] {
  const slots = groups.flatMap((g, gi) => g.picked.map((exercise) => ({ groupIdx: gi, exercise })));
  const rank = (groupIdx: number) => (ALWAYS_LAST_MUSCLE_GROUPS.has(groups[groupIdx].groupName) ? 1 : 0);
  return [...slots]
    // Stable sort on a 0/1 key: everything else keeps its slot order.
    .sort((a, b) => rank(a.groupIdx) - rank(b.groupIdx))
    .map((s) => s.exercise);
}

// ---------- Preference rows -> WorkoutContext.likes / .dislikes ----------

/**
 * Splits flat exercise_preferences rows (one row per exercise per user, see
 * schema.ts) into the three Sets WorkoutContext expects. Pulled out of
 * workout/api.ts's buildWorkoutContext so this mapping is unit-testable
 * without a real database (api.ts itself is now covered against a real
 * in-memory DB too — see __tests__/workoutApi.test.ts).
 */
export function splitPreferences(
  rows: { exerciseId: string; preference: 'liked' | 'less_preferred' | 'disliked' }[],
): { likes: Set<string>; lessPreferred: Set<string>; dislikes: Set<string> } {
  const likes = new Set<string>();
  const lessPreferred = new Set<string>();
  const dislikes = new Set<string>();
  for (const row of rows) {
    if (row.preference === 'liked') likes.add(row.exerciseId);
    else if (row.preference === 'less_preferred') lessPreferred.add(row.exerciseId);
    else dislikes.add(row.exerciseId);
  }
  return { likes, lessPreferred, dislikes };
}

// ---------- Feedback trend smoothing ----------
//
// Resolves ALGORITHM.md §6 item 8: previously only the single most-recent
// completed session's feedback drove FEEDBACK_COMPOUND_BIAS /
// FEEDBACK_REP_ADJUSTMENT / FEEDBACK_WEIGHT_MULTIPLIER, so one noisy rating
// (a bad night's sleep, one off lift) could swing the next session on its
// own. This instead recency-weights a short streak of ratings — same
// window length as RECENCY_HISTORY_LENGTH (the two aren't the same array
// since they weight different things, but keep them the same length so
// api.ts's single `.limit(RECENT_SESSIONS_TO_EXCLUDE)` query for recent
// sessions has enough rows to feed both).

const FEEDBACK_SCORE: Record<WorkoutFeedback, number> = { poor: -1, average: 0, excellent: 1 };

// Most-recent-first. Length must match RECENCY_HISTORY_LENGTH.
const FEEDBACK_TREND_WEIGHTS = [0.5, 0.3, 0.2];

// Bucket the weighted-average score (range [-1, 1]) back into a tri-state
// rating so every existing consumer (the three FEEDBACK_* tables above and
// in weightEstimation.ts) stays unchanged.
const FEEDBACK_TREND_THRESHOLD = 1 / 3;

/**
 * Recency-weighted trend across the last few completed sessions' ratings,
 * NEWEST FIRST (same order as WorkoutContext.history). Sessions with no
 * rating yet (`feedback === null`, e.g. the user skipped the summary
 * screen's prompt) are dropped before weighting, not counted as a neutral
 * 'average' data point — they're missing data, not a rating. A single
 * available rating reproduces the pre-smoothing behavior exactly (it gets
 * the full weight, renormalized to 1). Returns null when there's no rated
 * session in the window at all (brand-new user, or every recent session
 * unrated).
 */
export function smoothFeedback(ratings: (WorkoutFeedback | null | undefined)[]): WorkoutFeedback | null {
  const rated = ratings.filter((r): r is WorkoutFeedback => r != null).slice(0, FEEDBACK_TREND_WEIGHTS.length);
  if (rated.length === 0) return null;

  let weightedSum = 0;
  let weightTotal = 0;
  rated.forEach((rating, i) => {
    const weight = FEEDBACK_TREND_WEIGHTS[i];
    weightedSum += weight * FEEDBACK_SCORE[rating];
    weightTotal += weight;
  });
  const score = weightedSum / weightTotal;

  if (score > FEEDBACK_TREND_THRESHOLD) return 'excellent';
  if (score < -FEEDBACK_TREND_THRESHOLD) return 'poor';
  return 'average';
}
