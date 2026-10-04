# Roadmap — AutoSet

Tracks the overall project plan and current status. See [PRODUCT.md](./PRODUCT.md) (concept, screens, algorithm), [DATABASE.md](./DATABASE.md) (schema), and [CLAUDE.md](./CLAUDE.md) (stack, code conventions) for details behind each decision below.

## Stage 0 — Concept ✅ done

> The bullets below capture the *original* concept-stage decisions as a
> historical record. Several were superseded during Stage 4 build-out — see
> Stage 4 items 4-6 and ALGORITHM.md §1/§1a for what actually shipped instead
> (navigation, rotation, and selection algorithm all changed from what's
> described here).

- Problem, target audience, value proposition — defined in PRODUCT.md
- Competitors — explicitly skipped for now, revisit later with real Google Play review data
- MVP feature list — defined
- Screens and navigation (5-screen main flow + onboarding + drawer menu with history/profile) — defined; **superseded**, see Stage 4 item 6 (built as two bottom tabs instead)
- Exercise selection algorithm (MVP version: 2 random exercises per muscle group, excluding last 3 sessions) — defined; **superseded**, see Stage 4 items 4-5 and ALGORITHM.md §1
- Muscle group rotation (MVP version: fixed 3-way rotation — Back+Biceps / Chest+Triceps / Legs+Shoulders — cycled by session history, no user-defined schedule) — defined, replacing an earlier day-of-week schedule design that didn't hold up (a user isn't guaranteed to train on the days they picked); **superseded**, see Stage 4 items 4-5 (Push/Pull/Legs rotation shipped instead)
- Data source decision: **free-exercise-db** (public domain), chosen specifically because the app is planned to have a paid version — an alternative dataset (hasaneyldrm/exercises-dataset) was considered and rejected due to unclear commercial rights on the underlying data and no media actually being shipped
- Database schema (8 entities) — defined in DATABASE.md

## Stage 1 — Tech stack ✅ done

- **React Native + Expo + TypeScript**, chosen specifically for LLM-coding-agent friendliness (Claude Code, opencode) — see CLAUDE.md for the full stack list (expo-router, expo-sqlite + drizzle, Zustand, NativeWind, etc.)

## Stage 2 — Project organization — partially done

