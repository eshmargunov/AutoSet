import type { TextStyle } from 'react-native';

// Dark-first design tokens for the workout-session design system.
// Single source of truth for spacing, radii, color, and type scale — new
// primitives in src/components/ui/* read from here instead of hardcoding
// hex/px values. See ALGORITHM.md-adjacent design notes: the workout screen
// is meant to be legible at arm's length with sweaty hands, so the scale
// stays deliberately small and numeric text stays tabular.

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radii = {
  card: 12,
  pill: 999,
} as const;

// Blue on a near-black neutral scale: blue drives interactive actions and
// session progress, green is reserved solely for progress/delta and logged
// sets so it doesn't get diluted into a general-purpose accent.
export const colors = {
  background: '#0B0D0C',
  surface: '#161A18',
  surfaceRaised: '#20241F',
  border: '#2B302C',
  textPrimary: '#F3F7F1',
  textSecondary: '#9BA39C',
  textTertiary: '#616860',
  primary: '#3B82F6',
  primaryMuted: 'rgba(59, 130, 246, 0.16)',
  onPrimary: '#FFFFFF',
  success: '#22C55E',
  successMuted: 'rgba(34, 197, 94, 0.16)',
  warning: '#F59E0B',
  warningMuted: 'rgba(245, 158, 11, 0.16)',
  danger: '#FF6B5C',
  dangerMuted: 'rgba(255, 107, 92, 0.16)',
} as const;

// Scoped to labeling Push/Pull/Legs rotation entries only (e.g. a small
// indicator bar in a history row) — kept separate from `colors` so these
// hues never bleed into the interactive/success/danger semantics above.
export const rotationAccent = {
  push: '#3B82F6',
  pull: '#F59E0B',
  legs: '#A78BFA',
} as const;

// fontVariant is required on numeric styles so digits don't shift width as
// weight/reps are incremented mid-set. Typed as TextStyle (not `as const`)
// so fontVariant stays a mutable array — RN's TextStyle type rejects a
// readonly tuple here.
export const typography: Record<'display' | 'title' | 'body' | 'caption' | 'numeric', TextStyle> = {
  display: { fontSize: 40, lineHeight: 44, fontWeight: '700' },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  numeric: { fontSize: 32, lineHeight: 36, fontWeight: '700', fontVariant: ['tabular-nums'] },
};

export type TypographyVariant = keyof typeof typography;
