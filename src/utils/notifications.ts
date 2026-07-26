import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

// A rest occupies exactly one slot in the notification tray from start to
// finish. Both the "you're resting" notification and the "rest is over" one
// are posted under this single identifier, which expo-notifications passes to
// Android as the notification tag — so the second one *replaces* the first in
// place instead of stacking beside it.
//
// That replacement is the whole mechanism behind the backgrounded flow:
// Android suspends (and eventually kills) our JS once the app leaves the
// foreground, so nothing of ours can reliably run at the moment rest ends to
// tidy the tray up. The swap has to be something the OS performs on its own,
// which it does for free as long as both notifications share this id.
const REST_NOTIFICATION_ID = 'rest-timer';

// HIGH importance: fires the moment rest ends and is meant to actually reach
// the user through a locked screen.
const REST_END_CHANNEL_ID = 'rest-timer';
// LOW importance: sits quietly in the shade for the duration of the rest — no
// heads-up peek, no sound. It's a reference card ("this is what you're coming
// back to"), not an alert.
const REST_PROGRESS_CHANNEL_ID = 'rest-timer-progress';

type RestNotificationKind = 'rest-progress' | 'rest-end';

// Carried in `content.data` rather than inferred from the identifier, because
// both notifications deliberately share one identifier (see above).
type RestNotificationData = { kind: RestNotificationKind };

export type RestNotificationContent = { title: string; body: string };

function readKind(notification: Notifications.Notification): RestNotificationKind | null {
  const kind = (notification.request.content.data as Partial<RestNotificationData> | undefined)?.kind;
  return kind === 'rest-progress' || kind === 'rest-end' ? kind : null;
}

// Registered once at import time (imported for its side effect from
// app/_layout.tsx) so it's active before any notification could possibly
// fire. Only consulted while the app is foregrounded — when backgrounded the
// OS presents notifications on its own, which is exactly what the whole rest
// flow relies on.
//
// Foregrounded, the two kinds want opposite things:
// - "resting" must still land in the tray, because its entire job is to
//   already be sitting there for when the user swipes away mid-rest (we can't
//   post it later — no JS runs then).
// - "rest is over" is redundant while the app is open: the in-app RestTimerBar
//   plus the haptic in useRestTimer already announce completion. Suppressing
//   it here also leaves the "resting" notification untouched in the tray,
//   which is why restTimerStore clears it explicitly on foreground completion.
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const isProgress = readKind(notification) === 'rest-progress';
    return {
      shouldShowBanner: false,
      shouldShowList: isProgress,
      shouldPlaySound: false,
      shouldSetBadge: false,
    };
  },
});

// The rest-timer store is deliberately not persisted (resets on app restart —
// see restTimerStore.ts), but both an Android alarm and an already-posted
// notification survive independently of the JS/store lifecycle. So at cold
// start anything left over is necessarily orphaned: a pending alarm would fire
// for a rest that no longer exists, and a posted "resting" notification would
// describe a set the user finished long ago. Since this app only ever posts
// rest-timer notifications, wiping both is always safe.
Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
Notifications.dismissNotificationAsync(REST_NOTIFICATION_ID).catch(() => undefined);

let endChannelReady: Promise<void> | null = null;
let progressChannelReady: Promise<void> | null = null;

// A single short buzz rather than Android's default (longer, multi-pulse)
// pattern for HIGH-importance channels — this notification fires the moment
// rest ends, so it should read as a light nudge, not an alarm.
const REST_END_VIBRATION_PATTERN_MS = [0, 150];

async function ensureEndChannelAsync(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (!endChannelReady) {
    endChannelReady = Notifications.setNotificationChannelAsync(REST_END_CHANNEL_ID, {
      name: 'Rest timer',
      importance: Notifications.AndroidImportance.HIGH,
      enableVibrate: true,
      vibrationPattern: REST_END_VIBRATION_PATTERN_MS,
    }).then(() => undefined);
  }
  await endChannelReady;
}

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

// Posts the "you're resting" notification immediately, for the duration of the
// rest. Not a live countdown — an earlier version tried to tick this every few
// seconds from a JS interval, but Android suspends JS soon after the app
// backgrounds, so the ticking froze or vanished unpredictably, and a managed
// Expo app has no way to drive a notification without a running JS engine.
// Instead the caller bakes the *wall-clock time rest ends* into the title
// (see useRestTimer), which stays correct forever without anything ticking.
//
// Left dismissible on purpose (no `sticky`): an ongoing notification we can't
// guarantee to clear — the process can be killed mid-rest — is a notification
// the user can get stuck with. A `trigger` carrying only `channelId` and no
// date/interval fields fires immediately.
export async function showRestProgressNotificationAsync(content: RestNotificationContent): Promise<void> {
  const granted = await ensurePermissionAsync();
  if (!granted) return;
  await ensureProgressChannelAsync();
  await Notifications.scheduleNotificationAsync({
    identifier: REST_NOTIFICATION_ID,
    content: {
      title: content.title,
      body: content.body,
      sound: false,
      // Tapping it should take the user back to the app without clearing the
      // reminder — the rest is still running.
      autoDismiss: false,
      data: { kind: 'rest-progress' } satisfies RestNotificationData,
    },
    trigger: { channelId: REST_PROGRESS_CHANNEL_ID },
  });
}

// Schedules the "rest is over" notification `seconds` from now. It replaces
// the "resting" notification posted above rather than adding to it (shared
// identifier), so the tray shows one notification that changes from
// "Rest until 14:32" to "Rest is over" at the right moment — no leftovers,
// even with the app backgrounded and our JS long since suspended.
//
// Does nothing if the user hasn't granted notification permission: the rest
// timer still runs and completes visually in-app either way, this is a
// best-effort background reminder, not a requirement for the feature to work.
export async function scheduleRestEndNotificationAsync(
  seconds: number,
  content: RestNotificationContent,
): Promise<void> {
  const requestedAt = Date.now();
  const granted = await ensurePermissionAsync();
  if (!granted) return;
  await ensureEndChannelAsync();
  // The permission check / channel setup above can take a noticeable moment
  // (especially the first time, when it prompts the user), so anchor the
  // trigger to `requestedAt` rather than to whenever this line actually runs
  // — otherwise the notification (and the rest it corresponds to) drifts
  // later by however long that took.
  const elapsedSec = (Date.now() - requestedAt) / 1000;
  await Notifications.scheduleNotificationAsync({
    identifier: REST_NOTIFICATION_ID,
    content: {
      title: content.title,
      body: content.body,
      sound: 'default',
      data: { kind: 'rest-end' } satisfies RestNotificationData,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: Math.max(1, Math.round(seconds - elapsedSec)),
      channelId: REST_END_CHANNEL_ID,
    },
  });
}

// Cancels the pending "rest is over" alarm and removes whatever rest
// notification is currently in the tray. Safe to call at any time: cancelling
// a notification that already fired (or was never scheduled) and dismissing
// one that isn't showing are both no-ops, not errors.
//
// Note this clears the "rest is over" notification too, since it shares the
// identifier — so only call it when the user is actually looking at the app
// (see restTimerStore), never blindly at the moment rest ends.
export async function clearRestNotificationAsync(): Promise<void> {
  await Promise.all([
    Notifications.cancelScheduledNotificationAsync(REST_NOTIFICATION_ID),
    Notifications.dismissNotificationAsync(REST_NOTIFICATION_ID),
  ]);
}
