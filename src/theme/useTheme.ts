import { tokens } from './tokens';

export type Theme = typeof tokens;

// Dark-first: there is only one theme right now. Kept as a hook (rather than
// a bare export) so screens/primitives already call useTheme() — swapping in
// a light variant later only means branching here, not touching call sites.
export function useTheme(): Theme {
  return tokens;
}
