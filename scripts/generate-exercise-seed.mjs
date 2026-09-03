#!/usr/bin/env node
// Regenerates src/db/seed/data.generated.ts and src/db/seed/imageMap.generated.ts,
// and downloads exercise preview images into assets/exercises/.
// Re-run this if the upstream free-exercise-db dataset changes.

import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const DATASET_URL =
  'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json';
const IMAGE_BASE_URL = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises';
const IMAGES_DIR = path.join(ROOT, 'assets', 'exercises');
const DATA_OUT = path.join(ROOT, 'src', 'db', 'seed', 'data.generated.ts');
const IMAGE_MAP_OUT = path.join(ROOT, 'src', 'db', 'seed', 'imageMap.generated.ts');
// Records which upstream image path each cached file was fetched from, so a
// stale/mismatched local file (e.g. one fetched under an old, since-corrected
// dataset entry) gets refetched instead of being trusted forever just because
// something already exists at that filename — this bit us for real: a local
// dev build had Barbell_Full_Squat's photo baked in from an old fetch and
// kept reusing it across every reseed since the file was never re-verified.
const MANIFEST_PATH = path.join(IMAGES_DIR, '.manifest.json');

const TARGET_SETS_DEFAULT = 3;
const TARGET_REPS_DEFAULT = 10;
const CONCURRENCY = 20;
// Detail screen renders frames at `w-full h-56` — 720px covers ~2x pixel
// density on a typical ~360dp-wide phone without shipping full-res source
// frames the UI never displays at that size.
const IMAGE_WIDTH = 720;
const IMAGE_QUALITY = 75;

// Mirrors classifyExclusion() in src/db/seed/enrichment.ts (the auto-selection
// pool gate). Duplicated here — rather than imported — because this script
// runs as plain Node ESM against extensionless TS imports it can't resolve.
// Keep in sync if enrichment.ts's exclusion rules change.
const EXCLUDE_CATEGORIES = new Set([
  'stretching', 'cardio', 'plyometrics', 'strongman', 'olympic weightlifting',
]);
const TECHNICAL_NAME = [
  'clean', 'snatch', 'jerk', 'muscle up', 'muscle_up', 'turkish', 'get-up', 'get_up',
];
const ODD_OBJECT_NAME = [
  'sled', 'rope_climb', 'rope climb', 'atlas', 'tire_flip', 'tire flip', 'keg',
  'log_lift', 'log lift', 'yoke', 'sandbag', 'farmer', 'prowler', 'wheelbarrow',
  'rickshaw', 'conans', 'circus_bell', 'power_stairs', 'axle',
];
const PARTNER_REQUIRED = new Set([
  'Prone_Manual_Hamstring',
  'Standing_Towel_Triceps_Extension',
]);

