import { LineChart } from 'react-native-gifted-charts';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { colors, spacing } from '@/theme/tokens';

import { useExerciseProgress } from '../hooks/useExerciseProgress';

type Props = {
  userId: number | undefined;
  exerciseId: string;
};

// Per-exercise history/trend view, shown as the "History" tab on the
// exercise detail screen (replaces the old standalone Progress tab, which
// required picking an exercise out of a long list before showing the same
// data this screen already has the exerciseId for).
export function ExerciseHistoryTab({ userId, exerciseId }: Props) {
  const { t, i18n } = useTranslation(['workout', 'common']);
  const { points, isLoading } = useExerciseProgress(userId, exerciseId);

  if (isLoading) {
    return (
      <Text color="textSecondary" style={{ marginBottom: spacing.xl }}>
        {t('common:loading')}
      </Text>
    );
  }

  if (points.length === 0) {
    return (
      <Text color="textSecondary" style={{ marginBottom: spacing.xl }}>
        {t('workout:detail.history.emptyState')}
      </Text>
    );
  }

  const prWeight = Math.max(...points.map((p) => p.maxWeight));
  const latest = points[points.length - 1];
  const chartData = points.map((p) => ({
    value: p.maxWeight,
    label: p.date.toLocaleDateString(i18n.language, { month: 'short', day: 'numeric' }),
  }));

  return (
    <View style={{ marginBottom: spacing.xl }}>
      <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg }}>
        <Tile label={t('workout:detail.history.prWeight')}>
          <Text variant="numeric">{prWeight}</Text>
        </Tile>
        <Tile label={t('workout:detail.history.latestWeight')}>
          <Text variant="numeric">{latest.maxWeight}</Text>
        </Tile>
        <Tile label={t('workout:detail.history.sessions')}>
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
        <Text color="textSecondary">{t('workout:detail.history.trendHint')}</Text>
      )}
    </View>
  );
}
