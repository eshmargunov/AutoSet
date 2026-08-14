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

  success: '#75D58A',
  successMuted: 'rgba(117, 213, 138, 0.12)',
  warning: '#D8AE67',
  warningMuted: 'rgba(216, 174, 103, 0.12)',
  danger: '#FF7D70',
  dangerMuted: 'rgba(255, 125, 112, 0.11)',
} as const;

// Motion tokens (HANDOFF.md §7). Durations in ms, for expand/collapse, set
// completion, rest timer enter/exit, PR feedback and bottom sheet
// animations to reference instead of inline magic numbers.
export const motion = {
  fast: 140,
  normal: 200,
  slow: 300,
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
  numeric: { fontSize: 24, lineHeight: 28, fontWeight: '700', fontVariant: ['tabular-nums'] },
  numericHero: { fontSize: 56, lineHeight: 58, fontWeight: '700', fontVariant: ['tabular-nums'] },
};

export type TypographyVariant = keyof typeof typography;
