import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { StrengthTrendTile } from '@/features/progress/components/StrengthTrendTile';
import { useProgressDashboard } from '@/features/progress/hooks/useProgressDashboard';
import { colors, radii, spacing } from '@/theme/tokens';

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
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: 64, paddingBottom: spacing.xxxl }}>
        <Text variant="display" style={{ marginBottom: spacing.sm }}>
          {t('profile:trends.title')}
        </Text>
        <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.xl }}>
          {t('profile:trends.hint')}
        </Text>

        {isLoading ? (
          <Text color="textSecondary" style={{ marginBottom: spacing.xl }}>
            {t('common:loading')}
          </Text>
        ) : (
          <>
            {recommendationGroupNames.length > 0 ? (
              <View
                style={{
                  marginBottom: spacing.xl,
                  backgroundColor: 'rgba(245, 158, 11, 0.10)',
                  borderWidth: 1,
                  borderColor: 'rgba(245, 158, 11, 0.35)',
                  borderRadius: radii.card,
                  padding: spacing.md + spacing.xs,
                }}
              >
                <Text
                  variant="caption"
                  style={{ color: colors.warning, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 1 }}
                >
                  {t('profile:trends.weekOverline')}
                </Text>
                <Text style={{ marginTop: spacing.xs, lineHeight: 21 }}>
                  {t('profile:trends.recommendation', {
                    groups: recommendationGroupNames.map(muscleName).join(', '),
                  })}
                </Text>
              </View>
            ) : showAllOnTarget ? (
              <View
                style={{
                  marginBottom: spacing.xl,
                  backgroundColor: colors.successMuted,
                  borderWidth: 1,
                  borderColor: colors.success,
                  borderRadius: radii.card,
                  padding: spacing.md + spacing.xs,
                }}
              >
                <Text style={{ color: colors.success, fontWeight: '600' }}>{t('profile:trends.allOnTarget')}</Text>
              </View>
            ) : null}

            <Text variant="title" style={{ marginBottom: spacing.md }}>
              {t('profile:trends.strengthSection')}
            </Text>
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
              <Text color="textSecondary" style={{ marginBottom: spacing.xl }}>
                {t('profile:trends.volumeEmpty')}
              </Text>
            ) : (
              <>
                {needsAttention.length > 0 && (
                  <View style={{ marginBottom: spacing.xl }}>
                    <Text
                      variant="caption"
                      color="textSecondary"
                      style={{ fontWeight: '600', textTransform: 'uppercase', letterSpacing: 1, marginBottom: spacing.sm }}
                    >
                      {t('profile:trends.needsAttention', { count: needsAttention.length })}
                    </Text>
                    <Card padded={false}>
                      {needsAttention.map((entry, index) => (
                        <View
                          key={entry.muscleGroupName}
                          style={{
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            paddingHorizontal: spacing.lg,
                            paddingVertical: spacing.md,
                            borderBottomWidth: index === needsAttention.length - 1 ? 0 : 1,
                            borderBottomColor: colors.border,
                            borderLeftWidth: 3,
                            borderLeftColor: entry.status === 'over_mrv' ? colors.danger : colors.textSecondary,
                          }}
                        >
                          <Text style={{ fontWeight: '600' }}>{muscleName(entry.muscleGroupName)}</Text>
                          <Text color="textSecondary" style={{ fontVariant: ['tabular-nums'] }}>
                            {entry.status === 'over_mrv'
                              ? t('profile:trends.volumeOver', { sets: entry.weeklySets, limit: entry.landmark.mrv })
                              : t('profile:trends.volumeNeed', { sets: entry.weeklySets, target: entry.landmark.mev })}
                          </Text>
                        </View>
                      ))}
                    </Card>
                  </View>
                )}

                {onTarget.length > 0 && (
                  <View style={{ marginBottom: spacing.xl }}>
                    <Text
                      variant="caption"
                      color="textSecondary"
                      style={{ fontWeight: '600', textTransform: 'uppercase', letterSpacing: 1, marginBottom: spacing.sm }}
                    >
                      {t('profile:trends.onTargetCount', { count: onTarget.length })}
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                      {onTarget.map((entry) => (
                        <View
                          key={entry.muscleGroupName}
                          style={{
                            backgroundColor: colors.successMuted,
                            borderRadius: radii.pill,
                            paddingHorizontal: spacing.md,
                            paddingVertical: spacing.sm - 1,
                          }}
                        >
                          <Text variant="caption" style={{ color: colors.success, fontWeight: '600' }}>
                            {muscleName(entry.muscleGroupName)} · {entry.weeklySets}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}
              </>
            )}
          </>
        )}

        <Button label={t('common:back')} variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </View>
  );
}
