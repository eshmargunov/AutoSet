import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ExerciseAnimatedImage } from '@/components/ExerciseAnimatedImage';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { HeartIcon } from '@/components/ui/HeartIcon';
import { Pill } from '@/components/ui/Pill';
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
import { estimateTargetSetsReps } from '@/features/workout/weightEstimation';
import { tCount } from '@/i18n';
import { colors, radii, spacing } from '@/theme/tokens';

export default function ExerciseDetailScreen() {
  const { t, i18n } = useTranslation(['workout', 'common', 'exercises', 'muscleGroups', 'exerciseInstructions']);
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
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [tab, setTab] = useState<'instructions' | 'history'>('instructions');
  const [instructionsExpanded, setInstructionsExpanded] = useState(false);

  if (isLoading || !exercise) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, padding: spacing.lg, paddingTop: 64 }}>
        <StatusBar style="light" />
        <Skeleton width={220} height={32} />
        <View style={{ height: spacing.lg }} />
        <Skeleton height={220} />
      </View>
    );
  }

  // Same personalized estimate used to prefill a session's targets (see
  // startWorkoutSession) — falls back to the exercise's flat default when no
  // profile is loaded yet.
  const { sets: targetSets, reps: targetReps } = user
    ? estimateTargetSetsReps(exercise, user, lastFeedback)
    : { sets: exercise.targetSetsDefault, reps: exercise.targetRepsDefault };

  const instructions = t(`exerciseInstructions:${exercise.id}`, {
    returnObjects: true,
    defaultValue: exercise.instructions,
  }) as string[];

  const exerciseImageFrames = getExerciseImages(exercise.id);

  // Priority split per ALGORITHM.md: 3 = curated staple, 2 = standard
  // equipped strength work, 1 = everything else in-pool.
  const priorityTier = exercise.priority === 3 ? 'staple' : exercise.priority === 2 ? 'standard' : 'optional';

  async function handleDislike() {
    const wasDisliked = preference.preference === 'disliked';
    await preference.dislike();
    // Only regenerate when this press newly disliked the exercise — a second
    // press just undoes the dislike and shouldn't also swap it out.
    if (wasDisliked || !user?.id || !workoutExerciseId) return;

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

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: 64, paddingBottom: spacing.xxxl }}>
        <Text
          variant="display"
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.5}
          style={{ marginBottom: spacing.lg }}
        >
          {t(`exercises:${exercise.id}`, { defaultValue: exercise.name })}
        </Text>

        {exerciseImageFrames && (
          <ExerciseAnimatedImage
            frames={exerciseImageFrames}
            style={{ marginBottom: spacing.lg, height: 224, width: '100%', borderRadius: radii.card }}
          />
        )}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md }}>
          {exercise.primaryMuscles.map((name) => (
            <Pill key={`primary-${name}`} tone="primary" label={t(`muscleGroups:${name}`, { defaultValue: name })} />
          ))}
          {exercise.secondaryMuscles.map((name) => (
            <Pill key={`secondary-${name}`} tone="neutral" label={t(`muscleGroups:${name}`, { defaultValue: name })} />
          ))}
        </View>

        <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.xs }}>
          {t('workout:targetPrefix')} {tCount(t, i18n.language, 'workout:setsCount', targetSets)} ×{' '}
          {tCount(t, i18n.language, 'workout:repsCount', targetReps)}
        </Text>

        <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.xl }}>
          {t('workout:detail.priorityLabel', { value: exercise.priority })} (
          {t(`workout:detail.priorityTier.${priorityTier}`)})
        </Text>

        <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg }}>
          <Chip
            label={t('workout:detail.instructionsTab')}
            selected={tab === 'instructions'}
            onPress={() => setTab('instructions')}
          />
          <Chip
            label={t('workout:detail.history.tab')}
            selected={tab === 'history'}
            onPress={() => setTab('history')}
          />
        </View>

        {tab === 'instructions' ? (
          <>
            <Card style={{ marginBottom: spacing.xl }}>
              <Pressable onPress={() => setInstructionsExpanded((expanded) => !expanded)}>
                <Text variant="body" color="textSecondary" numberOfLines={instructionsExpanded ? undefined : 3}>
                  {instructions.map((step, index) => `${index + 1}. ${step}`).join('\n')}
                </Text>
                <Text variant="caption" color="primary" style={{ marginTop: spacing.sm }}>
                  {instructionsExpanded ? t('workout:detail.showLess') : t('workout:detail.showMore')}
                </Text>
              </Pressable>
            </Card>

            <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Button
                  label={preference.preference === 'liked' ? t('workout:detail.liked') : t('workout:detail.like')}
                  variant={preference.preference === 'liked' ? 'primary' : 'secondary'}
                  onPress={preference.like}
                  icon={(color) => <HeartIcon color={color} />}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  label={
                    isRegenerating
                      ? t('workout:detail.findingReplacement')
                      : preference.preference === 'disliked'
                        ? t('workout:detail.wontSuggestAgain')
                        : t('workout:detail.dontSuggestAgain')
                  }
                  variant={preference.preference === 'disliked' ? 'danger' : 'secondary'}
                  onPress={handleDislike}
                  disabled={isRegenerating}
                  icon={isRegenerating ? undefined : (color) => <ThumbsDownIcon color={color} />}
                />
              </View>
            </View>

            <Button label={t('workout:detail.backToWorkout')} variant="secondary" onPress={() => router.back()} />
          </>
        ) : (
          <ExerciseHistoryTab userId={user?.id} exerciseId={exercise.id} />
        )}
      </ScrollView>
    </View>
  );
}
