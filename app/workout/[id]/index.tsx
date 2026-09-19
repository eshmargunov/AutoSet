import type BottomSheet from '@gorhom/bottom-sheet';
import * as Haptics from 'expo-haptics';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react';
import {
  Alert,
  Animated as RNAnimated,
  BackHandler,
  Pressable,
  TextInput,
  View,
} from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { Trans, useTranslation } from 'react-i18next';

import { AppBar } from '@/components/ui/AppBar';
import { BottomLiveActivity } from '@/components/ui/BottomLiveActivity';
import { Button } from '@/components/ui/Button';
import { CheckIcon } from '@/components/ui/CheckIcon';
import { ChevronIcon } from '@/components/ui/ChevronIcon';
import { CloseIcon } from '@/components/ui/CloseIcon';
import { IconButton } from '@/components/ui/IconButton';
import { ListGroup, ListRow } from '@/components/ui/ListGroup';
import { Metric } from '@/components/ui/Metric';
import { NumericControl } from '@/components/ui/NumericControl';
import { Pill } from '@/components/ui/Pill';
import { PlusIcon } from '@/components/ui/PlusIcon';
import { RotateIcon } from '@/components/ui/RotateIcon';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Sheet } from '@/components/ui/Sheet';
import { Skeleton } from '@/components/ui/Skeleton';
import { SetProgress } from '@/components/ui/SetProgress';
import { StarIcon } from '@/components/ui/StarIcon';
import { Text } from '@/components/ui/Text';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import type { User } from '@/features/profile/types';
import type { WorkoutFeedback } from '@/features/workout/api';
import { useDeloadStatus } from '@/features/workout/hooks/useDeloadStatus';
import { useExercisePr } from '@/features/workout/hooks/useExercisePr';
import { useLastPerformance } from '@/features/workout/hooks/useLastPerformance';
import { useLastSessionSets } from '@/features/workout/hooks/useLastSessionSets';
import { useLastWorkoutFeedback } from '@/features/workout/hooks/useLastWorkoutFeedback';
import { useRestTimer } from '@/features/workout/hooks/useRestTimer';
import { loadLayout, type LoadLayout } from '@/features/workout/loadLayout';
import { matchRotationKey } from '@/features/workout/rotation';
import { getCurrentSetDisplay, getSessionStats, groupConsecutiveSets } from '@/features/workout/sessionStats';
import { useWorkoutSession } from '@/features/workout/hooks/useWorkoutSession';
import type { ExerciseSet, WorkoutExerciseWithDetails } from '@/features/workout/types';
import { estimateProgressedWeightKg, estimateStartingWeightKg } from '@/features/workout/weightEstimation';
import { tCount, translateMuscleGroupNames } from '@/i18n';
import { colors, controlSize, opacity, radii, spacing, typography } from '@/theme/tokens';

// Mirrors the emoji set on the post-workout summary screen's feedback picker
// (app/workout/[id]/summary.tsx) — shown read-only here once a completed
// session already has a rating.
const FEEDBACK_EMOJI: Record<WorkoutFeedback, string> = { poor: '🙁', average: '😐', excellent: '🙂' };