function has(name, kw) {
  const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}`).test(name);
}

function isPooled(e) {
  const n = e.name.toLowerCase();
  if (EXCLUDE_CATEGORIES.has(e.category)) return false;
  if (TECHNICAL_NAME.some((k) => has(n, k))) return false;
  if (ODD_OBJECT_NAME.some((k) => has(n, k))) return false;
  if (PARTNER_REQUIRED.has(e.id) || has(n, 'manual')) return false;
  return true;
}

// Mirrors classifyPriority()/STAPLES in src/db/seed/enrichment.ts (see the
// comment above for why this is duplicated rather than imported). Only used
// here to decide which exercise images get bundled locally (priority 3) vs.
// served remotely from R2 (priority 1-2) — keep in sync if enrichment.ts's
// priority rules change. Last synced 2026-07-25 (human-review pass — see
// ALGORITHM.md §6 item 1, plus abs joining the Push rotation slot):
// 'bands' dropped from KEEP_EQUIPMENT, Barbell_Glute_Bridge/
// Front_Barbell_Squat removed from STAPLES, Hyperextensions_Back_Extensions
// and Hanging_Leg_Raise added. Note: this script does not mirror
// enrichment.ts's classifyExclusion changes (accommodating-resistance/
// kettlebell-flow/curated exclusions) — isPooled() below is stricter than
// necessary for those ids now, meaning they still get a wasted "_end" frame
// fetch on `seed:fetch`, but that's a minor inefficiency, not a correctness
// issue (they still classify as priority 1-2 either way and get bundled
// remotely).
const STAPLES = new Set([
  'Barbell_Bench_Press_-_Medium_Grip', 'Dumbbell_Bench_Press', 'Incline_Dumbbell_Press',
  'Barbell_Incline_Bench_Press_-_Medium_Grip', 'Pushups', 'Dips_-_Chest_Version',
  'Hanging_Leg_Raise',
  'Barbell_Deadlift', 'Bent_Over_Barbell_Row', 'Bent_Over_Two-Dumbbell_Row', 'Pullups',
  'Chin-Up', 'Wide-Grip_Lat_Pulldown', 'Seated_Cable_Rows', 'One-Arm_Dumbbell_Row',
  'Hyperextensions_Back_Extensions',
  'Seated_Barbell_Military_Press', 'Standing_Military_Press', 'Seated_Dumbbell_Press',
  'Dumbbell_Shoulder_Press', 'Side_Lateral_Raise', 'Face_Pull', 'Reverse_Flyes',
  'Barbell_Squat', 'Barbell_Full_Squat', 'Leg_Press',
  'Dumbbell_Lunges', 'Leg_Extensions',
  'Romanian_Deadlift', 'Stiff-Legged_Barbell_Deadlift', 'Lying_Leg_Curls', 'Seated_Leg_Curl',
  'Barbell_Hip_Thrust',
  'Barbell_Curl', 'Dumbbell_Bicep_Curl', 'Hammer_Curls', 'EZ-Bar_Curl',
  'Close-Grip_Barbell_Bench_Press', 'Triceps_Pushdown', 'Dips_-_Triceps_Version',
  'Lying_Triceps_Press', 'Cable_Rope_Overhead_Triceps_Extension', 'Seated_Triceps_Press',
  'Standing_Calf_Raises', 'Seated_Calf_Raise',
]);
const KEEP_EQUIPMENT = new Set([
  'barbell', 'dumbbell', 'cable', 'machine', 'body only', 'e-z curl bar', 'kettlebells',
]);
const TECHNICAL_KB = ['jerk', 'snatch', 'clean', 'turkish', 'pirate', 'seesaw', 'see-saw', 'windmill'];

function classifyPriority(e) {
  if (STAPLES.has(e.id)) return 3;
  const n = e.name.toLowerCase();
  const technical = has(n, 'kettlebell') && TECHNICAL_KB.some((k) => has(n, k));
  if (e.category === 'strongman' || e.category === 'olympic weightlifting') return 1;
  if (technical || e.level === 'expert') return 1;
  if (e.category !== 'strength' && e.category !== 'powerlifting') return 1;
  if (e.equipment === 'other' && has(n, 'sled')) return 1;
  if (e.equipment && KEEP_EQUIPMENT.has(e.equipment)) return 2;
  return 1;
}

// Public base URL of the R2 bucket priority-1 images are uploaded to (see
// scripts/upload-remote-images.mjs). Not a secret — safe to bake as a literal
// into the committed imageMap.generated.ts. Falls back to bundling everything
// locally (previous behavior) when unset, e.g. in an environment that hasn't
// configured it yet.
try {
  process.loadEnvFile(path.join(ROOT, '.env.local'));
} catch {
  // no .env.local — fine, REMOTE_BASE_URL below just stays undefined
}
const REMOTE_BASE_URL = process.env.R2_PUBLIC_BASE_URL;

const RETRY_COUNT = 4;
const RETRY_DELAY_MS = 1000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// raw.githubusercontent.com occasionally 503s under the concurrent load this
// script generates (seen in EAS builds fetching ~1450 images at once) —
// retry transient failures with backoff instead of aborting the whole build.
async function fetchWithRetry(url) {
  let lastErr;
  for (let attempt = 0; attempt <= RETRY_COUNT; attempt++) {
    if (attempt > 0) await sleep(RETRY_DELAY_MS * 2 ** (attempt - 1));
    try {
      const res = await fetch(url);
      if (res.ok) return res;
      if (res.status >= 400 && res.status < 500) return res; // not retryable
      lastErr = new Error(`Failed to fetch ${url}: ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

