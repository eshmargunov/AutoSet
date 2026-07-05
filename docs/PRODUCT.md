# Product Concept — Gym App

## Problem

Most workout-tracking apps require the user to manually build and manage their own training program — choosing exercises, planning splits, avoiding repetition. This is time-consuming and requires training knowledge many users don't have. People end up either reusing the same few exercises every time (plateauing) or skipping structured tracking altogether.

## Target audience

- **Primary**: broad, general audience — no specific specialization (not limited to beginners, powerlifters, or crossfitters). Anyone who goes to the gym and wants a low-effort way to train effectively.
- **Secondary**: none defined yet — revisit once MVP has real usage data.
- **Out of scope for MVP**: highly specialized training styles (powerlifting meet prep, bodybuilding peak week, sport-specific periodization). These require expert-level programming the MVP won't attempt.

## Value proposition

The core differentiator is **smart exercise selection**, not just logging:

- The app maintains a large, well-structured exercise database (tagged by muscle group, equipment, movement pattern).
- At the start of a workout, the user picks a muscle group (or a few).
- The app automatically selects a relevant, effective set of exercises for that session — instead of the user manually assembling a routine.
- The selection logic avoids repeating the same exercises used in the previous session(s) for that muscle group, encouraging variety and more complete muscle development over time.

This turns the app from a passive logbook (like Strong/Hevy/Jefit) into an active workout planner that removes the "what should I do today" decision fatigue — while still logging sets, weight, and reps like a standard tracker.

> Note: the exact selection algorithm (how much randomness vs. progressive structure, how many exercises per muscle group per session, how "recently used" is defined) needs to be designed separately — see open questions below.

## Competitors

*Skipped for now — to be filled in later with real data from Google Play reviews (Strong, Hevy, Jefit).*

## MVP features

1. Exercise database, tagged by muscle group / equipment / movement pattern
2. Muscle-group selection screen at the start of a workout
3. Automatic exercise selection for the session, based on:
   - selected muscle group(s)
   - exclusion of exercises used in the recent previous session(s) for that muscle group
4. Workout logging: sets, reps, weight per exercise
5. Rest timer between sets
6. Workout history (past sessions, what was done and when)
7. Basic progress view (e.g. weight/reps trend per exercise over time)

## Non-MVP / backlog

- AI-based recommendations beyond simple rotation logic (e.g. adapting to fatigue, progressive overload suggestions)
- Custom/manual program builder (user defines their own fixed routine)
- Social features (sharing workouts, following friends)
- Body measurements / photos tracking
- Advanced analytics (volume load, muscle group balance over time)
- Cloud sync / multi-device support
- iOS version (comes after Android MVP is validated)

## Data source

**Exercise database**: seed from [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain JSON, ~800 exercises). Import once into local SQLite at first app launch / build time — the app is offline-first, so no live API calls or rate-limited third-party services should be used for core exercise data.

If muscle-group tagging from free-exercise-db turns out insufficient for the selection algorithm, consider supplementing with the muscle-group mapping from [exercemus/exercises](https://github.com/exercemus/exercises) (note: exercise data there is individually licensed per exercise — check terms before reusing beyond metadata/tagging structure).

## Open questions (to resolve before/during MVP design)

- How many exercises should be selected per muscle group per session?
- How is "recently used" defined — last session only, or last N sessions / last N days?
- Should the user be able to swap out an auto-selected exercise if they don't like it (e.g. no equipment available)?
- How is exercise "effectiveness" ranked when the app picks from the pool (e.g. compound movements prioritized over isolation)?

## Success metric

To be defined more precisely, but a reasonable starting point: **percentage of users who return for a second workout within 7 days of their first session.** This is a stronger signal than raw installs, since the app's value depends on repeated use.