- [x] CLAUDE.md, PRODUCT.md, DATABASE.md, README.md, .gitignore written
- [x] GitHub repository created and populated: [eshmargunov/AutoSet](https://github.com/eshmargunov/AutoSet) — all files committed and pushed, `main` up to date
- [x] Issue tracking — done via GitHub Issues directly (no separate Projects board built or needed)
- [x] CI skeleton (GitHub Actions) (2026-07-22) — `.github/workflows/ci.yml`
      runs `npm ci` + lint + typecheck + test on every push/PR to `main`
      (Node 20, `ubuntu-latest`). Verified all three checks pass locally
      first (159 tests, 10 suites) before adding the workflow.
- [x] LICENSE file (2026-07-22) — proprietary/all-rights-reserved, matching
      the planned paid version (the repo itself stays private regardless).
      Carves out the free-exercise-db-derived exercise data, which keeps its
      own Unlicense (public domain) terms.
- [x] Privacy policy (2026-07-22) — needed sooner than "closer to submission"
      turned out to be: Google Play requires a privacy policy URL even for
      closed testing, since the app requests notification and photo-library
      permissions. Drafted at `docs/privacy-policy.md` (data collected,
      permissions, no analytics/tracking, no data leaves the device except
      exercise-photo CDN fetches — see CLAUDE.md's Cloudflare R2 section).
      Hosting: `AutoSet` is private, so free GitHub Pages can't serve it
      directly — content is ready to publish from a small separate public
      repo dedicated to the policy page; creating that repo and enabling
      Pages needs to be done from the user's own GitHub account.

## Stage 3 — Design — mostly resolved via decisions, not a Figma pass

- [ ] Figma mockups / sketches — never done; the app was designed directly in code against the theme tokens in `src/theme/tokens.ts` instead. If revisited, scope is the workout flow screens + onboarding + the three tabs (Home, Exercises, Profile) — not the drawer menu described in the original Stage 0 draft, which wasn't built (see Stage 4 item 6). The Exercises tab (Stage 4 item 13) was itself designed directly against a handoff prototype rather than Figma, following the same code-first pattern.
- [x] **Theme: dark-only for MVP** (decided 2026-07-22) — no light theme
      work planned; `src/theme/tokens.ts` is already dark-first
      (`background: '#0B0D0C'`), so this confirms current code as the
      product decision rather than a stopgap. No dual-theme token set,
      no system-appearance switching to build.
- [x] **Accent color: keep the current "New design 2" palette** (decided
      2026-07-22) — blue primary (`colors.primary`, `#3B82F6`) for
      interactive actions/session progress, green (`colors.success`,
      `#22C55E`) reserved for progress/delta and logged sets, with a
      separate `rotationAccent` (blue/amber/violet) for labeling
      Push/Pull/Legs entries. No further palette work needed for MVP.

## Stage 4 — MVP development — in progress

Being built in Claude Code, pointed at the repo with all four markdown files already in place. Suggested order, based on what's already decided:

1. [x] Project scaffold (navigation, theme, empty screens) per CLAUDE.md structure
2. [x] DB setup: schema + migrations + seed script importing free-exercise-db into SQLite
3. [x] Onboarding flow (profile only — no weekly schedule setup, see note below) — verified working end-to-end on Android emulator
4. [x] Main workout flow: muscle group selection (automatic, history-based rotation) → loading → exercise list (with logging) → exercise detail → summary — verified end-to-end on Android emulator (rotation advances correctly across sessions, set logging, exercise detail, and summary all confirmed)
5. [x] Post-workout feedback (🙁 poor / 😐 average / 🙂 excellent) on the summary screen, persisted as `workout_sessions.feedback` (migration `0005_loose_blink.sql`), and used to autoregulate the *next* session: nudges exercise selection toward/away from compound movements, shifts target sets by ±1, and scales the starting-weight estimate by ±5–10% (see ALGORITHM.md §1b and PRODUCT.md "Session feedback & autoregulation"). Covered by unit tests in `__tests__/scoring.test.ts` and the new `__tests__/weightEstimation.test.ts`.
6. [x] Workout history & profile — built as two bottom tabs (Home, Profile) instead of the originally planned drawer menu: workout history turned out to fit naturally as an inline list on the Home tab, so no drawer or separate history screen was built. Profile screen also grew beyond the original PRODUCT.md field list — now collects gender and birth date (age is derived, not stored) alongside height/weight/fitness level/goal, with form validation. See PRODUCT.md "Navigation" (updated) for the current shape.
7. [x] Exercise substitution — disliking an exercise that's part of the *active* session triggers `swapWorkoutExercise`, swapping it for a same-priority-tier replacement (see ALGORITHM.md §1c). A standalone swap control independent of disliking is also built: the active exercise card has its own swap button (`RotateIcon` next to "Finish set", `app/workout/[id]/index.tsx`'s `handleSwap`) for "machine busy or broken" without recording a dislike.
8. [x] Exercise detail screen consolidation — merged the standalone Progress tab into the exercise detail screen as a second "History" tab (PR weight, latest weight, session count, line chart via react-native-gifted-charts), alongside the existing "Instructions" tab. There is no separate Progress *tab* anymore (superseded item 17 below adds a cross-exercise Progress *screen*, pushed from Profile rather than a tab — a different shape from what was removed here).
9. [x] Rest timer + local notifications (2026-07-17, default changed to 60s
       on 2026-07-18) — auto-starts a countdown after each logged set,
       floating bar on the workout screen
       with +15s/skip (`RestTimerBar`, `useRestTimer`, `restTimerStore` — the
       first real use of the Zustand dependency, since the timer needs to
       survive navigating to the exercise detail screen and back). A local
       notification (`expo-notifications`, `src/utils/notifications.ts`) is
       scheduled alongside it so the user is still notified if the app is
       backgrounded when the timer ends; suppressed in foreground since the
       in-app bar already shows completion. Degrades gracefully to
       in-app-only if notification permission is denied. Not yet verified
       end-to-end on a real device/emulator (permission prompt, Android
       notification channel, background delivery) — only typecheck/lint/test
       and a Metro bundle export were used to verify this session; see
       Stage 5.

10. [x] **"New design 2" pass** (2026-07-21, PR #10) — a broad UX/visual pass
       across onboarding, home, profile, and the active workout screen, on top
       of the already-shipped functional pieces above:
       - **Home** — `previewNextRotation` (`workout/api.ts`) gives a read-only
         preview of the *next* Push/Pull/Legs rotation entry before a session
         is even started, surfaced as a "today's plan" card on the Home tab
         (`useHomeWorkout`).
       - **PR celebration** — `getExercisePr` (heaviest weight ever logged for
         an exercise across completed sessions) + `useExercisePr` feed a
         banner (`StarIcon`) on `ActiveExerciseCard` when a logged set beats
         the existing PR.
       - **Active workout screen** — logging weight moved to a dedicated
         `WeightHero` component; `RestTimerBar` gained a circular progress
         indicator; disliking an exercise now asks for confirmation before
         triggering the swap (previously immediate).
       - **Onboarding** — revamped with a new welcome screen, an explainer
         card carousel, numeric steppers for height/weight, and a new
         equipment-selection step (`useOnboardingWizard`) — folding
         equipment setup into first-run instead of leaving it profile-only.
       - **Profile** — restructured into labeled sections (Personal / Body /
         Training), fitness level and goal shown as pills, equipment picker
         reworked with bulk-select (`EquipmentPicker`).
       - App icon/splash/adaptive-icon assets replaced to match the new
         theme.
       Supersedes the standalone onboarding-explainer-cards note from
       2026-07-19 (`f9a603f`) — that work was folded into and superseded by
       this pass.
11. [x] **Avatar upload** (2026-07-22) — `avatarPath` column on `users`
       (migration `0010_same_shen.sql`), `expo-image-picker` +
       `expo-file-system` to let the user pick a photo from their library;
       `saveAvatarFile`/`deleteAvatarFile` (`src/features/profile/avatarStorage.ts`)
       copy the picked image into a permanent local file (one fixed filename
       per user, so a new photo overwrites in place — no orphaned files) and
       clean it up on removal/profile deletion. Local-only `file://` URI,
       deliberately not hosted on R2 like exercise photos — profile photos
       are personal data, not shared app content.
12. [x] **Removed `last_name` from the user profile** (2026-07-22, migration
       `0009_romantic_turbo.sql`) — the field was never actually used beyond
       the onboarding/profile forms; the app only ever needed a first name.
       Cleaned up across onboarding, profile screen, validation, and
       DATABASE.md.
13. [x] **Exercises tab** (2026-07-25) — new third bottom tab
       (`app/(tabs)/exercises.tsx`, between Home and Profile): searchable,
       filterable catalog of all 750 exercises (873 raw minus 123 removed —
       see the "Manual human review" entry under Stage 5) with a favorites
       shortlist.
       New `src/features/exercises` (catalog query with SQL-level
       search/filter/pagination, `useExerciseCatalog`, `ExerciseFilterSheet`
       bottom sheet for Muscles/Equipment/Category — 6 coarse muscle
       clusters collapsing the DB's 17 tags). Tapping a row reuses the
       existing exercise detail screen (`workout/[id]/exercise/[exerciseId]`)
       via a sentinel session id of 0 rather than duplicating it, with the
       "back to workout" button label swapped for a plain "back" when
       there's no active session.

       On-emulator verification (not just typecheck/lint/test) surfaced two
       real bugs: (1) the filter sheet's "Show N exercises" button rendered
       squeezed into a ~34px sliver — `@gorhom/bottom-sheet`'s
       `BottomSheetScrollView` didn't size correctly nested under a header in
       this version, first "fixed" by dropping the scroll wrapper entirely
       (the three filter sections fit within the sheet's snap height on the
       dev emulator without it); (2) the search box matched nothing at all
       in English — `exercises.json`'s English translation dictionary is
       intentionally empty (English names are `exercises.name` itself, shown
       via i18next's `defaultValue`), but search only scanned that
       dictionary, so the fallback to the raw DB name via a SQL `LIKE`
       (`getExerciseIdsByNameMatch`) was missing.

       Fix (1) turned out to be incomplete: on a real device, with the
       Russian locale (longer labels like "Тяжёлая атлетика", "Блочный
       тренажёр") or a larger system font-scale setting, the sheet's content
       genuinely overflows its snap height, and a non-scrolling
       `BottomSheetView` has **no way to reach** whatever's past the
       overflow — reported by the user with a screenshot of the apply button
       cut off. Re-fixed properly: `Sheet.tsx` gained a `scrollable` prop
       (renders children in `BottomSheetScrollView` instead), enabled for
       `ExerciseFilterSheet`. Verified by reproducing the exact failure
       (Russian locale + `adb shell settings put system font_scale 2.0`) and
       confirming the button becomes reachable via scroll and remains
       tappable (`uiautomator dump` bounds check + tap).

       Favorites went through a same-day design change too: initially built
       as its own `user_favorites` table (migration
       `0012_bitter_gressill.sql`, `src/features/favorites`), deliberately
       separate from `exercise_preferences`. The product decision then
       changed to **unify** the two — the catalog's favorite heart and the
       exercise detail screen's "Recommend more" button are the same signal,
       not parallel ones. `user_favorites` was dropped again the same day
       (migration `0013_natural_blue_marvel.sql`), `src/features/favorites`
       deleted, and the catalog now reads/writes favorite state via
       `getLikedExerciseIds`/`setExercisePreference`/`clearExercisePreference`
       (`src/features/workout/api.ts`) through a new
       `src/features/workout/hooks/useLikedExercises.ts` hook — liking an
       exercise from either screen now favorites/unfavorites it in the
       other. See DATABASE.md's `exercise_preferences` entry and PRODUCT.md's
       "Exercise catalog" / "Exercise likes/dislikes" sections.
14. [x] **Add exercise mid-session** (2026-08-05) — an "Add exercise" row at
       the bottom of the workout screen's exercise list opens
       `app/workout/[id]/add.tsx`: search/filter over the full catalog
       (reuses `useExerciseCatalog`) to append extra exercises to the
       in-progress session, beyond the auto-generated 5–7. A manual escape
       hatch, not routed through `scoring.ts` — appended exercises get
       default target sets/reps rather than a scored pick. New
       `addExercises` on `useWorkoutSession` / `workout/api.ts`.
15. [x] **Today's-plan muscle recovery status** (2026-08-07, ALGORITHM.md
       §7b) — `TodayPlanCard` on Home now colors a muscle's pill and appends
       a status word ("Chest · Восстанавливается") only when that muscle
       (scoped to just the day's own 3-4 rotation muscles) is `recovering`/
       `fatigued`, off the already-shipped `getMuscleGroupRecoveryContext`
       fatigue signal (§1g); `fresh` stays the same plain pill as before this
       existed. A prior attempt — a standalone Home card of flat pills across
       all 13 muscle groups — had shipped and was reverted for reading as
       visual noise (everything "Fresh" on a new install); this rebuild's
       narrower scope plus "only render the exception" rule is what actually
       fixed that, not just a restyle. Non-fresh pills are also sorted to the
       end of the row (`orderMuscleNamesByStatus`) so they don't crowd out
       the plain ones. New `warning`/`danger` `Pill` tones and theme tokens.
       `src/features/workout/muscleHeatmap.ts` (pure, unit-tested) +
       `previewNextRotation`'s new `muscleStatus` field (integration-tested
       against a real DB in `workoutApi.test.ts`).
16. [x] **Weekly history grouping + collapsible active exercise card**
       (2026-08-07) — Home tab's session history list now groups completed
       sessions by ISO week (Monday-start), with only the current week
       expanded by default ("This week"/"Last week"/date-range label) so the
       list doesn't grow unbounded as history accumulates — older weeks
       collapse to a header, one tap to expand. Separately, the active
       (expanded) exercise card on the workout screen can now collapse back
       to a plain row to scan the rest of the list without losing track of
       which exercise is active (the progress bar is unaffected); tapping
       any row re-expands it. `app/(tabs)/index.tsx`,
       `app/workout/[id]/index.tsx`.
17. [x] **Progress trends dashboard** (2026-08-09) — new screen pushed from
       Profile (`app/profile/trends.tsx`), not a bottom tab: strength trend
       (estimated-1RM line chart per compound exercise with 2+ logged
       sessions) and weekly volume vs. MEV/MAV/MRV per muscle group.
       Reshapes data the deload system already computes (ALGORITHM.md
       §1g/§1h) for direct display, instead of only a binary deload banner.
       New `getStrengthTrends`/`getVolumeTrend`
       (`src/features/progress/api.ts`), `useProgressDashboard`,
       `StrengthTrendCard`. See PRODUCT.md "Progress trends".
18. [x] **Active workout screen polish** (2026-08-09):
       - **Dumbbell/kettlebell "per hand" clarity** — `WeightHero` now shows a
         caption ("per hand" / "one hand") and, for two-implement exercises, a
         derived total-weight line under the number, since a bare "25 kg" on a
         two-dumbbell row was ambiguous about whether that's per implement or
         combined (the DB has always stored/logged the per-implement figure,
         see `weightEstimation.ts`). New `src/features/workout/loadLayout.ts`
         infers implement count (1 or 2) from the exercise's equipment field
         plus id-name patterns ("Two-Arm_...", "One-Arm_...", "Alternate_...")
         with a curated exception list for names that carry no such marker
         (e.g. `Goblet_Squat`, `Plyo_Kettlebell_Pushups`); purely a display
         concern, never fed back into scoring, logging, or the DB. Unit-tested
         in `__tests__/loadLayout.test.ts`. Barbell/machine/cable/bodyweight
         exercises are unaffected (`loadLayout` returns `null`, same rendering
         as before).
       - **Add-exercise row: tap to preview, not toggle** — rows in
         `app/workout/[id]/add.tsx`'s catalog search now open the exercise
         detail screen on tap (reusing the same
         `workout/[id]/exercise/[exerciseId]` screen the workout list and the
         Exercises tab already use), matching how the Exercises tab's own
         catalog rows behave. Adding/removing from the selection moved to its
         own icon button on the row (with explicit accessibility labels),
         since a single tap could no longer mean both "toggle" and "view".
       - **Fixed set-progress display when a completed exercise gets extra
         sets** — tapping a completed exercise card to re-expand it and log
         more sets (already possible via `manualActiveId`) used to leave the
         "Set X / Y" label and progress pips capped at `targetSets`, so extra
         logged sets stopped advancing the display. `ActiveExerciseCard` now
         sizes both off `Math.max(targetSets, sets.length)`.
       - **Minor formatting** — the in-progress header now appends the
         session's start time next to "In progress"; the duration/volume/sets
         summary tiles (workout screen and the summary screen) round volume
         to whole kg, locale-format the thousands separator, and shrink to
         fit rather than overflow for large numbers.
19. [x] **Workout preview screen** (2026-08-09, `design_handoff_workout_preview`,
       layout 2b "by muscle group") — additive read-only preview of the
       next auto-generated session, shown *before* a session/DB row exists.
       Home's `TodayPlanCard` keeps its one-tap "Start workout" button
       unchanged and gains a quiet second action below it, "View plan · 5–7
       exercises" (eye icon, `textSecondary` — deliberately low-contrast so
       it never competes with Start), pushing new `app/workout/preview.tsx`:
       rotation title, a "{{count}} exercises · ≈ {{minutes}} min · {{count}}
       sets" summary line, then one section per DB muscle group (uppercase
       header, "{{muscle}} · {{count}}") listing its exercises with target
       "{{sets}} × {{reps}}", and a pinned "Start workout" button at the
       bottom. Backing out via "Back" creates nothing. Each exercise row is
       tappable, opening the same exercise detail screen the workout/
       Exercises-tab screens use, via the `NO_SESSION_ID` (0) sentinel
       session id `app/(tabs)/exercises.tsx` already established for
       "no active session yet" — same graceful-degradation path (live-
       estimated targets, plain "Back" label, swap/dislike no-ops without a
       real `workoutExerciseId`).
       - **Consistency between preview and the real session** — `pickForGroup`
         (`scoring.ts`) samples with `Math.random`, so calling the selection
         logic twice for the same user is not guaranteed to return the same
         exercises. Fixed at the source: `startWorkoutSession`'s pre-transaction
         selection logic was extracted into `buildSessionComposition`
         (`src/features/workout/api.ts`), and a new `previewWorkoutSession`
         calls it once and returns both the display-shaped preview and the
         raw composition object. The preview screen's "Start workout" passes
         that composition into `startWorkoutSession(userId, precomputed)`,
         which then only persists it — no reselection — so what the user saw
         is exactly what gets written. The home card's own quick-start button
         still calls `startWorkoutSession(userId)` with no precomputed
         composition (selects fresh) since it never showed a preview to stay
         consistent with.
       - Target sets/reps are computed once per exercise inside
         `buildSessionComposition` (a pure calculation off `targetsFor`) and
         reused by both the preview's display and the persisted insert,
         rather than recomputed at insert time — same reasoning as the
         selection reuse above.
       - New `src/features/workout/hooks/useWorkoutPreview.ts` (same
         focus/AppState refresh pattern as `useHomeWorkout`) and
         `EyeIcon` (`src/components/ui`). `estimateSessionMinutes`
         (`restDuration.ts`): target sets × (a rough 30s working-time
         estimate + the 60s rest constant), rounded and always shown with
         "≈" — not meant to be precise.
       - `workoutApi.test.ts` (existing, unchanged) continues to cover
         `startWorkoutSession`'s persisted shape end-to-end against a real
         in-memory DB — all 291 tests, lint, and typecheck pass after the
         refactor.
20. [x] **Export workout history** (2026-08-15, revised same day) — new
       one-tap "Export history" button on the Profile screen, below "Delete
       profile", that builds a JSON backup of the full completed-workout
       history and hands it to the OS share sheet. No backend/email-sending
       service exists in this project, so this stays entirely on-device.
       New `getWorkoutHistoryExport` (`src/features/workout/api.ts`) batches
       every completed session's muscle groups/exercises/sets in the same
       "one query per table, joined back together in JS" style as
       `getCompletedSessions`, rather than one round-trip per session.
       `src/features/profile/historyExport.ts` holds the pure payload
       shaping (unit-tested, `__tests__/historyExport.test.ts`);
       `historyExportFile.ts` is kept separate since it's the one piece that
       touches `expo-file-system` to write the export file — importing that
       module directly breaks under the project's plain-Jest config (no
       `jest-expo` preset wired into `jest.config.js`, so native-module
       JS/TS source isn't transformed), which is also why the file-writing
       and share-sheet calls themselves (`useHistoryExport.ts`) aren't
       unit-tested, only the pure logic around them — same
       untested-native-wrapper pattern as `avatarStorage.ts`.
       - **First shipped as an email-only flow, replaced same day after a
         real-device failure.** The original version put up a modal asking
         for an email address, then handed the JSON off to
         `expo-mail-composer`'s compose UI with that recipient pre-filled.
         On a real Android device this consistently failed with Gmail's
         "Не удалось прикрепить файл" ("Couldn't attach file"). Root cause:
         `MailComposer.composeAsync` on Android is fire-and-forget — it
         resolves once the compose intent is dispatched, not once Gmail has
         actually read the attachment — but the code was deleting the temp
         export file the instant that promise resolved, so the file was
         usually gone before Gmail got around to reading it. Rather than
         chase that race (e.g. never deleting, or delaying deletion by some
         guessed timeout), switched to `expo-sharing`'s share sheet: the
         user picks whichever app to send the file through (mail, Drive,
         messenger, ...), which is also simpler UX (no email modal — see
         PRODUCT.md's Profile bullet) and sidesteps the race entirely, since
         the export file (`historyExportFile.ts`, fixed filename,
         overwritten per export like `avatarStorage.ts`'s avatar file) is
         now deliberately never deleted by the app — left for the OS to
         reclaim from the cache dir on its own schedule.
       - **Verification status:** the original mail-composer version was the
         one tested on a real device (that's how the attachment bug was
         found); the replacement share-sheet flow has only been verified via
         lint/typecheck/unit tests so far, not yet re-confirmed on a real
         device.
21. [x] **State-aware Home, active-workout hierarchy, and reward loop**
       (2026-08-15) — a product-state/hierarchy pass on top of the "AutoSet
       Minimal" design system (PR #14, see DESIGN_SYSTEM.md), implementing
       the P0 items (plus P1 items reusing the same plumbing) from a
       product-experience handoff. Not a token/component pass — this one is
       about which state each screen shows and how it's prioritized.
       - **`HomeStateHero`** (`src/features/workout/components/`) — one Home
         surface with six states (`ready` / `in_progress` /
         `deload_suggested` / `deload_active` / `completed_today` /
         `neutral`, selection logic in `homeState.ts`), replacing the old
         resume-button-or-hero-card split and the separate deload `Callout`
         that used to compete with it for attention. `deload_suggested`'s
         "Start adjusted workout" now calls `acceptDeload` before starting,
         so the volume/weight reduction the label promises actually applies
         (previously the deload only took effect once separately accepted).
       - **`getWorkoutHighlights`** (`src/features/workout/highlight.ts` +
         `api.ts`) — earned highlight(s) per finished session (personal
         bests beat progressions beat consistency beats nothing), shared
         verbatim by the Summary screen and Home's `completed_today` state
         via `WorkoutHighlight.tsx`. The consistency case only fires on the
         exact session that crosses the weekly goal (`===`, not `>=`) — a
         reward earned once, not a standing state for every remaining
         session that week.
         - **Carousel for multiple wins (2026-08-15, same-day follow-up)** —
           originally collapsed to a single highlight even when e.g. two
           exercises PR'd in the same session (only the larger delta showed,
           the second PR was silently dropped from this UI). `selectHighlight`
           → `selectHighlights` now keeps every candidate *within* the
           winning tier (all PRs, or all progressions, or the one
           consistency note), sorted by delta descending, instead of
           reducing to the single largest. `WorkoutHighlight.tsx` renders a
           single static card when there's exactly one highlight (unchanged
           look), or a swipeable `ScrollView`/`pagingEnabled` carousel with
           dot indicators when there are several — no new dependency added.
           Verified via typecheck/lint/unit tests only (`highlight.test.ts`,
           `workoutApi.test.ts` — including a new two-exercises-PR-in-one-
           session case); not yet re-confirmed on a real device.
       - **Active workout screen**: the current set now outranks the
         exercise counter in the `AppBar` (was reversed); completed
         exercises recede behind a "N completed" toggle instead of sitting
         at the same list prominence as what's still ahead; the Collapse
         action is removed (the active exercise always stays expanded,
         Swap remains); `BottomLiveActivity` grew a `working` state so
         Finish-set is pinned and reachable without scrolling, and its
         `rest` state now shows next-set context on-screen instead of only
         in the OS notification.
       - **Non-judgmental semantic colors**: fatigued/recovering muscle
         pills off `danger`, subjective workout feedback (`excellent`/
         `average`/`poor`) fully neutral rather than `excellent` alone
         reading as rewarded, a declining strength trend off red.
       - **Progress screen**: renamed "Progress trends" → "Progress", new
         Overview metrics row (`src/features/progress/overview.ts`:
         strength delta / workouts / consistency-per-week / on-target
         ratio) above the existing detailed strength/volume breakdown.
       - **`BottomLiveActivity` design-system hardening** — brought fully
         onto the token system (new `colors.onPrimarySecondary`/
         `onPrimarySurface`, `typography.*` variants via `Text`,
         `useSafeAreaInsets()` instead of a flat `bottom: spacing.lg`) and
         removed from `eslint.config.js`'s guardrail `ignores` list — see
         DESIGN_SYSTEM.md §3/§7.
       - **Bugs found and fixed via on-device testing, not just typecheck/
         lint/test** (the "N completed" toggle and the session progress bar
         had both quietly relied on array *position*, not the exercise's
         own `completed` flag): completing exercises out of order (jumping
         to a later one via manual selection) used to leave an already-done
         exercise stuck under "Up next" with its checkmark showing instead
         of receding into the completed group, and separately used to
         inflate the top progress bar (position-based fill read as much
         more progress than was actually logged); both are now computed
         per-exercise from `completed`/active status, not from `activeIndex`.
         Also: `completed_today` compared `startedAt` against "today", so a
         session begun late (e.g. 23:50) and finished just after midnight
         read as yesterday's session and was wrongly skipped — fixed to key
         off `endedAt` (`isSessionCompletedToday`, `homeState.ts`).
       - New pure/DB-free tests (`homeState.test.ts`, `highlight.test.ts`,
         `progressOverview.test.ts`) plus `workoutApi.test.ts` coverage for
         the new `excludeSessionId` param on `getExercisePr`/
         `getLastPerformance` and for `getWorkoutHighlights` against a real
         in-memory DB — 328 tests (22 suites), typecheck, and lint all pass
         as of the carousel follow-up above.
       **On-device verification (2026-08-15):** a full pass confirmed on the
       Android emulator — Home's `ready`/`in_progress`/`completed_today`
       states, the active-workout screen's working→rest→working bottom-bar
       transition with next-set context visible during rest, the
       completed-exercises toggle expanding/collapsing, and the Summary
       screen rendering an earned highlight banner. This same verification
       pass is what surfaced the out-of-order-completion, progress-bar, and
       midnight-crossing bugs above — fixed and re-verified, no open
       caveats remain here.

22. [x] **Full-body plan toggle** (2026-10-04, ALGORITHM.md §1i) — a
       "Workout plan" segmented control in Profile > Training switches
       `users.workoutMode` between `rotation` (Push/Pull/Legs, the default,
       unchanged) and `full_body`, where every session covers the whole
       body. Built for the once-a-week case: the rotation advances off
       completed-session history with no calendar state, which is what makes
       it skip-proof, but also means nothing in the data separates a lifter
       training six times a week from one training once — and at one session
       a week PPL gives each muscle group a session every *three* weeks, far
       under MEV (8 weekly sets for a large muscle at intermediate).
       - **Not a fourth rotation entry**, for two independent reasons:
         `determineNextRotationEntry` cycles, so a `full_body` entry would
         come up once every four sessions; and `distributeExerciseCounts`
         can't allocate it — spreading the `[5, 7]` budget across the 12
         muscle tags a whole-body session touches gives
         `base = floor(7/12) = 0`, handing everything to the first 7 tags in
         the array and silently dropping the last 5 (every leg tag).
       - **Slots by movement pattern instead** (`FULL_BODY_SLOTS`,
         `rotation.ts`): six compound slots (squat, hip hinge, horizontal
         press, vertical pull, overhead press, horizontal pull) covering the
         body, then a ranked residual queue (abs → biceps → triceps →
         calves → side delts) until `FULL_BODY_SESSION_EXERCISES = 9`. The
         residual *order* is the real decision — the six compounds give abs
         nothing and the arms only synergist work. Residual slots select by
         muscle group, not pattern, because abs legitimately carry
         `pattern: null` (`enrichment.ts`'s `PATTERNED_MUSCLES`).
       - **Degradation**: a slot's patterns are a preference, not a filter —
         no squat-pattern exercise for this user's equipment falls back to
         the quad pool, and a slot that can't be filled at all passes its
         place down the residual queue, so the session stays full-size
         instead of losing an exercise.
       - **Two things the full-body path deliberately skips**: the
         exactly-2-staples quota (`enforceStapleCount` would have *swapped
         out* the big compounds, since the six slots are mostly priority-3
         staples by construction) and the under-MEV `+1` set bonus (a
         once-a-week session is permanently under MEV, so it would hit all
         nine exercises every session — 6×5 + 3×4 = 42 sets ≈ 63 min by
         `estimateSessionMinutes` before warm-ups; suppressed it's 33 sets
         ≈ 50 min). `finalizeFullBodyComposition` replaces the staple pass
         with slot-order + abs-last.
       - **Second column was not optional**: `workout_sessions.mode`
         (migration `0015_zippy_absorbing_man.sql`, alongside
         `users.workout_mode`). A full-body session's muscle groups overlap
         all three rotation entries by exactly 4, so `matchRotationKey`'s
         first-best tie-break labelled every one of them "Push" across six
         display sites, and `determineNextRotationEntry` resolved the cycle
         off it arbitrarily. `sessionPlanKey(session)` now reads `mode`
         first, and the rotation lookup filters to `mode = 'rotation'` so
         flipping the toggle off resumes Push/Pull/Legs where it left off.
       - Applies to **new sessions only** (per the product decision), so no
         history or landmark data is reinterpreted. The MEV/MAV/MRV targets
         on Progress trends are *not* rescaled, but in full-body mode the
         "add a set or two to these groups" recommendation is replaced by a
         note explaining that being under target is expected at this
         frequency — advice the user can't act on is worse than none.
       - Also: Home's hero shows six coarse body regions instead of naming
         nine muscle groups (reusing the Exercises filter sheet's
         `catalog:muscleClusters.*` labels) and collapses recovery
         exceptions into one count, since naming all nine is the same "wall
         of identical chips" ALGORITHM.md §7b reverted; the "Why this
         workout" sheet gets a full-body page 1 (no cycle diagram, no
         per-day rest list); the weekly consistency highlight uses
         `goalPerWeek = 1`; switching the toggle clears any
         `plannedSessionStore` composition, which Home's quick-start button
         would otherwise consume to create one more session of the plan the
         user just left.
       - 26 new tests (379 total, all green): `rotation.test.ts` (slot
         template, `sessionPlanKey`), `scoring.test.ts`
         (`finalizeFullBodyComposition`), `workoutApi.test.ts`'s
         `full-body plan` describe (integration against the real in-memory
         DB — budget, persisted mode, pattern coverage per slot, set
         targets vs. the rotation baseline, pattern fallback, slot
         degradation, rotation continuity, consistency goal).
       - **Not built, deliberately**: A/B variants of the template
         (alternating squat/horizontal-press and hinge/vertical-press
         emphasis), which would also make 2×/week work properly. The slot
         machinery supports it, but telling variant A from B in history
         needs a variant key on the session row — their muscle groups are
         identical. Frequency-scaled volume landmarks are the other open
         follow-up. **Not yet verified on a device** — lint/typecheck/tests
         pass, but no emulator run yet.
Note: tech stack was bumped from Expo SDK 52 (as originally planned in CLAUDE.md-era) to SDK 57 partway through Stage 4, since that's what's actually current now — package versions in this repo reflect SDK 57, not the older baseline implied by earlier docs.

Note: the original onboarding design (item 3) included a weekly schedule step — assigning muscle groups to specific days of the week, backed by a `schedule` DB table. This was removed before Stage 4 item 4 was built: nothing guarantees a user actually trains on the days they picked, so the mapping broke the first time a session was skipped or moved. Replaced with a fully automatic, history-based muscle group rotation (see PRODUCT.md and DATABASE.md) — no schedule table, no onboarding step for it.

Note: while verifying item 4 end-to-end, found and fixed a seed-data bug — `scripts/generate-exercise-seed.mjs` generated a handful of duplicate `(exerciseId, muscleGroupId)` rows (same muscle listed in both `primaryMuscles` and `secondaryMuscles` for a few dataset entries), which violated the `exercise_muscles` primary key and silently aborted that part of seeding on every fresh install, leaving the exercise pool empty for every muscle group. Fixed by deduping in the generator (primary role wins) and regenerating `src/db/seed/data.generated.ts`.

Note: item 5 (post-workout feedback) is a deliberately small first step toward
the "adapting to fatigue" idea that was previously parked in PRODUCT.md's
backlog — a single self-reported rating rather than anything derived from
actual logged performance or wearables. See PRODUCT.md's updated "Non-MVP /
backlog" entry for what's still deferred beyond this.

## Stage 5 — Testing — partially done

- [x] Unit tests, deterministic and DB-free, run via `npm run test`:
      `scoring.ts` + `weightEstimation.ts` + `enrichment.ts` (+
      `seed-enrichment.integration.test.ts` against the real generated
      dataset), `rotation.ts`, i18n setup (`i18n.test.ts`), and profile form
      validation (`profileValidation.test.ts`).
- [x] `workout/api.ts` coverage (session creation, rotation, swap) against a
      real in-memory DB (2026-07-18) — see the Backlog/P1 entry below and
      ALGORITHM.md §6 item 5.
- [x] CI workflow added (2026-07-22, `.github/workflows/ci.yml`) — lint/
      typecheck/test now run on every push/PR, not just locally. See Stage 2.
- [x] **Manual human review of the exercise catalog + generated workouts**
      (2026-07-25) — previously an open item (ALGORITHM.md §6 item 1: "nobody
      has manually eyeballed the STAPLES/priority-1/excluded exercises").
      Automated via a one-off HTML survey artifact: a Node/Jest script
      exported the real `enrichAll()` output for all 422 relevant exercises
      plus 18 real `startWorkoutSession()` sessions across 6 profiles, baked
      into a self-contained review page (Russian exercise names +
      resized/embedded photos, since the Artifact CSP blocks external image
      loads) with agree/disagree + session-rating controls, autosaving to
      `localStorage` with JSON export. 42/422 disagreements reviewed and
      acted on in `enrichment.ts` — see ALGORITHM.md §6 item 1 for the full
      breakdown (bands demoted off `KEEP_EQUIPMENT`, accommodating-resistance
      and kettlebell-flow exclusion rules added, `STAPLES` de-duplicated).
      Surfaced (and same-day resolved) one open product question: abs/core
      had no slot in `MUSCLE_GROUP_ROTATION` — added `abdominals` to Push and
      promoted `Hanging_Leg_Raise` to `STAPLES` (45 total again).
      **Follow-up, explicit product decision (2026-07-25)**: strongman,
      olympic weightlifting, and everything tagged `technical_lift` (123/873)
      are now removed from the seeded database entirely, not just excluded
      from the auto-selection pool — see `shouldRemoveFromDatabase()` in
      `enrichment.ts` / ALGORITHM.md §6 item 1's last bullet. Stretching/
      cardio/plyometrics stay excluded-but-browsable as before; only these
      three specifically got the stricter treatment, on request.
      **Follow-up — done (2026-08-07)**: `scripts/generate-exercise-seed.mjs`'s
      duplicated `STAPLES`/`KEEP_EQUIPMENT` had been synced to match back on
      2026-07-25, but the *committed* `src/db/seed/imageMap.generated.ts`
      itself was never regenerated from that updated script (bakes in
      local-vs-R2 image placement at generation time, unlike
      `region`/`pattern`/`priority`/`excludeFromPool`, which `seed.ts`
      computes fresh from `enrichAll()` at seed-insert time and so already
      reflected the new rules with no regeneration needed). Ran
      `npm run seed:fetch` (all 1457 images already on disk, so this only
      rewrote the generated TS, no network refetch) then
      `npm run upload:remote-images` against the real `.env.local` R2
      credentials: `Hyperextensions_Back_Extensions`/`Hanging_Leg_Raise`
      moved to a local bundle, `Barbell_Glute_Bridge`/`Front_Barbell_Squat`
      moved to R2 (both newly uploaded, confirmed via a second idempotent
      run reporting `skip (exists)` for them) — a 4-line diff in
      `imageMap.generated.ts`, exactly the STAPLES delta. **Correction to
      the original note**: `generate-exercise-seed.mjs` does *not* skip
      downloading images for the 123 `seed.ts`-removed exercises — that
      script has no knowledge of `shouldRemoveFromDatabase()` (only
      `seed.ts` does), so it still fetches/bundles-or-uploads images for
      them; harmless (nothing in the DB ever references those exercise ids
      to resolve the image), just not the size optimization the original
      note implied — left unaddressed, genuinely low urgency (nothing
      downstream reads those images either way).
- [x] **Session composition: exactly 2 staples first, exactly one ab exercise
      last** (2026-07-26) — from actually using the app: the abs exercise
      added to Push the day before was showing up first and doubled up
      instead of last and singular. Root cause: `getMuscleGroupsByNames`
      (api.ts) didn't preserve the order of the rotation entry's
      `muscleNames` array — SQLite returned muscle groups by id ascending,
      and `abdominals` happens to be id 1, so it always sorted first
      regardless of where `rotation.ts` placed it, throwing off both
      `distributeExerciseCounts`' remainder-slot assignment (abs got 2
      instead of 1) and position ordering (abs got position 0 instead of
      last). Fixed, plus a new session-wide `finalizeSessionComposition`
      pass (`scoring.ts`) guarantees every session — Push, Pull, or Legs —
      has exactly `TARGET_STAPLE_COUNT` (2) priority-3 staples sorted first,
      swapping within a muscle group's own candidate pool if the natural
      picks miss the target. See ALGORITHM.md's "Session ordering" section
      for the full mechanism.

## Backlog (from the 2026-07-17 competitor-analysis planning session)

> Source: a separate planning conversation (competitor analysis + backlog
> revision + Google Play timeline), originally handed off via a `HANDOFF.md`
> that no longer exists in the repo — the items below were reconstructed
> from its summary and **cross-checked against the current code**, not
> copied blind. A few of the handoff's P0/P1 items turned out to already be
> done (or already partly scaffolded) by the time this reconciliation
> happened; that's noted inline. Its P2 items were never recovered and are
> not tracked here.

**Competitor analysis** — three Google Play apps: Leap Fitness "Gym Workout
Tracker" (10M+ installs), Fitness Online (5M+), GymKeeper (500K+). Positioning
that came out of it: **feel like GymKeeper (fast, honest, offline), think
like Fitbod (generation with progression memory), avoid Leap's monetization
traps.**

**Anti-backlog (guardrails, not features)** — never paywall individual
exercises or basic logging; paywall generation/analytics instead. Also
reaffirmed: weight/target suggestions are presented as suggestions, not hard
targets (competitor lesson — hard targets demotivate users when missed).

### P0 — blocks a personal/internal APK

- [x] Rest timer + local notifications (2026-07-17, on-device verification
      2026-07-19) — see Stage 4 item 9 above. Verified end-to-end on the
      Android emulator (Pixel 10 Pro, API level current at time of testing):
      `POST_NOTIFICATIONS` permission granted, the `rest-timer` notification
      channel is created (`dumpsys notification` confirms
      `NotificationChannel{mId='rest-timer', ...}`), and backgrounding the app
      while a rest timer is running delivers a real system notification
      ("Отдых закончен" / "Время для следующего подхода") once the timer
      elapses. Also confirmed the foreground-suppression half: logging a set
      and leaving the app foregrounded for the full timer duration posts no
      notification (the in-app bar disappearing is the only completion
      signal), matching the documented design. No caveats remain here.
- [x] ~~Drawer menu: workout history, profile~~ — **already done, differently.**
      This item in the handoff was carried over from an older draft of this
      ROADMAP (see Stage 4 item 6 above): history and profile shipped as two
      bottom tabs instead of a drawer, with history inline on the Home tab.
      Nothing further needed here.
- [x] **History-first weight prefill** (2026-07-18) — `ActiveExerciseCard`
      (`app/workout/[id]/index.tsx`) now upgrades the weight stepper's
      prefill to `useLastPerformance`'s real last-logged weight the moment it
      resolves, but only if the user hasn't already adjusted the stepper and
      no set has been logged yet this session — `initialWeight`'s
      `estimateStartingWeightKg` estimate is now purely the cold-start
      fallback (first render, before the async history query resolves, or a
      genuinely never-logged exercise) rather than the default. Implemented
      via React's "adjust state during render" pattern, not a
      `useEffect` + `setState` — this repo's lint config
      (`react-hooks/set-state-in-effect`, `react-hooks/refs`) rejects both
      the effect-based version and a ref-based "has the user edited" guard,
      so that guard is plain `useState` instead.
- [x] **Undo for a logged set** (2026-07-18) — `undoLastSet` (`workout/api.ts`)
      removes only the *most recently* logged set for an exercise, not an
      arbitrary one, so `setNumber` stays contiguous for whatever gets
      logged next (a mid-list delete would risk a future insert colliding
      with a surviving `setNumber`, since `logSet` always assigns
      `existing.length + 1`). If the removed set had pushed the exercise
      over its target set count, its `completed` flag is cleared so it
      re-enters the active rotation instead of silently staying "done" with
      fewer sets than intended. UI: the last logged-set pill on the active
      workout screen becomes a tap target with a close glyph
      (`CloseIcon`) — earlier pills for the same exercise stay
      non-interactive.
- [x] EAS Build `preview` profile producing an installable APK — `eas.json`'s
      `preview` profile has `"android": { "buildType": "apk" }` set
      (2026-07-17). Run end-to-end (2026-07-19): `eas build --profile preview
      --platform android` against the real `eshmargunov` EAS account, APK
      downloaded and installed on a physical OnePlus 11, functionality
      confirmed. No caveats remain here.

### P1 — cheap hardening / near-term

- [x] ~~Derive `RECENT_SESSIONS_TO_EXCLUDE` from `RECENCY_PENALTY.length`~~ —
      **already done in code.** `workout/api.ts` already has
      `RECENT_SESSIONS_TO_EXCLUDE = RECENCY_HISTORY_LENGTH`, imported from
      `scoring.ts` — see ALGORITHM.md §6 item 4 (updated to reflect this).
- [x] **Jest fix enabling `workout/api.ts` tests** (2026-07-18, ALGORITHM.md
      §6 item 5) — new root `jest.config.js` maps `@/` path aliases and
      redirects `@/db/client` to an in-memory `better-sqlite3` instance
      (`__tests__/testUtils/dbClient.ts`, schema applied via the real
      `drizzle/` migrations — the `drizzle-orm/sqlite-core` query builder is
      driver-agnostic, so `schema.ts`/`api.ts` needed no test-specific
      changes). `__tests__/workoutApi.test.ts` covers session creation,
      rotation across sessions, `swapWorkoutExercise` (incl. the
      exhausted-pool error), and `logSet`/`undoLastSet`. Found and fixed a
      real bug along the way: several `orderBy(desc(startedAt))`/
      `orderBy(desc(completedAt))` queries in `api.ts` had no secondary sort
      key, so sessions/sets created within the same millisecond (as happens
      when tests run back-to-back) could be ordered ambiguously — added
      `desc(id)` as a tiebreaker everywhere "most recent" drives rotation or
      history logic.
- [x] **Equipment-availability filtering** (2026-07-18) — new `user_equipment`
      table (migration `0008_regular_joseph.sql`), a chip picker on the
      profile screen to edit it (`useEquipmentSelection`), and
      `buildWorkoutContext` now reads the user's real list instead of every
      equipment type in the DB. A user who's never opened the picker (zero
      rows) still gets "everything available," matching pre-change behavior
      and avoiding a regression for existing installs — see ALGORITHM.md §6
      item 3.

- [x] **Exercise image hosting split — Cloudflare R2** (2026-07-19) —
      investigated release APK size (146MB, universal 4-ABI build, no
      minify) and found two independent levers. First: R8 code shrinking and
      resource shrinking were both silently off (`android.enableMinifyInReleaseBuilds`
      / `...ShrinkResourcesInReleaseBuilds` unset in `android/gradle.properties`,
      defaulting to `false`) — enabling both. Second: all 1457 exercise
      photos (~38MB) were bundled locally regardless of how often they're
      actually used by the selection algorithm. Split by `enrichment.ts`
      priority: only the 45 priority-3 "staple" exercises still ship
      bundled (`require()`); the other ~828 (priority 1-2) are hosted on
      Cloudflare R2 and loaded via `expo-image` with disk caching
      (`cachePolicy="memory-disk"`) — see CLAUDE.md's "Exercise images
      (Cloudflare R2)" section for how the generation/upload pipeline works
      (`scripts/generate-exercise-seed.mjs`, `scripts/upload-remote-images.mjs`).
      `R2_PUBLIC_BASE_URL` is also set as an EAS project environment variable
      (all three environments) so cloud builds produce the same split.
      Net result, measured end-to-end on a release build: 146MB → **~40MB**
      real per-device download (single-ABI arm64 APK), `.aab` 32.6MB.
      On-emulator verification (not just typecheck/lint) surfaced three real
      bugs that would otherwise have shipped silently: (1) adding
      `expo-image` — a native module — needs a full `expo run:android`
      rebuild, not just a Metro reload; a stale native binary crashed with
      "Cannot find native module 'ExpoImage'"; (2) `expo-image`'s `Image`
      silently ignores NativeWind's `className` (NativeWind's
      `jsxImportSource` patching only covers core RN host components, not
      third-party exports), so the image rendered at 0×0 — fixed by using an
      explicit `style` prop with theme tokens instead
      (`ExerciseAnimatedImage.tsx`); (3) Gradle/Metro's generated resource
      directory (`android/app/build/generated/res/react/release`) is purely
      additive — it never removes files for images that stopped being
      `require()`'d, so the first post-split release rebuild still packaged
      all 1457 old images until that directory was manually cleared. (3) is
      a local build-cache quirk, not a code bug — worth remembering if a
      release build's asset size looks wrong after removing/renaming bundled
      assets in the future; a `./gradlew clean` (or deleting that directory)
      resolves it.

