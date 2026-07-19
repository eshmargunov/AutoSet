import type BottomSheet from '@gorhom/bottom-sheet';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, BackHandler, Pressable, ScrollView, View } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CheckIcon } from '@/components/ui/CheckIcon';
import { CloseIcon } from '@/components/ui/CloseIcon';
import { NumericStepper } from '@/components/ui/NumericStepper';
import { Pill } from '@/components/ui/Pill';
import { RestTimerBar } from '@/components/ui/RestTimerBar';
import { RotateIcon } from '@/components/ui/RotateIcon';
import { Sheet } from '@/components/ui/Sheet';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import type { User } from '@/features/profile/types';
import type { WorkoutFeedback } from '@/features/workout/api';
import { useLastPerformance } from '@/features/workout/hooks/useLastPerformance';
import { useLastSessionSets } from '@/features/workout/hooks/useLastSessionSets';
import { useLastWorkoutFeedback } from '@/features/workout/hooks/useLastWorkoutFeedback';
import { useRestTimer } from '@/features/workout/hooks/useRestTimer';
import { matchRotationKey } from '@/features/workout/rotation';
import { useWorkoutSession } from '@/features/workout/hooks/useWorkoutSession';
import type { ExerciseSet, WorkoutExerciseWithDetails } from '@/features/workout/types';
import { estimateProgressedWeightKg, estimateStartingWeightKg } from '@/features/workout/weightEstimation';
import { tCount, translateMuscleGroupNames } from '@/i18n';
import { colors, radii, spacing } from '@/theme/tokens';

// Mirrors the emoji set on the post-workout summary screen's feedback picker
// (app/workout/[id]/summary.tsx) — shown read-only here once a completed
// session already has a rating.
const FEEDBACK_EMOJI: Record<WorkoutFeedback, string> = { poor: '🙁', average: '😐', excellent: '🙂' };

