import { StatusBar } from 'expo-status-bar';
import { ScrollView, View } from 'react-native';
import { LineChart } from 'react-native-gifted-charts';
import { useTranslation } from 'react-i18next';

import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { useProgress } from '@/features/progress/hooks/useProgress';
import { colors, spacing } from '@/theme/tokens';

export default function ProgressScreen() {
  const { t, i18n } = useTranslation(['progress', 'common', 'exercises']);
  const { user } = useCurrentUser();
  const { exercises, selectedExerciseId, selectExercise, points, isLoading } = useProgress(user?.id);

  if (isLoading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <StatusBar style="light" />
        <Text color="textSecondary">{t('common:loading')}</Text>
      </View>
    );
  }

  if (exercises.length === 0) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.background,
          padding: spacing.lg,
        }}
      >
        <StatusBar style="light" />
        <Text color="textSecondary" style={{ textAlign: 'center' }}>
          {t('progress:emptyState')}
        </Text>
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
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="light" />
      <Text variant="display" style={{ paddingHorizontal: spacing.lg, paddingTop: 64, marginBottom: spacing.lg }}>
        {t('progress:title')}
      </Text>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg }}
        style={{ marginBottom: spacing.xl, flexGrow: 0 }}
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

      <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl }}>
        <Text variant="title" style={{ marginBottom: spacing.md }}>
          {selectedName}
        </Text>

        <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xl }}>
          <Tile label={t('progress:prWeight')}>
            <Text variant="numeric">{prWeight}</Text>
          </Tile>
          <Tile label={t('progress:latestWeight')}>
            <Text variant="numeric">{latest?.maxWeight ?? 0}</Text>
          </Tile>
          <Tile label={t('progress:sessions')}>
            <Text variant="numeric">{points.length}</Text>
          </Tile>
        </View>

        {points.length > 1 ? (
          <LineChart
            data={chartData}
            height={180}
            color={colors.primary}
            thickness={2}
            dataPointsColor={colors.primary}
            curved
            hideRules
            yAxisColor={colors.border}
            xAxisColor={colors.border}
            yAxisTextStyle={{ color: colors.textSecondary }}
            xAxisLabelTextStyle={{ color: colors.textSecondary, fontSize: 10 }}
            noOfSections={4}
          />
        ) : (
          <Text color="textSecondary">{t('progress:trendHint')}</Text>
        )}
      </ScrollView>
    </View>
  );
}
