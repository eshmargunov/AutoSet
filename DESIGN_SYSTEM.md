# AutoSet Design System

This is the single reference for AutoSet's design system: the tokens in
`src/theme/tokens.ts`, the shared primitives in `src/components/ui/`, the
rules for when to use which, and what's enforced automatically vs. left to
review.

It documents the system as it stands after two passes on
`redesign/autoset-minimal`:

1. **PR #14** — rewrote `src/theme/tokens.ts` to the "AutoSet Minimal" dark
   scale (off-white primary instead of blue) and introduced the primitives
   (`Screen`, `AppBar`, `SectionHeader`, `ListGroup`/`ListRow`, `Metric`,
   `NumericControl`, `SetProgress`, `BottomAction`, `Callout`,
   `BottomLiveActivity`, `IconButton`), restyling existing ones (`Text`,
   `Button`, `Chip`, `SegmentedControl`) in place. Every screen (Home, Active
   Workout, Preview/Summary, Onboarding, Profile/Equipment/Trends, Exercises
   catalog/Detail/Add Exercise/Filter sheet) was then rebuilt against these
   primitives, and three components orphaned by the rebuild (`EyeIcon`,
   `NumericStepper`, `Tile`) were deleted, along with the old
   `RestTimerBar` (replaced by `BottomLiveActivity`).
2. **The design-system hardening pass** (originally specified in
   `AutoSet_esign_System_Hardening_Handoff.md`, since folded into this file
   and removed — see git history for the original if needed) — removed
   remaining magic values from those primitives, extracted `SearchField` and
   `EmptyState` from duplicated screen code, added virtualized-list support
   to `ListRow`, normalized `TextInput` typography, added a component
   gallery and a lint guardrail, and did a pass on accessibility for shared
   controls. §9 below tracks this pass's Definition of Done.

If a future change touches tokens or `src/components/ui/**`, update this
file in the same PR — it's meant to stay accurate, not to be a changelog.

---

## 1. Principles

