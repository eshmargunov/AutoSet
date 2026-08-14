import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppBar } from '@/components/ui/AppBar';
import { Callout } from '@/components/ui/Callout';
import { ListGroup, ListRow } from '@/components/ui/ListGroup';
import { Pill } from '@/components/ui/Pill';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Text } from '@/components/ui/Text';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { StrengthTrendTile } from '@/features/progress/components/StrengthTrendTile';
import { useProgressDashboard } from '@/features/progress/hooks/useProgressDashboard';
import type { MuscleVolumeTrendEntry } from '@/features/progress/types';
import { colors, radii, spacing } from '@/theme/tokens';

type TFunc = ReturnType<typeof useTranslation>['t'];

// Cross-exercise/cross-muscle trend dashboard, pushed from the profile
// screen's "Trends" row. Deliberately not a pick-an-exercise-first flow —
// that's what the exercise detail screen's History tab already is
// (PRODUCT.md documents a standalone Progress tab was tried and dropped for
// exactly that shape).
//
// Layout follows design_handoff_progress's "priorities first" variant:
// recommendation card → strength tiles → volume sorted worst-first, with
// on-target muscles collapsed to chips — instead of a flat list a reader
// has to scan themselves for what actually needs attention. Same
// useProgressDashboard data as before, just reshaped for display order.
export default function TrendsScreen() {
  const { t } = useTranslation(['common', 'profile', 'muscleGroups']);
  const router = useRouter();
  const { user } = useCurrentUser();
  const { strengthTrends, needsAttention, onTarget, recommendationGroupNames, isLoading } = useProgressDashboard(
    user?.id,
    user?.fitnessLevel,
  );

  const hasVolumeData = needsAttention.length > 0 || onTarget.length > 0;
  const showAllOnTarget = hasVolumeData && needsAttention.length === 0;

  function muscleName(name: string): string {
    return t(`muscleGroups:${name}`, { defaultValue: name });
  }

  return (
    <Screen variant="pushed" scroll contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
      <AppBar title={t('profile:trends.title')} back onBack={() => router.back()} />

      <Text variant="body" color="textSecondary" style={{ marginBottom: spacing.xl }}>
        {t('profile:trends.hint')}
      </Text>

      {isLoading ? (
        <Text color="textSecondary">{t('common:loading')}</Text>
      ) : (
        <>
          {recommendationGroupNames.length > 0 ? (
            <View style={{ marginBottom: spacing.xl }}>
              <Callout tone="warning" title={t('profile:trends.weekOverline')}>
                {t('profile:trends.recommendation', {
                  groups: recommendationGroupNames.map(muscleName).join(', '),
                })}
              </Callout>
            </View>
          ) : showAllOnTarget ? (
            <View style={{ marginBottom: spacing.xl }}>
              <Callout tone="success">{t('profile:trends.allOnTarget')}</Callout>
            </View>
          ) : null}

          <SectionHeader label={t('profile:trends.strengthSection')} />
          {strengthTrends.length === 0 ? (
            <Text color="textSecondary" style={{ marginBottom: spacing.xl }}>
              {t('profile:trends.strengthEmpty')}
            </Text>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.xl }}>
              {strengthTrends.map((trend) => (
                <StrengthTrendTile key={trend.exerciseId} trend={trend} />
              ))}
            </View>
          )}

          {!hasVolumeData ? (
            <Text color="textSecondary">{t('profile:trends.volumeEmpty')}</Text>
          ) : (
            <>
              {needsAttention.length > 0 && (
                <View style={{ marginBottom: spacing.xl }}>
                  <SectionHeader label={t('profile:trends.needsAttention', { count: needsAttention.length })} />
                  <ListGroup>
                    {needsAttention.map((entry) => (
                      <ListRow
                        key={entry.muscleGroupName}
                        title={muscleName(entry.muscleGroupName)}
                        subtitle={t(`profile:trends.status.${entry.status}`)}
                        trailing={<VolumeBar entry={entry} t={t} />}
                      />
                    ))}
                  </ListGroup>
                </View>
              )}

              {onTarget.length > 0 && (
                <View>
                  <SectionHeader label={t('profile:trends.onTargetCount', { count: onTarget.length })} />
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                    {onTarget.map((entry) => (
                      <Pill
                        key={entry.muscleGroupName}
                        tone="success"
                        label={`${muscleName(entry.muscleGroupName)} · ${entry.weeklySets}`}
                      />
                    ))}
                  </View>
                </View>
              )}
            </>
          )}
        </>
      )}
    </Screen>
  );
}

type VolumeBarProps = {
  entry: MuscleVolumeTrendEntry;
  t: TFunc;
};

// Slim inline progress bar (current weekly sets vs. the relevant landmark).
// under_mev reads amber ("needs a bit more, actionable"), over_mrv reads
// coral ("past the safe ceiling") — matches HANDOFF.md's "warning only where
// action is required, danger stays for genuine over-limit" framing, and the
// row's own subtitle spells the status out in words too (accessibility rule:
// never encode state by color alone) rather than the flat left-border-only
// treatment this replaces.
function VolumeBar({ entry, t }: VolumeBarProps) {
  const isOver = entry.status === 'over_mrv';
  const target = isOver ? entry.landmark.mrv : entry.landmark.mev;
  const percent = Math.min(100, Math.round((entry.weeklySets / target) * 100));
  const tone = isOver ? colors.danger : colors.warning;
  const label = isOver
    ? t('profile:trends.volumeOver', { sets: entry.weeklySets, limit: entry.landmark.mrv })
    : t('profile:trends.volumeNeed', { sets: entry.weeklySets, target: entry.landmark.mev });

  return (
    <View style={{ width: 92, alignItems: 'flex-end' }}>
      <Text variant="caption" color="textSecondary" style={{ fontVariant: ['tabular-nums'] }}>
        {label}
      </Text>
      <View
        style={{
          width: '100%',
          height: 4,
          borderRadius: radii.pill,
          backgroundColor: colors.borderSubtle,
          marginTop: spacing.xs,
        }}
      >
        <View style={{ width: `${percent}%`, height: '100%', borderRadius: radii.pill, backgroundColor: tone }} />
      </View>
    </View>
  );
}
