import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Goal } from '@/features/profile/types';
import { estimateRestSeconds } from '@/features/workout/restDuration';
import type { Exercise } from '@/features/workout/types';
import { useRestTimerStore } from '@/store/restTimerStore';

// Fallback when the call site doesn't have goal/mechanic in scope yet (e.g.
// user still loading) — matches the old flat DEFAULT_REST_SECONDS exactly,
// since it's the same as REST_SECONDS.hypertrophy.isolation in
// restDuration.ts (hypertrophy is the onboarding default goal).
const FALLBACK_GOAL: Goal = 'hypertrophy';
const ADD_SECONDS_STEP = 15;
const TICK_MS = 250;

// What to log next, for the rest notifications (see notifications.ts) — the
// caller only has this when the set just logged wasn't the exercise's last
// one, since a following exercise's target weight/reps aren't known at the
// call site (app/workout/[id]/index.tsx).
export type RestContext = {
  exerciseName: string;
  setNumber: number;
  totalSets: number;
  targetReps: number;
  weight: number;
};

export type UseRestTimer = {
  remainingSeconds: number | null;
  durationSeconds: number;
  isRunning: boolean;
  start: (goal?: Goal, mechanic?: Exercise['mechanic'], context?: RestContext) => void;
  addTime: () => void;
  skip: () => void;
};

// Starts a fixed-duration countdown after each logged set (see
// app/workout/[id]/index.tsx). Ticks locally for the in-app bar; the actual
// "rest is over" signal while backgrounded comes from the local notification
// scheduled alongside it (src/utils/notifications.ts), not from this timer —
// this hook may not even be mounted if the user has navigated away.
export function useRestTimer(): UseRestTimer {
  const { t, i18n } = useTranslation(['workout', 'common']);
  const endsAt = useRestTimerStore((state) => state.endsAt);
  const durationSec = useRestTimerStore((state) => state.durationSec);
  const storeStart = useRestTimerStore((state) => state.start);
  const storeAddSeconds = useRestTimerStore((state) => state.addSeconds);
  const storeSkip = useRestTimerStore((state) => state.skip);
  const [now, setNow] = useState(() => Date.now());
  const buzzedForRef = useRef<number | null>(null);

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
    // Foreground feedback for natural completion, and only that — clearing
    // the timer and its notification is restTimerStore's job now, so it also
    // happens on screens this hook isn't mounted on. Light impact rather than
    // the notificationAsync(Success) curve, to match the light-buzz feel used
    // elsewhere (Button, NumericStepper) instead of a heavier pattern.
    if (endsAt === null || now < endsAt) return;
    // The store clears `endsAt` from its own timer at roughly this instant,
    // but the two race, so guard against buzzing twice for one rest. Also
    // skip a rest that ended while the app was away: resuming to a buzz for
    // something that finished minutes ago is noise, not feedback.
    if (buzzedForRef.current === endsAt || now - endsAt > TICK_MS * 4) return;
    buzzedForRef.current = endsAt;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [endsAt, now]);

  const remainingSeconds = endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));

  function start(goal: Goal = FALLBACK_GOAL, mechanic: Exercise['mechanic'] = null, context?: RestContext) {
    const durationSec = estimateRestSeconds(goal, mechanic);
    // The same line serves both notifications, so the one in the tray keeps
    // saying what's coming up while the title flips from "rest until HH:MM"
    // to "rest is over".
    const nextSetLine = context
      ? t('restTimer.notificationNextSet', {
          exercise: context.exerciseName,
          current: context.setNumber,
          total: context.totalSets,
          reps: context.targetReps,
          weight: context.weight,
          unit: t('common:kg'),
        })
      : t('restTimer.notificationBody');
    storeStart(durationSec, {
      // Wall-clock end time instead of a live countdown: a notification can't
      // tick without a running JS engine (see notifications.ts), but a fixed
      // "until 14:32" answers the same question and never goes stale.
      progressTitle: (endsAt) =>
        t('restTimer.notificationProgressTitle', {
          time: new Date(endsAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' }),
        }),
      progressBody: nextSetLine,
      endTitle: t('restTimer.notificationTitle'),
      endBody: nextSetLine,
    });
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
