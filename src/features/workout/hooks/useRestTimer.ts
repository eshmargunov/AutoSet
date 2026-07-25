import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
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

// What to log next, for the "you're resting" tray reminder (see
// notifications.ts) — the caller only has this when the set just logged
// wasn't the exercise's last one, since a following exercise's target
// weight/reps aren't known at the call site (app/workout/[id]/index.tsx).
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
  const { t } = useTranslation(['workout', 'common']);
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
    // notification won't provide one. Light impact rather than the
    // notificationAsync(Success) curve, to match the light-buzz feel used
    // elsewhere (Button, NumericStepper) instead of a heavier pattern.
    if (endsAt !== null && now >= endsAt) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      storeSkip();
    }
  }, [endsAt, now, storeSkip]);

  const remainingSeconds = endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));

  function start(goal: Goal = FALLBACK_GOAL, mechanic: Exercise['mechanic'] = null, context?: RestContext) {
    const durationSec = estimateRestSeconds(goal, mechanic);
    // Static, not a live countdown (see notifications.ts) — just enough
    // context for the user to remember where they left off when they come
    // back to the app.
    const progressBody = context
      ? t('restTimer.notificationProgressSetInfo', {
          current: context.setNumber,
          total: context.totalSets,
          reps: context.targetReps,
          weight: context.weight,
          unit: t('common:kg'),
        })
      : t('restTimer.notificationProgressDuration', { count: durationSec });
    storeStart(
      durationSec,
      t('restTimer.notificationTitle'),
      t('restTimer.notificationBody'),
      context ? context.exerciseName : t('restTimer.notificationProgressTitle'),
      progressBody,
    );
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
