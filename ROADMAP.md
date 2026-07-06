# Roadmap — Gym App

Tracks the overall project plan and current status. See [PRODUCT.md](./PRODUCT.md) (concept, screens, algorithm), [DATABASE.md](./DATABASE.md) (schema), and [CLAUDE.md](./CLAUDE.md) (stack, code conventions) for details behind each decision below.

## Stage 0 — Concept ✅ done

- Problem, target audience, value proposition — defined in PRODUCT.md
- Competitors — explicitly skipped for now, revisit later with real Google Play review data
- MVP feature list — defined
- Screens and navigation (5-screen main flow + onboarding + drawer menu with history/profile) — defined
- Exercise selection algorithm (MVP version: 2 random exercises per muscle group, excluding last 3 sessions) — defined
- Data source decision: **free-exercise-db** (public domain), chosen specifically because the app is planned to have a paid version — an alternative dataset (hasaneyldrm/exercises-dataset) was considered and rejected due to unclear commercial rights on the underlying data and no media actually being shipped
- Database schema (9 entities) — defined in DATABASE.md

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

## Stage 4 — MVP development — not started

Actual coding hasn't started. Recommended to do this in **Claude Code** (or opencode), pointed at the repo with all four markdown files already in place, so the agent has full context. Suggested order, based on what's already decided:

1. Project scaffold (navigation, theme, empty screens) per CLAUDE.md structure
2. DB setup: schema + migrations + seed script importing free-exercise-db into SQLite
3. Onboarding flow (profile + weekly schedule setup)
4. Main workout flow: muscle group selection → loading → exercise list (with logging) → exercise detail → summary
5. Drawer menu: workout history, profile (incl. schedule editing)
6. Rest timer, local notifications

## Stage 5 — Testing — not started

## Stage 6 — Publishing prep — not started

Note: paid version is planned — revisit Google Play monetization setup (in-app purchases / paid app listing) and make sure only free-exercise-db-derived content ships, per the licensing decision above.

## Stage 7 — Post-launch — not started

## Open decisions carried forward (not blocking, but worth revisiting)

- Equipment-availability filtering in the exercise algorithm — out of MVP
- Exercise substitution on the workout screen — out of MVP
- Fitness level influencing the selection algorithm — informational only in MVP
- Russian localization of exercise instructions — deferred; if pursued, translate free-exercise-db's own instructions rather than reusing any other dataset's translated text