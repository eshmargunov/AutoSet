// State-aware Home hero (design handoff §4/§5/§29) — one dominant Home
// surface whose content reflects what the user is actually doing right now,
// instead of always showing "here's your next workout" regardless of
// whether one is already in progress or was just finished. The type
// selection itself is a pure function (this file) so the priority order is
// unit-testable without touching the DB; useHomeState.ts fills in each
// variant's payload from data the Home screen already has (or one extra
// fetch, only when the selected state needs it).

import { isSameDay } from '@/utils/date';

import type { DeloadStatus } from './deload';
import type { WorkoutHighlightData } from './highlight';
import type { NextRotationPreview } from './hooks/useHomeWorkout';
import type { SessionPlanKey } from './rotation';

export type HomeState =
  | { type: 'ready'; rotation: NextRotationPreview }
  | {
      type: 'in_progress';
      sessionId: number;
      exerciseId: string;
      exerciseName: string;
      exerciseIndex: number;
      exerciseTotal: number;
      setIndex: number;
      setTotal: number;
      rotationKey: SessionPlanKey | null;
      startedAt: Date;
    }
  | { type: 'deload_suggested'; rotation: NextRotationPreview }
  | { type: 'deload_active'; rotation: NextRotationPreview; activeUntil: Date | null }
  | {
      type: 'completed_today';
      sessionId: number;
      rotationKey: SessionPlanKey | null;
      durationMinutes: number;
      totalSets: number;
      totalVolumeKg: number;
      highlights: WorkoutHighlightData[];
    }
  | { type: 'neutral' };

// endedAt, not startedAt — a session begun late (e.g. 23:50) and finished
// just after midnight completed "today" relative to when it actually
// wrapped up, but reads as yesterday's session by startedAt, which would
// wrongly skip completed_today and show tomorrow's plan instead of the
// workout the user just walked away from. endedAt is always set once a
// session is 'completed' (see finishWorkoutSession, api.ts) — the
// `?? session.startedAt` fallback exists only to satisfy the nullable DB
// column's type, not because it's expected to trigger in practice.
export function isSessionCompletedToday(session: { startedAt: Date; endedAt: Date | null }, now: Date): boolean {
  return isSameDay(session.endedAt ?? session.startedAt, now);
}

export type HomeStateTypeInputs = {
  hasInProgress: boolean;
  hasCompletedToday: boolean;
  deloadStatus: DeloadStatus;
  hasNextRotation: boolean;
};

// Priority order: a session already in progress or finished today always
// wins over deload framing — deload only changes what "next" looks like,
// and there is no "next" to reframe once today is already spoken for.
// Exported (not inlined into the hook) purely so this ordering is
// unit-testable without a database — see __tests__/homeState.test.ts.
export function selectHomeStateType(inputs: HomeStateTypeInputs): HomeState['type'] {
  if (inputs.hasInProgress) return 'in_progress';
  if (inputs.hasCompletedToday) return 'completed_today';
  if (inputs.hasNextRotation) {
    if (inputs.deloadStatus === 'active') return 'deload_active';
    if (inputs.deloadStatus === 'recommended') return 'deload_suggested';
    return 'ready';
  }
  return 'neutral';
}
