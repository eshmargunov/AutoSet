import { LineChart } from 'react-native-gifted-charts';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ListGroup, ListRow } from '@/components/ui/ListGroup';
import { Metric } from '@/components/ui/Metric';
import { Pill } from '@/components/ui/Pill';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Text } from '@/components/ui/Text';
import { tCount } from '@/i18n';
import { colors, spacing } from '@/theme/tokens';

import { useExerciseProgress } from '../hooks/useExerciseProgress';

const MS_PER_WEEK = 7 * 24 * 60 * 60 * 1000;
const MAX_RECENT_SESSIONS = 5;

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
  const first = points[0];
  const chartData = points.map((p) => ({
    value: p.maxWeight,
    label: p.date.toLocaleDateString(i18n.language, { month: 'short', day: 'numeric' }),
  }));

  // Purely a client-side reshaping of points already fetched above (no new
  // query) — the % change between the first and most recent logged session,
  // matching the trend callout in the design reference.
  const trendPercent = first.maxWeight > 0 ? ((latest.maxWeight - first.maxWeight) / first.maxWeight) * 100 : 0;
  const trendWeeks = Math.max(1, Math.round((latest.date.getTime() - first.date.getTime()) / MS_PER_WEEK));
  const trendLabel = `${trendPercent >= 0 ? '+' : ''}${trendPercent.toFixed(1)}% · ${tCount(t, i18n.language, 'workout:detail.history.trendWeeks', trendWeeks)}`;

  // Newest first, capped to a handful of rows — same points already loaded
  // for the chart above, just reversed and sliced for display.
  const recentSessions = [...points].reverse().slice(0, MAX_RECENT_SESSIONS);

  return (
    <View style={{ marginBottom: spacing.xl }}>
      <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg }}>
        <Metric label={t('workout:detail.history.prWeight')} value={prWeight} />
        <Metric label={t('workout:detail.history.latestWeight')} value={latest.maxWeight} />
        <Metric label={t('workout:detail.history.sessions')} value={points.length} />
      </View>

      <SectionHeader
        label={t('workout:detail.history.maxWeightLabel')}
        trailing={
          points.length > 1 ? (
            // 'warning', not 'danger', for a declining trend — danger is
            // reserved for destructive/error states (HANDOFF.md §2), and a
            // dip in max weight is an attention signal, not an error.
            <Metric variant="delta" tone={trendPercent >= 0 ? 'success' : 'warning'} label={trendLabel} />
          ) : undefined
        }
      />

      {points.length > 1 ? (
        <View style={{ marginBottom: spacing.xl }}>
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
        </View>
      ) : (
        <Text color="textSecondary" style={{ marginBottom: spacing.xl }}>
          {t('workout:detail.history.trendHint')}
        </Text>
      )}

      <SectionHeader label={t('workout:detail.history.recentSessions')} />
      <ListGroup>
        {recentSessions.map((session) => (
          <ListRow
            key={session.sessionId}
            title={session.date.toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })}
            subtitle={`${session.maxWeight} ${t('common:kg')} · ${tCount(t, i18n.language, 'workout:repsCount', session.totalReps)}`}
            trailing={
              session.maxWeight === prWeight ? (
                <Pill tone="success" label={t('workout:detail.history.prBadge')} />
              ) : undefined
            }
          />
        ))}
      </ListGroup>
    </View>
  );
}
