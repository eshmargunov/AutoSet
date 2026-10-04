# Product Concept — AutoSet

## Problem

Most workout-tracking apps require the user to manually build and manage their own training program — choosing exercises, planning splits, avoiding repetition. This is time-consuming and requires training knowledge many users don't have. People end up either reusing the same few exercises every time (plateauing) or skipping structured tracking altogether.

## Target audience

- **Primary**: broad, general audience — no specific specialization (not limited to beginners, powerlifters, or crossfitters). Anyone who goes to the gym and wants a low-effort way to train effectively.
- **Secondary**: none defined yet — revisit once MVP has real usage data.
- **Out of scope for MVP**: highly specialized training styles (powerlifting meet prep, bodybuilding peak week, sport-specific periodization). These require expert-level programming the MVP won't attempt.

## Value proposition

The core differentiator is **smart exercise selection**, not just logging:

- The app maintains a large, well-structured exercise database (tagged by muscle group, equipment, movement pattern).
- At the start of a workout, the app automatically picks which muscle group(s) to train that session, based on training history — no manual planning or schedule setup required.
- The app automatically selects a relevant, effective set of exercises for that session — instead of the user manually assembling a routine.
- The selection logic avoids repeating the same exercises used in the previous session(s) for that muscle group, encouraging variety and more complete muscle development over time.

This turns the app from a passive logbook (like Strong/Hevy/Jefit) into an active workout planner that removes the "what should I do today" decision fatigue — while still logging sets, weight, and reps like a standard tracker.

> The exact selection algorithm (randomness vs. progressive structure, exercises per session, how "recently used" is defined) is designed and implemented — see "Muscle group rotation" / "Exercise selection algorithm" below and `ALGORITHM.md` for full detail.

## Competitors

*Skipped for now — to be filled in later with real data from Google Play reviews (Strong, Hevy, Jefit).*

## MVP features

1. Exercise database, tagged by muscle group / equipment / movement pattern
2. Muscle-group selection screen at the start of a workout
3. Automatic exercise selection for the session, based on:
   - selected muscle group(s)
   - a soft, decaying penalty (not a hard exclusion) for exercises used in the last few sessions for that muscle group, so variety doesn't fight progressive overload
   - a soft boost for exercises the user has liked, and a hard exclusion for exercises they've disliked (see "Exercise likes/dislikes" below)
4. Workout logging: sets, reps, weight per exercise
5. Rest timer between sets
6. Workout history (past sessions, what was done and when)
7. Progress view — per-exercise weight trend (PR, latest, session count,
   chart) as a "History" tab on that exercise's detail screen, plus a
   cross-exercise **Progress trends** screen (strength trend per compound
   lift, weekly volume vs. targets per muscle group) pushed from Profile —
   see "Screens" and "Progress trends" below
8. Post-workout feedback (🙁 poor / 😐 average / 🙂 excellent), which
   autoregulates the *next* session's exercise selection, target sets, and
   starting-weight estimate — see "Session feedback & autoregulation" below
9. Exercise catalog browsing — a dedicated tab to search/filter the full
   exercise database directly (not just the auto-generated session list),
   with a personal favorites shortlist — see "Exercise catalog" below
10. Workout plan choice — a toggle between the automatic Push/Pull/Legs
    rotation and a **full-body** plan where every session covers the whole
    body, for people who train about once a week — see "Muscle group
    rotation" below

## Non-MVP / backlog

- Wearable-based recovery signals (heart-rate variability, sleep, etc.)
  feeding into exercise selection or deload detection — everything else
  originally listed under "progressive-overload automation" here is now
  shipped: per-exercise weight progression reads actually-logged history
  (`ALGORITHM.md` §1e), and rule-based deload detection surfaces a
  dismissible "consider a deload week" banner (§1h)
- Custom/manual program builder (user defines their own fixed routine)
- Social features (sharing workouts, following friends)
- Body measurements / photos tracking
- Cloud sync / multi-device support
- iOS version (comes after Android MVP is validated)

## Data source

**Exercise database**: seed from [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain JSON, 873 exercises — see `ALGORITHM.md` §2 for the exact figure and vocabulary gotchas). Import once into local SQLite at first app launch / build time — the app is offline-first, so no live API calls or rate-limited third-party services should be used for core exercise data.

