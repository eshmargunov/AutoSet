import { create } from 'zustand';

import { cancelScheduledNotificationAsync, scheduleRestEndNotificationAsync } from '@/utils/notifications';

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
  start: (durationSec: number, notificationTitle: string, notificationBody: string) => Promise<void>;
  addSeconds: (delta: number) => Promise<void>;
  skip: () => Promise<void>;
};

export const useRestTimerStore = create<RestTimerState>((set, get) => ({
  endsAt: null,
  durationSec: 0,
  notificationId: null,
  notificationTitle: '',
  notificationBody: '',

  async start(durationSec, notificationTitle, notificationBody) {
    const { notificationId: previousId } = get();
    if (previousId) await cancelScheduledNotificationAsync(previousId);
    const notificationId = await scheduleRestEndNotificationAsync(durationSec, notificationTitle, notificationBody);
    set({
      endsAt: Date.now() + durationSec * 1000,
      durationSec,
      notificationId,
      notificationTitle,
      notificationBody,
    });
  },

  async addSeconds(delta) {
    const { endsAt, notificationId, notificationTitle, notificationBody } = get();
    if (endsAt === null) return;
    if (notificationId) await cancelScheduledNotificationAsync(notificationId);
    const remainingSec = Math.max(1, Math.round((endsAt - Date.now()) / 1000) + delta);
    const newNotificationId = await scheduleRestEndNotificationAsync(
      remainingSec,
      notificationTitle,
      notificationBody,
    );
    set((state) => ({
      endsAt: Date.now() + remainingSec * 1000,
      durationSec: state.durationSec + delta,
      notificationId: newNotificationId,
    }));
  },

  async skip() {
    const { notificationId } = get();
    if (notificationId) await cancelScheduledNotificationAsync(notificationId);
    set({ endsAt: null, notificationId: null });
  },
}));