export default function WorkoutScreen() {
  const { t, i18n } = useTranslation(['workout', 'common', 'muscleGroups', 'exercises']);
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessionId = Number(id);
  const router = useRouter();
  const { user } = useCurrentUser();
  const { session, isLoading, logSet, undoLastSet, toggleCompleted, finish, swapExercise, removeExercise } =
    useWorkoutSession(sessionId, user?.id);
  const lastFeedback = useLastWorkoutFeedback(user?.id);
  const deload = useDeloadStatus(user?.id);
  const restTimer = useRestTimer();
  const [manualActiveId, setManualActiveId] = useState<number | null>(null);
  // Local-only: which workoutExercise ids the user swapped this session, so
  // the active card can show the "rotated" badge. Not persisted — there's no
  // schema field for it, so it resets on a fresh app/screen mount.
  const [swappedIds, setSwappedIds] = useState<ReadonlySet<number>>(new Set());
  // Completed exercises recede behind a "N completed" toggle instead of
  // sitting at the same list prominence as the active/upcoming ones (design
  // handoff §9) — collapsed by default, one tap reveals the full list.
  const [showCompleted, setShowCompleted] = useState(false);
  const finishSheetRef = useRef<BottomSheet>(null);
  const [isFinishSheetOpen, setIsFinishSheetOpen] = useState(false);
  // The pinned bottom "Finish set" action (design handoff §11) triggers
  // ActiveExerciseCard's internal finishSet via a ref, rather than lifting
  // its weight/reps/PR state up — that state has real complexity around
  // lint-safe render-time adjustment (see the card's own comments) that
  // isn't worth re-deriving here. isLoggingSet is the one bit of that state
  // the pinned button actually needs, to disable itself mid-submit.
  const activeCardRef = useRef<ActiveExerciseCardHandle>(null);
  const [isLoggingSet, setIsLoggingSet] = useState(false);

  // Not every exercise/set is logged yet — used both to pick which sheet
  // content to show (plain confirm vs. pause-or-finish) and to decide
  // whether leaving the screen should be intercepted at all. Computed with
  // optional chaining (rather than after the loading early-return below) so
  // this hook-dependent focus effect can be called unconditionally.
  const isIncomplete = session ? session.exercises.some((e) => !e.completed) : false;
  const isSessionInProgress = session?.status === 'in_progress';

  // Shared by the hardware back handler below and the AppBar's back button —
  // an in-progress, not-fully-done session shouldn't be left silently, so
  // intercept and offer pause-or-finish instead. Returns whether it
  // intercepted, so the AppBar's onBack can fall through to router.back()
  // when it didn't (already read-only, or fully logged). Wrapped in
  // useCallback (not a plain function) so useFocusEffect below only
  // resubscribes the BackHandler listener when these three values actually
  // change, matching the original inline-handler's behavior.
  const interceptBackPress = useCallback((): boolean => {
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
  }, [isFinishSheetOpen, isSessionInProgress, isIncomplete]);

  // Android hardware back / gesture: same rule as the "Finish Workout"
  // button below — an in-progress, not-fully-done session shouldn't be left
  // silently, so intercept and offer pause-or-finish instead. A session
  // that's either already completed or fully logged is safe to just leave.
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', interceptBackPress);
      return () => subscription.remove();
    }, [interceptBackPress]),
  );

  if (isLoading || !session) {
    return (
      <Screen variant="workout">
        <Skeleton width={200} height={32} />
        <View style={{ height: spacing.sm }} />
        <Skeleton width={120} height={16} />
        <View style={{ height: spacing.xl }} />
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ marginBottom: spacing.md }}>
            <Skeleton height={88} />
          </View>
        ))}
      </Screen>
    );
  }

  const isReadOnly = session.status === 'completed';
  const rotationKey = matchRotationKey(session.muscleGroupNames);
  // Which exercise is active — also which one renders as the expanded
  // ActiveExerciseCard; the active exercise always stays expanded (design
  // handoff §8: no Collapse action).
  const activeIndex = isReadOnly
    ? -1
    : manualActiveId !== null
      ? session.exercises.findIndex((e) => e.id === manualActiveId)
      : session.exercises.findIndex((e) => !e.completed);
  const activeExercise = activeIndex >= 0 ? session.exercises[activeIndex] : null;

  // Mirrors the post-workout summary screen's stats tiles (app/workout/[id]/summary.tsx)
  // — shown here too so reopening a completed session from history doesn't
  // require remembering to check the summary screen for duration/volume.
  const { durationMinutes, totalVolumeKg, totalSets } = getSessionStats(session);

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

  // Long-press on any exercise — a collapsed "Up next"/"Completed" row, or
  // the active exercise's title — is the one gesture this screen hasn't
  // already spent (tap = jump to that exercise / open its detail). Confirmed
  // through a native Alert, same as the detail screen's "Don't suggest
  // again" flow: it's destructive (logged sets go with the exercise, see
  // removeWorkoutExercise in api.ts) and a long-press is easy to trigger by
  // accident while scrolling with a sweaty thumb. The "last exercise" case
  // gets an explanatory alert instead of the confirm — the API would throw
  // anyway, but the user deserves to know why nothing happened.
  function handleRemoveRequest(workoutExercise: WorkoutExerciseWithDetails) {
    if (!session) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (session.exercises.length <= 1) {
      Alert.alert(t('workout:cannotRemoveLastTitle'), t('workout:cannotRemoveLastMessage'));
      return;
    }
    const name = t(`exercises:${workoutExercise.exercise.id}`, { defaultValue: workoutExercise.exercise.name });
    const loggedSets = workoutExercise.sets.length;
    const message =
      loggedSets > 0
        ? `${tCount(t, i18n.language, 'workout:removeConfirmSetsWarning', loggedSets)} ${t('workout:removeConfirmMessage')}`
        : t('workout:removeConfirmMessage');
    Alert.alert(t('workout:removeConfirmTitle', { name }), message, [
      { text: t('common:cancel'), style: 'cancel' },
      {
        text: t('workout:removeConfirmConfirm'),
        style: 'destructive',
        onPress: () => {
          void confirmRemove(workoutExercise.id);
        },
      },
    ]);
  }

  async function confirmRemove(workoutExerciseId: number) {
    // Release the manual pin *before* the reload lands, not after: with the
    // pin still pointing at a row that no longer exists, activeIndex would
    // resolve to -1 for one render — no active card, no pinned "Finish set"
    // bar, rotation label in the header — before snapping back. Clearing
    // first lets activeIndex fall straight through to the next incomplete
    // exercise (same release onToggleCompleted does once an exercise is
    // actually done).
    if (manualActiveId === workoutExerciseId) setManualActiveId(null);
    await removeExercise(workoutExerciseId);
    setSwappedIds((prev) => {
      if (!prev.has(workoutExerciseId)) return prev;
      const next = new Set(prev);
      next.delete(workoutExerciseId);
      return next;
    });
  }

  function openExerciseDetail(workoutExercise: WorkoutExerciseWithDetails) {
    router.push(`/workout/${sessionId}/exercise/${workoutExercise.exerciseId}?workoutExerciseId=${workoutExercise.id}`);
  }

  const headerTitle = activeExercise
    ? t(`exercises:${activeExercise.exercise.id}`, { defaultValue: activeExercise.exercise.name })
    : rotationKey
      ? t(`workout:rotationLabel.${rotationKey}`)
      : translateMuscleGroupNames(t, session.muscleGroupNames);

  // Completed vs. still-to-do, split by the `completed` flag rather than
  // array position. manualActiveId lets the user work exercises out of
  // order (jump ahead, finish one, jump back), so "everything before the
  // active one" doesn't reliably mean "done" once that happens — a later
  // exercise finished first used to stay stuck under "Up next" with its
  // checkmark showing instead of receding into the completed group (design
  // handoff §9). Read-only (completed session) rendering doesn't use these
  // — it always lists every exercise regardless of status.
  const otherExercises = session.exercises.filter((workoutExercise) => workoutExercise.id !== activeExercise?.id);
  const completedExercises = otherExercises.filter((workoutExercise) => workoutExercise.completed);
  const upcomingExercises = otherExercises.filter((workoutExercise) => !workoutExercise.completed);

  // Same reasoning as the completed/upcoming split above, applied to the
  // top session progress bar: it used to fill up through activeIndex + 1
  // (a position), so jumping straight from exercise 1 to exercise 5 via
  // manualActiveId read as "5/6 done" even with 2-4 untouched. Each segment
  // now reflects that specific exercise's own status instead of a
  // positional threshold.
  const exerciseProgressStates: ExerciseProgressState[] = session.exercises.map((workoutExercise) =>
    getExerciseProgressState(workoutExercise, isReadOnly, activeExercise?.id ?? null),
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Screen
        variant="workout"
        scroll
        contentContainerStyle={{
          // Extra room so the floating BottomLiveActivity (working or rest —
          // it's pinned whenever there's an active exercise, design handoff
          // §11) doesn't sit on top of the "Finish Workout" button.
          paddingBottom: !isReadOnly && activeExercise ? spacing.xxxl + 96 : spacing.xxxl,
        }}
      >
        <AppBar
          back
          onBack={() => {
            if (!interceptBackPress()) router.back();
          }}
          centerSlot={
            <Text variant="caption" color="textSecondary" style={{ fontVariant: ['tabular-nums'] }}>
              {isReadOnly
                ? session.startedAt.toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' })
                : activeExercise
                  // The current set outranks the exercise number (design
                  // handoff §7) — it gets the AppBar's single most prominent
                  // slot; "Exercise X of Y" moves down to a secondary
                  // caption next to the exercise title below.
                  ? t('workout:setProgress', getCurrentSetDisplay(activeExercise))
                  : t('workout:exerciseProgress', { current: activeIndex + 1, total: session.exercises.length })}
            </Text>
          }
        />

        <SessionProgressBar states={exerciseProgressStates} />

        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <Pressable
            onPress={activeExercise ? () => openExerciseDetail(activeExercise) : undefined}
            onLongPress={activeExercise ? () => handleRemoveRequest(activeExercise) : undefined}
            disabled={!activeExercise}
            style={{ flex: 1, paddingRight: spacing.sm }}
          >
            <Text variant="pageTitle">{headerTitle}</Text>
          </Pressable>
          {!isReadOnly && activeExercise && (
            <View style={{ flexDirection: 'row', gap: spacing.xs, marginTop: 2 }}>
              <IconButton
                variant="surface"
                size="small"
                accessibilityLabel={t('workout:swapAccessibility')}
                onPress={() => handleSwap(activeExercise.id)}
              >
                {(color) => <RotateIcon size={14} color={color} />}
              </IconButton>
            </View>
          )}
        </View>

        {isReadOnly ? (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.sm }}>
              {session.muscleGroupNames.map((name) => (
                <Pill key={name} tone="neutral" label={t(`muscleGroups:${name}`, { defaultValue: name })} />
              ))}
              {session.feedback && (
                // Subjective feedback is a neutral selection, not a
                // judgment — green is reserved for objectively earned
                // results (a completed set, a PR, progression), not for
                // "excellent" reading as rewarded while "average"/"poor"
                // read as lesser by contrast (design handoff §13).
                <Pill
                  tone="neutral"
                  label={`${FEEDBACK_EMOJI[session.feedback]} ${t(`workout:summary.feedback.${session.feedback}`)}`}
                />
              )}
            </View>

            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg }}>
              <Metric label={t('workout:summary.durationLabel')} value={durationMinutes} unit={t('workout:summary.minutesUnit')} />
              <Metric
                label={t('workout:summary.volumeLabel')}
                value={Math.round(totalVolumeKg).toLocaleString(i18n.language)}
                unit={t('common:kg')}
              />
              <Metric label={t('workout:summary.setsLabel')} value={totalSets} />
            </View>
          </>
        ) : activeExercise ? (
          <Text variant="caption" color="textSecondary" style={{ marginTop: spacing.xs }}>
            {t('workout:exerciseProgress', { current: activeIndex + 1, total: session.exercises.length })}
          </Text>
        ) : (
          <Text variant="caption" color="textSecondary" style={{ marginTop: spacing.xs }}>
            {`${t('workout:inProgress')} · ${session.startedAt.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })}`}
          </Text>
        )}

        {!isReadOnly && activeExercise && (
          <Animated.View layout={LinearTransition} style={{ marginTop: spacing.xl }}>
            <ActiveExerciseCard
              // Keyed on exerciseId too, not just the workoutExercise row id:
              // swapWorkoutExercise mutates exerciseId on the same row rather
              // than creating a new one, so keying on the id alone let React
              // reuse this component's instance across a swap — leaving its
              // weight/reps (and PR/prefill) useState holding values from the
              // exercise that was just swapped out.
              key={`${activeExercise.id}-${activeExercise.exerciseId}`}
              ref={activeCardRef}
              workoutExercise={activeExercise}
              user={user}
              lastFeedback={lastFeedback}
              deloadActive={deload.status === 'active'}
              wasSwapped={swappedIds.has(activeExercise.id)}
              onLoggingChange={setIsLoggingSet}
              onLogSet={async (weight, reps) => {
                await logSet(activeExercise.id, weight, reps);
                // activeExercise here is this render's (pre-log) snapshot, so
                // sets.length + 1 is the set that was just logged — the next
                // set is one past that. Only known if it's still within this
                // same exercise: a following exercise's target weight isn't
                // available at this call site, so the rest notifications
                // fall back to a generic "time for your next set" line in
                // that case (see useRestTimer's start()).
                const nextSetNumber = activeExercise.sets.length + 2;
                restTimer.start(
                  nextSetNumber <= activeExercise.targetSets
                    ? {
                        exerciseName: t(`exercises:${activeExercise.exercise.id}`, {
                          defaultValue: activeExercise.exercise.name,
                        }),
                        setNumber: nextSetNumber,
                        totalSets: activeExercise.targetSets,
                        targetReps: reps,
                        weight,
                      }
                    : undefined,
                );
              }}
              onUndoLastSet={() => undoLastSet(activeExercise.id)}
              onToggleCompleted={async (completed) => {
                await toggleCompleted(activeExercise.id, completed);
                // A manual jump (tapping an "Up next"/"Completed" row) pins
                // this exercise as active regardless of its completed flag
                // (see activeIndex above) — once it's actually done, release
                // the pin so activeIndex falls back to auto-picking the next
                // incomplete exercise instead of staying stuck here.
                if (completed && manualActiveId === activeExercise.id) {
                  setManualActiveId(null);
                }
              }}
            />
          </Animated.View>
        )}

        {isReadOnly ? (
          <View style={{ marginTop: spacing.xl }}>
            <SectionHeader label={t('workout:summary.exercises')} />
            <ListGroup>
              {session.exercises.map((workoutExercise) => (
                <Animated.View key={workoutExercise.id} layout={LinearTransition}>
                  <ReadOnlyExerciseRow
                    workoutExercise={workoutExercise}
                    onPress={() => openExerciseDetail(workoutExercise)}
                  />
                </Animated.View>
              ))}
            </ListGroup>
          </View>
        ) : (
          <>
            {completedExercises.length > 0 && (
              <View style={{ marginTop: spacing.lg }}>
                <CompletedSectionToggle
                  count={completedExercises.length}
                  expanded={showCompleted}
                  onToggle={() => setShowCompleted((prev) => !prev)}
                />
                {showCompleted && (
                  <ListGroup>
                    {completedExercises.map((workoutExercise) => (
                      <Animated.View key={workoutExercise.id} layout={LinearTransition}>
                        <ExerciseRow
                          workoutExercise={workoutExercise}
                          onPress={() => setManualActiveId(workoutExercise.id)}
                          onLongPress={() => handleRemoveRequest(workoutExercise)}
                        />
                      </Animated.View>
                    ))}
                  </ListGroup>
                )}
              </View>
            )}

            {upcomingExercises.length > 0 && (
              <View style={{ marginTop: spacing.lg }}>
                <SectionHeader label={t('workout:upNext')} />
                <ListGroup>
                  {upcomingExercises.map((workoutExercise) => (
                    <Animated.View key={workoutExercise.id} layout={LinearTransition}>
                      <ExerciseRow
                        workoutExercise={workoutExercise}
                        onPress={() => setManualActiveId(workoutExercise.id)}
                        onLongPress={() => handleRemoveRequest(workoutExercise)}
                      />
                    </Animated.View>
                  ))}
                </ListGroup>
              </View>
            )}

            <Pressable
              onPress={() => router.push(`/workout/${sessionId}/add`)}
              hitSlop={8}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: spacing.lg, minHeight: 44 }}
            >
              <PlusIcon size={13} color={colors.textSecondary} />
              <Text variant="caption" color="textSecondary" style={{ fontWeight: '500' }}>
                {t('workout:addExercise')}
              </Text>
            </Pressable>

            <View style={{ marginTop: spacing.sm }}>
              <Button
                label={t('workout:finishWorkout')}
                variant={isIncomplete ? 'ghost' : 'success'}
                onPress={handleFinishPress}
              />
            </View>
          </>
        )}
      </Screen>

      {!isReadOnly && restTimer.isRunning && restTimer.remainingSeconds !== null ? (
        <BottomLiveActivity
          state="rest"
          remainingSeconds={restTimer.remainingSeconds}
          durationSeconds={restTimer.durationSeconds}
          nextSet={restTimer.nextSet}
          onAddTime={restTimer.addTime}
          onSkip={restTimer.skip}
        />
      ) : (
        !isReadOnly &&
        activeExercise && (
          <BottomLiveActivity
            state="working"
            label={t('workout:finishSet')}
            onPress={() => activeCardRef.current?.finishSet()}
            disabled={isLoggingSet}
          />
        )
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

type ExerciseProgressState = 'completed' | 'active' | 'future';

// Read-only sessions render every exercise as 'completed' regardless of its
// own completed flag (matching ReadOnlyExerciseRow's treatment elsewhere) —
// a finished session shouldn't show a partially-filled bar just because the
// user ended it early with some exercises untouched.
function getExerciseProgressState(
  workoutExercise: WorkoutExerciseWithDetails,
  isReadOnly: boolean,
  activeExerciseId: number | null,
): ExerciseProgressState {
  if (isReadOnly) return 'completed';
  if (workoutExercise.id === activeExerciseId) return 'active';
  return workoutExercise.completed ? 'completed' : 'future';
}

const PROGRESS_SEGMENT_COLOR: Record<ExerciseProgressState, string> = {
  completed: colors.primary,
  active: colors.primary,
  future: colors.border,
};

// Dims the active segment relative to a completed one — a genuinely
// component-specific value (§1 of DESIGN_SYSTEM.md), not a reusable token.
const ACTIVE_SEGMENT_OPACITY = 0.5;

// Thin top progress bar — one segment per exercise, each reflecting that
// exercise's own status rather than its position in the list (see the
// design handoff fix: manualActiveId lets the user jump straight to any
// upcoming exercise, and a position-based "filled up through here" bar used
// to read as far more progress than was actually logged).
function SessionProgressBar({ states }: { states: ExerciseProgressState[] }) {
  return (
    <View style={{ flexDirection: 'row', gap: spacing.xs, marginTop: spacing.md, marginBottom: spacing.lg }}>
      {states.map((state, index) => (
        <View
          key={index}
          style={{
            flex: 1,
            height: 3,
            borderRadius: radii.pill,
            backgroundColor: PROGRESS_SEGMENT_COLOR[state],
            opacity: state === 'active' ? ACTIVE_SEGMENT_OPACITY : 1,
          }}
        />
      ))}
    </View>
  );
}

type CompletedSectionToggleProps = {
  count: number;
  expanded: boolean;
  onToggle: () => void;
};

// "N completed ›" — collapsed by default so completed exercises recede
// instead of matching the active/upcoming rows' prominence (design handoff
// §9). Same interaction shape as Home's WeekSectionHeader (Pressable row,
// rotating chevron, count Pill when collapsed).
function CompletedSectionToggle({ count, expanded, onToggle }: CompletedSectionToggleProps) {
  const { t, i18n } = useTranslation('workout');

  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: spacing.xs,
        marginBottom: spacing.sm,
      }}
    >
      <Text variant="caption" color="textSecondary" style={{ fontWeight: '600' }}>
        {tCount(t, i18n.language, 'workout:completedCount', count)}
      </Text>
      <View style={{ transform: [{ rotate: expanded ? '90deg' : '0deg' }] }}>
        <ChevronIcon size={16} color={colors.textTertiary} />
      </View>
    </Pressable>
  );
}

