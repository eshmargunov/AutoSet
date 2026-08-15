# AutoSet — Product Experience Design Handoff
## State-Aware Home, Focused Active Workout, Reward Loop, and Progress Hierarchy

**Target baseline:** PR #14 — `redesign/autoset-minimal`  
**Scope:** Product-level UX and visual hierarchy improvements after the design-system pass  
**Priority:** P0 + P1  
**Do not treat this as another redesign.**

---

# 1. Objective

PR #14 already establishes a strong visual and component foundation:

- dark neutral palette;
- off-white primary actions;
- semantic success / warning / danger colors;
- `Screen`;
- `AppBar`;
- `SectionHeader`;
- `ListGroup` / `ListRow`;
- `Metric`;
- `Callout`;
- `SearchField`;
- `EmptyState`;
- `SetProgress`;
- `BottomLiveActivity`;
- `NumericControl`;
- design-system documentation;
- component gallery;
- guardrails against raw styling.

The next design step should happen at the **product-state and interaction level**, not in the token/component layer.

The product flow should become:

```text
Plan
↓
Train
↓
Complete
↓
Reward
↓
Recover
↓
Next plan
```

---

# 2. Core principles

## One dominant task per state

Each major screen should answer one question:

- Home → **What should I do now?**
- Active Workout → **What set am I doing now?**
- Rest → **When do I go again, and what is next?**
- Summary → **What did I accomplish?**
- Progress → **Am I improving?**

Avoid several equal-priority cards on one screen.

## Prefer state-driven UI over static dashboards

Home should change its main surface depending on the user's current state.

## Performance data must be non-judgmental

Normal training variation is information, not failure.

Do not use warning/danger for:

- fewer reps;
- lower weight;
- skipped sessions;
- fatigue;
- recovery;
- a rough workout.

## Reward must be earned

No coins, XP, streak flames, confetti, or meaningless praise.

Use subtle reward for:

- a new best;
- progression;
- meaningful consistency;
- workout completion.

## Reduce cognitive load during training

Assume the user may be standing, breathing hard, holding equipment, and looking at the phone for only a few seconds.

---

# 3. Preserve PR #14 decisions

Keep:

- dark neutral background;
- neutral Push/Pull/Legs visual treatment;
- gendered workout hero imagery;
- large `numericHero` weight display;
- off-white primary CTA;
- semantic green / amber / coral;
- `Metric`;
- `Callout`;
- `SetProgress`;
- `ListGroup` / `ListRow`;
- `BottomLiveActivity` as the basis for the rest state;
- grouped history;
- the current design-system architecture.

Do not:

- reintroduce permanent Push/Pull/Legs colors;
- put the active exercise back into a large bordered Card;
- redesign tokens again.

---

# 4. P0 — State-Aware Home

Create one primary Home surface:

```text
HomeStateHero
```

It may stay feature-local instead of becoming a global UI component.

Its footprint remains stable; its content changes by state.

## State: Ready to train

Use the current PR #14 hero as the baseline:

```text
TODAY

PULL

Back · Biceps · Rear delts

6 exercises · Auto-selected

[ Start workout ]

View plan ›
```

## State: Workout in progress

Do not replace the hero with a plain Resume button.

```text
IN PROGRESS

Lat Pulldown

Exercise 3 of 6 · Set 2 of 3

━━━━━━━━━━━━━━░░░

[ Continue workout ]
```

Optional:

```text
Pull · Started 18:42
```

## State: Deload suggested

Do not show a normal workout hero plus a competing warning Callout.

The adjusted workout is today's workout.

```text
TODAY

LIGHTER PULL

Back · Biceps · Rear delts

We reduced today's volume based
on your recent training.

[ Start adjusted workout ]

Why this changed ›
```

Use neutral Hero styling. Amber should be only a small status accent.

## State: Deload active

```text
TODAY

ADJUSTED PUSH

Lower volume · Same movement pattern

Your deload is active through 19 Aug.

[ Start workout ]

About deload ›
```

## State: Workout completed today

Do not immediately advertise the next workout.

