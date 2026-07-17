# CLAUDE.md

This file is an instruction guide for Claude Code, opencode, and other AI assistants working in this repository.

## About the project

See [PRODUCT.md](./docs/PRODUCT.md) for the product concept, target audience, and MVP feature list. See [DATABASE.md](./DATABASE.md) for the full entity/schema design. See [ALGORITHM.md](./ALGORITHM.md) for the workout-generation / exercise-selection algorithm design.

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
- **Styling**: theme tokens (`src/theme/tokens.ts`: `colors`, `spacing`, `radii`) applied via inline `style` props is the actual convention across every screen today — follow that pattern for new UI. NativeWind is installed and configured but effectively unused (one component); don't invest further in NativeWind classes unless the team explicitly decides to migrate.
- **Charts**: react-native-gifted-charts (used for the per-exercise weight-trend line chart, see `src/features/progress`)
- **Testing**: Jest + React Native Testing Library
- **Linting/formatting**: ESLint + Prettier

## Project structure

```
gym-app/
├── app/                    # Screens and routes (expo-router, file = route)
│   ├── (tabs)/              # Bottom tab navigation — Home + Profile only, no drawer
│   │   ├── index.tsx        # Home: start/resume workout + inline session history list
│   │   └── profile.tsx      # Profile: view/edit, workout count, language
│   ├── workout/[id]/
│   │   ├── index.tsx         # Active/completed workout screen (exercise list + logging)
│   │   ├── summary.tsx       # Post-workout summary + feedback rating
│   │   └── exercise/[exerciseId].tsx  # Exercise detail (Instructions / History tabs, like/dislike)
│   ├── onboarding.tsx        # First-launch profile setup
│   └── _layout.tsx          # Root layout
├── src/
│   ├── components/          # Reusable UI components (no business logic)
│   │   └── ui/                # Design-system primitives (Button, Card, Input, Chip, ...)
│   ├── features/            # Feature-based logic
│   │   ├── workout/           # session generation/scoring/swap, hooks, api.ts, types.ts
│   │   ├── profile/            # profile CRUD, validation, stats
│   │   ├── onboarding/          # onboarding wizard state
│   │   └── progress/             # per-exercise history/trend (the exercise detail "History" tab)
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
├── scripts/                     # One-off/build-time scripts (e.g. generate-exercise-seed.mjs)
├── assets/                    # Icons, images, fonts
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

## Important rules for the agent

1. Before adding a new library — check whether something similar already exists in the project
2. Do not use native modules that require manual changes to the `android/` or `ios/` folders (the project uses the managed Expo workflow) — if unavoidable, explicitly warn the user
3. The app must work fully offline — do not make core functionality (workouts/history) dependent on network access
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

## Current MVP status

- [x] Navigation scaffold
- [x] Exercise database
- [x] Create/run a workout
- [x] Save history
- [x] Progress view — per-exercise history/trend on the exercise detail screen's
      "History" tab, not a standalone Progress tab (that tab was removed and
      folded in here — see PRODUCT.md)
- [x] Rest timer — auto-starts after each logged set (`src/features/workout/hooks/useRestTimer.ts`
      + `src/store/restTimerStore.ts`), floating bar with +15s/skip
      (`src/components/ui/RestTimerBar.tsx`)
- [x] Local notifications — scoped to the rest timer for now (fires if the
      app is backgrounded when the timer ends; suppressed in foreground since
      the in-app bar already shows completion), not a general notification
      system. `src/utils/notifications.ts`, `expo-notifications`.

See [ROADMAP.md](./ROADMAP.md) for the full stage-by-stage breakdown (what's
actually been verified end-to-end vs. just scaffolded).