type ActiveExerciseCardProps = {
  workoutExercise: WorkoutExerciseWithDetails;
  user: User | null;
  lastFeedback: WorkoutFeedback | null;
  deloadActive: boolean;
  wasSwapped: boolean;
  // Reported on every change so the pinned bottom "Finish set" button
  // (design handoff §11) can disable itself mid-submit without this card
  // lifting its full weight/reps/PR state up to the parent.
  onLoggingChange: (isLogging: boolean) => void;
  onLogSet: (weight: number, reps: number) => Promise<void>;
  onUndoLastSet: () => Promise<void>;
  onToggleCompleted: (completed: boolean) => Promise<void>;
};

export type ActiveExerciseCardHandle = { finishSet: () => void };

// Synchronous first guess, before useLastPerformance's history query
// resolves (see the effect in ActiveExerciseCard, which upgrades this to
// real history the moment it's available): repeat the last logged set's
// weight *this session* if one exists, otherwise fall back to a rough
// estimate from the user's height/weight/fitness level, autoregulated by how
// the user's last completed workout felt (see estimateStartingWeightKg) and,
// if the user has an active deload (ALGORITHM.md §1h), scaled down further.
// Always just a starting point — the stepper stays freely adjustable.
function initialWeight(
  workoutExercise: WorkoutExerciseWithDetails,
  user: User | null,
  lastFeedback: WorkoutFeedback | null,
  deloadActive: boolean,
): number {
  const lastSet = workoutExercise.sets[workoutExercise.sets.length - 1];
  if (lastSet) return lastSet.weight;
  if (!user) return 0;
  return estimateStartingWeightKg(workoutExercise.exercise, user, lastFeedback, deloadActive);
}