```text
DONE FOR TODAY

Pull complete

46 min · 18 sets · 7,920 kg

NEW BEST
Lat Pulldown · 47.5 kg

View workout ›
```

Keep this state until the next day or another defined reset point.

## State: Neutral / no workout

```text
READY WHEN YOU ARE

No workout scheduled right now.

[ Start workout ]
```

Do not turn inactivity into a warning.

---

# 5. Home hierarchy

Recommended order:

```text
AppBar / greeting

HomeStateHero

Weekly Frequency

History
```

Integrate recovery/deload information into `HomeStateHero` whenever it changes today's training.

Use a separate `Callout` only for secondary information.

---

# 6. Weekly Frequency

Keep the current lightweight PR #14 direction.

Semantic treatment:

- completed day → success;
- today → neutral/current emphasis;
- future → receded;
- missed past day → neutral.

Do not use danger/warning for a missed day.

---

# 7. P0 — Active Workout hierarchy

Keep the current PR #14 foundation:

- active exercise on canvas;
- large weight;
- separate reps control;
- `SetProgress`;
- thin session progress;
- upcoming exercises secondary.

Push the single-task model further.

## Current Set should outrank Exercise number

Recommended hierarchy:

```text
‹              SET 2 OF 3              …

━━━━━━━━━━━━━━━░░░

Lat Pulldown

Exercise 3 of 6
Last time · 3×10 · 45 kg


             47.5 kg
          −           +

               10
          −   REPS    +


●━━━━━━ ◉━━━━━━ ○

[ Complete set ]
```

Priority:

1. current set;
2. exercise;
3. weight;
4. reps;
5. set completion;
6. session context.

The session progress bar remains secondary.

---

# 8. Remove Collapse

The active exercise should always remain expanded.

Remove the explicit Collapse action.

Keep Swap, but reduce its prominence.

Preferred:

```text
•••
```

or a small secondary action.

Possible future menu:

```text
Swap exercise
View exercise
Skip exercise
```

Do not let secondary controls compete with weight/reps.

---

# 9. Completed exercises should recede

Do not keep completed exercises at the same hierarchy as current/upcoming work.

Recommended:

```text
CURRENT

Lat Pulldown
...


UP NEXT

Seated Row
3 × 10

Biceps Curl
3 × 12


2 completed ›
```

Tapping `2 completed ›` may expand or navigate.

---

# 10. Up Next

Keep upcoming rows simple:

```text
Seated Row
3 × 10
```

Optional:

```text
45 kg target
```

Avoid excessive metadata.

---

# 11. P0 — Persistent bottom workout action

Create a persistent bottom interaction area:

```text
BottomWorkoutAction
```

It should reuse/evolve the current `BottomLiveActivity`.

## State: Working

```text
┌───────────────────────────────┐
│          Complete set         │
└───────────────────────────────┘
```

Requirements:

- safe-area aware;
- stable position;
- reachable without scrolling;
- visually dominant.

## State: Rest

After set completion, transition the same bottom area into:

```text
REST                              01:14

Next · Set 3 of 3
47.5 kg × 10

████████████░░░

+30 sec                          Skip
```

## State: Ready

When rest reaches zero:

```text
READY

Set 3 of 3 · 47.5 kg × 10

[ Start set ]
```

If explicit Start Set is unnecessary, return to working mode while preserving readiness context.

Core continuity:

```text
Complete set
↓
Rest
↓
Ready
```

---

# 12. Rest context

The timer must show:

```text
REST
01:14

Next · Set 3 of 3
47.5 kg × 10
```

Optional: exercise name.

Do not overload the timer.

Keep the information model compatible with future:

- iOS Live Activity;
- Dynamic Island;
- Apple Watch;
- Wear OS;
- lock screen.

Minimum transferable payload:

```text
exercise
set number
weight
reps
remaining rest
```

---

# 13. P0 — Non-judgmental semantic states

## Fatigue

Do not use:

```text
fatigued → danger
```

Use:

```text
fresh       → neutral
recovering  → neutral / subtle amber
fatigued    → warning
```

