import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

const REST_TIMER_CHANNEL_ID = 'rest-timer';
// Separate, low-importance channel for the in-progress countdown updates
// below — LOW means it sits quietly in the shade (no heads-up peek, no
// sound) each time we repost it, unlike the HIGH-importance "rest is over"
// channel above which is meant to actually get the user's attention.
const REST_PROGRESS_CHANNEL_ID = 'rest-timer-progress';
// Fixed identifier reused for every repost of the countdown notification so
// each update replaces the previous one in the notification tray instead of
// stacking a new notification per tick.
const REST_PROGRESS_NOTIFICATION_ID = 'rest-timer-progress';

// Registered once at import time (imported for its side effect from
// app/_layout.tsx) so it's active before any notification could possibly
// fire. This one handler governs every notification the app posts, so it
// has to special-case the progress notification: the end-of-rest banner/sound
// is suppressed while foregrounded (the in-app rest timer UI already shows
// completion, so that notification's only job is to reach the user while
// backgrounded/screen-locked, which the OS handles on its own regardless of
// this handler) — but the whole point of the progress notification is to sit
// in the tray *while the app is open* (the user is mid-workout), so
// `shouldShowList: false` for everything would silently hide it exactly when
// it's supposed to be visible.
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const isProgress = notification.request.identifier === REST_PROGRESS_NOTIFICATION_ID;
    return {
      shouldShowBanner: false,
      shouldShowList: isProgress,
      shouldPlaySound: false,
      shouldSetBadge: false,
    };
  },
});

// The rest-timer store is deliberately not persisted (resets on app restart —
// see restTimerStore.ts), but a scheduled Android alarm survives independently
// of the JS/store lifecycle. If the app process gets reclaimed mid-rest, the
// store forgets the notification id and can no longer cancel it, so the stale
// alarm fires later on its own — arriving after the user has already moved on
// to a new set/rest. Since this app only ever schedules rest-timer
// notifications, wiping anything left over at cold start is always safe.
Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);

let channelReady: Promise<void> | null = null;

// A single short buzz rather than Android's default (longer, multi-pulse)
// pattern for HIGH-importance channels — this notification fires the moment
// rest ends, so it should read as a light nudge, not an alarm.
const REST_END_VIBRATION_PATTERN_MS = [0, 150];

async function ensureChannelAsync(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (!channelReady) {
    channelReady = Notifications.setNotificationChannelAsync(REST_TIMER_CHANNEL_ID, {
      name: 'Rest timer',
      importance: Notifications.AndroidImportance.HIGH,
      enableVibrate: true,
      vibrationPattern: REST_END_VIBRATION_PATTERN_MS,
    }).then(() => undefined);
  }
  await channelReady;
}

let progressChannelReady: Promise<void> | null = null;

async function ensureProgressChannelAsync(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (!progressChannelReady) {
    progressChannelReady = Notifications.setNotificationChannelAsync(REST_PROGRESS_CHANNEL_ID, {
      name: 'Rest timer countdown',
      importance: Notifications.AndroidImportance.LOW,
    }).then(() => undefined);
  }
  await progressChannelReady;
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
  const requestedAt = Date.now();
  const granted = await ensurePermissionAsync();
  if (!granted) return null;
  await ensureChannelAsync();
  // The permission check / channel setup above can take a noticeable moment
  // (especially the first time, when it prompts the user), so anchor the
  // trigger to `requestedAt` rather than to whenever this line actually runs
  // — otherwise the notification (and the rest it corresponds to) drifts
  // later by however long that took.
  const elapsedSec = (Date.now() - requestedAt) / 1000;
  return Notifications.scheduleNotificationAsync({
    content: { title, body, sound: 'default' },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: Math.max(1, Math.round(seconds - elapsedSec)),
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

// Posts (or, on every subsequent call, replaces in place — same fixed
// identifier/channel) a low-importance notification showing the current rest
// countdown. This is driven by a JS-side interval (see restTimerStore.ts)
// rather than pre-scheduled, so it only keeps ticking while the JS engine is
// alive — reliable while the app is foregrounded, unreliable once
// backgrounded (Android suspends the interval). restTimerStore proactively
// dismisses this notification the moment the app leaves the foreground
// (AppState listener) rather than letting it go stale, since nothing can
// keep it live from there anyway. A `trigger: { channelId }` with no
// date/interval fields fires immediately instead of scheduling for later,
// which is what lets repeated calls update the same tray notification.
export async function updateRestProgressNotificationAsync(title: string, body: string): Promise<void> {
  const granted = await ensurePermissionAsync();
  if (!granted) return;
  await ensureProgressChannelAsync();
  await Notifications.scheduleNotificationAsync({
    identifier: REST_PROGRESS_NOTIFICATION_ID,
    content: { title, body, sound: false, sticky: true, autoDismiss: false },
    trigger: { channelId: REST_PROGRESS_CHANNEL_ID },
  });
}

// Safe to call even if no progress notification is currently shown.
export async function dismissRestProgressNotificationAsync(): Promise<void> {
  await Notifications.dismissNotificationAsync(REST_PROGRESS_NOTIFICATION_ID);
}
