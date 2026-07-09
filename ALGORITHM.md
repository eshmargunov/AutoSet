# FitAI — Workout Generation Algorithm (Design Note)

> Handoff / decision log so the design isn't lost. Written in English to match
> the project's agent-first documentation convention (`CLAUDE.md`, `PRODUCT.md`,
> `DATABASE.md`, `ROADMAP.md`). Captures the exercise-selection algorithm, its
> rationale, current status, and the concrete artifacts to reference.

---

## 1. The algorithm

### Core reframing

The original idea was "pick each exercise **either** randomly **or** by best
training effect." That's a false dichotomy. Both live on one continuum, so the
design collapses them into a single mechanism:

> **Score every candidate → sample proportional to `exp(score / T)`.**

Temperature `T` is the dial: large `T` ≈ uniform random, `T → 0` ≈ greedy
best-pick. Good exercises come up more often but not always, so variety survives
without being forced.

### The caveat that shapes everything

**Progressive overload is the primary driver of results — more than exercise
choice.** Aggressive rotation fights it: if every session swaps the movement,
the user can never add weight/reps on the same lift. So variety is dosed only
enough to (a) cover all sub-regions of a muscle and (b) avoid boredom — no more.
The old "exclude the last 3 sessions" hard rule is replaced by a **soft recency
penalty** that decays over the last few sessions and doesn't break on small pools.

### Scoring inputs

Relevance score per exercise combines:

- `priority` (1–3) — curated "how staple is this movement" (from enrichment).
- `mechanic` — compounds get a bonus and are ordered first in the session.
- recency — soft penalty if used in the last ~3 sessions (decaying).
- user signal — `+` for liked, exclusion for disliked/swapped-away.
- `goalFit` — strength favors compounds, endurance favors isolation, etc.
- `levelFit` — penalize exercises above the user's level.
- equipment — **hard filter** (`-Infinity`) when the equipment isn't available.

### Complementary second pick (MMR)

When picking 2 exercises per group, the second shouldn't duplicate the first.
Each pick maximizes **Maximal Marginal Relevance**:

```
mmr = λ · normalizedRelevance − (1 − λ) · maxSimilarityToAlreadyPicked
```

