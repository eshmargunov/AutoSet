import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

const REST_TIMER_CHANNEL_ID = 'rest-timer';

// Registered once at import time (imported for its side effect from
// app/_layout.tsx) so it's active before any notification could possibly
// fire. Suppresses the OS banner/sound while the app is foregrounded — the
// in-app rest timer UI already shows completion, so the local notification's
// only job is to reach the user while backgrounded/screen-locked, which the
// OS handles on its own regardless of this handler.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: false,
    shouldShowList: false,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

let channelReady: Promise<void> | null = null;

async function ensureChannelAsync(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (!channelReady) {
    channelReady = Notifications.setNotificationChannelAsync(REST_TIMER_CHANNEL_ID, {
      name: 'Rest timer',
      importance: Notifications.AndroidImportance.HIGH,
    }).then(() => undefined);
  }
  await channelReady;
}

async function ensurePermissionAsync(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

// Schedules a local notification `seconds` from now. Returns null (no
// notification scheduled) if the user hasn't granted permission — the rest
// timer still runs and completes visually in-app either way, this is a
// best-effort background reminder, not a requirement for the feature to work.
export async function scheduleRestEndNotificationAsync(
  seconds: number,
  title: string,
  body: string,
): Promise<string | null> {
  const granted = await ensurePermissionAsync();
  if (!granted) return null;
  await ensureChannelAsync();
  return Notifications.scheduleNotificationAsync({
    content: { title, body, sound: 'default' },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: Math.max(1, Math.round(seconds)),
      channelId: REST_TIMER_CHANNEL_ID,
    },
  });
}

// Safe to call with an id whose notification already fired (e.g. the app was
// backgrounded and the OS already delivered it) — cancelling a non-pending
// notification is a no-op, not an error.
export async function cancelScheduledNotificationAsync(id: string): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(id);
}