## Subjective workout feedback

Do not map rough/poor feedback to warning.

Use neutral selection:

```text
🙂 Great
😐 Okay
🙁 Rough
```

## Under-target reps

Use neutral copy:

```text
8 / 10 reps
```

or:

```text
2 reps below today's target
```

No red.

## Lower weight

Use neutral/informational copy:

```text
42.5 kg
Adjusted from 45 kg
```

## Missed workout

Prefer:

```text
No workout logged
```

or:

```text
Last workout · 4 days ago
```

Avoid punitive language.

---

# 14. Danger color rules

Reserve danger/coral for:

- destructive actions;
- failed operations;
- invalid input;
- unrecoverable state;
- genuinely excessive workload / over-limit;
- future safety-critical states.

Do not use it for emotional evaluation or normal performance variance.

---

# 15. P1 — Set completion feedback

Sequence:

```text
Tap Complete set
↓
light/medium haptic
↓
active set marker transitions to completed
↓
set progress advances
↓
optional progression / PR feedback
↓
bottom action transitions into Rest
```

Use existing motion tokens.

Target:

```text
140–300 ms
```

No confetti.

---

# 16. PR feedback

If a meaningful new best occurs:

```text
NEW BEST

47.5 kg
+2.5 kg since last time
```

Use:

- muted success surface/text;
- short entrance motion;
- subtle haptic.

Do not use a modal.

---

# 17. P1 — Workout Summary

Preserve the current PR #14 structure:

```text
success mark
Workout Complete
workout/date
three metrics
subjective feedback
Done
View details
```

Add at most one earned highlight.

## Highlight priority

1. personal best;
2. meaningful weight progression;
3. meaningful consistency;
4. meaningful workout milestone;
5. nothing.

Example:

```text
NEW BEST

Lat Pulldown
47.5 kg

+2.5 kg since last time
```

Alternative:

```text
CONSISTENCY

3 workouts this week

Your most consistent week this month
```

If nothing meaningful happened, omit the block entirely.

---

# 18. Recommended Summary layout

```text
✓

WORKOUT COMPLETE

Pull · 15 August


46 min      18 sets      7,920 kg


NEW BEST

Lat Pulldown
47.5 kg
+2.5 kg since last time


HOW DID IT FEEL?

🙂 Great     😐 Okay     🙁 Rough


[ Done ]

View details ›
```

Place the earned highlight between metrics and subjective feedback.

---

# 19. Summary motion

Use a short non-blocking sequence:

```text
check appears
↓
title appears
↓
metrics settle
↓
optional highlight appears
```

Target perceived duration:

```text
~300–450 ms
```

The screen must remain interactive immediately.

---

# 20. P1 — Home completed state

After Summary, Home still remembers what happened:

```text
DONE FOR TODAY

Pull complete

46 min · 18 sets · 7,920 kg

NEW BEST
Lat Pulldown · 47.5 kg

View workout ›
```

Do not immediately revert to the next-plan hero.

This closes the loop:

```text
Plan
→ Train
→ Complete
→ Reward
→ Recover
→ Next plan
```

---

# 21. P1 — Progress hierarchy

The current `Trends` screen already contains:

- strength trends;
- volume ranges;
- needs-attention rows;
- on-target groups;
- recommendations.

Add a glanceable summary before detailed analysis.

## Rename user-facing title

Use:

```text
Progress
```

The route/file may remain `trends.tsx`.

## Progress Overview

Example:

```text
PROGRESS

Last 4 weeks


STRENGTH
+4.3%

WORKOUTS
12

CONSISTENCY
3.0 / week

TRAINING RANGE
8 / 10 on target
```

Reuse the existing `Metric` component.

Do not create a second dashboard UI system.

---

# 22. Progress hierarchy

Recommended order:

```text
AppBar
Progress

Overview metrics

Recommendation / Callout if needed

STRENGTH
top exercise changes

VOLUME
needs attention
on target

Detailed rows
```

The user should understand overall direction before reading muscle-level detail.

---