## Stage 6 — Publishing prep — not started

Note: paid version is planned — revisit Google Play monetization setup (in-app purchases / paid app listing) and make sure only free-exercise-db-derived content ships, per the licensing decision above.

Concrete publishing sequence (from the 2026-07-17 planning session):

1. Google Play closed testing has a hard external constraint for new personal
   developer accounts: **≥12 opted-in testers for 14 consecutive days**
   before production access is granted. Start closed testing **in parallel
   with the P1 backlog work above, not after** — the 14-day clock doesn't
   need P1 finished first.
2. Ship the P0 backlog items above before opening closed testing, since
   those are the items most likely to generate bad early tester feedback if
   missing. **All P0 items are now done, including end-to-end verification**
   (2026-07-17/19) — rest timer/notifications (permission, channel, and
   background delivery confirmed on-emulator), the EAS preview APK profile
   (real build run against the `eshmargunov` EAS account, installed and
   confirmed working on a physical OnePlus 11), history-first weight
   prefill, and set-undo. **No open caveats remain — closed testing can
   start.**
3. Target: production release **late September – October 2026**.

## Stage 7 — Post-launch — not started

## Historical notes

Everything previously tracked here as an "open decision" has since been
resolved and folded into the stage/backlog entries above (rotation
muscle-group coverage → ALGORITHM.md §6 item 1; equipment filtering →
Backlog/P1; workout-screen swap button → Stage 4 item 7; fitness-level
weighting → ALGORITHM.md §6 item 2; styling convention → CLAUDE.md; dark-only
theme → Stage 3; Push/Pull/Legs rotation superseding the Stage 0 draft →
Stage 4 items 4-5). One fact not recorded elsewhere: **Russian localization
of exercise instructions** shipped 2026-07-12 (PR #8) —
`src/i18n/locales/ru/exerciseInstructions.json` covers all 873 exercise ids,
loaded via `exerciseInstructions:${exercise.id}` with a fallback to the raw
English DB text for anything missing a translation.
