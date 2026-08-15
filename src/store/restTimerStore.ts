import { AppState } from 'react-native';
import { create } from 'zustand';

import {
  clearRestNotificationAsync,
  scheduleRestEndNotificationAsync,
  showRestProgressNotificationAsync,
} from '@/utils/notifications';

// Everything the tray notifications need for one rest. `progressTitle` is a
// function rather than a plain string because it carries the wall-clock time
// rest ends (see useRestTimer) and "+15s" moves that moment — the store knows
// the new end time, only the caller knows how to phrase and localise it.
export type RestNotificationPlan = {
  progressTitle: (endsAt: number) => string;
  progressBody: string;
  endTitle: string;
  endBody: string;
};

// What to log next — the caller only has this when the set just logged
// wasn't the exercise's last one, since a following exercise's target
// weight/reps aren't known at the call site (app/workout/[id]/index.tsx).
// Defined here (not useRestTimer.ts) because the persistent bottom bar
// (design handoff §11/§12) needs this on-screen, not just baked into the
// notification text, and it has to survive navigating to the exercise
// detail screen and back — same reason endsAt/durationSec are store state.
export type RestContext = {
  exerciseName: string;
  setNumber: number;
  totalSets: number;
  targetReps: number;
  weight: number;
};

// Ephemeral rest-timer session state — not workout data (no schema field,
// nothing persisted), so it belongs in a store per CLAUDE.md's "State"
// convention rather than the DB. Global so it survives navigating from the
// workout screen to the exercise detail screen and back; resets on app
// restart, which is fine — a rest timer has no meaning across app sessions.
type RestTimerState = {
  endsAt: number | null;
  durationSec: number;
  plan: RestNotificationPlan | null;
  nextSetContext: RestContext | null;
  start: (durationSec: number, plan: RestNotificationPlan, nextSetContext: RestContext | null) => Promise<void>;
  addSeconds: (delta: number) => Promise<void>;
  skip: () => Promise<void>;
};

// Module-level rather than store state: it's a handle for cleanup, nothing
// renders from it.
let completionTimeout: ReturnType<typeof setTimeout> | null = null;

function clearCompletionTimeout(): void {
  if (completionTimeout === null) return;
  clearTimeout(completionTimeout);
  completionTimeout = null;
}

export const useRestTimerStore = create<RestTimerState>((set, get) => {
  // Natural completion, independent of which screen (if any) is mounted —
  // useRestTimer only lives on the workout screen, so relying on its tick to
  // notice the end left the timer "running" and its notification stranded in
  // the tray whenever the user had navigated to the exercise detail screen.
  function scheduleCompletion(endsAt: number): void {
    clearCompletionTimeout();
    completionTimeout = setTimeout(() => {
      completionTimeout = null;
      set({ endsAt: null, plan: null, nextSetContext: null });
      // Only touch the tray if the user is actually looking at the app. While
      // backgrounded, the OS has just swapped in the "rest is over"
      // notification and clearing it here would delete the one signal the
      // user was waiting for. Foregrounded it's the opposite: the handler
      // suppressed that notification (the in-app bar announces completion
      // instead), so the "resting" one is still sitting there and stale.
      //
      // Backgrounded JS may be frozen and fire this timeout late, on resume —
      // by then the app is active again and clearing is the right call
      // anyway, since the user is back and no longer needs the nudge.
      if (AppState.currentState !== 'active') return;
      clearRestNotificationAsync().catch(() => undefined);
    }, Math.max(0, endsAt - Date.now()));
  }

  return {
    endsAt: null,
    durationSec: 0,
    plan: null,
    nextSetContext: null,

    async start(durationSec, plan, nextSetContext) {
      // Captured before the awaits below, so endsAt reflects the moment the
      // rest was actually requested rather than however long permission checks
      // / notification scheduling took on top.
      const startedAt = Date.now();
      const endsAt = startedAt + durationSec * 1000;
      set({ endsAt, durationSec, plan, nextSetContext });
      scheduleCompletion(endsAt);
      // Posted first so the tray updates immediately; it also replaces any
      // "rest is over" notification still showing from the previous set,
      // since the two share an identifier.
      await showRestProgressNotificationAsync({
        title: plan.progressTitle(endsAt),
        body: plan.progressBody,
      });
      await scheduleRestEndNotificationAsync(durationSec, { title: plan.endTitle, body: plan.endBody });
    },

    async addSeconds(delta) {
      const startedAt = Date.now();
      const { endsAt, plan } = get();
      if (endsAt === null || plan === null) return;
      const remainingSec = Math.max(1, Math.round((endsAt - startedAt) / 1000) + delta);
      const newEndsAt = startedAt + remainingSec * 1000;
      set((state) => ({ endsAt: newEndsAt, durationSec: state.durationSec + delta }));
      scheduleCompletion(newEndsAt);
      // Re-posting under the same identifier updates the notification already
      // in the tray in place, so its "rest until HH:MM" reflects the new end
      // time. Re-scheduling likewise replaces the pending alarm.
      await showRestProgressNotificationAsync({
        title: plan.progressTitle(newEndsAt),
        body: plan.progressBody,
      });
      await scheduleRestEndNotificationAsync(remainingSec, { title: plan.endTitle, body: plan.endBody });
    },

    async skip() {
      clearCompletionTimeout();
      set({ endsAt: null, plan: null, nextSetContext: null });
      await clearRestNotificationAsync();
    },
  };
});

// A rest that ended while the app was backgrounded leaves its "rest is over"
// notification in the tray on purpose — that's the point of it. Once the user
// is back in the app it has done its job, so drop it rather than making them
// swipe it away. Guarded on there being no rest in flight, since a rest can
// well outlive a quick trip out of the app.
//
// Cold starts are covered separately at notifications.ts module load: this
// module isn't necessarily imported that early, and by then the store has
// forgotten there ever was a rest.
AppState.addEventListener('change', (state) => {
  if (state !== 'active') return;
  if (useRestTimerStore.getState().endsAt !== null) return;
  clearRestNotificationAsync().catch(() => undefined);
});