function formatDelta(delta: number): string {
  const rounded = Math.round(delta * 10) / 10;
  return `${rounded > 0 ? '+' : ''}${rounded}`;
}

// No outer Card here by design (HANDOFF.md §5: "do not put WeightHero inside
// another bordered tile inside an active card") — the active exercise's
// content sits directly on the screen canvas, with the working weight as the
// one genuinely large object on it.
const ActiveExerciseCard = forwardRef<ActiveExerciseCardHandle, ActiveExerciseCardProps>(function ActiveExerciseCard(
  {
    workoutExercise,
    user,
    lastFeedback,
    deloadActive,
    wasSwapped,
    onLoggingChange,
    onLogSet,
    onUndoLastSet,
    onToggleCompleted,
  },
  ref,
) {
  const { t } = useTranslation(['workout', 'common', 'exercises']);
  const [weight, setWeight] = useState(() => initialWeight(workoutExercise, user, lastFeedback, deloadActive));
  const [reps, setReps] = useState(workoutExercise.targetReps);
  const [isLogging, setIsLogging] = useState(false);
  const [isUndoing, setIsUndoing] = useState(false);
  const lastPerformance = useLastPerformance(user?.id, workoutExercise.exerciseId);
  const lastSessionSets = useLastSessionSets(user?.id, workoutExercise.exerciseId);
  const prWeight = useExercisePr(user?.id, workoutExercise.exerciseId);
  const [hasEditedWeight, setHasEditedWeight] = useState(false);
  // "New PR" celebration banner (see the design audit's block 3b): shown for
  // ~2.5s after a logged set beats prWeight, then auto-fades. showPr gates
  // whether the banner mounts at all; prOpacity drives the fade so it isn't
  // just an abrupt unmount.
  const [showPr, setShowPr] = useState(false);
  const [prDelta, setPrDelta] = useState(0);
  // useState (not useRef) so the Animated.Value's identity is stable without
  // touching `.current` during render — this repo's lint config forbids that
  // (see the history-first prefill comment below for the same constraint).
  const [prOpacity] = useState(() => new RNAnimated.Value(0));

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
      ? estimateProgressedWeightKg(lastSessionSets, workoutExercise.targetReps, lastFeedback, deloadActive)
      : null;
    if (!hasEditedWeight && workoutExercise.sets.length === 0 && progressed !== null) {
      setWeight(progressed);
    }
  }

  const delta = lastPerformance ? weight - lastPerformance.weight : null;
  // prWeight only reflects history from before this session (see
  // useExercisePr) and never changes once a set here beats it — so once a
  // set clears it, the raw prWeight would stay "beaten" for every remaining
  // set at the same weight, re-firing "New record" on each one. Fold in the
  // best weight already logged this session so the bar rises after each PR.
  const sessionBestWeight = workoutExercise.sets.reduce<number | null>(
    (max, set) => (max === null || set.weight > max ? set.weight : max),
    null,
  );
  const effectivePrWeight =
    sessionBestWeight === null ? prWeight : Math.max(prWeight ?? -Infinity, sessionBestWeight);
  // Only claim "to PR" once there's an actual historical max to beat —
  // otherwise (no completed-session history yet) every number would
  // trivially be "a record", which isn't a meaningful signal.
  const deltaLabel =
    effectivePrWeight !== null && weight > effectivePrWeight ? t('workout:toRecord') : t('workout:toLast');

  async function handleFinishSet() {
    if (weight < 0 || reps <= 0 || isLogging) return;
    setIsLogging(true);
    onLoggingChange(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const isNewPr = effectivePrWeight !== null && weight > effectivePrWeight;
      await onLogSet(weight, reps);
      if (isNewPr) {
        setPrDelta(Math.round((weight - effectivePrWeight!) * 10) / 10);
        setShowPr(true);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        prOpacity.setValue(1);
        RNAnimated.sequence([
          RNAnimated.delay(1800),
          RNAnimated.timing(prOpacity, { toValue: 0, duration: 700, useNativeDriver: true }),
        ]).start(() => setShowPr(false));
      }
      if (workoutExercise.sets.length + 1 >= workoutExercise.targetSets) {
        await onToggleCompleted(true);
      }
    } finally {
      setIsLogging(false);
      onLoggingChange(false);
    }
  }

  useImperativeHandle(ref, () => ({ finishSet: handleFinishSet }));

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

  const { current: currentSetNumber, total: totalSetsForDisplay } = getCurrentSetDisplay(workoutExercise);
  const setStates = Array.from({ length: totalSetsForDisplay }, (_, i) => ({
    label: String(i + 1),
    state: i < workoutExercise.sets.length ? ('completed' as const) : i === workoutExercise.sets.length ? ('active' as const) : ('future' as const),
  }));

  return (
    <View>
      <Text variant="caption" color="textSecondary">
        {lastPerformance ? `${t('workout:lastTime')} · ` : ''}
        {workoutExercise.targetSets}×{workoutExercise.targetReps}
        {lastPerformance ? ` · ${lastPerformance.weight} ${t('common:kg')}` : ''}
      </Text>

      {wasSwapped && (
        <View style={{ marginTop: spacing.xs, alignSelf: 'flex-start' }}>
          <Pill tone="neutral" label={t('workout:swappedBadge')} />
        </View>
      )}

      {showPr && (
        <RNAnimated.View
          style={{
            opacity: prOpacity,
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
            backgroundColor: colors.successMuted,
            borderWidth: 1,
            borderColor: colors.success,
            borderRadius: radii.card,
            padding: spacing.sm,
            marginTop: spacing.md,
          }}
        >
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              backgroundColor: colors.successStrong,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <StarIcon size={20} color={colors.success} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="body" style={{ fontWeight: '700' }}>
              {t('workout:newRecord')}
            </Text>
            <Text variant="caption" color="textSecondary" style={{ marginTop: 2 }}>
              {t('workout:newRecordDetail', {
                exercise: t(`exercises:${workoutExercise.exercise.id}`, {
                  defaultValue: workoutExercise.exercise.name,
                }),
                weight,
                delta: prDelta,
              })}
            </Text>
          </View>
        </RNAnimated.View>
      )}

      <WeightHero
        weight={weight}
        step={2.5}
        layout={loadLayout(workoutExercise.exercise)}
        onChange={(value) => {
          setHasEditedWeight(true);
          setWeight(value);
        }}
      />

      <View style={{ borderTopWidth: 1, borderTopColor: colors.borderSubtle, paddingTop: spacing.md, marginTop: spacing.xs }}>
        <NumericControl label={t('workout:repsLabel')} value={reps} step={1} onChange={setReps} centered />
      </View>

      <View style={{ marginTop: spacing.lg }}>
        <SectionHeader
          label={t('workout:setProgress', { current: currentSetNumber, total: totalSetsForDisplay })}
          trailing={
            delta !== null && delta !== 0 ? (
              <Metric variant="delta" tone="success" label={`${formatDelta(delta)} ${t('common:kg')} ${deltaLabel}`} />
            ) : undefined
          }
        />
        <SetProgress sets={setStates} />
      </View>

      <SetHistoryRow
        sets={workoutExercise.sets}
        targetSets={workoutExercise.targetSets}
        isUndoing={isUndoing}
        onUndoLastSet={handleUndoLastSet}
      />
    </View>
  );
});