export default function WorkoutScreen() {
  const { t } = useTranslation(['workout', 'common', 'muscleGroups']);
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessionId = Number(id);
  const router = useRouter();
  const { user } = useCurrentUser();
  const { session, isLoading, logSet, undoLastSet, toggleCompleted, finish, swapExercise } = useWorkoutSession(
    sessionId,
    user?.id,
  );
  const lastFeedback = useLastWorkoutFeedback(user?.id);
  const restTimer = useRestTimer();
  const [manualActiveId, setManualActiveId] = useState<number | null>(null);
  // Local-only: which workoutExercise ids the user swapped this session, so
  // the active card can show the "rotated" badge. Not persisted — there's no
  // schema field for it, so it resets on a fresh app/screen mount.
  const [swappedIds, setSwappedIds] = useState<ReadonlySet<number>>(new Set());
  const finishSheetRef = useRef<BottomSheet>(null);
  const [isFinishSheetOpen, setIsFinishSheetOpen] = useState(false);

  // Not every exercise/set is logged yet — used both to pick which sheet
  // content to show (plain confirm vs. pause-or-finish) and to decide
  // whether leaving the screen should be intercepted at all. Computed with
  // optional chaining (rather than after the loading early-return below) so
  // this hook-dependent focus effect can be called unconditionally.
  const isIncomplete = session ? session.exercises.some((e) => !e.completed) : false;
  const isSessionInProgress = session?.status === 'in_progress';

  // Android hardware back / gesture: same rule as the "Finish Workout"
  // button below — an in-progress, not-fully-done session shouldn't be left
  // silently, so intercept and offer pause-or-finish instead. A session
  // that's either already completed or fully logged is safe to just leave.
  useFocusEffect(
    useCallback(() => {
      function handleBackPress() {
        if (isFinishSheetOpen) {
          finishSheetRef.current?.close();
          return true;
        }
        if (isSessionInProgress && isIncomplete) {
          finishSheetRef.current?.expand();
          setIsFinishSheetOpen(true);
          return true;
        }
        return false;
      }

      const subscription = BackHandler.addEventListener('hardwareBackPress', handleBackPress);
      return () => subscription.remove();
    }, [isFinishSheetOpen, isSessionInProgress, isIncomplete]),
  );

  if (isLoading || !session) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, padding: spacing.lg, paddingTop: 64 }}>
        <StatusBar style="light" />
        <Skeleton width={200} height={32} />
        <View style={{ height: spacing.sm }} />
        <Skeleton width={120} height={16} />
        <View style={{ height: spacing.xl }} />
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ marginBottom: spacing.md }}>
            <Skeleton height={88} />
          </View>
        ))}
      </View>
    );
  }

  const isReadOnly = session.status === 'completed';
  const rotationKey = matchRotationKey(session.muscleGroupNames);
  const activeIndex = isReadOnly
    ? -1
    : manualActiveId !== null
      ? session.exercises.findIndex((e) => e.id === manualActiveId)
      : session.exercises.findIndex((e) => !e.completed);

  function handleFinishPress() {
    finishSheetRef.current?.expand();
    setIsFinishSheetOpen(true);
  }

  async function handleFinishConfirm() {
    finishSheetRef.current?.close();
    await finish();
    router.replace(`/workout/${sessionId}/summary`);
  }

  // "Pause" leaves the session exactly as-is (still 'in_progress'), so
  // Home's "Resume workout" picks it back up — no separate paused status
  // needed, see finishWorkoutSession in api.ts.
  function handlePauseConfirm() {
    finishSheetRef.current?.close();
    router.back();
  }

  async function handleSwap(workoutExerciseId: number) {
    const result = await swapExercise(workoutExerciseId);
    if (!result.ok) {
      Alert.alert(t('workout:cannotSwapTitle'), result.reason);
      return;
    }
    setSwappedIds((prev) => new Set(prev).add(workoutExerciseId));
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={{
          padding: spacing.lg,
          paddingTop: 64,
          // Extra room so the floating RestTimerBar doesn't sit on top of the
          // "Finish Workout" button while a rest timer is running.
          paddingBottom: restTimer.isRunning ? spacing.xxxl + 96 : spacing.xxxl,
        }}
      >
        <Text variant="display">
          {rotationKey
            ? t(`workout:rotationLabel.${rotationKey}`)
            : translateMuscleGroupNames(t, session.muscleGroupNames)}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.sm }}>
          {session.muscleGroupNames.map((name) => (
            <Pill key={name} tone="neutral" label={t(`muscleGroups:${name}`, { defaultValue: name })} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm }}>
          <Text variant="caption" color="textSecondary">
            {isReadOnly ? t('workout:completedWorkout') : t('workout:inProgress')}
          </Text>
          {isReadOnly && session.feedback && (
            <Pill
              tone="neutral"
              label={`${FEEDBACK_EMOJI[session.feedback]} ${t(`workout:summary.feedback.${session.feedback}`)}`}
            />
          )}
        </View>

        <SessionProgressBar
          total={session.exercises.length}
          filledCount={isReadOnly ? session.exercises.length : activeIndex + 1}
        />

        {session.exercises.map((workoutExercise, index) => (
          <Animated.View
            key={workoutExercise.id}
            layout={LinearTransition}
            style={{ marginBottom: spacing.md }}
          >
            {index === activeIndex ? (
              <ActiveExerciseCard
                workoutExercise={workoutExercise}
                user={user}
                lastFeedback={lastFeedback}
                wasSwapped={swappedIds.has(workoutExercise.id)}
                onOpenDetail={() =>
                  router.push(
                    `/workout/${sessionId}/exercise/${workoutExercise.exerciseId}?workoutExerciseId=${workoutExercise.id}`,
                  )
                }
                onLogSet={async (weight, reps) => {
                  await logSet(workoutExercise.id, weight, reps);
                  restTimer.start();
                }}
                onUndoLastSet={() => undoLastSet(workoutExercise.id)}
                onToggleCompleted={(completed) => toggleCompleted(workoutExercise.id, completed)}
                onSwap={() => handleSwap(workoutExercise.id)}
              />
            ) : (
              <ExerciseRow
                workoutExercise={workoutExercise}
                selectable={!isReadOnly}
                onPress={() => setManualActiveId(workoutExercise.id)}
              />
            )}
          </Animated.View>
        ))}

        {!isReadOnly && (
          <View style={{ marginTop: spacing.sm }}>
            <Button label={t('workout:finishWorkout')} onPress={handleFinishPress} />
          </View>
        )}
      </ScrollView>

      {!isReadOnly && restTimer.isRunning && restTimer.remainingSeconds !== null && (
        <RestTimerBar
          remainingSeconds={restTimer.remainingSeconds}
          durationSeconds={restTimer.durationSeconds}
          onAddTime={restTimer.addTime}
          onSkip={restTimer.skip}
        />
      )}

      <Sheet
        ref={finishSheetRef}
        snapPoints={[isIncomplete ? '30%' : '26%']}
        onClose={() => setIsFinishSheetOpen(false)}
      >
        {isIncomplete ? (
          <>
            <Text variant="title" style={{ marginBottom: spacing.xs }}>
              {t('workout:incompleteConfirmTitle')}
            </Text>
            <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.lg }}>
              {t('workout:incompleteConfirmMessage')}
            </Text>
            <Button label={t('workout:pauseWorkout')} onPress={handlePauseConfirm} />
            <View style={{ height: spacing.sm }} />
            <Button
              label={t('workout:finishConfirmConfirm')}
              variant="secondary"
              onPress={handleFinishConfirm}
            />
          </>
        ) : (
          <>
            <Text variant="title" style={{ marginBottom: spacing.lg }}>
              {t('workout:finishConfirmTitle')}
            </Text>
            <Button label={t('workout:finishConfirmConfirm')} onPress={handleFinishConfirm} />
            <View style={{ height: spacing.sm }} />
            <Button
              label={t('common:cancel')}
              variant="secondary"
              onPress={() => finishSheetRef.current?.close()}
            />
          </>
        )}
      </Sheet>
    </View>
  );
}

