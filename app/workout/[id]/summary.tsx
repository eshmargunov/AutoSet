import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import type { WorkoutFeedback } from '@/features/workout/api';
import { useWorkoutSession } from '@/features/workout/hooks/useWorkoutSession';
import { translateMuscleGroupNames } from '@/i18n';

const FEEDBACK_OPTIONS: { value: WorkoutFeedback; emoji: string }[] = [
  { value: 'poor', emoji: '🙁' },
  { value: 'average', emoji: '😐' },
  { value: 'excellent', emoji: '🙂' },
];

export default function WorkoutSummaryScreen() {
  const { t } = useTranslation(['workout', 'common', 'exercises', 'muscleGroups']);
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessionId = Number(id);
  const router = useRouter();
  const { session, isLoading, setFeedback } = useWorkoutSession(sessionId);

  if (isLoading || !session) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <Text>{t('common:loading')}</Text>
      </View>
    );
  }

  const durationMinutes = session.endedAt
    ? Math.round((session.endedAt.getTime() - session.startedAt.getTime()) / 60000)
    : 0;

  const totalVolume = session.exercises.reduce(
    (sum, workoutExercise) =>
      sum + workoutExercise.sets.reduce((setSum, set) => setSum + set.weight * set.reps, 0),
    0,
  );

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="p-5 pt-16">
      <Text className="mb-1 text-2xl font-bold">{t('workout:summary.title')}</Text>
      <Text className="mb-6 text-[#757575]">
        {translateMuscleGroupNames(t, session.muscleGroupNames)}
      </Text>

      <Text className="mb-1 text-lg">{t('workout:summary.duration', { minutes: durationMinutes })}</Text>
      <Text className="mb-6 text-lg">{t('workout:summary.totalVolume', { volume: totalVolume })}</Text>

      <Text className="mb-2 text-lg font-semibold">{t('workout:summary.exercises')}</Text>
      {session.exercises.map((workoutExercise) => (
        <View key={workoutExercise.id} className="mb-4">
          <Text className="font-semibold">
            {t(`exercises:${workoutExercise.exercise.id}`, { defaultValue: workoutExercise.exercise.name })}
          </Text>
          {workoutExercise.sets.map((set) => (
            <Text key={set.id} className="text-[#757575]">
              {t('workout:setLinePrefix', { number: set.setNumber })} {set.weight} {t('common:kg')} x{' '}
              {t('workout:repsCount', { count: set.reps })}
            </Text>
          ))}
        </View>
      ))}

      <Text className="mb-2 text-lg font-semibold">{t('workout:summary.howWasWorkout')}</Text>
      <View className="mb-6 flex-row gap-3">
        {FEEDBACK_OPTIONS.map((option) => {
          const selected = session.feedback === option.value;
          const label = t(`workout:summary.feedback.${option.value}`);
          return (
            <Pressable
              key={option.value}
              onPress={() => setFeedback(option.value)}
              accessibilityLabel={label}
              className={`flex-1 items-center rounded-lg border p-3 active:opacity-80 ${
                selected ? 'border-[#6200EE] bg-[#EDE7F6]' : 'border-[#ddd]'
              }`}
            >
              <Text className="text-3xl">{option.emoji}</Text>
              <Text className={`mt-1 text-sm ${selected ? 'font-semibold text-[#6200EE]' : 'text-[#757575]'}`}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View className="mt-4">
        <Button title={t('workout:summary.done')} onPress={() => router.replace('/')} />
      </View>
    </ScrollView>
  );
}
