#!/usr/bin/env node
// One-off uploader for the priority-1 exercise images that
// generate-exercise-seed.mjs marks as remote ({ uri: ... }) instead of
// require()-ing. Reads the filenames straight out of the generated
// imageMap.generated.ts rather than re-deriving priority here too, so
// "which images are remote" has a single source of truth.
// Usage: run `npm run seed:fetch` first (with R2_PUBLIC_BASE_URL set) to
// regenerate imageMap.generated.ts, then `node scripts/upload-remote-images.mjs`.

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

try {
  process.loadEnvFile(path.join(ROOT, '.env.local'));
} catch {
  // no .env.local — fine, the required-env check below will report what's missing
}

const REQUIRED_ENV = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME', 'R2_PUBLIC_BASE_URL'];
for (const name of REQUIRED_ENV) {
  if (!process.env[name]) throw new Error(`Missing ${name} — set it in .env.local`);
}
const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID;
const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID;
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY;
const R2_BUCKET_NAME = process.env.R2_BUCKET_NAME;
const R2_PUBLIC_BASE_URL = process.env.R2_PUBLIC_BASE_URL;

const IMAGE_MAP = path.join(ROOT, 'src', 'db', 'seed', 'imageMap.generated.ts');
const IMAGES_DIR = path.join(ROOT, 'assets', 'exercises');
const CONCURRENCY = 10;

const s3 = new S3Client({
  region: 'auto',
  endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
});

// Compares content (R2's ETag is the MD5 of the object body for a plain PUT,
// same as S3) rather than just checking the key exists — an existence-only
// check would let a bad object uploaded once (e.g. from a locally mismatched
// file — see the analogous fix in generate-exercise-seed.mjs) stay wrong in
// the bucket forever, since nothing would ever re-upload over it.
async function remoteETag(key) {
  try {
    const res = await s3.send(new HeadObjectCommand({ Bucket: R2_BUCKET_NAME, Key: key }));
    return res.ETag?.replace(/"/g, '') ?? null;
  } catch (err) {
    if (err.$metadata?.httpStatusCode === 404) return null;
    throw err;
  }
}

async function uploadOne(filename) {
  const body = await readFile(path.join(IMAGES_DIR, filename));
  const localHash = createHash('md5').update(body).digest('hex');
  if ((await remoteETag(filename)) === localHash) {
    console.log(`skip (unchanged): ${filename}`);
    return;
  }
  await s3.send(
    new PutObjectCommand({ Bucket: R2_BUCKET_NAME, Key: filename, Body: body, ContentType: 'image/webp' }),
  );
  console.log(`uploaded: ${filename}`);
}

async function main() {
  const source = await readFile(IMAGE_MAP, 'utf8');
  const escapedBase = R2_PUBLIC_BASE_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`"uri":"${escapedBase}/([^"]+)"`, 'g');
  const filenames = new Set([...source.matchAll(re)].map((m) => m[1]));

  if (filenames.size === 0) {
    console.log(
      'No remote image references found in imageMap.generated.ts — nothing to upload. ' +
        'Did you run `npm run seed:fetch` after setting R2_PUBLIC_BASE_URL?',
    );
    return;
  }
  console.log(`Uploading ${filenames.size} files to R2 bucket "${R2_BUCKET_NAME}"...`);

  const queue = [...filenames];
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length) {
      const filename = queue.shift();
      await uploadOne(filename);
    }
  });
  await Promise.all(workers);
  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