// Segmented bar mirroring how far into the session the user is — one segment
// per exercise, filled up through (and including) the active one.
function SessionProgressBar({ total, filledCount }: { total: number; filledCount: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: spacing.xs, marginTop: spacing.md, marginBottom: spacing.xl }}>
      {Array.from({ length: total }, (_, index) => (
        <View
          key={index}
          style={{
            flex: 1,
            height: 4,
            borderRadius: radii.pill,
            backgroundColor: index < filledCount ? colors.primary : colors.border,
          }}
        />
      ))}
    </View>
  );
}

type ActiveExerciseCardProps = {
  workoutExercise: WorkoutExerciseWithDetails;
  user: User | null;
  lastFeedback: WorkoutFeedback | null;
  wasSwapped: boolean;
  onOpenDetail: () => void;
  onLogSet: (weight: number, reps: number) => Promise<void>;
  onUndoLastSet: () => Promise<void>;
  onToggleCompleted: (completed: boolean) => Promise<void>;
  onSwap: () => Promise<void>;
};

// Synchronous first guess, before useLastPerformance's history query
// resolves (see the effect in ActiveExerciseCard, which upgrades this to
// real history the moment it's available): repeat the last logged set's
// weight *this session* if one exists, otherwise fall back to a rough
// estimate from the user's height/weight/fitness level, autoregulated by how
// the user's last completed workout felt (see estimateStartingWeightKg).
// Always just a starting point — the stepper stays freely adjustable.
function initialWeight(
  workoutExercise: WorkoutExerciseWithDetails,
  user: User | null,
  lastFeedback: WorkoutFeedback | null,
): number {
  const lastSet = workoutExercise.sets[workoutExercise.sets.length - 1];
  if (lastSet) return lastSet.weight;
  if (!user) return 0;
  return estimateStartingWeightKg(workoutExercise.exercise, user, lastFeedback);
}

function formatDelta(delta: number): string {
  const rounded = Math.round(delta * 10) / 10;
  return `${rounded > 0 ? '+' : ''}${rounded}`;
}

