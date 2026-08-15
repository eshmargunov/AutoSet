import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ExerciseAnimatedImage } from '@/components/ExerciseAnimatedImage';
import { AppBar } from '@/components/ui/AppBar';
import { Button } from '@/components/ui/Button';
import { HeartIcon } from '@/components/ui/HeartIcon';
import { Pill } from '@/components/ui/Pill';
import { Screen } from '@/components/ui/Screen';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { ThumbsDownIcon } from '@/components/ui/ThumbsDownIcon';
import { getExerciseImages } from '@/db/seed/imageMap.generated';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { ExerciseHistoryTab } from '@/features/progress/components/ExerciseHistoryTab';
import { NoReplacementAvailableError, swapWorkoutExercise } from '@/features/workout/api';
import { useExerciseDetail } from '@/features/workout/hooks/useExerciseDetail';
import { useExercisePreference } from '@/features/workout/hooks/useExercisePreference';
import { useLastWorkoutFeedback } from '@/features/workout/hooks/useLastWorkoutFeedback';
import { useWorkoutSession } from '@/features/workout/hooks/useWorkoutSession';
import { estimateTargetSetsReps } from '@/features/workout/weightEstimation';
import { tCount } from '@/i18n';
import { colors, radii, spacing } from '@/theme/tokens';

