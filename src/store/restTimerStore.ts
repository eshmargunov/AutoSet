import { create } from 'zustand';

import {
  cancelScheduledNotificationAsync,
  dismissRestProgressNotificationAsync,
  scheduleRestEndNotificationAsync,
  updateRestProgressNotificationAsync,
} from '@/utils/notifications';

// How often the notification-tray countdown is reposted. Driven by a plain
// JS interval rather than pre-scheduled notifications (see notifications.ts
// for why: Android's alarm-backed scheduling can't represent "a sequence of
// future updates to the same notification" — same identifier collapses to
// one alarm, different identifiers stack as separate notifications). 5s is
// frequent enough to feel live without spamming the notification manager.
const PROGRESS_UPDATE_INTERVAL_MS = 5000;

// Ephemeral rest-timer session state — not workout data (no schema field,
// nothing persisted), so it belongs in a store per CLAUDE.md's "State"
// convention rather than the DB. Global so it survives navigating from the
// workout screen to the exercise detail screen and back; resets on app
// restart, which is fine — a rest timer has no meaning across app sessions.
type RestTimerState = {
  endsAt: number | null;
  durationSec: number;
  notificationId: string | null;
  notificationTitle: string;
  notificationBody: string;
  progressTitle: string;
  formatProgressBody: ((remainingSeconds: number) => string) | null;
  progressIntervalId: ReturnType<typeof setInterval> | null;
  start: (
    durationSec: number,
    notificationTitle: string,
    notificationBody: string,
    progressTitle: string,
    formatProgressBody: (remainingSeconds: number) => string,
  ) => Promise<void>;
  addSeconds: (delta: number) => Promise<void>;
  skip: () => Promise<void>;
};

export const useRestTimerStore = create<RestTimerState>((set, get) => ({
  endsAt: null,
  durationSec: 0,
  notificationId: null,
  notificationTitle: '',
  notificationBody: '',
  progressTitle: '',
  formatProgressBody: null,
  progressIntervalId: null,

  async start(durationSec, notificationTitle, notificationBody, progressTitle, formatProgressBody) {
    // Captured before the awaits below, so endsAt reflects the moment the
    // rest was actually requested rather than however long permission checks
    // / notification scheduling took on top.
    const startedAt = Date.now();
    const { notificationId: previousId, progressIntervalId: previousIntervalId } = get();
    if (previousId) await cancelScheduledNotificationAsync(previousId);
    if (previousIntervalId) clearInterval(previousIntervalId);
    const notificationId = await scheduleRestEndNotificationAsync(durationSec, notificationTitle, notificationBody);
    const endsAt = startedAt + durationSec * 1000;
    const progressIntervalId = setInterval(() => {
      const { endsAt: currentEndsAt, progressIntervalId: currentIntervalId } = get();
      if (currentEndsAt === null) return;
      const remainingSec = Math.max(0, Math.round((currentEndsAt - Date.now()) / 1000));
      if (remainingSec <= 0) {
        // Reached naturally while nothing was mounted to notice and call
        // skip() (e.g. app backgrounded through the end of the rest) — stop
        // ticking ourselves rather than reposting "0 seconds left" forever.
        if (currentIntervalId) clearInterval(currentIntervalId);
        dismissRestProgressNotificationAsync().catch(() => undefined);
        set({ progressIntervalId: null });
        return;
      }
      updateRestProgressNotificationAsync(progressTitle, formatProgressBody(remainingSec)).catch(() => undefined);
    }, PROGRESS_UPDATE_INTERVAL_MS);
    set({
      endsAt,
      durationSec,
      notificationId,
      notificationTitle,
      notificationBody,
      progressTitle,
      formatProgressBody,
      progressIntervalId,
    });
    // Post the first countdown notification right away instead of waiting
    // for the first interval tick.
    updateRestProgressNotificationAsync(progressTitle, formatProgressBody(durationSec)).catch(() => undefined);
  },

  async addSeconds(delta) {
    const startedAt = Date.now();
    const { endsAt, notificationId, notificationTitle, notificationBody, progressTitle, formatProgressBody } = get();
    if (endsAt === null) return;
    if (notificationId) await cancelScheduledNotificationAsync(notificationId);
    const remainingSec = Math.max(1, Math.round((endsAt - startedAt) / 1000) + delta);
    const newNotificationId = await scheduleRestEndNotificationAsync(
      remainingSec,
      notificationTitle,
      notificationBody,
    );
    set((state) => ({
      endsAt: startedAt + remainingSec * 1000,
      durationSec: state.durationSec + delta,
      notificationId: newNotificationId,
    }));
    if (formatProgressBody) {
      updateRestProgressNotificationAsync(progressTitle, formatProgressBody(remainingSec)).catch(() => undefined);
    }
  },

  async skip() {
    const { notificationId, progressIntervalId } = get();
    if (notificationId) await cancelScheduledNotificationAsync(notificationId);
    if (progressIntervalId) clearInterval(progressIntervalId);
    dismissRestProgressNotificationAsync().catch(() => undefined);
    set({ endsAt: null, notificationId: null, progressIntervalId: null });
  },
}));
