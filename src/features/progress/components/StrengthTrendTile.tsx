import { LineChart } from 'react-native-gifted-charts';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Metric } from '@/components/ui/Metric';
import { Text } from '@/components/ui/Text';
import { colors, radii, spacing } from '@/theme/tokens';

import type { ExerciseStrengthTrend } from '../types';

type Props = {
  trend: ExerciseStrengthTrend;
};

// Compact strength-trend tile — sparkline + delta, replacing the full-size
// per-exercise LineChart card (design_handoff_progress "priorities first"
// layout): a stack of full-height charts buried the volume section below
// the fold, so lifts collapse to a scannable 2-per-row grid instead. Same
// estimated-1RM data as the exercise detail screen's History tab, just
// reshaped for a dashboard that has to fit several lifts on one screen.
export function StrengthTrendTile({ trend }: Props) {
  const { t } = useTranslation(['common', 'exercises']);
  const displayName = t(`exercises:${trend.exerciseId}`, { defaultValue: trend.exerciseName });

  const first = trend.points[0].oneRepMax;
  const latest = trend.points[trend.points.length - 1].oneRepMax;
  const deltaKg = Math.round(latest - first);
  // A declining 1RM is normal training variation, not a failure — no red
  // (design handoff §13/§23: lower weight reads as neutral/informational,
  // not judgmental).
  const deltaColor = deltaKg > 0 ? colors.success : colors.textSecondary;
  const deltaTone: 'success' | 'neutral' = deltaKg > 0 ? 'success' : 'neutral';
  const deltaLabel = `${deltaKg > 0 ? '+' : ''}${deltaKg} ${t('common:kg')}`;

  const chartData = trend.points.map((p) => ({ value: Math.round(p.oneRepMax) }));

  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: '45%',
        backgroundColor: colors.surface,
        borderRadius: radii.control,
        padding: spacing.md,
      }}
    >
      <Text variant="bodyStrong" numberOfLines={1}>
        {displayName}
      </Text>
      <View style={{ marginTop: spacing.sm }}>
        <LineChart
          data={chartData}
          height={32}
          thickness={2.5}
          color={deltaColor}
          curved
          hideDataPoints
          hideAxesAndRules
          hideYAxisText
          disableScroll
          adjustToWidth
          initialSpacing={0}
          endSpacing={0}
        />
      </View>
      <View style={{ marginTop: spacing.xs }}>
        <Metric variant="delta" tone={deltaTone} label={deltaLabel} />
      </View>
    </View>
  );
}