export default function ExerciseDetailScreen() {
  const { t, i18n } = useTranslation(['workout', 'common', 'exercises', 'muscleGroups', 'equipment', 'exerciseInstructions']);
  const { id, exerciseId, workoutExerciseId } = useLocalSearchParams<{
    id: string;
    exerciseId: string;
    workoutExerciseId?: string;
  }>();
  const sessionId = Number(id);
  const router = useRouter();
  const { user } = useCurrentUser();
  const { exercise, isLoading } = useExerciseDetail(exerciseId);
  const preference = useExercisePreference(user?.id, exerciseId);
  const lastFeedback = useLastWorkoutFeedback(user?.id);
  const { session, isLoading: isSessionLoading } = useWorkoutSession(sessionId, user?.id);
  const workoutExercise = session?.exercises.find((e) =>
    workoutExerciseId ? e.id === Number(workoutExerciseId) : e.exerciseId === exerciseId,
  );
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [tab, setTab] = useState<'instructions' | 'history'>('instructions');
  const [instructionsExpanded, setInstructionsExpanded] = useState(false);

  // Also gates on the session load, not just the exercise: exercise data
  // alone tends to resolve before the session query does, and rendering in
  // that gap would compute targetSets/targetReps from the live-estimate
  // fallback below (see its comment) — a flash of a number that then jumps
  // to the persisted one a beat later, or worse, sticks if the user glances
  // away before the session finishes loading.
  if (isLoading || !exercise || isSessionLoading) {
    return (
      <Screen variant="pushed" scroll>
        <AppBar
          back
          centerSlot={
            <Text variant="caption" color="textSecondary">
              {t('workout:detail.appBarLabel')}
            </Text>
          }
        />
        <Skeleton width={220} height={32} />
        <View style={{ height: spacing.lg }} />
        <Skeleton height={220} />
      </Screen>
    );
  }

  // Prefer the target actually persisted on this session's exercise (set once
  // at session-start by startWorkoutSession, see workoutExercises.targetSets/
  // targetReps) so this screen always agrees with the workout list. Recomputing
  // live here used to drift from the persisted value — e.g. once a just-finished
  // session gets rated, useLastWorkoutFeedback starts returning that session's
  // own rating instead of the prior one used at generation time, shifting the
  // live estimate by a set. Only fall back to a fresh estimate when there's no
  // session-exercise to read from (e.g. still loading).
  const { sets: targetSets, reps: targetReps } = workoutExercise
    ? { sets: workoutExercise.targetSets, reps: workoutExercise.targetReps }
    : user
      ? estimateTargetSetsReps(exercise, user, lastFeedback)
      : { sets: exercise.targetSetsDefault, reps: exercise.targetRepsDefault };

  const instructions = t(`exerciseInstructions:${exercise.id}`, {
    returnObjects: true,
    defaultValue: exercise.instructions,
  }) as string[];

  const exerciseImageFrames = getExerciseImages(exercise.id);
  const displayName = t(`exercises:${exercise.id}`, { defaultValue: exercise.name });

  const dislikeLabel = isRegenerating
    ? t('workout:detail.findingReplacement')
    : preference.preference === 'disliked'
      ? t('workout:detail.wontSuggestAgain')
      : t('workout:detail.dontSuggestAgain');

  // Actually applies the dislike + swap — split out from handleDislike so it
  // can be deferred until the user confirms (see handleDislike below).
  // swapWorkoutExercise/preference/navigation logic is unchanged from before
  // the confirmation step was added.
  async function confirmDislike() {
    await preference.dislike();
    if (!user?.id || !workoutExerciseId) return;

    setIsRegenerating(true);
    try {
      const replacement = await swapWorkoutExercise(user.id, sessionId, Number(workoutExerciseId));
      router.replace(
        `/workout/${sessionId}/exercise/${replacement.id}?workoutExerciseId=${workoutExerciseId}`,
      );
    } catch (error) {
      if (error instanceof NoReplacementAvailableError) {
        Alert.alert(t('workout:detail.noReplacementTitle'), t('workout:noReplacementMessage'));
      } else {
        throw error;
      }
    } finally {
      setIsRegenerating(false);
    }
  }

  function handleDislike() {
    // Undoing an existing dislike just flips the preference back and isn't
    // destructive (no swap happens) — no confirmation needed. This branch
    // stays separate from confirmDislike precisely so it can return early,
    // before ever reaching the swap.
    if (preference.preference === 'disliked') {
      preference.dislike();
      return;
    }

    // A NEW dislike silently swaps the exercise out of the current session —
    // confirm first, since it's easy to tap by accident.
    Alert.alert(t('workout:detail.dislikeConfirmTitle'), t('workout:detail.dislikeConfirmMessage'), [
      { text: t('common:cancel'), style: 'cancel' },
      {
        text: t('workout:detail.dislikeConfirmConfirm'),
        style: 'destructive',
        onPress: () => {
          void confirmDislike();
        },
      },
    ]);
  }

  return (
    <Screen variant="pushed" scroll contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
      <AppBar
        back
        centerSlot={
          <Text variant="caption" color="textSecondary">
            {t('workout:detail.appBarLabel')}
          </Text>
        }
      />

      <Text
        variant="pageTitle"
        numberOfLines={2}
        adjustsFontSizeToFit
        minimumFontScale={0.5}
        style={{ marginBottom: spacing.lg }}
      >
        {displayName}
      </Text>

      {exerciseImageFrames && (
        <View
          style={{
            marginBottom: spacing.lg,
            height: 210,
            borderRadius: radii.hero,
            overflow: 'hidden',
            backgroundColor: colors.surface,
          }}
        >
          <ExerciseAnimatedImage frames={exerciseImageFrames} style={{ width: '100%', height: '100%' }} />
        </View>
      )}

      {/* Primary/secondary muscles + equipment stay small, plain metadata —
          not a hierarchy-competing element (HANDOFF.md §6 "Exercise Detail").
          All neutral-toned, including the staple badge: HANDOFF.md warns
          against permanently color-coding a recurring category with the
          primary accent. */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md }}>
        {exercise.primaryMuscles.map((name) => (
          <Pill key={`primary-${name}`} tone="neutral" label={t(`muscleGroups:${name}`, { defaultValue: name })} />
        ))}
        {exercise.secondaryMuscles.map((name) => (
          <Pill key={`secondary-${name}`} tone="neutral" label={t(`muscleGroups:${name}`, { defaultValue: name })} />
        ))}
        {exercise.equipment && (
          <Pill tone="neutral" label={t(`equipment:${exercise.equipment}`, { defaultValue: exercise.equipment })} />
        )}
        {exercise.priority === 3 && <Pill tone="neutral" label={t('workout:detail.stapleBadge')} />}
      </View>

      <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.xl }}>
        {t('workout:targetPrefix')} {tCount(t, i18n.language, 'workout:setsCount', targetSets)} ×{' '}
        {tCount(t, i18n.language, 'workout:repsCount', targetReps)}
      </Text>

      <SegmentedControl
        options={[
          { value: 'instructions' as const, label: t('workout:detail.instructionsTab') },
          { value: 'history' as const, label: t('workout:detail.history.tab') },
        ]}
        value={tab}
        onChange={setTab}
      />

      <View style={{ marginTop: spacing.xl }}>
        {tab === 'instructions' ? (
          <>
            <View style={{ gap: spacing.md, marginBottom: spacing.xl }}>
              {(instructionsExpanded ? instructions : instructions.slice(0, 2)).map((step, index) => (
                <View key={index} style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <View
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: radii.pill,
                      backgroundColor: colors.surfaceRaised,
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      marginTop: 1,
                    }}
                  >
                    <Text variant="caption" color="textSecondary">
                      {index + 1}
                    </Text>
                  </View>
                  <Text variant="body" color="textSecondary" style={{ flex: 1 }}>
                    {step}
                  </Text>
                </View>
              ))}

              {instructions.length > 2 && (
                <Pressable
                  onPress={() => setInstructionsExpanded((expanded) => !expanded)}
                  hitSlop={8}
                  style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}
                >
                  <Text variant="caption" color="textSecondary" style={{ fontWeight: '600' }}>
                    {instructionsExpanded ? t('workout:detail.showLess') : t('workout:detail.showMore')}
                  </Text>
                </Pressable>
              )}
            </View>

            {/* Preference actions are deliberately low hierarchy — secondary/
                ghost weight, not competing with the workout screen's primary
                CTA. Dislike keeps the danger tone since it's destructive
                (swaps the exercise out of the current session). */}
            <View style={{ gap: spacing.sm, marginBottom: spacing.xl }}>
              <Button
                label={preference.preference === 'liked' ? t('workout:detail.liked') : t('workout:detail.like')}
                variant="secondary"
                onPress={preference.like}
                icon={(color) => (
                  <HeartIcon color={preference.preference === 'liked' ? colors.danger : color} />
                )}
              />
              <Button
                label={
                  preference.preference === 'less_preferred'
                    ? t('workout:detail.recommendingLess')
                    : t('workout:detail.recommendLess')
                }
                variant="ghost"
                onPress={preference.recommendLess}
              />
              <Button
                label={dislikeLabel}
                variant="danger"
                disabled={isRegenerating}
                onPress={handleDislike}
                icon={isRegenerating ? undefined : (color) => <ThumbsDownIcon color={color} />}
              />
            </View>

            <Button
              // Reached from the Exercises tab catalog (no active workout
              // session — see NO_SESSION_ID in app/(tabs)/exercises.tsx),
              // "back to workout" would be a misleading label since there's
              // no workout to return to.
              label={session ? t('workout:detail.backToWorkout') : t('common:back')}
              variant="secondary"
              onPress={() => router.back()}
            />
          </>
        ) : (
          <ExerciseHistoryTab userId={user?.id} exerciseId={exercise.id} />
        )}
      </View>
    </Screen>
  );
}
