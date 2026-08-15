import type { TextStyle } from 'react-native';

// "AutoSet Minimal" design tokens — single source of truth for spacing,
// radii, color, type scale, and motion durations. Primitives in
// src/components/ui/* read from here instead of hardcoding hex/px values.
// Values are taken directly from autoset_minimal_handoff/HANDOFF.md §3
// (the design handoff this implements) — do not hand-tune these without
// checking the handoff first.

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  screen: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
  huge: 48,
} as const;

export const radii = {
  control: 14,
  card: 18,
  hero: 22,
  sheet: 26,
  pill: 999,
} as const;

// Off-white primary, not blue: primary is the only "loud" neutral action
// color. Green is reserved for success/completed/positive progression,
// amber for recovery/deload attention, coral for destructive/error.
// Push/Pull/Legs rotation is deliberately never permanently color-coded —
// there is no `rotationAccent` export in this system (see HANDOFF.md §2).
export const colors = {
  background: '#090A09',
  surface: '#111310',
  surfaceRaised: '#181A17',
  surfaceInteractive: '#20221F',
  border: '#292C28',
  borderSubtle: '#1C1F1C',

  textPrimary: '#F4F5F2',
  textSecondary: '#A1A39E',
  textTertiary: '#666963',
  textDisabled: '#474A45',

  primary: '#F2F4EF',
  // Not in HANDOFF.md's base palette, but follows the same muted-background
  // pattern as success/warning/danger below — kept for the handful of spots
  // that want a soft primary-tinted highlight rather than a solid fill.
  primaryMuted: 'rgba(242, 244, 239, 0.12)',
  onPrimary: '#0A0B0A',
  // The on-primary counterparts to textSecondary/surfaceRaised — for content
  // that sits directly on a colors.primary-colored surface (currently just
  // BottomLiveActivity's floating action bar) instead of the app's usual
  // dark background. onPrimarySecondary is a de-emphasized text tone (the
  // "REST" label, the next-set line); onPrimarySurface is an opaque raised
  // chip background for a secondary action on that bar (the "+15s" button).
  // Not `*Muted` (that family is translucent background tints elsewhere in
  // this palette) — both of these are opaque.
  onPrimarySecondary: '#50534E',
  onPrimarySurface: '#E3E6DF',

  success: '#75D58A',
  successMuted: 'rgba(117, 213, 138, 0.12)',
  // Stronger than Muted, short of a solid fill — Callout's status border and
  // the workout screen's new-PR icon badge both land on this same value
  // independently; one token, two call sites (design-system hardening pass,
  // see AutoSet_esign_System_Hardening_Handoff.md §3.2/§8).
  successBorder: 'rgba(117, 213, 138, 0.2)',
  successStrong: 'rgba(117, 213, 138, 0.2)',
  warning: '#D8AE67',
  warningMuted: 'rgba(216, 174, 103, 0.12)',
  warningBorder: 'rgba(216, 174, 103, 0.22)',
  danger: '#FF7D70',
  dangerMuted: 'rgba(255, 125, 112, 0.11)',
  dangerBorder: 'rgba(255, 125, 112, 0.22)',

  // Overlay/surface roles that previously lived as raw values inline where
  // they were used (hardening pass — see handoff §8 for the full rationale).
  overlayStrong: 'rgba(9, 10, 9, 0.94)', // BottomAction's fade-to-background gradient stop
  surfaceHero: '#242424', // flat neutral gray card background (Home hero) — no hue bias
  progressTrackOnLight: 'rgba(10, 11, 10, 0.18)', // progress track sitting on a light/primary surface
  historyIndicator: '#575B55', // neutral leading bar on a matched-rotation history row
} as const;

// Motion tokens (HANDOFF.md §7). Durations in ms, for expand/collapse, set
// completion, rest timer enter/exit, PR feedback and bottom sheet
// animations to reference instead of inline magic numbers.
export const motion = {
  fast: 140,
  normal: 200,
  slow: 300,
} as const;

// Shared interaction states (design-system hardening pass). Only values
// that already matched exactly across components were centralized here —
// where a component intentionally uses a different value (e.g. Button's
// bolder disabled/pressed treatment on a solid fill), it stays local and
// documents why rather than being forced onto this scale.
export const opacity = {
  pressed: 0.6, // ListRow / IconButton pressed feedback
  disabled: 0.4, // IconButton disabled state
} as const;

// Shared square/round control dimensions reused by IconButton and the
// weight/rep stepper's round buttons (NumericControl, WeightHero).
export const controlSize = {
  small: 34,
  default: 40,
  large: 52,
} as const;

// fontVariant is required on numeric styles so digits don't shift width as
// weight/reps are incremented mid-set. Typed as TextStyle (not `as const`)
// so fontVariant stays a mutable array — RN's TextStyle type rejects a
// readonly tuple here.
export const typography: Record<
  | 'display'
  | 'pageTitle'
  | 'sectionTitle'
  | 'title'
  | 'bodyStrong'
  | 'body'
  | 'caption'
  | 'micro'
  | 'sectionLabel'
  | 'numeric'
  | 'numericHero',
  TextStyle
> = {
  display: { fontSize: 34, lineHeight: 39, fontWeight: '700' },
  pageTitle: { fontSize: 28, lineHeight: 32, fontWeight: '700' },
  sectionTitle: { fontSize: 20, lineHeight: 25, fontWeight: '600' },
  title: { fontSize: 18, lineHeight: 23, fontWeight: '600' },
  bodyStrong: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 21, fontWeight: '400' },
  caption: { fontSize: 12, lineHeight: 17, fontWeight: '400' },
  micro: { fontSize: 10, lineHeight: 14, fontWeight: '500' },
  // Uppercase section/overline label (SectionHeader). Uppercasing itself is
  // left to the consumer via `textTransform` rather than baked in here, so
  // the same metrics stay usable for a non-uppercase label if one ever
  // shows up (handoff §3.1).
  sectionLabel: { fontSize: 11, lineHeight: 15, fontWeight: '700', letterSpacing: 1.1 },
  numeric: { fontSize: 24, lineHeight: 28, fontWeight: '700', fontVariant: ['tabular-nums'] },
  // letterSpacing lives here (not on each hero-number consumer) so every
  // hero-sized number — Metric's hero stat, the weight editor, the rep/
  // weight stepper — gets the same tight tracking automatically instead of
  // three components independently deciding whether to apply it
  // (handoff §3.4).
  numericHero: { fontSize: 56, lineHeight: 58, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -1.5 },
};

export type TypographyVariant = keyof typeof typography;
