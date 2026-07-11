# Roadmap — Gym App

Tracks the overall project plan and current status. See [PRODUCT.md](./PRODUCT.md) (concept, screens, algorithm), [DATABASE.md](./DATABASE.md) (schema), and [CLAUDE.md](./CLAUDE.md) (stack, code conventions) for details behind each decision below.

## Stage 0 — Concept ✅ done

- Problem, target audience, value proposition — defined in PRODUCT.md
- Competitors — explicitly skipped for now, revisit later with real Google Play review data
- MVP feature list — defined
- Screens and navigation (5-screen main flow + onboarding + drawer menu with history/profile) — defined
- Exercise selection algorithm (MVP version: 2 random exercises per muscle group, excluding last 3 sessions) — defined
- Muscle group rotation (MVP version: fixed 3-way rotation — Back+Biceps / Chest+Triceps / Legs+Shoulders — cycled by session history, no user-defined schedule) — defined, replacing an earlier day-of-week schedule design that didn't hold up (a user isn't guaranteed to train on the days they picked)
- Data source decision: **free-exercise-db** (public domain), chosen specifically because the app is planned to have a paid version — an alternative dataset (hasaneyldrm/exercises-dataset) was considered and rejected due to unclear commercial rights on the underlying data and no media actually being shipped
- Database schema (8 entities) — defined in DATABASE.md

## Stage 1 — Tech stack ✅ done

- **React Native + Expo + TypeScript**, chosen specifically for LLM-coding-agent friendliness (Claude Code, opencode) — see CLAUDE.md for the full stack list (expo-router, expo-sqlite + drizzle, Zustand, NativeWind, etc.)

## Stage 2 — Project organization — partially done

- [x] CLAUDE.md, PRODUCT.md, DATABASE.md, README.md, .gitignore written
- [x] GitHub repository created (`eshmargunov/FitAi`, private)
- [ ] Files not yet pushed to the repository — still need to be copied in and committed manually (Claude has no push access to the user's GitHub account)
- [ ] GitHub Issues / Projects board for MVP feature tracking — not set up yet
- [ ] CI skeleton (GitHub Actions) — not set up yet
- [ ] LICENSE file — deferred (repo is private for now)
- [ ] Privacy policy stub — deferred until closer to Google Play submission

## Stage 3 — Design — not started

- [ ] Figma mockups / sketches for the 5 main screens + onboarding + drawer menu
- [ ] Color scheme, typography, icons

## Stage 4 — MVP development — in progress

Being built in Claude Code, pointed at the repo with all four markdown files already in place. Suggested order, based on what's already decided:

1. [x] Project scaffold (navigation, theme, empty screens) per CLAUDE.md structure
2. [x] DB setup: schema + migrations + seed script importing free-exercise-db into SQLite
3. [x] Onboarding flow (profile only — no weekly schedule setup, see note below) — verified working end-to-end on Android emulator
4. [x] Main workout flow: muscle group selection (automatic, history-based rotation) → loading → exercise list (with logging) → exercise detail → summary — verified end-to-end on Android emulator (rotation advances correctly across sessions, set logging, exercise detail, and summary all confirmed)
5. [x] Post-workout feedback (🙁 poor / 😐 average / 🙂 excellent) on the summary screen, persisted as `workout_sessions.feedback` (migration `0005_loose_blink.sql`), and used to autoregulate the *next* session: nudges exercise selection toward/away from compound movements, shifts target sets by ±1, and scales the starting-weight estimate by ±5–10% (see ALGORITHM.md §1b and PRODUCT.md "Session feedback & autoregulation"). Covered by unit tests in `__tests__/scoring.test.ts` and the new `__tests__/weightEstimation.test.ts`.
6. [ ] Drawer menu: workout history, profile
7. [ ] Rest timer, local notifications

Note: tech stack was bumped from Expo SDK 52 (as originally planned in CLAUDE.md-era) to SDK 57 partway through Stage 4, since that's what's actually current now — package versions in this repo reflect SDK 57, not the older baseline implied by earlier docs.

Note: the original onboarding design (item 3) included a weekly schedule step — assigning muscle groups to specific days of the week, backed by a `schedule` DB table. This was removed before Stage 4 item 4 was built: nothing guarantees a user actually trains on the days they picked, so the mapping broke the first time a session was skipped or moved. Replaced with a fully automatic, history-based muscle group rotation (see PRODUCT.md and DATABASE.md) — no schedule table, no onboarding step for it.

Note: while verifying item 4 end-to-end, found and fixed a seed-data bug — `scripts/generate-exercise-seed.mjs` generated a handful of duplicate `(exerciseId, muscleGroupId)` rows (same muscle listed in both `primaryMuscles` and `secondaryMuscles` for a few dataset entries), which violated the `exercise_muscles` primary key and silently aborted that part of seeding on every fresh install, leaving the exercise pool empty for every muscle group. Fixed by deduping in the generator (primary role wins) and regenerating `src/db/seed/data.generated.ts`.

Note: item 5 (post-workout feedback) is a deliberately small first step toward
the "adapting to fatigue" idea that was previously parked in PRODUCT.md's
backlog — a single self-reported rating rather than anything derived from
actual logged performance or wearables. See PRODUCT.md's updated "Non-MVP /
backlog" entry for what's still deferred beyond this.

## Stage 5 — Testing — partially done

- [x] Unit tests for the scoring/estimation layer (`scoring.ts`,
      `weightEstimation.ts`, `enrichment.ts`) — deterministic, DB-free, run via
      `npm run test`. Still open: any automated coverage for `workout/api.ts`
      itself (session creation, rotation, swap) — see ALGORITHM.md §6 item 5
      for why that's currently structurally hard under the Jest setup.

## Stage 6 — Publishing prep — not started

Note: paid version is planned — revisit Google Play monetization setup (in-app purchases / paid app listing) and make sure only free-exercise-db-derived content ships, per the licensing decision above.

## Stage 7 — Post-launch — not started

## Open decisions carried forward (not blocking, but worth revisiting)

- Equipment-availability filtering in the exercise algorithm — out of MVP
- Exercise substitution on the workout screen — out of MVP
- Fitness level influencing the selection algorithm — informational only in MVP
- Russian localization of exercise instructions — deferred; if pursued, translate free-exercise-db's own instructions rather than reusing any other dataset's translated text
- Workout selection algorithm — the fixed 3-way muscle group rotation (Back+Biceps / Chest+Triceps / Legs+Shoulders, cycled by session history) stays as the MVP default. Designing a smarter algorithm for how workouts are actually picked is deferred — to be discussed in a separate conversation.