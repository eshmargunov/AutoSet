# CLAUDE.md

This file is an instruction guide for Claude Code, opencode, and other AI assistants working in this repository.

## About the project

See [PRODUCT.md](./docs/PRODUCT.md) for the product concept, target audience, and MVP feature list. See [DATABASE.md](./DATABASE.md) for the full entity/schema design. See [ALGORITHM.md](./ALGORITHM.md) for the workout-generation / exercise-selection algorithm design. See [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) for the design tokens, shared UI components, and the lint guardrail that enforces using them.

A mobile app for gym workouts. It allows users to:
- log workouts (exercises, sets, weight, reps)
- track progress and personal records (PRs)
- use a rest timer between sets
- view workout history and statistics

Platforms: Android (priority), iOS (later). Single codebase.

## Tech stack

- **Framework**: React Native + Expo (use the latest stable SDK available at the time of development)
- **Language**: TypeScript (strict mode, avoid `any` unless truly necessary)
- **Navigation**: expo-router (file-based routing — routes match the folder structure in `app/`)
- **Local DB**: expo-sqlite (with drizzle-orm on top for type-safe queries)
- **State**: Zustand for global UI state (do not store workout data in the store — the DB is the source of truth). First real usage: `src/store/restTimerStore.ts` (rest-timer countdown, ephemeral — needs to survive navigating from the workout screen to the exercise detail screen and back, which local component state can't do). Add further stores only when a screen has a similar cross-component/cross-navigation UI-state need, not preemptively.
- **Styling**: theme tokens (`src/theme/tokens.ts`: `colors`, `spacing`, `radii`, `typography`, `motion`, `opacity`, `controlSize`) applied via inline `style` props is the actual convention across every screen today — follow that pattern for new UI. See [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) for the full token reference and the shared `src/components/ui/*` primitives (a lint guardrail flags raw hex colors / font sizes / radii creeping back into that layer — see its §7). NativeWind is installed and configured but effectively unused (one component); don't invest further in NativeWind classes unless the team explicitly decides to migrate.
- **Charts**: react-native-gifted-charts (used for the per-exercise weight-trend line chart, see `src/features/progress`)
- **Images**: expo-image (`src/components/ExerciseAnimatedImage.tsx`), disk-cached (`cachePolicy="memory-disk"`) — needed because most exercise photos are loaded remotely, not bundled; see "Exercise images (Cloudflare R2)" below. Note `className` does **not** work on it (NativeWind only patches core RN host components) — use `style` with theme tokens.
- **Testing**: Jest + React Native Testing Library
- **Linting/formatting**: ESLint + Prettier

## Project structure

```
gym-app/
├── app/                    # Screens and routes (expo-router, file = route)
│   ├── (tabs)/              # Bottom tab navigation — Home + Exercises + Profile, no drawer
│   │   ├── index.tsx        # Home: start/resume workout + inline session history list
│   │   ├── exercises.tsx    # Exercises: searchable/filterable catalog of all exercises,
│   │   │                    # favorites toggle per row — see src/features/exercises
│   │   └── profile.tsx      # Profile: view/edit, workout count, language,
│   │                        # export history (JSON via the OS share sheet)
│   ├── workout/
│   │   ├── preview.tsx        # Read-only preview of the next auto-generated session
│   │   │                      # (exercises grouped by muscle group, targets, time estimate),
│   │   │                      # reached via Home's "View plan" link — creates no session
│   │   └── [id]/
│   │       ├── index.tsx         # Active/completed workout screen (exercise list + logging)
│   │       ├── add.tsx            # Search the full catalog and add extra exercises to the
│   │       │                      # in-progress session, beyond the auto-generated list
│   │       ├── summary.tsx       # Post-workout summary + feedback rating
│   │       └── exercise/[exerciseId].tsx  # Exercise detail (Instructions / History tabs, like/dislike)
│   ├── profile/
│   │   ├── equipment.tsx     # Equipment chip picker, pushed from the Profile screen
│   │   └── trends.tsx         # Cross-exercise progress dashboard (strength trend per
│   │                           # compound lift, weekly volume vs. MEV/MAV/MRV per muscle
│   │                           # group), pushed from the Profile screen — see src/features/progress
│   ├── onboarding.tsx        # First-launch profile setup
│   └── _layout.tsx          # Root layout
├── src/
│   ├── components/          # Reusable UI components (no business logic)
│   │   └── ui/                # Design-system primitives (Button, Card, Input, Chip, ...)
│   ├── features/            # Feature-based logic
│   │   ├── workout/           # session generation/scoring/swap, hooks, api.ts, types.ts
│   │   ├── profile/            # profile CRUD, validation, stats, history
│   │   │                        # export (JSON via the OS share sheet — see
│   │   │                        # "Current MVP status" below)
│   │   ├── onboarding/          # onboarding wizard state
│   │   ├── progress/             # per-exercise history/trend (exercise detail "History" tab) +
│   │   │                          # the cross-exercise trends dashboard (app/profile/trends.tsx):
│   │   │                          # strength trend per compound lift, weekly volume vs. landmarks
│   │   └── exercises/              # catalog query (search/filter/pagination), useExerciseCatalog,
│   │                                # ExerciseFilterSheet — powers app/(tabs)/exercises.tsx.
│   │                                # Its favorite heart reads/writes exercisePreferences
│   │                                # ('liked') via workout/hooks/useLikedExercises — the same
│   │                                # signal as the exercise detail screen's "Recommend more"
│   │                                # button, not a separate table
│   ├── db/                  # DB schema, migrations, drizzle client, seed
│   │   ├── schema.ts
│   │   ├── client.ts
│   │   ├── seed.ts            # runs enrichment + inserts at build/seed time
│   │   └── seed/                # enrichment.ts + generated seed data / image map
│   ├── constants/            # Constants (e.g. enum option lists for pickers)
│   ├── store/                 # Zustand stores — ephemeral cross-screen UI state only (e.g. restTimerStore.ts)
│   ├── theme/                 # Design tokens: colors, spacing, radii — see "Styling" above
│   ├── i18n/                 # i18next setup + locales/en, locales/ru translation JSON
│   └── utils/                 # General-purpose utilities (e.g. notifications.ts)
├── drizzle/                    # Generated SQL migrations + snapshots (drizzle-kit)
├── scripts/                     # One-off/build-time scripts (generate-exercise-seed.mjs,
│                                 # upload-remote-images.mjs — see "Exercise images" below)
├── assets/                    # Icons, images, fonts. exercises/ holds all 1457 photos on disk,
│                                 # but only the priority-3 staples are actually require()'d into
│                                 # the app bundle — see "Exercise images" below
├── __tests__/                  # Tests
├── app.json                    # Expo config
├── package.json
├── tsconfig.json
└── CLAUDE.md
```

## Code conventions

- Components — functional, with typed props (`type Props = {...}`)
- Component files: `PascalCase.tsx`, hooks: `useCamelCase.ts`
- Always type the return values of hooks and DB functions
- Do not put business logic in screen components — extract it into `src/features/*/hooks`
- DB access only through the `api.ts` layer inside a feature — components must not call drizzle directly
- Any new DB table requires a migration — never edit `schema.ts` without one
- Comments and commits — in English (keep a consistent style within a single PR)

## Exercise images (Cloudflare R2)

Exercise photos are split between the app bundle and remote hosting to keep
APK size down (see ROADMAP.md's 2026-07-19 entry for the full investigation
— went from 146MB to ~40MB real per-device download):

- **Bundled locally** (`require()`, always offline): only the 45 curated
  "staple" exercises — `STAPLES` in `src/db/seed/enrichment.ts`, priority 3.
- **Hosted remotely** (Cloudflare R2, `{ uri }`): the other ~828 exercises
  (priority 1-2, the long tail). Loaded via `expo-image` with
  `cachePolicy="memory-disk"` (`src/components/ExerciseAnimatedImage.tsx`) —
  fetched over the network on first view, then cached to disk. This is a
  deliberate, scoped exception to the "must work fully offline" rule below,
  not an oversight — see that rule for what it means in practice.
- `scripts/generate-exercise-seed.mjs` decides the local/remote split at
  seed-generation time (duplicates `classifyPriority`/`STAPLES` from
  `enrichment.ts` — same pattern as its pre-existing `isPooled` duplication,
  kept in sync manually) and bakes the public R2 base URL into the committed
  `src/db/seed/imageMap.generated.ts`. Regenerating the seed
  (`npm run seed:fetch`) needs `R2_PUBLIC_BASE_URL` in `.env.local`
  (gitignored) to produce the remote split — without it, everything falls
  back to bundling locally (safe default, just a larger APK).
- `npm run upload:remote-images` (`scripts/upload-remote-images.mjs`) uploads
  the priority 1-2 files to the R2 bucket. It reads filenames straight out of
  the already-generated `imageMap.generated.ts` rather than re-deriving
  priority, so it's always in sync with what the app actually references.
  Needs `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
  `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` in `.env.local`.
- EAS cloud builds get `R2_PUBLIC_BASE_URL` from an EAS project environment
  variable (plaintext, set across production/preview/development) rather
  than `.env.local`, since `eas-build-post-install` re-runs
  `generate-exercise-seed.mjs` on every cloud build.

## How to run the project

```bash
npm install
npx expo start          # start dev server
npx expo run:android    # build and run on Android
```

## Testing

```bash
npm run test        # unit tests
npm run lint         # linter check
npm run typecheck    # type check
```

## Release versioning

- **Android `versionCode`** (the native build number) is fully automatic —
  `eas.json`'s `cli.appVersionSource: "remote"` plus `autoIncrement: true`
  on the `production`/`rustore` build profiles means EAS bumps it on every
  cloud build (e.g. 1 → 2 → 3 across the RuStore builds on 2026-08-16).
  Never hand-edit a build number anywhere — there is no local one to edit.
- **Semantic `version`** (`app.json`'s `"version"` field, e.g. `1.0.0`) is
  the one piece that *is* manual — bump it before cutting a real release
  build (`production` or `rustore` profile), following semver: patch for
  bug fixes, minor for new user-facing features, major for
  breaking/redesign changes. It is independent of `versionCode`; EAS never
  touches it.
- The in-app version footer on the Profile screen (bottom of
  `app/(tabs)/profile.tsx`, via `expo-application`'s
  `nativeApplicationVersion`/`nativeBuildVersion`) always reflects whatever
  was actually baked into the running build — it reads the native values
  directly rather than a hardcoded string, so it can't drift out of sync.

## Important rules for the agent

1. Before adding a new library — check whether something similar already exists in the project
2. Do not use native modules that require manual changes to the `android/` or `ios/` folders (the project uses the managed Expo workflow) — if unavoidable, explicitly warn the user
3. The app must work fully offline — do not make core functionality (workouts/history) dependent on network access. **Scoped exception**: exercise photos for priority 1-2 exercises load from Cloudflare R2 over the network on first view (see "Exercise images" above) — this was a deliberate trade-off for APK size, not a violation to "fix". Don't extend the exception to anything else (workout logging, history, rest timer, etc. all stay fully offline)
4. When adding a screen — immediately wire it into navigation and verify route types
5. DB schema changes — always accompany with a migration, never break existing user data
6. Follow the folder structure above — do not create arbitrary new top-level directories without good reason
7. Muscle-group rotation is **Push / Pull / Legs**, cycled by session order, and a
   session is always **5–7 exercises total** — never a fixed count per muscle
   group. Both rules live in `src/features/workout/rotation.ts` and
   `distributeExerciseCounts()` in `src/features/workout/scoring.ts`
   respectively; see [ALGORITHM.md](./ALGORITHM.md) §1a for the rationale. Do
   not reintroduce a hardcoded per-group exercise count — that's what
   produced 4/8/14-exercise sessions before this was fixed.
   **Both rules are scoped to the default `rotation` plan.** A user on
   `users.workoutMode = 'full_body'` (Profile > Training toggle) gets one
   whole-body session built from `FULL_BODY_SLOTS` — six compound
   movement-pattern slots plus a ranked residual queue, fixed budget
   `FULL_BODY_SESSION_EXERCISES = 9`, no rotation at all. See
   [ALGORITHM.md](./ALGORITHM.md) §1i. When touching session generation,
   check both paths: `buildRotationComposition` and
   `buildFullBodyComposition` in `src/features/workout/api.ts` (they share
   `assembleComposition` for targets/display grouping). Label a session with
   `sessionPlanKey(session)`, never `matchRotationKey` alone — a full-body
   session's muscle groups overlap all three rotation entries equally and
   would render as "Push".

## Current MVP status

- [x] Navigation scaffold
- [x] Exercise database
- [x] Create/run a workout
- [x] Workout preview — a "View plan" link on the Home card's quiet
      second action (2026-08-09) opens `app/workout/preview.tsx`: the next
      auto-generated session, read-only, grouped by muscle group with target
      sets/reps and a time estimate — before any session/DB row exists.
      "Start workout" (there or the card's primary button) is still the only
      thing that creates one. `previewWorkoutSession` in
      `src/features/workout/api.ts` shares its selection code with
      `startWorkoutSession` (`buildSessionComposition`) and hands back the
      exact composition it displayed; starting from the preview passes that
      composition through rather than letting `startWorkoutSession`
      reselect — exercise picking samples with `Math.random`, so a second
      independent call is not guaranteed to agree with what was shown.
      `useWorkoutPreview` (`src/features/workout/hooks`).
- [x] Remove an exercise from the in-progress workout (2026-09-19) —
      long-press on any exercise on the active workout screen (an "Up
      next"/"Completed" row, or the active exercise's title) opens a
      native confirm; confirming deletes that `workoutExercises` row and
      its logged sets (`removeWorkoutExercise` in
      `src/features/workout/api.ts`, via `useWorkoutSession.removeExercise`).
      Long-press was chosen because tap is already spent on those rows
      (jump to exercise / open detail). Session-local only — it doesn't
      touch `exercisePreferences`, unlike the detail screen's "Don't
      suggest again". The last remaining exercise can't be removed (the
      screen explains why; the API throws as a backstop), so a session
      never finishes into an empty history row. `ListRow` gained an
      `onLongPress` prop for this.
- [x] Full-body plan toggle (2026-10-04) — "Workout plan" segmented
      control in Profile > Training switches `users.workoutMode` between
      `rotation` (Push/Pull/Legs, the default) and `full_body`: every
      session then covers the whole body, 9 exercises, built from
      movement-pattern slots (`FULL_BODY_SLOTS` in
      `src/features/workout/rotation.ts`) rather than an even per-muscle
      split, which can't allocate 12 muscle tags across a 5–7 budget. For
      lifters training ~once a week, where the rotation means each muscle
      group waits three weeks. Applies to **new sessions only** — each
      session stores its plan (`workout_sessions.mode`), which is also what
      lets history label it correctly and lets the PPL cycle resume
      untouched when the toggle goes back. Deliberately suppresses the
      under-MEV +1 set bonus (9 exercises already carry the volume) and the
      exactly-2-staples quota (it would swap the big compounds out). See
      [ALGORITHM.md](./ALGORITHM.md) §1i.
- [x] Save history
- [x] Progress view — per-exercise history/trend on the exercise detail screen's
      "History" tab (not a standalone Progress *tab* — that was tried and
      dropped, see PRODUCT.md), plus a cross-exercise **Progress trends**
      screen (2026-08-09) pushed from Profile: estimated-1RM trend per
      compound lift and weekly volume vs. MEV/MAV/MRV per muscle group,
      reshaping data the deload system (ALGORITHM.md §1g/§1h) already
      computes from real logs instead of collapsing it into a single
      recommend/don't-recommend banner. `app/profile/trends.tsx`,
      `src/features/progress`.
- [x] Rest timer — auto-starts after each logged set (`src/features/workout/hooks/useRestTimer.ts`
      + `src/store/restTimerStore.ts`), floating bar with +15s/skip
      (`src/components/ui/RestTimerBar.tsx`)
- [x] Local notifications — scoped to the rest timer for now, not a general
      notification system. `src/utils/notifications.ts`, `expo-notifications`.
      A rest occupies **one** tray slot start to finish: a silent "Rest until
      HH:MM" card is posted when rest begins, and the scheduled "Rest is over"
      notification is posted under the *same identifier*, so Android replaces
      it in place. That replacement is the only thing that can update the tray
      while the app is backgrounded (no JS runs then) — don't give the two
      notifications separate identifiers. The end notification is suppressed
      in the foreground (the in-app bar already shows completion), which is
      why `restTimerStore` clears the tray itself on foreground completion.
      There is deliberately **no live countdown** in the notification: a
      managed Expo app can't tick one without a running JS engine.
- [x] Exercises tab — third bottom tab: searchable/filterable catalog of all
      750 exercises (873 in the raw dataset minus 123 removed for being
      strongman/olympic-lifting/technically-complex, see ALGORITHM.md §6
      item 1; search box, muscle/equipment/category filter sheet,
      favorites), tapping a row reuses the existing exercise detail screen
      rather than duplicating it. `app/(tabs)/exercises.tsx`,
      `src/features/exercises`. Favoriting is the same signal as the
      detail screen's "Recommend more" (`exercisePreferences.liked`, see
      `src/features/workout/hooks/useLikedExercises.ts`), not a separate
      bookmark list.
- [x] Export workout history (2026-08-15, revised same day) — one-tap
      "Export history" button on the Profile screen, below "Delete profile":
      builds a JSON backup of every completed session (muscle groups,
      exercises, sets — `getWorkoutHistoryExport` in
      `src/features/workout/api.ts`) and hands it to the OS share sheet
      (`expo-sharing`), so the user picks whichever app to send it through
      (mail, Drive, messenger, ...) — no backend or email-sending service in
      this project (nor should there be one added just for this; see rule 2
      above on managed-workflow native modules), so this is the only way to
      get data out of the app without a server component. If no share
      target exists, `Sharing.isAvailableAsync()` fails fast with an inline
      error. This is a voluntary, user-triggered export, not a rule 3
      offline violation: every other history/workout feature still works
      fully offline, and this one degrades to a clear error rather than
      silently requiring network. First shipped as an email-only flow via
      `expo-mail-composer`'s mail compose UI (recipient typed into a modal),
      but that consistently failed to attach the file on a real Android
      device with "Не удалось прикрепить файл" — `composeAsync` on Android
      is fire-and-forget (resolves once the intent is dispatched, not once
      Gmail has actually read the file), and the code was deleting the temp
      attachment right after that resolved, deleting it out from under
      Gmail's own read. Replaced same-day with the simpler share-sheet
      flow, which also sidesteps the race: the export file
      (`historyExportFile.ts`, fixed filename, overwritten per export — same
      pattern as `avatarStorage.ts`'s per-user avatar file) is deliberately
      never deleted by the app, left for the OS to reclaim from the cache
      dir. `src/features/profile/hooks/useHistoryExport.ts`,
      `src/features/profile/historyExport.ts` (pure payload-shaping logic —
      kept free of `expo-file-system` imports on purpose, so it stays
      unit-testable, unlike `historyExportFile.ts` which actually writes the
      file).

See [ROADMAP.md](./ROADMAP.md) for the full stage-by-stage breakdown (what's
actually been verified end-to-end vs. just scaffolded).
