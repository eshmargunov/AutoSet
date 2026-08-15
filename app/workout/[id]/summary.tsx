import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { CheckIcon } from '@/components/ui/CheckIcon';
import { ChevronIcon } from '@/components/ui/ChevronIcon';
import { Metric } from '@/components/ui/Metric';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import type { WorkoutFeedback } from '@/features/workout/api';
import { getWorkoutHighlights } from '@/features/workout/api';
import { WorkoutHighlight } from '@/features/workout/components/WorkoutHighlight';
import type { WorkoutHighlightData } from '@/features/workout/highlight';
import { useWorkoutSession } from '@/features/workout/hooks/useWorkoutSession';
import { matchRotationKey } from '@/features/workout/rotation';
import { getSessionStats } from '@/features/workout/sessionStats';
import { translateMuscleGroupNames } from '@/i18n';
import { colors, radii, spacing } from '@/theme/tokens';

const FEEDBACK_OPTIONS: { value: WorkoutFeedback; emoji: string }[] = [
  { value: 'poor', emoji: '🙁' },
  { value: 'average', emoji: '😐' },
  { value: 'excellent', emoji: '🙂' },
];

export default function WorkoutSummaryScreen() {
  const { t, i18n } = useTranslation(['workout', 'common', 'exercises', 'muscleGroups']);
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessionId = Number(id);
  const router = useRouter();
  const { user } = useCurrentUser();
  const { session, isLoading, setFeedback } = useWorkoutSession(sessionId);
  const [highlights, setHighlights] = useState<WorkoutHighlightData[]>([]);

  // Computed once the session is loaded and completed — same
  // getWorkoutHighlights the Home screen's completed_today state reuses, so
  // the two never disagree about what today's win(s) were (see
  // src/features/workout/highlight.ts).
  useEffect(() => {
    if (!user || !session || session.status !== 'completed') return;
    let cancelled = false;
    getWorkoutHighlights(user.id, session).then((result) => {
      if (!cancelled) setHighlights(result);
    });
    return () => {
      cancelled = true;
    };
  }, [user, session]);

  if (isLoading || !session) {
    return (
      <Screen scroll contentContainerStyle={{ paddingTop: spacing.xl, paddingBottom: spacing.xxxl }}>
        <Skeleton width={54} height={54} radius={27} />
        <View style={{ height: spacing.lg }} />
        <Skeleton width={220} height={34} />
        <View style={{ height: spacing.sm }} />
        <Skeleton width={140} height={16} />
        <View style={{ height: spacing.xl }} />
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={{ flex: 1 }}>
              <Skeleton height={72} />
            </View>
          ))}
        </View>
      </Screen>
    );
  }

  const { durationMinutes, totalVolumeKg, totalSets } = getSessionStats(session);
  const rotationKey = matchRotationKey(session.muscleGroupNames);
  const groupsLabel = rotationKey
    ? t(`workout:rotationLabel.${rotationKey}`)
    : translateMuscleGroupNames(t, session.muscleGroupNames);
  const dateLabel = session.startedAt.toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' });

  return (
    <Screen scroll contentContainerStyle={{ paddingTop: spacing.xl, paddingBottom: spacing.xxxl }}>
      <View
        style={{
          width: 54,
          height: 54,
          borderRadius: 27,
          backgroundColor: colors.successMuted,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: spacing.lg + 2,
        }}
      >
        <CheckIcon size={24} color={colors.success} />
      </View>

      <Text variant="display">{t('workout:summary.title')}</Text>
      <Text variant="body" color="textSecondary" style={{ marginTop: spacing.xs, marginBottom: spacing.xl }}>
        {`${groupsLabel} · ${dateLabel}`}
      </Text>

      <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xl }}>
        <Metric label={t('workout:summary.durationLabel')} value={durationMinutes} unit={t('workout:summary.minutesUnit')} />
        <Metric
          label={t('workout:summary.volumeLabel')}
          value={Math.round(totalVolumeKg).toLocaleString(i18n.language)}
          unit={t('common:kg')}
        />
        <Metric label={t('workout:summary.setsLabel')} value={totalSets} />
      </View>

      {highlights.length > 0 && (
        <View style={{ marginBottom: spacing.xl }}>
          <WorkoutHighlight highlights={highlights} />
        </View>
      )}

      <SectionHeader label={t('workout:summary.howWasWorkout')} />
      <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xl }}>
        {FEEDBACK_OPTIONS.map((option) => {
          const selected = session.feedback === option.value;
          const label = t(`workout:summary.feedback.${option.value}`);
          return (
            <Pressable
              key={option.value}
              onPress={() => setFeedback(option.value)}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected }}
              style={{
                flex: 1,
                minHeight: 44,
                alignItems: 'center',
                borderRadius: radii.card,
                borderWidth: 1,
                borderColor: selected ? colors.textSecondary : 'transparent',
                backgroundColor: selected ? colors.surfaceInteractive : colors.surface,
                paddingVertical: spacing.md,
              }}
            >
              <Text style={{ fontSize: 26, lineHeight: 30 }}>{option.emoji}</Text>
              <Text
                variant="caption"
                color={selected ? 'textPrimary' : 'textSecondary'}
                style={{ marginTop: spacing.xs, fontWeight: selected ? '600' : '400' }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Button label={t('workout:summary.done')} onPress={() => router.replace('/')} />

      <Pressable
        onPress={() => router.push(`/workout/${sessionId}`)}
        hitSlop={8}
        accessibilityRole="button"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          minHeight: 44,
          marginTop: spacing.sm,
        }}
      >
        <Text variant="body" color="textSecondary" style={{ fontWeight: '500' }}>
          {t('workout:summary.viewDetails')}
        </Text>
        <ChevronIcon size={14} color={colors.textSecondary} />
      </Pressable>
    </Screen>
  );
}