async function downloadImage(url, dest) {
  const res = await fetchWithRetry(url);
  if (!res.ok) throw new Error(`Failed to download ${url}: ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  const webp = await sharp(buffer)
    .resize({ width: IMAGE_WIDTH, withoutEnlargement: true })
    .webp({ quality: IMAGE_QUALITY })
    .toBuffer();
  await writeFile(dest, webp);
}

async function runWithConcurrency(items, limit, worker) {
  const queue = [...items];
  const workers = Array.from({ length: limit }, async () => {
    while (queue.length) {
      const item = queue.shift();
      await worker(item);
    }
  });
  await Promise.all(workers);
}

async function main() {
  console.log('Fetching dataset...');
  const res = await fetchWithRetry(DATASET_URL);
  if (!res.ok) throw new Error(`Failed to fetch dataset: ${res.status}`);
  const rawExercises = await res.json();

  // Upstream ships some entries with an empty `images: []` (three Kettlebell
  // Halo/Overhead variants appeared that way on 2026-09-03, growing the
  // dataset 873 -> 876 and breaking the EAS build: `images[0]` came through
  // as undefined, so the downloader requested .../exercises/undefined and
  // 404'd). An imageless exercise can't be seeded anyway — `previewImagePath`
  // is NOT NULL in schema.ts and getExerciseImages() below assumes a start
  // frame — so drop them here rather than guarding each use downstream.
  const exercises = rawExercises.filter((e) => e.images?.[0]);
  const skipped = rawExercises.filter((e) => !e.images?.[0]);
  if (skipped.length) {
    console.warn(
      `Skipping ${skipped.length} exercise(s) with no upstream image: ` +
        skipped.map((e) => e.id).join(', '),
    );
  }

  const muscleNames = new Set();
  for (const e of exercises) {
    for (const m of e.primaryMuscles ?? []) muscleNames.add(m);
    for (const m of e.secondaryMuscles ?? []) muscleNames.add(m);
  }
  const sortedMuscles = [...muscleNames].sort();
  const muscleIds = new Map(sortedMuscles.map((name, i) => [name, i + 1]));

  const muscleGroupsSeed = sortedMuscles.map((name, i) => ({ id: i + 1, name }));

  const exercisesSeed = exercises.map((e) => ({
    id: e.id,
    name: e.name,
    category: e.category,
    equipment: e.equipment ?? null,
    level: e.level,
    force: e.force ?? null,
    mechanic: e.mechanic ?? null,
    instructions: e.instructions ?? [],
    previewImagePath: e.images[0],
    targetSetsDefault: TARGET_SETS_DEFAULT,
    targetRepsDefault: TARGET_REPS_DEFAULT,
  }));

  // Keyed by exerciseId+muscleGroupId (the table's own primary key) since a
  // handful of dataset entries list the same muscle in both primaryMuscles
  // and secondaryMuscles, which would otherwise produce a duplicate-PK row
  // and abort the seed insert. Primary wins if a muscle appears in both.
  const exerciseMusclesMap = new Map();
  for (const e of exercises) {
    for (const m of e.primaryMuscles ?? []) {
      const key = `${e.id}|${muscleIds.get(m)}`;
      exerciseMusclesMap.set(key, { exerciseId: e.id, muscleGroupId: muscleIds.get(m), role: 'primary' });
    }
    for (const m of e.secondaryMuscles ?? []) {
      const key = `${e.id}|${muscleIds.get(m)}`;
      if (!exerciseMusclesMap.has(key)) {
        exerciseMusclesMap.set(key, { exerciseId: e.id, muscleGroupId: muscleIds.get(m), role: 'secondary' });
      }
    }
  }
  const exerciseMusclesSeed = [...exerciseMusclesMap.values()];

  // Every exercise ships a start frame (images[0]); only pooled ones (used by
  // auto-selection — see isPooled) also get their end frame (images[1]),
  // since it exists purely to animate the detail screen for exercises the
  // generator can actually select into a workout.
  await mkdir(IMAGES_DIR, { recursive: true });
  let manifest = {};
  try {
    manifest = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
  } catch {
    // no manifest yet (first run, or pre-existing assets/exercises/ predates
    // this check) — treat everything as needing a fresh fetch below
  }

  const downloadJobs = exercises.flatMap((e) => {
    const jobs = [{
      key: `${e.id}:start`,
      sourcePath: e.images[0],
      url: `${IMAGE_BASE_URL}/${e.images[0]}`,
      dest: path.join(IMAGES_DIR, `${e.id}.webp`),
    }];
    if (isPooled(e) && e.images[1]) {
      jobs.push({
        key: `${e.id}:end`,
        sourcePath: e.images[1],
        url: `${IMAGE_BASE_URL}/${e.images[1]}`,
        dest: path.join(IMAGES_DIR, `${e.id}_end.webp`),
      });
    }
    return jobs;
  });

  const nextManifest = Object.fromEntries(downloadJobs.map((job) => [job.key, job.sourcePath]));
  const jobsToFetch = downloadJobs.filter(
    (job) => !existsSync(job.dest) || manifest[job.key] !== job.sourcePath,
  );
  console.log(
    `Downloading ${jobsToFetch.length} of ${downloadJobs.length} frames into ${IMAGES_DIR} ` +
      `(${downloadJobs.length - jobsToFetch.length} already up to date)...`,
  );
  await runWithConcurrency(jobsToFetch, CONCURRENCY, (job) => downloadImage(job.url, job.dest));
  await writeFile(MANIFEST_PATH, JSON.stringify(nextManifest, null, 2));

  await mkdir(path.dirname(DATA_OUT), { recursive: true });

  const dataSource = `// Generated by scripts/generate-exercise-seed.mjs — do not edit by hand.
import type { exerciseMuscles, exercises, muscleGroups } from '../schema';

type MuscleGroupSeed = typeof muscleGroups.$inferInsert;
type ExerciseSeed = typeof exercises.$inferInsert;
type ExerciseMuscleSeed = typeof exerciseMuscles.$inferInsert;

export const muscleGroupsSeed: MuscleGroupSeed[] = ${JSON.stringify(muscleGroupsSeed, null, 2)};

export const exercisesSeed: ExerciseSeed[] = ${JSON.stringify(exercisesSeed, null, 2)};

export const exerciseMusclesSeed: ExerciseMuscleSeed[] = ${JSON.stringify(exerciseMusclesSeed, null, 2)};
`;
  await writeFile(DATA_OUT, dataSource);

  // A switch (rather than one big object literal) so that require()-ing
  // this module doesn't eagerly resolve and construct arrays for every
  // exercise's image assets on first load — only the matched case's
  // requires actually execute. That first load happens whenever the
  // exercise-detail screen route is first required (expo-router
  // lazy-requires route modules on first navigation), so an eager map was a
  // multi-hundred-require stall right when the user opened any exercise's
  // detail screen.
  // Priority 1-2 exercises are served remotely from R2 instead of bundled;
  // only the priority-3 staples ship locally — see ALGORITHM.md discussion /
  // the APK-size investigation this came out of. Falls back to require()
  // when REMOTE_BASE_URL isn't configured.
  const frameSource = (filename, remote) =>
    remote
      ? JSON.stringify({ uri: `${REMOTE_BASE_URL}/${filename}` })
      : `require('../../../assets/exercises/${filename}')`;

  const imageMapCases = exercises
    .map((e) => {
      const remote = Boolean(REMOTE_BASE_URL) && classifyPriority(e) <= 2;
      const frames = [frameSource(`${e.id}.webp`, remote)];
      if (isPooled(e) && e.images[1]) {
        frames.push(frameSource(`${e.id}_end.webp`, remote));
      }
      return `    case ${JSON.stringify(e.id)}:\n      return [${frames.join(', ')}];`;
    })
    .join('\n');
  const imageMapSource = `// Generated by scripts/generate-exercise-seed.mjs — do not edit by hand.
import type { ImageSource } from 'expo-image';

// One frame for exercises outside the auto-selection pool, two (start, end)
// for pooled ones — the second frame drives the detail screen's animation.
// Priority-1 exercises resolve to a remote { uri } served from R2 rather
// than a local require() — see R2_PUBLIC_BASE_URL / upload-remote-images.mjs.
export function getExerciseImages(exerciseId: string): ImageSource[] | undefined {
  switch (exerciseId) {
${imageMapCases}
    default:
      return undefined;
  }
}
`;
  await writeFile(IMAGE_MAP_OUT, imageMapSource);

  console.log(
    `Done: ${exercisesSeed.length} exercises, ${muscleGroupsSeed.length} muscle groups, ${exerciseMusclesSeed.length} exercise-muscle links.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
