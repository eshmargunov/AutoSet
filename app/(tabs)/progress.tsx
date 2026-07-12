import { ScrollView, Text, View } from 'react-native';
import { LineChart } from 'react-native-gifted-charts';
import { useTranslation } from 'react-i18next';

import { Chip } from '@/components/Chip';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { useProgress } from '@/features/progress/hooks/useProgress';

export default function ProgressScreen() {
  const { t, i18n } = useTranslation(['progress', 'common', 'exercises']);
  const { user } = useCurrentUser();
  const { exercises, selectedExerciseId, selectExercise, points, isLoading } = useProgress(user?.id);

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <Text className="text-[#757575]">{t('common:loading')}</Text>
      </View>
    );
  }

  if (exercises.length === 0) {
    return (
      <View className="flex-1 items-center justify-center bg-white p-5">
        <Text className="text-center text-[#757575]">{t('progress:emptyState')}</Text>
      </View>
    );
  }

  const prWeight = points.length > 0 ? Math.max(...points.map((p) => p.maxWeight)) : 0;
  const latest = points[points.length - 1];
  const translateExerciseName = (exercise: { exerciseId: string; name: string }) =>
    t(`exercises:${exercise.exerciseId}`, { defaultValue: exercise.name });
  const selectedExercise = exercises.find((e) => e.exerciseId === selectedExerciseId);
  const selectedName = selectedExercise ? translateExerciseName(selectedExercise) : '';

  const chartData = points.map((p) => ({
    value: p.maxWeight,
    label: p.date.toLocaleDateString(i18n.language, { month: 'short', day: 'numeric' }),
  }));

  return (
    <View className="flex-1 bg-white pt-16">
      <Text className="mb-4 px-5 text-2xl font-bold">{t('progress:title')}</Text>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="flex-row items-center gap-2 px-5"
        className="mb-6 h-12 grow-0"
      >
        {exercises.map((exercise) => (
          <Chip
            key={exercise.exerciseId}
            label={translateExerciseName(exercise)}
            selected={exercise.exerciseId === selectedExerciseId}
            onPress={() => selectExercise(exercise.exerciseId)}
          />
        ))}
      </ScrollView>

      <ScrollView contentContainerClassName="px-5 pb-10">
        <Text className="mb-4 text-lg font-semibold">{selectedName}</Text>

        <View className="mb-6 flex-row justify-around rounded-lg border border-[#eee] py-4">
          <View className="items-center">
            <Text className="text-xl font-bold">{prWeight}</Text>
            <Text className="text-xs text-[#757575]">{t('progress:prWeight')}</Text>
          </View>
          <View className="items-center">
            <Text className="text-xl font-bold">{latest?.maxWeight ?? 0}</Text>
            <Text className="text-xs text-[#757575]">{t('progress:latestWeight')}</Text>
          </View>
          <View className="items-center">
            <Text className="text-xl font-bold">{points.length}</Text>
            <Text className="text-xs text-[#757575]">{t('progress:sessions')}</Text>
          </View>
        </View>

        {points.length > 1 ? (
          <LineChart
            data={chartData}
            height={180}
            color="#6200EE"
            thickness={2}
            dataPointsColor="#6200EE"
            curved
            hideRules
            yAxisColor="#eee"
            xAxisColor="#eee"
            yAxisTextStyle={{ color: '#757575' }}
            xAxisLabelTextStyle={{ color: '#757575', fontSize: 10 }}
            noOfSections={4}
          />
        ) : (
          <Text className="text-[#757575]">{t('progress:trendHint')}</Text>
        )}
      </ScrollView>
    </View>
  );
}
