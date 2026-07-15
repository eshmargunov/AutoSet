import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Pill } from '@/components/ui/Pill';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import type { WorkoutFeedback } from '@/features/workout/api';
import { useWorkoutSession } from '@/features/workout/hooks/useWorkoutSession';
import { translateMuscleGroupNames } from '@/i18n';
import { colors, radii, spacing } from '@/theme/tokens';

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
      <View style={{ flex: 1, backgroundColor: colors.background, padding: spacing.lg, paddingTop: 64 }}>
        <StatusBar style="light" />
        <Skeleton width={220} height={32} />
        <View style={{ height: spacing.sm }} />
        <Skeleton width={140} height={16} />
        <View style={{ height: spacing.xl }} />
        <Skeleton height={72} />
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

  const totalSets = session.exercises.reduce((sum, workoutExercise) => sum + workoutExercise.sets.length, 0);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: 64, paddingBottom: spacing.xxxl }}>
        <Text variant="display">{t('workout:summary.title')}</Text>
        <Text variant="caption" color="textSecondary" style={{ marginTop: spacing.xs, marginBottom: spacing.xl }}>
          {translateMuscleGroupNames(t, session.muscleGroupNames)}
        </Text>

        <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xl }}>
          <Tile label={t('workout:summary.durationLabel')}>
            <Text variant="numeric">
              {durationMinutes}
              <Text variant="caption" color="textSecondary">{` ${t('workout:summary.minutesUnit')}`}</Text>
            </Text>
          </Tile>
          <Tile label={t('workout:summary.volumeLabel')}>
            <Text variant="numeric">
              {totalVolume}
              <Text variant="caption" color="textSecondary">{` ${t('common:kg')}`}</Text>
            </Text>
          </Tile>
          <Tile label={t('workout:summary.setsLabel')}>
            <Text variant="numeric">{totalSets}</Text>
          </Tile>
        </View>

        <Text variant="title" style={{ marginBottom: spacing.md }}>
          {t('workout:summary.exercises')}
        </Text>
        {session.exercises.map((workoutExercise) => (
          <Card key={workoutExercise.id} style={{ marginBottom: spacing.sm }}>
            <Text variant="body">
              {t(`exercises:${workoutExercise.exercise.id}`, { defaultValue: workoutExercise.exercise.name })}
            </Text>
            {workoutExercise.sets.length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }}>
                {workoutExercise.sets.map((set) => (
                  <Pill key={set.id} tone="success" label={`${set.weight} × ${set.reps}`} />
                ))}
              </View>
            )}
          </Card>
        ))}

        <Text variant="title" style={{ marginTop: spacing.lg, marginBottom: spacing.md }}>
          {t('workout:summary.howWasWorkout')}
        </Text>
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xl }}>
          {FEEDBACK_OPTIONS.map((option) => {
            const selected = session.feedback === option.value;
            const label = t(`workout:summary.feedback.${option.value}`);
            return (
              <Pressable
                key={option.value}
                onPress={() => setFeedback(option.value)}
                accessibilityLabel={label}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  borderRadius: radii.card,
                  borderWidth: 1,
                  borderColor: selected ? colors.primary : colors.border,
                  backgroundColor: selected ? colors.primaryMuted : colors.surfaceRaised,
                  paddingVertical: spacing.md,
                }}
              >
                <Text style={{ fontSize: 28, lineHeight: 32 }}>{option.emoji}</Text>
                <Text
                  variant="caption"
                  color={selected ? 'primary' : 'textSecondary'}
                  style={{ marginTop: spacing.xs, fontWeight: selected ? '600' : '400' }}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Button label={t('workout:summary.done')} onPress={() => router.replace('/')} />
      </ScrollView>
    </View>
  );
}
