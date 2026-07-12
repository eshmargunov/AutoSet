import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { ExerciseAnimatedImage } from '@/components/ExerciseAnimatedImage';
import { exerciseImages } from '@/db/seed/imageMap.generated';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { NoReplacementAvailableError, swapWorkoutExercise } from '@/features/workout/api';
import { useExerciseDetail } from '@/features/workout/hooks/useExerciseDetail';
import { useExercisePreference } from '@/features/workout/hooks/useExercisePreference';
import { useLastWorkoutFeedback } from '@/features/workout/hooks/useLastWorkoutFeedback';
import { estimateTargetSetsReps } from '@/features/workout/weightEstimation';

export default function ExerciseDetailScreen() {
  const { t } = useTranslation(['workout', 'common', 'exercises', 'muscleGroups', 'exerciseInstructions']);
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

  if (isLoading || !exercise) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <Text>{t('common:loading')}</Text>
      </View>
    );
  }

  // Same personalized estimate used to prefill a session's targets (see
  // startWorkoutSession) — falls back to the exercise's flat default when no
  // profile is loaded yet.
  const { sets: targetSets, reps: targetReps } = user
    ? estimateTargetSetsReps(exercise, user, lastFeedback)
    : { sets: exercise.targetSetsDefault, reps: exercise.targetRepsDefault };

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
    <ScrollView className="flex-1 bg-white" contentContainerClassName="p-5 pt-16">
      <Text className="mb-4 text-2xl font-bold">
        {t(`exercises:${exercise.id}`, { defaultValue: exercise.name })}
      </Text>

      {exerciseImages[exercise.id] && (
        <ExerciseAnimatedImage
          frames={exerciseImages[exercise.id]}
          className="mb-4 h-56 w-full rounded-lg"
        />
      )}

      <View className="mb-4 flex-row flex-wrap gap-2">
        {exercise.primaryMuscles.map((name) => (
          <View key={`primary-${name}`} className="rounded-full bg-[#6200EE] px-3 py-1">
            <Text className="text-xs font-semibold capitalize text-white">
              {t(`muscleGroups:${name}`, { defaultValue: name })}
            </Text>
          </View>
        ))}
        {exercise.secondaryMuscles.map((name) => (
          <View key={`secondary-${name}`} className="rounded-full bg-[#E0E0E0] px-3 py-1">
            <Text className="text-xs font-semibold capitalize text-[#757575]">
              {t(`muscleGroups:${name}`, { defaultValue: name })}
            </Text>
          </View>
        ))}
      </View>

      <Text className="mb-4 text-[#757575]">
        {t('workout:targetPrefix')} {t('workout:setsCount', { count: targetSets })} x{' '}
        {t('workout:repsCount', { count: targetReps })}
      </Text>

      <Text className="mb-2 text-lg font-semibold">{t('workout:detail.instructions')}</Text>
      {t(`exerciseInstructions:${exercise.id}`, {
        returnObjects: true,
        defaultValue: exercise.instructions,
      }).map((step: string, index: number) => (
        <Text key={index} className="mb-2">
          {index + 1}. {step}
        </Text>
      ))}

      <View className="mt-4 flex-row gap-3">
        <View className="flex-1">
          <Button
            title={preference.preference === 'liked' ? t('workout:detail.liked') : t('workout:detail.like')}
            variant={preference.preference === 'liked' ? 'success' : 'secondary'}
            onPress={preference.like}
          />
        </View>
        <View className="flex-1">
          <Button
            title={
              isRegenerating
                ? t('workout:detail.findingReplacement')
                : preference.preference === 'disliked'
                  ? t('workout:detail.wontSuggestAgain')
                  : t('workout:detail.dontSuggestAgain')
            }
            variant={preference.preference === 'disliked' ? 'danger' : 'secondary'}
            onPress={handleDislike}
            disabled={isRegenerating}
          />
        </View>
      </View>

      <View className="mt-3">
        <Button
          title={t('workout:detail.backToWorkout')}
          variant="secondary"
          onPress={() => router.back()}
        />
      </View>
    </ScrollView>
  );
}