type WeightHeroProps = {
  weight: number;
  step: number;
  layout: LoadLayout | null;
  onChange: (value: number) => void;
};

// Weight gets its own oversized row (52px round tap targets, numericHero-size
// number) instead of sharing a control with reps — see the design audit's
// block 2a: weight progression is the primary signal on this screen, so it
// gets visual priority over reps. No enclosing surface/border (HANDOFF.md
// §5) — it sits directly on the canvas as the screen's one dominant object.
//
// For dumbbell/kettlebell exercises used with two implements, the DB stores
// (and this whole component still edits/logs) the weight of a *single*
// implement — see loadLayout.ts and weightEstimation.ts's "Dumbbell/
// kettlebell figures are per-hand" comment. `layout` only adds a caption
// ("per hand" / "one hand") and a derived total-weight line under the
// number; it never changes what's entered, stepped, or logged.
function WeightHero({ weight, step, layout, onChange }: WeightHeroProps) {
  const { t } = useTranslation(['workout', 'common']);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState('');

  function bump(delta: number) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onChange(Math.max(0, Math.round((weight + delta) / step) * step));
  }

  function startEditing() {
    setDraft(formatWeightValue(weight));
    setIsEditing(true);
  }

  // keyboardType="decimal-pad" only picks which software keyboard shows —
  // it does nothing to block a hardware keyboard, autofill, or paste, so
  // non-numeric characters have to be stripped here on every keystroke.
  // Also pushes each valid keystroke straight up via onChange (not just on
  // blur/submit in commitEdit below) — the pinned bottom "Finish set" button
  // reads `weight` through a ref (activeCardRef.current?.finishSet()) rather
  // than through this TextInput's own blur handler, and RN doesn't guarantee
  // that blur fires before that button's onPress. Waiting for blur to commit
  // meant a typed value could be silently dropped in favor of the pre-edit
  // weight if the user tapped "Finish set" without first tapping away from
  // the field. Keeping `weight` live avoids depending on that ordering.
  function handleDraftChange(text: string) {
    const sanitized = sanitizeWeightInput(text);
    setDraft(sanitized);
    const normalized = sanitized.trim().replace(',', '.');
    const parsed = Number(normalized);
    if (normalized !== '' && Number.isFinite(parsed) && parsed >= 0) {
      onChange(parsed);
    }
  }

  // Free-form entry isn't snapped to `step` — the stepper buttons stay
  // 2.5kg-quantized, but a typed value (e.g. a machine's odd increments)
  // should be kept exactly as entered. Mainly just exits edit mode now that
  // handleDraftChange already commits valid values live; still re-runs the
  // same parse so a value left incomplete (trailing ".") settles correctly.
  function commitEdit() {
    const normalized = draft.trim().replace(',', '.');
    const parsed = Number(normalized);
    if (normalized !== '' && Number.isFinite(parsed) && parsed >= 0) {
      onChange(parsed);
    }
    setIsEditing(false);
  }

  // Under-number caption + accessibility context: "per hand" for a
  // two-implement exercise, "one hand" for a single-implement one, or null
  // for anything loadLayout doesn't apply to (barbell/machine/bodyweight/...),
  // which keeps rendering the plain step hint exactly as before.
  const implementLabel = layout
    ? t(layout.implementCount === 2 ? 'workout:weightHero.perHand' : 'workout:weightHero.oneHand')
    : null;

  return (
    <View style={{ alignItems: 'center', paddingTop: spacing.lg, paddingBottom: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <RoundControl
          symbol="–"
          onPress={() => bump(-step)}
          accessibilityLabel={`${t('workout:weightLabel')} -${step}${implementLabel ? ` (${implementLabel})` : ''}`}
        />

        <View style={{ alignItems: 'center', minWidth: 130 }}>
          {isEditing ? (
            <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
              <TextInput
                autoFocus
                selectTextOnFocus
                value={draft}
                onChangeText={handleDraftChange}
                onBlur={commitEdit}
                onSubmitEditing={commitEdit}
                keyboardType="decimal-pad"
                returnKeyType="done"
                accessibilityLabel={t('workout:weightInputAccessibility')}
                style={[
                  typography.numericHero,
                  { color: colors.textPrimary, minWidth: 90, textAlign: 'center', padding: 0 },
                ]}
              />
              <Text variant="body" color="textSecondary" style={{ marginBottom: 8 }}>
                {` ${t('common:kg')}`}
              </Text>
            </View>
          ) : (
            <Pressable onPress={startEditing} hitSlop={8} accessibilityLabel={t('workout:weightInputAccessibility')}>
              <Text variant="numericHero">
                {formatWeightValue(weight)}
                <Text variant="body" color="textSecondary">
                  {` ${t('common:kg')}`}
                </Text>
              </Text>
            </Pressable>
          )}
          {implementLabel ? (
            <Text variant="caption" color="textTertiary" style={{ marginTop: 3 }}>
              {implementLabel}
            </Text>
          ) : (
            <Text variant="caption" color="textTertiary" style={{ marginTop: 3 }}>
              {t('workout:stepHint', { step: formatWeightValue(step) })}
            </Text>
          )}
        </View>

        <RoundControl
          symbol="+"
          onPress={() => bump(step)}
          accessibilityLabel={`${t('workout:weightLabel')} +${step}${implementLabel ? ` (${implementLabel})` : ''}`}
        />
      </View>

      {layout && (
        <View style={{ marginTop: spacing.sm }}>
          <WeightHeroSummaryLine weight={weight} step={step} layout={layout} />
        </View>
      )}
    </View>
  );
}

function RoundControl({
  symbol,
  onPress,
  accessibilityLabel,
}: {
  symbol: string;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      hitSlop={4}
      accessibilityLabel={accessibilityLabel}
      style={{
        width: controlSize.large,
        height: controlSize.large,
        borderRadius: controlSize.large / 2,
        backgroundColor: colors.surfaceRaised,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? opacity.pressed : 1,
      }}
    >
      <Text variant="sectionTitle" color="textSecondary">
        {symbol}
      </Text>
    </Pressable>
  );
}

type WeightHeroSummaryLineProps = {
  weight: number;
  step: number;
  layout: LoadLayout;
};

// Split out of WeightHero purely so the two-implement branch's <Trans> call
// (which needs a translated, pluralized implement word already resolved
// into `values`) doesn't clutter the main render — see loadLayout.ts for
// what `layout` means and weightEstimation.ts for why the underlying
// `weight` is always per-implement.
function WeightHeroSummaryLine({ weight, step, layout }: WeightHeroSummaryLineProps) {
  const { t, i18n } = useTranslation(['workout', 'common']);
  const implement = tCount(
    t,
    i18n.language,
    `workout:weightHero.implement.${layout.implementKey}`,
    layout.implementCount,
  );

  if (layout.implementCount === 1) {
    return (
      <Text variant="caption" color="textTertiary" style={{ fontVariant: ['tabular-nums'] }}>
        {t('workout:weightHero.singleLine', {
          count: layout.implementCount,
          implement,
          step: formatWeightValue(step),
        })}
      </Text>
    );
  }

  return (
    <Text variant="caption" color="textSecondary" style={{ fontVariant: ['tabular-nums'] }}>
      <Trans
        ns="workout"
        i18nKey="weightHero.totalLine"
        values={{
          count: layout.implementCount,
          implement,
          total: formatWeightValue(weight * layout.implementCount),
          unit: t('common:kg'),
          step: formatWeightValue(step),
        }}
        components={{
          b: <Text style={{ fontWeight: '600', color: colors.textPrimary }} />,
          tail: <Text style={{ color: colors.textTertiary }} />,
        }}
      />
    </Text>
  );
}

function formatWeightValue(n: number): string {
  return Number.isInteger(n)
    ? String(n)
    : n.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

// Keeps only digits and a single decimal separator (accepting both "." and
// "," since keyboardType="decimal-pad" shows a comma on some locales),
// dropping everything else — see the caller for why this can't rely on the
// software keyboard alone to keep input numeric.
function sanitizeWeightInput(text: string): string {
  const digitsAndSeparators = text.replace(/[^0-9.,]/g, '').replace(/,/g, '.');
  const firstDot = digitsAndSeparators.indexOf('.');
  if (firstDot === -1) return digitsAndSeparators;
  return (
    digitsAndSeparators.slice(0, firstDot + 1) +
    digitsAndSeparators.slice(firstDot + 1).replace(/\./g, '')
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
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.lg }}>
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
  onPress: () => void;
  // Long-press → remove from this workout (see handleRemoveRequest).
  onLongPress: () => void;
};

// In-progress collapsed row — a checkbox-style state indicator, not a
// permanent color (HANDOFF.md §4: "Selection uses checkbox / state, not blue
// background").
function ExerciseRow({ workoutExercise, onPress, onLongPress }: ExerciseRowProps) {
  const { t, i18n } = useTranslation(['workout', 'exercises']);

  return (
    <ListRow
      onPress={onPress}
      onLongPress={onLongPress}
      title={t(`exercises:${workoutExercise.exercise.id}`, { defaultValue: workoutExercise.exercise.name })}
      subtitle={`${tCount(t, i18n.language, 'workout:setsCount', workoutExercise.sets.length)} · ${t('workout:targetPrefix')} ${workoutExercise.targetSets}×${workoutExercise.targetReps}`}
      trailing={
        <View
          style={{
            width: 22,
            height: 22,
            borderRadius: 6,
            borderWidth: 1,
            borderColor: workoutExercise.completed ? colors.textPrimary : colors.border,
            backgroundColor: workoutExercise.completed ? colors.textPrimary : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {workoutExercise.completed && <CheckIcon size={13} color={colors.background} />}
        </View>
      }
    />
  );
}

type ReadOnlyExerciseRowProps = {
  workoutExercise: WorkoutExerciseWithDetails;
  onPress: () => void;
};

// Completed-session row — condenses every logged set into one line of green
// chips instead of the in-progress checkbox/target treatment (HANDOFF.md's
// completed-workout-detail reference). A run of identical weight×reps sets
// collapses into one chip (groupConsecutiveSets) with a "× count" repeat
// count next to it, rather than repeating the same chip once per set. The
// repeat count sits outside the chip, in plain secondary text — it's not
// part of what was lifted, just how many times.
function ReadOnlyExerciseRow({ workoutExercise, onPress }: ReadOnlyExerciseRowProps) {
  const { t } = useTranslation(['exercises']);
  const setGroups = groupConsecutiveSets(workoutExercise.sets);

  return (
    <ListRow
      onPress={onPress}
      title={t(`exercises:${workoutExercise.exercise.id}`, { defaultValue: workoutExercise.exercise.name })}
      subtitle={
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs }}>
          {setGroups.map((group, index) => (
            <View key={index} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Pill tone="success" label={`${group.weight}×${group.reps}`} />
              {group.count > 1 && (
                <Text variant="caption" color="textSecondary" style={{ fontWeight: '600' }}>
                  {`× ${group.count}`}
                </Text>
              )}
            </View>
          ))}
        </View>
      }
      trailing={<ChevronIcon size={18} color={colors.textTertiary} />}
    />
  );
}