function ActiveExerciseCard({
  workoutExercise,
  user,
  lastFeedback,
  wasSwapped,
  onOpenDetail,
  onLogSet,
  onUndoLastSet,
  onToggleCompleted,
  onSwap,
}: ActiveExerciseCardProps) {
  const { t } = useTranslation(['workout', 'common', 'exercises']);
  const [weight, setWeight] = useState(() => initialWeight(workoutExercise, user, lastFeedback));
  const [reps, setReps] = useState(workoutExercise.targetReps);
  const [isSwapping, setIsSwapping] = useState(false);
  const [isLogging, setIsLogging] = useState(false);
  const [isUndoing, setIsUndoing] = useState(false);
  const lastPerformance = useLastPerformance(user?.id, workoutExercise.exerciseId);
  const lastSessionSets = useLastSessionSets(user?.id, workoutExercise.exerciseId);
  const [hasEditedWeight, setHasEditedWeight] = useState(false);

  // History-first prefill, applied via React's "adjust state during
  // rendering" pattern (https://react.dev/learn/you-might-not-need-an-effect)
  // rather than a useEffect + setState, which the react-hooks/set-state-in-
  // effect lint rule flags as cascading-render prone (refs are off the table
  // too — this repo's lint config forbids reading ref.current during render,
  // so "has the user edited yet" is tracked as state, not a ref). initialWeight
  // only has this session's own sets to go on for its synchronous first
  // guess, so it falls straight through to the rough estimateStartingWeightKg
  // estimate on this exercise's first set — even when real logged history
  // exists, it just hasn't loaded yet (useLastSessionSets is async). The
  // moment it resolves (detected by comparing against the previous render's
  // value), upgrade the prefill to estimateProgressedWeightKg's real,
  // logged-history projection — but only if the user hasn't already
  // adjusted the stepper and no set has been logged yet this session (both
  // of which mean a better signal already applies). lastSessionSets === []
  // (loaded, no history) intentionally leaves the cold-start guess in place
  // — estimateProgressedWeightKg returns null in that case, so there's
  // nothing to upgrade to.
  const [prevLastSessionSets, setPrevLastSessionSets] = useState(lastSessionSets);
  if (lastSessionSets !== prevLastSessionSets) {
    setPrevLastSessionSets(lastSessionSets);
    const progressed = lastSessionSets
      ? estimateProgressedWeightKg(lastSessionSets, workoutExercise.targetReps, lastFeedback)
      : null;
    if (!hasEditedWeight && workoutExercise.sets.length === 0 && progressed !== null) {
      setWeight(progressed);
    }
  }

  const delta = lastPerformance ? weight - lastPerformance.weight : null;

  async function handleFinishSet() {
    if (weight < 0 || reps <= 0 || isLogging) return;
    setIsLogging(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await onLogSet(weight, reps);
      if (workoutExercise.sets.length + 1 >= workoutExercise.targetSets) {
        await onToggleCompleted(true);
      }
    } finally {
      setIsLogging(false);
    }
  }

  async function handleSwap() {
    setIsSwapping(true);
    try {
      await onSwap();
    } finally {
      setIsSwapping(false);
    }
  }

  async function handleUndoLastSet() {
    if (isUndoing) return;
    setIsUndoing(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await onUndoLastSet();
    } finally {
      setIsUndoing(false);
    }
  }

  return (
    <Card raised>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <Pressable onPress={onOpenDetail} style={{ flex: 1, paddingRight: spacing.sm }}>
          <Text variant="title">
            {t(`exercises:${workoutExercise.exercise.id}`, { defaultValue: workoutExercise.exercise.name })}
          </Text>
        </Pressable>
        {wasSwapped && <Pill tone="primary" label={t('workout:swappedBadge')} />}
      </View>

      <Text variant="caption" color="textSecondary" style={{ marginTop: spacing.xs }}>
        {lastPerformance ? `${t('workout:lastTime')} · ` : ''}
        {workoutExercise.targetSets}×{workoutExercise.targetReps}
        {lastPerformance ? ` · ${lastPerformance.weight} ${t('common:kg')}` : ''}
      </Text>

      <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg }}>
        <NumericStepper
          label={t('workout:weightLabel')}
          value={weight}
          step={2.5}
          onChange={(value) => {
            setHasEditedWeight(true);
            setWeight(value);
          }}
        />
        <NumericStepper label={t('workout:repsLabel')} value={reps} step={1} onChange={setReps} />
        {delta !== null && delta !== 0 && (
          <Tile label={t('workout:progress')} tone="success">
            <Text variant="numeric" color="success">
              {formatDelta(delta)}
            </Text>
          </Tile>
        )}
      </View>

      <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg }}>
        <View style={{ flex: 1 }}>
          <Button label={t('workout:finishSet')} onPress={handleFinishSet} disabled={isLogging} />
        </View>
        <Pressable
          onPress={handleSwap}
          disabled={isSwapping}
          accessibilityLabel={t('workout:swapAccessibility')}
          style={{
            width: 52,
            borderRadius: radii.card,
            borderWidth: 1,
            borderColor: colors.border,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: isSwapping ? 0.5 : 1,
          }}
        >
          <RotateIcon size={24} color={colors.textSecondary} />
        </Pressable>
      </View>

      <SetHistoryRow
        sets={workoutExercise.sets}
        targetSets={workoutExercise.targetSets}
        isUndoing={isUndoing}
        onUndoLastSet={handleUndoLastSet}
      />
    </Card>
  );
}