# 23. Progress tone

Use descriptive copy rather than judgmental scoring.

Prefer:

```text
Chest
6 sets · target starts at 8
```

over:

```text
Chest below target
```

Prefer:

```text
2 workouts / week
```

over:

```text
Poor consistency
```

---

# 24. Recovery / Deload copy

Recovery should feel like intelligent adaptation.

Prefer:

```text
We reduced today's volume
based on your recent training.
```

over:

```text
You are too fatigued.
```

Prefer:

```text
Recovery day
```

over:

```text
Workout unavailable
```

---

# 25. Motion usage

Use existing motion tokens only for state change.

## Fast

- press feedback;
- set marker;
- small icon/chip response.

## Normal

- Complete Set → Rest;
- PR feedback;
- row expansion.

## Slow

- Summary entrance;
- HomeStateHero state transition.

Do not add ambient decorative motion.

---

# 26. Haptics

Recommended:

- Complete set → light/medium impact;
- New PR → subtle success haptic;
- Workout complete → success notification haptic;
- destructive action → warning/error haptic if appropriate.

Do not use haptics for every navigation tap.

---

# 27. Accessibility

## Current Set

Expose:

```text
Set 2 of 3
```

## SetProgress

Do not rely only on dots/colors.

Accessible state:

```text
Set 1 complete
Set 2 current
Set 3 not started
```

## Rest

Expose:

```text
Rest time remaining: 1 minute 14 seconds.
Next: set 3 of 3, 47.5 kilograms, 10 reps.
```

## Feedback

Keep:

```tsx
accessibilityState={{ selected: true }}
```

for the selected state.

Never communicate fatigue/recovery/over-limit only through color.

---

# 28. Feature-level components

Prefer feature-local components:

```text
src/features/home/components/HomeStateHero.tsx
src/features/workout/components/BottomWorkoutAction.tsx
src/features/workout/components/WorkoutHighlight.tsx
src/features/progress/components/ProgressOverview.tsx
```

Do not place them in `src/components/ui/` unless reuse outside the feature is proven.

---

# 29. Suggested HomeState model

```ts
type HomeState =
  | {
      type: 'ready';
      rotation: RotationKey;
      muscles: string[];
      exerciseCount: number;
    }
  | {
      type: 'in_progress';
      exerciseName: string;
      exerciseIndex: number;
      exerciseTotal: number;
      setIndex: number;
      setTotal: number;
    }
  | {
      type: 'deload_suggested';
      rotation: RotationKey;
      explanation: string;
    }
  | {
      type: 'deload_active';
      rotation: RotationKey;
      activeUntil: Date;
    }
  | {
      type: 'completed_today';
      rotation: RotationKey;
      durationMinutes: number;
      sets: number;
      volumeKg: number;
      highlight?: WorkoutHighlightData;
    }
  | {
      type: 'neutral';
    };
```

Keep state selection outside rendering where practical.

---

# 30. Suggested BottomWorkoutAction API

```ts
type BottomWorkoutActionProps =
  | {
      state: 'working';
      onCompleteSet: () => void;
      disabled?: boolean;
    }
  | {
      state: 'rest';
      remainingSeconds: number;
      durationSeconds: number;
      nextSet: {
        setNumber: number;
        totalSets: number;
        weightKg: number;
        reps: number;
      };
      onAddTime: () => void;
      onSkip: () => void;
    }
  | {
      state: 'ready';
      nextSet: {
        setNumber: number;
        totalSets: number;
        weightKg: number;
        reps: number;
      };
    };
```

---

# 31. Suggested WorkoutHighlight model

```ts
type WorkoutHighlightData =
  | {
      type: 'personal_best';
      exerciseName: string;
      value: string;
      delta?: string;
    }
  | {
      type: 'consistency';
      workoutsThisWeek: number;
      message: string;
    }
  | {
      type: 'progression';
      exerciseName: string;
      deltaKg: number;
    };
```

Only one primary highlight should be selected.

Selection logic should be deterministic.

---

# 32. Implementation order

## Phase 1 — Home state model

