import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useRestTimerStore } from '@/store/restTimerStore';

const DEFAULT_REST_SECONDS = 60;
const ADD_SECONDS_STEP = 15;
const TICK_MS = 250;

export type UseRestTimer = {
  remainingSeconds: number | null;
  durationSeconds: number;
  isRunning: boolean;
  start: () => void;
  addTime: () => void;
  skip: () => void;
};

// Starts a fixed-duration countdown after each logged set (see
// app/workout/[id]/index.tsx). Ticks locally for the in-app bar; the actual
// "rest is over" signal while backgrounded comes from the local notification
// scheduled alongside it (src/utils/notifications.ts), not from this timer —
// this hook may not even be mounted if the user has navigated away.
export function useRestTimer(): UseRestTimer {
  const { t } = useTranslation('workout');
  const endsAt = useRestTimerStore((state) => state.endsAt);
  const durationSec = useRestTimerStore((state) => state.durationSec);
  const storeStart = useRestTimerStore((state) => state.start);
  const storeAddSeconds = useRestTimerStore((state) => state.addSeconds);
  const storeSkip = useRestTimerStore((state) => state.skip);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (endsAt === null) return;
    // `now` can be stale by however long endsAt's own async setup took (or by
    // however long it's been since the last tick, if a while passed between
    // rests). Correct it right away instead of waiting up to TICK_MS for the
    // first interval tick, otherwise the countdown can briefly render over
    // 60. Deferred via setTimeout rather than called synchronously in the
    // effect body, since the latter re-renders before the browser/JS engine
    // has had a chance to paint the (stale) first frame.
    const immediate = setTimeout(() => setNow(Date.now()), 0);
    const interval = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => {
      clearTimeout(immediate);
      clearInterval(interval);
    };
  }, [endsAt]);

  useEffect(() => {
    // Natural completion while this hook is mounted (app foregrounded, on
    // the workout screen): clear the timer and cancel the now-redundant
    // notification ourselves, plus a haptic since the suppressed foreground
    // notification won't provide one.
    if (endsAt !== null && now >= endsAt) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      storeSkip();
    }
  }, [endsAt, now, storeSkip]);

  const remainingSeconds = endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));

  function start() {
    storeStart(DEFAULT_REST_SECONDS, t('restTimer.notificationTitle'), t('restTimer.notificationBody'));
  }

  function addTime() {
    storeAddSeconds(ADD_SECONDS_STEP);
  }

  return {
    remainingSeconds,
    durationSeconds: durationSec,
    isRunning: endsAt !== null,
    start,
    addTime,
    skip: storeSkip,
  };
}