If muscle-group tagging from free-exercise-db turns out insufficient for the selection algorithm, consider supplementing with the muscle-group mapping from [exercemus/exercises](https://github.com/exercemus/exercises) (note: exercise data there is individually licensed per exercise — check terms before reusing beyond metadata/tagging structure).

**Considered and rejected**: [hasaneyldrm/exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) (1,324 exercises, multilingual instructions including Russian). Rejected for MVP because: the underlying data traces back to ExerciseDB v1 with unclear commercial-reuse terms, the repository itself currently has no LICENSE file, and the exercise media (images/GIFs) was removed from the repo due to disputed ownership — so it provides no usable media anyway. Since the app is planned to have a paid version, this risk isn't worth taking. Its multilingual instructions (6 languages incl. Russian) are a nice reference for *what* a Russian translation could look like, but should not be copied verbatim — if/when Russian localization is needed, translate free-exercise-db's own instructions instead (e.g. via LLM), which carries no inherited rights ambiguity.

## Onboarding (first launch)

Before the main flow is usable, a first-launch onboarding sets up basic profile
info (name, height, weight, birth date, gender, fitness level, training
goal — age is displayed on the profile screen but derived from birth date,
not collected or stored directly) plus an equipment-selection step. Editable
later from the Profile screen — onboarding is just the first-time setup, not
a one-time locked choice. Revamped 2026-07-21 with a welcome screen, an
explainer card carousel, and numeric steppers for height/weight (see
ROADMAP.md Stage 4 item 10).

There is deliberately no weekly schedule setup: an earlier design asked the
user to assign muscle groups to specific days of the week, but nothing
guarantees someone actually trains on the days they picked — the mapping
breaks the first time a session is skipped or moved. Muscle group selection is
instead fully automatic, based on training history (see "Screens" and
"Exercise selection algorithm" below).

## Navigation

Bottom tab navigation with three tabs — **Home**, **Exercises**, and
**Profile** — alongside the workout flow itself (`workout/[id]`), which is
pushed on top of the tabs rather than being a tab of its own. This replaced
an earlier left-side drawer-menu design (secondary screens for
history/profile, separate from a 5-screen main flow): workout history turned
out to fit naturally as part of the Home tab instead of needing its own
drawer entry, so the drawer was dropped rather than built. The Exercises tab
was added later (2026-07-25) as a third tab, between Home and Profile.

- **Home** — start/resume the active workout (plus a quiet "View plan" link
  to preview the next session before starting it — see "Workout preview"
  below), and below that, a
  reverse-chronological list of past sessions (date, muscle groups trained,
  duration) — this **is** workout history, there's no separate history
  screen. Tapping a past session opens a read-only detail view (same shape as
  the workout screen, but showing what was actually logged). The history list
  is grouped by ISO week (2026-08-07); only the current week is expanded by
  default so the list doesn't grow unbounded as history accumulates, with
  older weeks one tap away.
- **Exercises** — a searchable, filterable catalog of the full exercise
  database (750 movements — 873 in the raw dataset minus 123 removed as
  strongman/olympic-lifting/technically-complex, see `ALGORITHM.md` §6
  item 1), independent of any workout session — see "Exercise catalog" below.
- **Profile** — optional avatar photo (local-only, `src/features/profile/avatarStorage.ts`),
  name, height, weight, birth date (age is derived, not
  stored), gender, fitness level (beginner / intermediate / advanced), and
  training goal (strength / hypertrophy / endurance), laid out in labeled
  Personal / Body / Training sections with fitness level and goal shown as
  pills. Fitness level and goal
  feed the selection algorithm directly (level penalizes exercises above the
  user, goal shifts the compound-vs-isolation balance); age also feeds
  selection (extra caution against expert-level movements past a caution-age
  threshold) plus the starting-weight and target-set estimates; gender feeds
  only the starting-weight estimate, not which exercises get picked — see
  ALGORITHM.md §1d for the full breakdown and rationale. An "Export history"
  action (2026-08-15), below "Delete profile", builds a JSON backup of the
  full workout history and hands it to the OS share sheet, so the user picks
  which app to send it through (mail, Drive, messenger, ...) — the app's
  only way to get data out, since there's no cloud sync (see "Non-MVP /
  backlog" below).

## Screens (MVP)

Core use case: user arrives at the gym and starts a workout.

1. **Muscle group selection** — fully automatic, based on training history (see "Exercise selection algorithm" below) rather than a fixed day-of-week schedule.
2. **Loading** — the app runs the exercise-selection algorithm locally (SQLite, no network). This is a brief UX pause rather than a real wait; can be a short animation or skipped entirely — decide during UI implementation. Optionally, before committing to it, the user can tap "View plan" on the Home tab's plan card to see this same generated list read-only — see "Workout preview" below; the session is only actually created once "Start workout" is pressed, from the card or from that preview.
3. **Workout screen (main)** — the generated exercise list for the session (5–7 exercises spanning that session's muscle groups, e.g. a Push day of ~2 chest + 2 shoulders + 1 triceps + 1 abs; 9 whole-body exercises on the full-body plan — see "Muscle group rotation" below). This is where the user spends most of the workout: mark each exercise as done and log weight / number of sets / reps per set, without leaving this screen. For dumbbell/kettlebell exercises, the weight entry is labeled "per hand" or "one hand" and, for two-implement exercises, shows a derived combined-weight line underneath (2026-08-09) — the app has always logged the per-implement figure, but a bare number was ambiguous about whether it meant one dumbbell or the pair. The active (expanded) exercise card can be collapsed back to a plain row (2026-08-07) to scan the rest of the list without losing track of which exercise is active; tapping any row re-expands it. An "Add exercise" affordance at the bottom of the list (2026-08-05) opens a search over the full catalog to append extra exercises to the in-progress session, beyond the auto-generated 5–7 — a manual escape hatch, not routed through the selection algorithm's scoring. Tapping a row there opens that exercise's detail screen (2026-08-09), matching the Exercises tab's catalog; adding/removing it from the selection is a separate button on the row. There is a "swap this exercise" control on the active card itself (machine busy/broken) — see "Exercise likes/dislikes" below for the other way a swap can trigger (disliking).
4. **Exercise detail** — opened from the workout screen, with two tabs:
   - **Instructions** — a static preview image (first frame from free-exercise-db's image sequence — the dataset has no real GIFs, just a few JPG frames per exercise; animating them is deferred post-MVP), step-by-step instructions, target sets/reps, and Like / "Don't suggest again" buttons (see "Exercise likes/dislikes" below). Disliking an exercise that belongs to the *active* session immediately swaps it for a replacement — see "Exercise likes/dislikes" below and `ALGORITHM.md` §1c. A dedicated swap control independent of disliking is still out of MVP scope.
   - **History** — per-exercise trend: PR weight, most recent weight, session count, and a line chart of max weight over time. This is where the per-exercise half of the "progress view" MVP feature lives; there's no standalone Progress *tab* (an earlier design had one, replaced once a per-exercise view proved more useful than picking an exercise out of a long list first) — but see "Progress trends" below for the separate cross-exercise screen pushed from Profile.

   Returns to screen 3.
5. **Workout summary** — shown after all exercises are marked complete. Summarizes the session (duration, total volume, etc.) and lets the user rate how the session felt (🙁 poor / 😐 average / 🙂 excellent) before closing the workout loop — see "Session feedback & autoregulation" below.

## Muscle group rotation

Which muscle group(s) to train each session is chosen automatically from a
fixed **Push / Pull / Legs** rotation, cycled by session order rather than
calendar day:

1. **Push** — chest, shoulders, triceps, abs (added 2026-07-25 once the
   catalog review flagged staple-worthy ab exercises with nowhere to slot in)
2. **Pull** — back (lats, middle back, lower back), biceps
3. **Legs** — quads, hamstrings, glutes (which also absorbs adductors/
   abductors — see ALGORITHM.md §1a/§6 item 13), calves

Grouped by movement pattern rather than raw body part — e.g. shoulders sit on
Push (they're a synergist in bench/overhead press), not on leg day. This
follows the frequency research of the last ~20 years (Schoenfeld et al.'s
2016 meta-analysis and later work): training a muscle **2×/week beats
1×/week** at equal weekly volume, which a 3-entry rotation delivers
automatically at typical gym-going frequency, unlike the classic 5-day
"one body part per day" bro split.

To pick the next session's groups: find the most recent **completed**
workout session, match the muscle groups it trained against the 3 rotation
entries above (best overlap), and advance to the next entry (wrapping
around). If there is no completed session yet (the user's very first
workout), default to entry 1 — **Push**.

This requires no schedule setup and no user input: it's derived entirely from
workout history, so a skipped or reordered session just shifts the rotation
rather than breaking it.

### Full-body alternative (2026-10-04)

That same history-derived design has one blind spot: it can't tell how
*often* the user trains. At one session a week the rotation gives each muscle
group a session every three weeks — too little to matter. So the rotation is
the default, not the only option: a **"Workout plan" toggle** in Profile >
Training switches to a full-body plan where every session covers the whole
body — 9 exercises, built from six fundamental compound movements (squat,
hip hinge, horizontal press, vertical pull, overhead press, horizontal pull)
plus direct work for abs and arms.

It's an explicit choice rather than something inferred from history: a plan
that silently reshapes itself based on how often someone showed up last month
would be unpredictable exactly when a missed week matters most. The toggle
affects **new sessions only** — past workouts keep reading as the plan they
were built with, and switching back resumes the Push/Pull/Legs cycle where it
left off.

Honest framing, stated in the app: at one session a week this is the best
available structure, not a route to fast progress. The weekly-volume targets
on the Progress trends screen assume the rotation at several sessions a week,
so on a full-body plan most muscle groups stay under target — expected at
that frequency, and the screen says so instead of suggesting volume the user
can't add. See `ALGORITHM.md` §1i.

## Exercise selection algorithm

Every session is **5 to 7 exercises total** — never fewer, never more —
spread as evenly as possible across the session's muscle groups so each one
gets at least one exercise (e.g. a Push day picks roughly 2 chest + 2
shoulders + 1 triceps + 1 abs; a Legs day, spanning more distinct muscle
tags, picks close to 1 per tag). This replaced an earlier "2 exercises per
muscle group,
whatever that adds up to" rule, which produced session lengths anywhere from
4 to 14 exercises purely as a side effect of how many muscle tags a given
body region happens to have in the exercise database — not a real
training-volume decision.

Within that budget, exercises aren't picked purely at random. Each candidate
gets a relevance score (curated "how staple is this movement" priority,
compound-movement bonus, a soft penalty for recent repeats that decays over
~3 sessions rather than a hard exclusion, a boost if the user has liked this
exercise, fit to the user's goal and level, and a hard filter for
unavailable equipment or exercises the user has disliked), then one is
sampled with probability weighted by that score — good exercises come up more often but
not always, so variety survives without forcing a swap on every session
(important, since **progressive overload — adding weight/reps on the same
lift over time — drives results more than exercise choice does**). When two
exercises are picked for the same body region, the second is chosen to
complement rather than duplicate the first (e.g. not two flat-bench
variations back to back). Full detail, scoring weights, and the underlying
research/tuning are in `ALGORITHM.md` (engineering design doc, not
duplicated here).

## Workout preview

Before committing to a session, the user can see exactly what the algorithm
above picked without starting it: a "View plan · 5–7 exercises" link sits
below the Home tab's plan card's "Start workout" button (2026-08-09) —
deliberately quiet (small eye icon, muted secondary text, no fill/border) so
it never gets mistaken for the primary action. Tapping it opens a read-only
preview screen: rotation title, an "N exercises · ≈ M min · S sets" summary,
then the exercise list grouped by muscle group (a header per group, e.g.
"Back · 2") showing each exercise's target sets × reps — no weights, since
those are only estimated once the session actually starts. A "Start workout"
button is pinned at the bottom; backing out instead creates nothing.

This only exists because it's essentially free: exercise selection was
already fully read-only up to the point a session gets written to the
database, so the preview screen reuses that exact same selection rather than
running a separate "preview mode." The one subtlety is that selection isn't
deterministic (candidates are sampled, not always the single best match, so
that variety survives without forcing a swap every session — see "Exercise
selection algorithm" above), so starting a session **from the preview**
reuses the precise list already shown rather than re-running selection and
risking a different result. Starting from the Home card directly (without
ever opening the preview) still selects fresh, same as before this existed —
there was nothing previously shown that a fresh selection could disagree
with.

## Rest timer

A 60-second countdown starts automatically after every logged set, shown as
a floating bar at the bottom of the workout screen (not a blocking modal —
the exercise list stays scrollable and usable while resting). The user can
add 15 seconds or skip it entirely. The flat 60s duration is a deliberate
final decision, not a placeholder: a goal/mechanic-aware table (strength +
compound up to 180s) was tried and reverted per user feedback — a 3-minute
timer read as broken/unfinished rather than intentional (see `ALGORITHM.md`
§1f). On-device verification of the background notification path (permission
prompt, Android notification channel, actual background delivery) is done —
see ROADMAP.md's Backlog/P0.

If the app is backgrounded or the screen locks before the timer ends, a
local notification fires as a fallback so the user still knows when rest is
over without having to keep the screen on. This is local-only — no server,
no push infrastructure, consistent with the app's offline-first requirement
— and degrades gracefully to in-app-only if the user denies the notification
permission prompt (the timer itself still works, just without the
background reminder). Full implementation detail in `ALGORITHM.md` is not
needed here since this is pure client-side UX, not part of the
exercise-selection algorithm; see `CLAUDE.md`'s project structure
(`useRestTimer`, `restTimerStore`, `RestTimerBar`) for where it lives.

## Exercise catalog

A third tab (**Exercises**, added 2026-07-25) lets the user browse the full
750-exercise database directly, independent of any workout session — for
looking something up or bookmarking a movement for later, rather than only
ever seeing exercises the selection algorithm happens to pick for a session.
This tab doesn't feed or read from the selection algorithm in any way; it's a
pure browsing/reference feature.

- **Search** — matches against the exercise name, live as you type.
- **Filters** — a single "Filters" button opens a bottom sheet with three
  sections: **Muscles** (6 coarse groups — Chest, Back, Legs, Shoulders,
  Arms, Abs — collapsing the database's 17 granular muscle tags into
  something scannable), **Equipment**, and **Category** (strength /
  stretching / cardio / etc.). Selections within a section combine with OR,
  sections combine with AND (e.g. Chest+Shoulders muscles, AND Barbell
  equipment). Active filters show as removable chips under the search box; a
  live count on the sheet's "Show N exercises" button previews the result
  before committing.
- **Favorites** — a heart icon per row, plus a "Favorites" toggle to view
  only favorited exercises. This is **the same signal** as the exercise
  detail screen's "Recommend more" button below, not a separate bookmark
  list (a short-lived separate `user_favorites` table was tried and dropped
  the same day, 2026-07-25, once this was decided): favoriting an exercise
  from the catalog also marks it liked for workout-generation scoring, and
  liking it from the detail screen also favorites it in the catalog. See
  "Exercise likes/dislikes" below.
- Tapping a row opens the same exercise detail screen used from an active
  workout (screen 4 above) rather than a separate detail view — its
  Instructions/History tabs and Like/Dislike controls work identically,
  just without a "back to workout" affordance (there's no active session to
  return to from here).

## Exercise likes/dislikes

The auto-selected exercise database has broad coverage (750 movements), so
it inevitably includes plenty of legitimate but less-familiar variants
(e.g. Good Morning, Floor Press) alongside the obvious defaults — not
"wrong" exercises, just not what a given user personally wants to see. There
is no *dedicated* "pick a specific replacement" swap control, so the exercise
detail screen instead offers two lightweight signals, per exercise, per user
— though dislike, below, does end up triggering a swap as a side effect:

- **Like** — a soft boost, so this specific exercise is favored more often
  (still probabilistic, not "always pick this"). Also **is** the Exercises
  tab's favorite signal (2026-07-25) — the heart icon there toggles this
  same preference, it isn't a separate bookmark, so an exercise liked here
  shows up favorited in the catalog and vice versa (see "Exercise catalog"
  above).
- **Dislike** ("don't suggest again") — a hard exclusion from *that user's*
  own selection pool, unlike the soft recency penalty above. If the disliked
  exercise is part of the *currently active* workout session, disliking it
  (after a confirmation prompt, added 2026-07-21 so an accidental tap doesn't
  swap an exercise mid-set) also swaps it for an equal-tier replacement in
  that session (see `ALGORITHM.md` §1c) — the future-selection exclusion
  isn't the only effect, so this is a practical, if narrow, form of exercise
  substitution.

A preference is one or the other, not both (liking something you'd
previously disliked overwrites the dislike), and both are undoable from the
same screen. Neither affects any other user.

## Session feedback & autoregulation

After finishing a workout, the summary screen asks a single question — how
did this session feel? — with three options: 🙁 **poor**, 😐 **average**,
🙂 **excellent**. This is the app's lightweight stand-in for a coach checking
in after a session, and it feeds forward into the *next* session on the same
three axes the rest of the algorithm already tunes:

- **Exercise selection** — a poor rating leans the next session slightly
  toward lower-fatigue isolation work; an excellent rating leans further into
  compound movements, since progressive overload is the primary driver of
  results.
- **Target reps** — nudged down by one rep after a poor session, up by one
  after an excellent one (changed 2026-08-08 from a whole extra/fewer *set*
  — that stacked with the weekly-volume nudge and made good sessions
  noticeably longer; see `ALGORITHM.md` §1b).
- **Starting weight** — the prefilled weight for a new exercise scales down
  slightly after a poor session, up slightly after an excellent one. This
  only applies to the cold-start estimate (an exercise the user has never
  logged before) — once real history exists for that exercise, the prefill
  uses the actual last-logged weight instead (see "Exercise selection
  algorithm" screens above), which the feedback nudge doesn't touch.

An average rating (or no rating yet, e.g. before the very first workout) is a
no-op — the estimate is unchanged. This is deliberately a **light nudge, not
a hard rule**: a single off day (poor sleep, stress, a bad lift) is noisy
signal on its own, so one `poor` rating shouldn't swing the next session
dramatically — the last 3 rated sessions are blended into a recency-weighted
trend rather than reading only the most recent one, so a single bad session
sandwiched between two good ones doesn't flip the next session by itself.
Full detail and the exact scoring/adjustment constants are in `ALGORITHM.md`
§1b.

## Progress trends

A second progress surface, pushed from the Profile screen (2026-08-09) — not
a new bottom tab, and deliberately not another "pick an exercise, then see
its chart" flow (that's what the exercise detail screen's History tab
already is; PRODUCT.md's own screens history above documents a standalone
Progress tab being tried and dropped for exactly that shape). Instead it
aggregates **across** exercises and muscle groups, the thing a single
exercise's History tab can't show:

- **Strength trend** — one card per compound exercise with two or more
  logged sessions: an estimated-1RM line chart plus a delta badge (latest vs.
  first point).
- **Weekly volume vs. targets** — this week's logged sets per muscle group
  against its MEV/MAV/MRV landmark, with a status pill.

Both reshape data the rule-based deload system already computes from real
logs (see `ALGORITHM.md` §1g/§1h) for direct display, instead of leaving it
locked inside a single binary "consider a deload week" banner. This is the
concrete answer to "trends from real logs, not just one rating after a
workout" — deeper than the single post-session 🙁/😐/🙂 feedback above, built
from every logged set rather than one self-reported number.

## Known limitations (exercise-selection algorithm)

What the algorithm doesn't do yet, in product terms — technical detail and
the full current list (including pure engineering debt) is in
`ALGORITHM.md` §6:

- **The goal/level scoring weights are a first guess, not validated** against
  training literature or real usage data — may need retuning once there's
  real usage to learn from.
- **The session-feedback adjustment amounts are also a first guess** — the
  compound-selection bias, the ±1 target-set shift, and the ±5–10%
  starting-weight scaling haven't been validated against real outcomes.
- **Volume, recovery, and deload thresholds are also first guesses** — the
  weekly MEV/MAV/MRV set targets, the muscle-recovery fatigue window, and
  every deload-trigger threshold (`ALGORITHM.md` §1g/§1h) are
  literature-adjacent estimates, not tuned against this app's own outcome
  data.

## Success metric

To be defined more precisely, but a reasonable starting point: **percentage of users who return for a second workout within 7 days of their first session.** This is a stronger signal than raw installs, since the app's value depends on repeated use.