type SetHistoryRowProps = {
  sets: ExerciseSet[];
  targetSets: number;
  isUndoing: boolean;
  onUndoLastSet: () => void;
};

// Only the most recent set gets an undo affordance — see undoLastSet in
// workout/api.ts for why arbitrary mid-list deletion isn't offered.
function SetHistoryRow({ sets, targetSets, isUndoing, onUndoLastSet }: SetHistoryRowProps) {
  const { t } = useTranslation('workout');

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md }}>
      {sets.map((set, index) => {
        const isLast = index === sets.length - 1;
        if (!isLast) {
          return <Pill key={set.id} tone="success" label={`${set.weight} × ${set.reps}`} />;
        }
        return (
          <Pressable
            key={set.id}
            onPress={onUndoLastSet}
            disabled={isUndoing}
            accessibilityLabel={t('undoSetAccessibility')}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.xs,
              alignSelf: 'flex-start',
              backgroundColor: colors.successMuted,
              borderRadius: radii.pill,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.xs,
              opacity: isUndoing ? 0.5 : 1,
            }}
          >
            <Text variant="caption" style={{ color: colors.success, fontWeight: '600' }}>
              {`${set.weight} × ${set.reps}`}
            </Text>
            <CloseIcon size={12} color={colors.success} />
          </Pressable>
        );
      })}
      {sets.length < targetSets && <PendingSetPip number={sets.length + 1} />}
    </View>
  );
}

function PendingSetPip({ number }: { number: number }) {
  return (
    <View
      style={{
        width: 32,
        height: 32,
        borderRadius: radii.pill,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: colors.border,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text variant="caption" color="textSecondary">
        {number}
      </Text>
    </View>
  );
}

type ExerciseRowProps = {
  workoutExercise: WorkoutExerciseWithDetails;
  selectable: boolean;
  onPress: () => void;
};

function ExerciseRow({ workoutExercise, selectable, onPress }: ExerciseRowProps) {
  const { t, i18n } = useTranslation(['workout', 'exercises']);
  const [pressed, setPressed] = useState(false);

  const row = (
    <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <View style={{ flex: 1, paddingRight: spacing.sm }}>
        <Text variant="body">
          {t(`exercises:${workoutExercise.exercise.id}`, { defaultValue: workoutExercise.exercise.name })}
        </Text>
        <Text variant="caption" color="textSecondary" style={{ marginTop: 2 }}>
          {tCount(t, i18n.language, 'workout:setsCount', workoutExercise.sets.length)} ·{' '}
          {t('workout:targetPrefix')} {workoutExercise.targetSets}×{workoutExercise.targetReps}
        </Text>
      </View>
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: workoutExercise.completed ? colors.primary : colors.border,
          backgroundColor: workoutExercise.completed ? colors.primaryMuted : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {workoutExercise.completed && <CheckIcon size={13} color={colors.primary} />}
      </View>
    </Card>
  );

  if (!selectable) return row;
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={{ opacity: pressed ? 0.7 : 1 }}
    >
      {row}
    </Pressable>
  );
}
