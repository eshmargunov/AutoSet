import { create } from 'zustand';

import type { WorkoutPreview, WorkoutSessionComposition } from '@/features/workout/api';

// The next auto-generated session's exercise selection, cached so it's the
// *same* selection wherever it's shown or consumed: the "View plan" preview
// screen (app/workout/preview.tsx), a re-visit of that screen, and the
// Home card's own quick "Start workout" button. Exercise picking samples
// with Math.random (see api.ts's buildSessionComposition doc comment), so
// without this cache each of those would independently reroll — which is
// what used to make "View plan" show a different session every time it was
// opened, even though nothing about the user's plan had changed.
//
// Not workout data (nothing is persisted until a session is actually
// created), so per CLAUDE.md's "State" convention this belongs in a store
// rather than the DB — same reasoning as restTimerStore surviving
// navigation. Keyed by userId so a stale plan never leaks across profiles.
// Cleared the moment a session is actually started (from either entry
// point) since that plan has now been consumed and the *next* preview
// should reflect the rotation advancing, not repeat what was just done.
// Resets on app restart too, which is fine — an unconsumed plan has no
// meaning beyond "what would happen right now."
type PlannedSessionState = {
  userId: number | null;
  preview: WorkoutPreview | null;
  composition: WorkoutSessionComposition | null;
  setPlanned: (userId: number, preview: WorkoutPreview, composition: WorkoutSessionComposition) => void;
  clearPlanned: () => void;
};

export const usePlannedSessionStore = create<PlannedSessionState>((set) => ({
  userId: null,
  preview: null,
  composition: null,
  setPlanned: (userId, preview, composition) => set({ userId, preview, composition }),
  clearPlanned: () => set({ userId: null, preview: null, composition: null }),
}));
