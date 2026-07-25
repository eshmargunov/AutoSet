import type { Goal } from '@/features/profile/types';

import type { Exercise } from './types';

// Rest duration by training goal and exercise type — standard programming
// guidance calls for materially different rest windows: strength/compound
// work needs 2-3+ min for full ATP-PC recovery between heavy near-maximal
// sets, endurance/isolation work only needs 30-60s since the load is
// submaximal. Previously a flat 60s regardless of goal or exercise (see
// useRestTimer.ts's old DEFAULT_REST_SECONDS) — hypertrophy (the onboarding
// default goal) is deliberately kept flat at that same 60s regardless of
// mechanic, since splitting it by compound/isolation pushed the common case
// (hypertrophy + compound) up to 90s, a regression from the old default that
// most users would hit. Same "directionally reasonable, uncalibrated" caveat
// as the rest of this algorithm (ALGORITHM.md §6 item 2).
const REST_SECONDS: Record<Goal, { compound: number; isolation: number }> = {
  strength: { compound: 180, isolation: 90 },
  hypertrophy: { compound: 60, isolation: 60 },
  endurance: { compound: 45, isolation: 30 },
};

export function estimateRestSeconds(goal: Goal, mechanic: Exercise['mechanic']): number {
  return REST_SECONDS[goal][mechanic === 'isolation' ? 'isolation' : 'compound'];
}