Implement:

```text
ready
in_progress
deload_suggested
deload_active
completed_today
neutral
```

Render one dominant Home hero.

## Phase 2 — Active Workout simplification

- remove Collapse;
- keep active exercise expanded;
- reduce completed exercise visibility;
- keep only Up Next in primary flow;
- promote current set hierarchy.

## Phase 3 — Bottom workout action

Evolve `BottomLiveActivity` into a persistent working/rest/ready state.

## Phase 4 — Semantic tone cleanup

Update:

```text
fatigued
recovering
rough feedback
under-target
```

to non-judgmental semantics.

## Phase 5 — Summary highlight

Add one optional earned highlight.

## Phase 6 — Home completed state

Carry the latest workout result back to Home.

## Phase 7 — Progress Overview

Rename UI label to `Progress`.

Add high-level metrics above detailed analysis.

## Phase 8 — Motion and haptics

Add:

- set completion transition;
- bottom-state transition;
- PR entrance;
- workout-complete entrance.

---

# 33. Acceptance criteria — Home

- [ ] Home has one dominant primary state.
- [ ] In-progress workout does not degrade to a plain Resume button.
- [ ] Deload does not compete with the workout hero.
- [ ] Completed workout remains acknowledged on Home.
- [ ] Rest/recovery/missed states do not use punitive semantics.
- [ ] Weekly Frequency remains secondary.

---

# 34. Acceptance criteria — Active Workout

- [ ] Active exercise is always expanded.
- [ ] Collapse action is removed.
- [ ] Current set is more prominent than exercise number.
- [ ] Weight remains the dominant numeric object.
- [ ] Completed exercises recede.
- [ ] Up Next remains visible but secondary.
- [ ] Complete Set is reachable without scrolling.

---

# 35. Acceptance criteria — Rest

- [ ] Rest uses the same bottom interaction zone as Complete Set.
- [ ] Timer displays next-set context.
- [ ] Rest does not block the workout screen.
- [ ] `+30 sec` and `Skip` remain accessible.
- [ ] Information model is compatible with future Live Activity / Watch surfaces.

---

# 36. Acceptance criteria — Semantic tone

- [ ] `fatigued` is not danger.
- [ ] rough/poor subjective feedback is not warning.
- [ ] under-target reps are not red.
- [ ] lower weight is not red.
- [ ] missed sessions are not presented as failures.
- [ ] danger remains reserved for destructive/error/over-limit states.

---

# 37. Acceptance criteria — Summary

- [ ] Current success → metrics → feedback structure is preserved.
- [ ] At most one earned highlight is shown.
- [ ] Highlight disappears if nothing meaningful happened.
- [ ] No confetti or generic achievement spam.
- [ ] Completion motion is short and non-blocking.

---

# 38. Acceptance criteria — Progress

- [ ] User-facing title is `Progress`.
- [ ] Overview metrics appear before detailed analysis.
- [ ] Overall direction is understandable at a glance.
- [ ] Detailed strength/volume analysis remains available.
- [ ] Copy remains descriptive rather than judgmental.

---

# 39. What not to change

Do not:

- redesign tokens;
- replace `Metric`;
- replace `Callout`;
- create generic cards for every state;
- add coins/XP/streak flames/confetti;
- color-code Push/Pull/Legs permanently;
- re-card the Active Exercise;
- show several equally prominent Home cards;
- use danger for subjective performance;
- add dashboard density to Active Workout;
- make the rest timer modal.

---

# 40. Final product test

A user should answer these almost immediately:

## Home

> What should I do now?

## Active Workout

> What set am I doing and at what weight?

## Rest

> How long until I go again, and what is next?

## Summary

> What did I accomplish?

## Progress

> Am I improving?

If the user has to scan multiple equal-priority blocks to answer one question, the hierarchy is not finished.

---

# 41. Final principle

PR #14 solves the system-level visual consistency problem.

This pass should solve the **attention and state problem**.

The next AutoSet should feel like:

> one intelligent training state at a time

rather than:

> a collection of well-designed fitness screens.