`similarity()` penalizes same `pattern` / `region` / `force` / shared muscles.
This is where "internet best-practice" coverage rules live implicitly — e.g.
back = one vertical pull + one horizontal pull; shoulders = press + side raise +
rear delt (deliberately kept as a staple because it's chronically under-trained);
hamstrings = one hip-hinge + one knee-flexion; calves = standing + seated.

### Session ordering

Compounds first, isolation after — standard and cheap.

### The three knobs

| Knob | Meaning | Default |
|------|---------|---------|
| `temperature` | randomness ↔ optimality | `0.2` |
| `lambda` | relevance ↔ within-group diversity | `0.7` |
| `priority` / `region` / `pattern` (data) | the "effectiveness" signal MMR & scoring read | from enrichment |

`temperature` is **scale-sensitive**: relevance is min-max normalized to `[0,1]`
inside MMR, so useful temperatures are small (~0.15–0.3). Change the
normalization → re-tune `temperature`.

---

## 2. Data source

- **free-exercise-db** (`yuhonas/free-exercise-db`, `dist/exercises.json`),
  ~**873 exercises**, public domain — cleared for the paid app.
- Ships: `name, force, level, mechanic, equipment, primaryMuscles,
  secondaryMuscles, category, instructions, images, id`.
- **Does NOT ship** `priority` / `region` / `pattern` → derived at seed time.
- Vocabulary gotchas confirmed against the real dataset:
  - `level` is `beginner | intermediate | **expert**` (NOT `advanced`).
  - `equipment` includes `null` and `"other"`.
  - `category` includes `strength, powerlifting, stretching, plyometrics,
    strongman, olympic weightlifting, cardio`.

---

## 2a. Pool exclusion (`excludeFromPool`)

The selection pool targets a general gym-goer training **solo**. Exercises stay
in the DB (detail pages / search still work) but are flagged out of automatic
selection via `excludeFromPool` + `excludeReason`. Rules (`classifyExclusion`):

- **Non-strength category** → out: `stretching, cardio, plyometrics, strongman,
  olympic weightlifting`. (Removes Atlas Stones, all olympic clean/snatch/jerk,
  and the partner medicine-ball throws in one stroke.)
- **Technical lifts by name** (even if tagged `strength`): `clean, snatch, jerk,
  muscle up, turkish, get-up`. Catches ~28 kettlebell cleans, `Dumbbell_Clean`,
  `Power_Clean`, `Muscle_Up`, etc.
- **Non-gym implements** among `strength`: `sled`, `rope climb` (+ belt-and-
  suspenders odd-object keywords).
- **Partner-required**: `Prone_Manual_Hamstring`, `Standing_Towel_Triceps_Extension`,
  and any name containing `manual`. Optional-spotter lifts (bench, military press)
  are deliberately **kept** — a spotter is safety, not a requirement.

Validated on the full dataset: **584/873 remain in pool**, 289 excluded
(254 category, 28 technical, 5 odd-object, 2 partner). All 45 staples survive.
Use `poolExercises(enriched)` to get the selectable set.

---

## 2b. Bugs found & fixed

- **`Level` type** — was `advanced`; free-exercise-db uses `expert`. Fixed in
  `scoring.ts`.
- **Substring keyword collision (important)** — pattern rules matched bare
  substrings, so `"machine"` contains `"chin"` → every *Machine* / *Smith
  Machine* press was mislabeled `vertical_pull`; `"flat"` contains `"lat"` → same.
  This corrupts `region`/`pattern` and therefore MMR similarity. Fixed with a
  word-boundary matcher (`has()` using `\b`) and by dropping the redundant `lat `
  keyword. 27 patterns corrected (e.g. `Smith_Machine_Close-Grip_Bench_Press`:
  `vertical_pull` → `close_grip_press`).
- **Untagged-pattern guard** — now scoped to pooled exercises in *patterned*
  muscle groups, so excluded oddballs and abs/forearms/neck don't inflate it.

---

## 3. What's done

- **Algorithm designed & implemented** — `scoring.ts`: weighted `scoreExercise`,
  `softmaxSample` (numerically stable), `pickForGroup` (MMR), `buildWorkout`.
  Type-checks under `--strict`.
- **Enrichment layer built & validated** — `enrichment.ts`: closed taxonomies
  (`REGIONS`, `PATTERNS`, `EXCLUDE_REASONS`), a curated `STAPLES` set (45 ids, all
  verified to exist in the dataset), a deterministic `classifyExercise`
  (priority/region/pattern **+ excludeFromPool/excludeReason**), plus
  `enrichAll`, `poolExercises`, and `assertEnrichment` (CI gate). Type-checks
  under `--strict`; runs clean end-to-end on the real dataset.
- **Pool-exclusion layer built & validated** (see §2a) — 584/873 selectable,
  289 excluded, all staples survive.
- **Substring-collision bug fixed** (see §2b) — word-boundary matcher; 27
  patterns corrected.
- **Validated against the full 873-row dataset:**
  - Region coverage: **100%** for supported groups.
  - Pattern: only **~14 exotic movements** end up `pattern: null` by design;
    they fall back to `force` + muscle overlap in `similarity()`.
  - Priority split: `3` → 45 staples, `2` → standard equipped strength work,
    `1` → everything else in-pool.

---

## 4. What's to do

- [x] **`Level` fix** (`advanced` → `expert`) — done in `scoring.ts`.
- [x] **Stricter filtering** — `excludeFromPool` covers non-strength categories,
      broadened technical filter (clean/snatch/jerk/muscle-up/get-up regardless of
      equipment), non-gym implements, and partner-required. Done in `enrichment.ts`.
- [x] **Substring-collision bug** — fixed with word-boundary matcher.
- [ ] **Schema:** add `priority` (int), `region` (text, null), `pattern` (text,
      null), `excludeFromPool` (bool), `excludeReason` (text, null) columns to
      `src/db/schema.ts`.
- [ ] **Wire enrichment into the seed script:**
      `enrichAll(raw)` → `assertEnrichment(rows)` (CI gate) → `db.insert`. Feed
      `poolExercises(...)` (not the raw table) into `buildWorkout`.
- [ ] **Human review** — eyeball the 45 staples and the `priority: 1` bucket, and
      skim the 289 excluded to confirm nothing useful was cut.
- [ ] **Recency vs dominance tuning** — a P3 staple can still repeat across a
      week (soft penalty < its base score). If repeats feel too frequent, raise
      `RECENCY_PENALTY` or `temperature`. Working as designed, just a dial.
- [ ] **Calibrate heuristics** — `goalFit` / `levelFit` are constant stubs.
- [ ] **Unit tests** — deterministic selection via injected `rng`.
- [ ] **(Optional)** — prune remaining `pattern: null` in-pool oddballs
      (e.g. `Neck_Press`, `Isometric_Wipers`); replace rule-based `similarity`
      with embeddings post-MVP.

**MVP scope reminder:** softmax sampling + `priority` + coverage (region/pattern)
+ equipment filter delivers ~80% of the value cheaply. Personalization is a
later phase.

---

## 5. Artifacts to reference

| File | Repo destination | Purpose |
|------|------------------|---------|
| `scoring.ts` | `src/features/workout/scoring.ts` | Scoring + softmax + MMR + `buildWorkout`. |
| `enrichment.ts` | `src/db/seed/enrichment.ts` | Taxonomy + `STAPLES` + exclusion rules + `classifyExercise` / `enrichAll` / `poolExercises` / `assertEnrichment`. |

### Wiring example (seed script)

```typescript
import { enrichAll, assertEnrichment } from './enrichment';
const enriched = enrichAll(rawExercises);
assertEnrichment(enriched);           // CI gate; logs pool 584/873 + exclusion breakdown
await db.insert(exercises).values(enriched); // store all, including excluded (flagged)
```

### Wiring example (generating a session)

```typescript
import { buildWorkout } from '@/features/workout/scoring';
import { poolExercises } from '@/db/seed/enrichment';

const selectable = poolExercises(allExercises); // drop excludeFromPool === true
const workout = buildWorkout(
  [
    { group: 'chest',   muscles: ['chest'],               count: 2 },
    { group: 'triceps', muscles: ['triceps'],             count: 2 },
    { group: 'back',    muscles: ['lats', 'middle back'], count: 2 },
  ],
  selectable,
  ctx,                                  // goal, level, equipment, history, likes, dislikes
  { temperature: 0.2, lambda: 0.7 },
);
```

### Open coupling note

`scoring.ts` re-declares the `region`/`pattern` types as `string`. If you want
strict typing end-to-end, centralize `Region` / `Pattern` / `Priority` (e.g. in
a shared `types.ts`) and import them in both modules.