- **No repeated product-level visual decisions outside the design system.**
  The goal was never "no inline styles anywhere" — screen-specific
  composition (`flex: 1`, `position: 'absolute'`, a hero image's
  `width: '46%'`, an empty-state's centered layout) stays local. What
  doesn't stay local is a color, font size, or radius that represents an
  actual design decision — those live in `src/theme/tokens.ts`.
- **Promote components only where duplication is already proven.**
  `SearchField` and the virtualized `ListRow` grouping only exist because
  two+ screens had already independently written the same thing. Don't
  extract a component pre-emptively because it *might* be reused later —
  see §6.
- **A named local constant is a legitimate alternative to a global token.**
  Component-specific anatomy (e.g. `IconButton`'s small-variant radius,
  `ListGroup`'s row padding/min-height) is fine as a `const` at the top of
  that file. It only needs to become a token in `tokens.ts` if the value is
  a *reusable* decision, not just because it's a literal number.

---

## 2. Tokens (`src/theme/tokens.ts`)

Every primitive reads from here. Do not hardcode a hex color, `fontSize`,
`lineHeight`, or `borderRadius` number inside `src/components/ui/**` — see
the guardrail in §7.

### spacing

```
xs: 4   sm: 8   md: 12   lg: 16   screen: 20   xl: 24   xxl: 32   xxxl: 40   huge: 48
```

`spacing.screen` is the default horizontal screen padding (`Screen` applies
it automatically). Arithmetic like `spacing.md + 2` still shows up inside a
handful of components (`Callout`, `ListGroup`'s row padding, `SectionHeader`)
— that's deliberate: those values are that component's own anatomy, not a
new step in the spacing scale, so they're named local constants instead
(`CALLOUT_PADDING`, `LIST_ROW_HORIZONTAL_PADDING`, `HEADER_MARGIN_BOTTOM`)
rather than polluting `spacing` with one-off numbers.

### radii

```
control: 14   card: 18   hero: 22   sheet: 26   pill: 999
```

`radii.pill` is the "always render as a full circle/stadium regardless of
box size" trick value — reach for it instead of hand-computing
`width / 2` for a circular dot or avatar.

### colors

Surfaces / text / primary (unchanged since PR #14):

```
background         #090A09
surface             #111310
surfaceRaised        #181A17
surfaceInteractive    #20221F
border               #292C28
borderSubtle          #1C1F1C

textPrimary          #F4F5F2
textSecondary          #A1A39E
textTertiary             #666963
textDisabled              #474A45

primary               #F2F4EF
primaryMuted          rgba(242, 244, 239, 0.12)
onPrimary            #0A0B0A
onPrimarySecondary    #50534E   de-emphasized text on a colors.primary surface (BottomLiveActivity)
onPrimarySurface      #E3E6DF   opaque raised chip background on a colors.primary surface (BottomLiveActivity)
```

`onPrimarySecondary`/`onPrimarySurface` are the on-primary counterparts to
`textSecondary`/`surfaceRaised` — for content sitting directly on a
`colors.primary`-colored surface instead of the app's usual dark
background. Not part of the `*Muted` family (that's translucent tints
elsewhere in this palette) — both are opaque.

Status (green/amber/coral only — never blue, never for the Push/Pull/Legs
rotation itself):

```
success        #75D58A   successMuted  rgba(117, 213, 138, 0.12)   successBorder  rgba(117, 213, 138, 0.20)   successStrong  rgba(117, 213, 138, 0.20)
warning        #D8AE67   warningMuted  rgba(216, 174, 103, 0.12)   warningBorder  rgba(216, 174, 103, 0.22)
danger         #FF7D70   dangerMuted   rgba(255, 125, 112, 0.11)   dangerBorder   rgba(255, 125, 112, 0.22)
```

`*Border` is for a 1px status border (`Callout`, `Button`'s danger variant).
`successStrong` is a separate token that happens to share `successBorder`'s
value — it's for a *fill* (the new-PR icon badge on the workout screen), not
a border; kept as its own name so a reader isn't confused by
`backgroundColor: colors.successBorder`.

Overlay / surface roles added by the hardening pass:

```
overlayStrong          rgba(9, 10, 9, 0.94)     BottomAction's fade-to-background gradient stop
surfaceHero            #242424                  flat neutral-gray hero card background (Home) — no hue bias
progressTrackOnLight   rgba(10, 11, 10, 0.18)   a progress track sitting on a light/primary surface
historyIndicator       #575B55                  neutral leading bar on a matched-rotation history row
```

**Not every color is a token.** `shadowColor: '#000000'` (Card,
BottomLiveActivity) is deliberately left as a raw value — it's a physical
shadow constant, not a design decision. Don't add `colors.shadow` for it.

### typography

Applied via the `Text` component's `variant` prop (`<Text variant="body">`),
never by hand-copying the numbers:

```
display        34 / 39   700
pageTitle      28 / 32   700
sectionTitle   20 / 25   600
title          18 / 23   600
bodyStrong     15 / 21   600
body           15 / 21   400
caption        12 / 17   400
micro          10 / 14   500
sectionLabel   11 / 15   700   letterSpacing 1.1   (uppercase left to the consumer via textTransform)
numeric        24 / 28   700   tabular-nums
numericHero    56 / 58   700   tabular-nums, letterSpacing -1.5
```

(`fontSize / lineHeight`, `fontWeight`.)

Keep `fontVariant: ['tabular-nums']` on any numeric-display style, existing
or new — it's what stops a changing weight/rep number from shifting the
surrounding layout width as digits change.

`numericHero`'s `letterSpacing: -1.5` lives on the token itself, not on each
consumer — `Metric`'s hero stat, the active-workout weight editor, and
`NumericControl`'s hero variant all get the same tight tracking
automatically instead of three components independently deciding whether to
apply it.

`TextInput` can't use the `Text` component (RN limitation), so it spreads
the raw style object instead: `style={[typography.body, {...}]}`
(`SearchField`) or `style={[typography.numericHero, {...}]}` (the active
workout screen's weight editor). Every editable/non-editable pair of the
same number (e.g. the weight display vs. its inline edit field) should
share one typography source — don't let the `TextInput` drift from the
`Text` it toggles with.

### motion

```
fast: 140ms   normal: 200ms   slow: 300ms
```

### opacity

```
pressed: 0.6    // ListRow / IconButton pressed feedback
disabled: 0.4   // IconButton disabled state
```

Only values that already matched *exactly* across components were
centralized here. `Button` intentionally uses stronger values (`0.5`
disabled, `0.8` pressed) because it's a solid fill and needs to stay more
legible when dimmed — that stays local to `Button.tsx`, documented inline,
rather than being forced onto this scale. Don't "fix" that without checking
the visual result first.

### controlSize

```
small: 34   default: 40   large: 52
```

Reused by `IconButton` (`small`/`default`) and every round stepper button
(`NumericControl`'s hero variant, the active workout screen's weight
`RoundControl`) (`large`). `radius = controlSize.large / 2` for those, not a
separate hardcoded `26`.

---

## 3. Shared components (`src/components/ui/`)

### Screen

Owns app background, safe-area top inset, default horizontal padding,
status bar style, and optional scrolling (`scroll` prop). Bottom safe-area
is left to `BottomAction`/the tab bar, not `Screen`, to avoid double
padding. Don't reintroduce manual `paddingTop: insets.top` in a route.

### AppBar

Replaces route-specific headers. `title`/`subtitle`/`titleVariant`, or
`back` + `onBack`, or a `centerSlot` escape hatch for non-text center
content (e.g. a "3 of 6" progress caption). Don't build a
`WorkoutHeader`/`ProfileHeader`/etc. unless the behavior actually diverges.

### Text

`variant` (one of the typography names above) + `color` (any `colors.*`
key). This is the only place a screen should be picking a font size.

### SectionHeader

Uppercase micro label + optional trailing value/action, using
`variant="sectionLabel"` internally. `label` + optional `trailing`.

### Button

`variant`: `primary | secondary | ghost | danger | success`. `success` is the
muted-fill-plus-border treatment (mirrors `danger`) in `colors.success` —
used by the workout screen's "Finish workout" button once every
exercise/set is logged. `disabled`, `fullWidth` (default `true`). Icon-left
layout via `icon={(color) => <Icon .../>}`.

### IconButton

The standard icon-only interaction primitive — `accessibilityLabel` is a
**required** prop (not optional), so an icon button can't ship without one.
`variant`: `plain | surface`. `size`: `default | small`
(`controlSize.default` / `controlSize.small`).

### Card

Generic bordered surface. `raised` adds a shadow — reserved for the one
"this is what you're doing right now" card (the active exercise) so it
doesn't get diluted into a default treatment everything uses.

### ListGroup / ListRow

The grouped-list pattern: one shared surface with dividers between rows,
not one bordered card per row. Default for settings, history, and secondary
workout lists.

```tsx
<ListGroup>
  <ListRow leading={...} title="..." subtitle="..." trailing={...} onPress={...} />
  <ListRow title="..." />
</ListGroup>
```

**Virtualized lists (`FlatList`) can't be wrapped in `ListGroup`** — it
inserts dividers by iterating actual React children, which doesn't work
against virtualization. For those, render standalone `ListRow`s with
`groupedPosition` instead — the row then owns its own surface color, corner
rounding, and top divider instead of relying on a wrapper:

```tsx
<ListRow
  groupedPosition={toGroupedPosition(isFirst, isLast)} // 'first' | 'middle' | 'last' | 'only'
  leading={...}
  title="..."
  trailing={...}
  onPress={...}
/>
```

`toGroupedPosition` is exported from the same module — use it instead of
re-deriving the four-way branch per screen. This is what the exercise
catalog and add-exercise flow's `FlatList` rows use now (`ExerciseRow`,
`ExerciseSelectRow`).

If a row needs opacity/press behavior that doesn't match `ListRow`'s own
built-in `onPress` handling (e.g. a "this item is already added, dim it,
but pressing it still navigates" state), don't pass `onPress` to `ListRow`
— wrap the whole `<ListRow groupedPosition=... .../>` (no `onPress`) in your
own `Pressable` instead, exactly as `ExerciseSelectRow` does. `ListRow`'s
own press-opacity would otherwise stack multiplicatively with an outer
dimming opacity and over-darken the row on press.

### SearchField

```tsx
<SearchField
  value={query}
  onChangeText={setQuery}
  placeholder="..."
  onClear={() => setQuery('')}
  clearAccessibilityLabel="..."
/>
```

One low-contrast interactive surface — border only lifts a shade on
focus/content, never to the primary accent. **Owns its own focus state**
internally; don't reintroduce a parent-level `isFocused` `useState` unless a
screen genuinely needs to observe focus for something beyond this
component's own border treatment (neither current call site does).
`autoFocus` and `disabled` are supported but currently unused in the app.

### EmptyState

```tsx
<EmptyState title="..." description="..." />          // text only — valid on its own
<EmptyState compact title="..." />                     // tighter padding, nested in an already-padded section
<EmptyState title="..." description="..." primaryAction={<Button .../>} secondaryAction={<Button .../>} />
```

Don't force an icon/illustration — `icon` is optional. Currently used by
Home's workout-history empty state (`compact`), the exercise catalog's
empty search results, and the add-exercise flow's empty search results.
Reach for this instead of a local centered `View` + `Text` for any new
"nothing here yet" state (favorites list, filtered progress history,
future recommendation surfaces, …).

### Callout

`tone`: `neutral | success | warning | danger`. `title` + `children`
(string or node) + optional `action`. Covers deload messaging, PR
callouts, recommendations, and validation summaries — this **is** the
component previously proposed as `StatusBanner`; don't add a competing one.

### Metric

`variant`: `compact` (label + tabular value, used in row-of-3 stat trios) |
`hero` (one large earned stat, e.g. Profile's workout count) | `delta` (a
one-line directional caption like "+2.5 kg vs last", `label` is the full
text, `value`/`unit` ignored). This **is** the component previously
proposed as `MetricTile`; don't rename it or add a competing one.

### NumericControl

Generic minus/value/plus stepper. `variant`: `compact` (inline row) |
`hero` (large centered, round ±buttons) — `hero` is the visual reference for
the active-workout weight control, which stays a bespoke component
(`WeightHero`) for its extra tap-to-edit/locale behavior, restyled to match
this rather than reusing it directly.

### SetProgress, BottomAction

Unchanged in shape since the hardening pass beyond token cleanup.

### BottomLiveActivity

The persistent bottom workout-state bar — a discriminated union on `state`,
one floating pill container shared by both:

```tsx
<BottomLiveActivity state="working" label="..." onPress={...} disabled={...} />
<BottomLiveActivity
  state="rest"
  remainingSeconds={...}
  durationSeconds={...}
  nextSet={{ exerciseName, setNumber, totalSets, targetReps, weight } | null}
  onAddTime={...}
  onSkip={...}
/>
```

Originally rest-only (`RestTimerBar`'s replacement, see the intro above);
`working` was added so the workout screen's bottom zone is never empty while
an exercise is active — it pins the Finish-set action so it's reachable
without scrolling. `nextSet` (the `rest` state's on-screen "up next"
line — exercise/set/weight/reps, `null` when the set just logged was the
session's last one) is the same `RestContext` shape `restTimerStore` already
threads through to the OS notification, now also rendered in-app rather than
living only in the tray.

Fully on the token system as of this pass — `colors.onPrimarySecondary`/
`onPrimarySurface` (§2) for its on-primary text/chip colors, `typography.*`
variants (`sectionLabel`/`numeric`/`caption` + `Text`, not raw `fontSize`)
for its text, `insets.bottom + spacing.md` (matching `BottomAction`'s own
safe-area pattern) instead of a flat `bottom: spacing.lg`. Its floating
pill's corner radius (`20`) and the small-action chip's radius (`11`) stay
named local constants (`BAR_RADIUS`, `SMALL_ACTION_RADIUS`) rather than
`radii.*` tokens — genuinely component-specific anatomy with no other
consumer, same reasoning as `IconButton`'s `SMALL_RADIUS` (§1). No longer in
§7's guardrail `ignores` list.

**Visual deltas from adopting existing typography variants** (each
individually negligible, not a miss): the "REST" label's `fontSize`
`10`→`11` and `letterSpacing` `1`→`1.1` (now `sectionLabel`, the same
uppercase-overline role `SectionHeader` uses); the countdown's `lineHeight`
`27`→`28` (now `numeric`); the small-action/next-set-line `fontSize`
`11`→`12` (now `caption`, matching `Pill`'s own label — `variant="caption"`
+ a local `fontWeight` override).

### Chip

Interactive selectable pill (exercise/filter pickers) — `label` + `selected`
+ `onPress`. Distinct from `Pill` below, which is static/non-pressable.
Selection uses a raised surface + border, never a primary/blue fill.

### Pill

Static status label — `label` + `tone`
(`primary | success | neutral | warning | danger`), each a muted background
+ matching foreground text color. Used for muscle-status badges
("Recovering", "Fatigued") and small counts — the tone is always paired
with the status spelled out in the label text, never color alone (§5).

### SegmentedControl

Generic `<T extends string>` two-or-more-way picker — `options`
(`{value, label}[]`) + `value` + `onChange`. Bordered pill container,
selected segment gets `colors.surfaceInteractive`.

### Sheet

Thin wrapper around `@gorhom/bottom-sheet` — `snapPoints`, `onClose`,
`onChange`, and a `scrollable` flag (renders `BottomSheetScrollView`
instead of the default static `BottomSheetView` when content height isn't
guaranteed to fit the snap point — see the component's own comment for the
real device bug this fixes). Used by `ExerciseFilterSheet`.

### Skeleton

Loading placeholder — animated opacity pulse (0.4 ↔ 0.9). `width`
(default `100%`), `height` (default `16`), `radius` (default `radii.card`).

### Input, DateField

The project's two low-level form-field wrappers (onboarding, profile
editing): `Input` for text/numeric entry, `DateField` for a
date-picker-backed field (native `DateTimePicker` under a pressable
display). Both predate the hardening pass and are its explicitly deferred
follow-up — see §5's known gap and §7's guardrail exceptions. Notably both
independently landed on the same raw `fontSize: 16`, one `fontSize` step
above `typography.body` (15) — a real signal they should eventually share a
token, not evidence they're fine as-is.

### Icons

One component per glyph (`BarbellIcon`, `CheckIcon`, `ChevronIcon`,
`CloseIcon`, `HeartIcon`, `SearchIcon`, `StarIcon`, `TabIcons`,
`EquipmentIcons`, …) — thin `react-native-svg` wrappers taking `size` +
`color` (some, like `HeartIcon`, also take a `filled` boolean for a
solid-vs-outline state — see §5's "status isn't color-only" rule). No icon
font dependency. Add a new one the same way rather than reaching for an
icon-font library.

---

## 4. Component gallery

`app/dev/design-system.tsx` — a development-only screen (renders `null`
outside `__DEV__`) showing every typography variant, every `Button` /
`IconButton` / `Callout` / `Metric` variant, `ListGroup` usage plus the
three virtualized `groupedPosition` states side by side, all four
`SearchField` states, and `EmptyState` in its three shapes. Not linked from
any in-app navigation — reach it during development by navigating to
`/dev/design-system` directly. This is the visual regression surface for
future token/component changes: if you touch a token, open this screen and
eyeball it before touching real product screens.

---

## 5. Accessibility conventions

- Every icon-only control uses `IconButton`, whose `accessibilityLabel` is
  a required prop — an icon button cannot ship without one.
- Every interactive `ListRow` (i.e. one with `onPress`) automatically gets
  `accessibilityRole="button"`.
- Disabled controls both visually dim (`opacity.disabled` or a
  component-specific equivalent) and expose their disabled state to
  assistive tech (`Pressable`'s `disabled` prop, or an explicit
  `accessibilityState={{ disabled }}` where the control's semantic role
  needs it spelled out, e.g. the add-exercise checkbox uses
  `accessibilityRole="checkbox"` + `accessibilityState={{ checked, disabled }}`).
- Effective touch targets stay at or above ~44pt even when the visual
  control is smaller, via `hitSlop` (e.g. the add-exercise checkbox is a
  22px box with `hitSlop={12}` → 46pt effective).
- Status is never color-only: the favorite heart uses a filled-vs-outline
  glyph (not just a color swap), the checkbox uses a checkmark icon, muscle
  "recovering"/"fatigued" pills spell the status out in the label text
  itself, not just a tint.
- No `allowFontScaling={false}` anywhere — text scales with system
  settings.
- `TextInput`s carry an `accessibilityLabel` (`SearchField` falls back to
  its `placeholder`; the active-workout weight editor has an explicit one).

**Known gap, not fixed in this pass:** `Input.tsx` (the generic
label-above-field used by onboarding/profile editing) doesn't wire its
`label` as the `TextInput`'s `accessibilityLabel` — a screen reader doesn't
automatically associate a preceding sibling `Text` with the field. Flagged
here rather than silently left; fix when that component is next touched.

---

## 6. Product components: what NOT to add

```
WorkoutCard        → don't extract WorkoutHero into one; it has hero-specific
                      layout/image-composition behavior. Only generalize if a
                      second screen needs the same structure.
RecommendationCard  → use Callout until at least two recommendation surfaces
                      need a stable shared anatomy.
StatusBanner        → this is Callout. Don't add a second one.
MetricTile          → this is Metric. Don't rename or add a second one.
ScreenHeader         → this is AppBar. Don't add a second one.
BottomWorkoutAction  → this is BottomLiveActivity's working/rest states.
                       Don't add a second bottom-bar component.
```

---

## 7. Guardrail (`eslint.config.js`)

A lint rule (`no-restricted-syntax`) flags, inside its scoped files:

- a raw hex or `rgb()`/`rgba()` string as the value of `backgroundColor`,
  `color`, `borderColor`, or any `border*Color` key — use `colors.*`.
- a raw number as the value of `fontSize` or `lineHeight` — use a
  `typography.*` variant via `Text` (or spread it into a `TextInput`
  style).
- a raw number as the value of `borderRadius` or any `border*Radius` key —
  use `radii.*`, or a named local constant if the value is genuinely
  component-specific anatomy (that's not flagged — only bare literals are;
  a reference to a named `const` is fine).

A named local constant (`const SMALL_RADIUS = 11`) is the accepted way to
keep component-specific anatomy out of both the raw-literal guardrail *and*
the global token scale — see `IconButton`'s `SMALL_RADIUS`, `ListGroup`'s
`LIST_ROW_HORIZONTAL_PADDING`/`LIST_ROW_MIN_HEIGHT`, `add.tsx`'s
`CHECKBOX_RADIUS`, Home's `WEEKDAY_LABEL_FONT_SIZE`.

**Current scope** (deliberately not the entire codebase yet — the goal is to
stop new violations, not to fail the build for everything pre-existing):

- `src/components/ui/**/*.{ts,tsx}`, **except**:
  - `DateField.tsx`, `Input.tsx` — the project's low-level `TextInput`
    wrappers, not otherwise touched by this pass (see §8).
  - `BottomLiveActivity.tsx` was in this list too until the P0
    product-experience pass gave it its own hardening (§3) — fully
    tokenized now, removed from `ignores` rather than left in it.
- `app/(tabs)/index.tsx`, `app/(tabs)/exercises.tsx`,
  `app/workout/[id]/add.tsx`, `app/dev/**/*.{ts,tsx}` — the screens actually
  migrated in this pass. Other routes (e.g. `app/workout/[id]/index.tsx`,
  which only got two targeted token fixes, not a full audit) aren't in
  scope yet.

**Widen this list down as those files get migrated, not up** — i.e. when
`DateField`/`Input` get their own hardening pass, remove them from the
`ignores` list rather than leaving them out indefinitely.

---

## 8. Suggested next steps (not done in this pass)

- Migrate `Input.tsx`/`DateField.tsx` (onboarding, profile editing) and
  wire their `accessibilityLabel`.
- Extend the guardrail's `app/**` scope screen-by-screen as each remaining
  route gets audited, rather than all at once.

---

## 9. Hardening-pass Definition of Done

Tracked here (rather than in a separate handoff doc, since that's now
folded into this file and removed) so it stays checkable against the
current code instead of going stale:

- [x] `SectionHeader` does not define an ad-hoc typography scale — uses
      `variant="sectionLabel"`.
- [x] `Callout` contains no raw status colors — uses
      `colors.successBorder`/`warningBorder`/`dangerBorder`.
- [x] `Button` contains no raw danger-border color — uses
      `colors.dangerBorder`.
- [x] hero numeric tracking is owned by typography (`numericHero`'s
      `letterSpacing: -1.5`), not by each `Metric` consumer.
- [x] reusable component anatomy no longer depends on
      `spacing.* + arbitraryNumber` where a system value is appropriate —
      remaining arithmetic is component-specific anatomy behind named local
      constants (`CALLOUT_PADDING`, `LIST_ROW_HORIZONTAL_PADDING`, etc.),
      not exposed as loose numbers.
- [x] the exercise catalog and add-exercise flow use one shared
      `SearchField`.
- [x] `TextInput` typography reuses the design-system type scale
      (`SearchField`, the active-workout weight editor).
- [x] an `EmptyState` component exists and is used by at least one current
      screen — used by three (Home history, exercise catalog, add-exercise
      search).
- [x] virtualized grouped rows do not manually fork the `ListRow` visual
      language — `ListRow`'s `groupedPosition` prop is the single
      implementation both `ListGroup` and `FlatList` rows render through.
- [x] reusable semantic colors live in the theme (§2's `colors` table).
- [x] screen-specific composition values remain local instead of being
      over-tokenized (§1).
- [x] a development component gallery exists (`app/dev/design-system.tsx`).
- [x] new/migrated screens have a guard against arbitrary raw colors and
      typography values (§7).
- [ ] PR #14 screenshots remain visually equivalent after the refactor —
      verified by static reasoning (every token change either reused the
      exact prior numeric value or is called out below as an intentional,
      approved delta) and, for the Home screen specifically, by an earlier
      on-device check in this same working session. The exercise catalog
      and add-exercise flow's migration to `ListRow`/`EmptyState` has
      **not** been confirmed on-device — do that before merging.

**Intentional visual deltas** (each individually reasoned to be
negligible/approved, not a miss):

- `Callout`'s border radius: `17` → `radii.card` (`18`), 1px.
- `Button`'s danger border alpha: `rgba(255, 125, 112, 0.28)` →
  `colors.dangerBorder` (`0.22`), to unify with `Callout`'s existing danger
  border rather than keep two near-identical values.
- `numericHero` gained `letterSpacing: -1.5` and `fontVariant: tabular-nums`
  on two consumers that didn't have it before (`NumericControl`'s hero
  variant, the active-workout weight editor's edit-mode `TextInput`) — the
  handoff explicitly asked for this so every hero number behaves
  consistently; it's the token doing its job, not drift.
- The day-dot row on Home (`WeeklyFrequency`) switched two hand-computed
  "exactly half of width" radii (`3`, `10`) to `radii.pill` — same visual
  result (still a full circle), now via the token meant for it.
