import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChevronLeftIcon } from '@/components/ui/ChevronLeftIcon';
import { Text } from '@/components/ui/Text';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { useWorkoutPreview } from '@/features/workout/hooks/useWorkoutPreview';
import { tCount } from '@/i18n';
import { colors, spacing } from '@/theme/tokens';

// The exercise detail screen (app/workout/[id]/exercise/[exerciseId].tsx) is
// nested under an active workout session route and is reused here rather
// than duplicated — same reasoning/sentinel as app/(tabs)/exercises.tsx's
// NO_SESSION_ID: session id 0 never exists (autoIncrement starts at 1), so
// useWorkoutSession(0, ...) resolves no session and the screen falls back to
// its session-independent paths (live-estimated targets, "common:back"
// label, no workoutExerciseId means the swap/dislike flow no-ops).
const NO_SESSION_ID = 0;

// Read-only preview of the session startWorkoutSession would create, shown
// before the user commits to it — see design_handoff_workout_preview/README.md
// (raскладка 2b «по группам мышц»). Reached from the home screen's
// TodayPlanCard "View plan" link; "Back" here never creates a session (no DB
// write happens until "Start workout" below), unlike the home card's own
// "Start" button which creates one immediately.
export default function WorkoutPreviewScreen() {
  const { t, i18n } = useTranslation(['common', 'home', 'workout', 'muscleGroups', 'exercises']);
  const router = useRouter();
  const { user } = useCurrentUser();
  const { preview, isLoading, isStarting, start } = useWorkoutPreview(user?.id);

  async function handleStart() {
    const sessionId = await start();
    router.replace(`/workout/${sessionId}`);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: 64, paddingBottom: spacing.xl }}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={8}
          accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: spacing.lg }}
        >
          <ChevronLeftIcon size={18} color={colors.textSecondary} />
          <Text variant="body" color="textSecondary">
            {t('common:back')}
          </Text>
        </Pressable>

        {isLoading || !preview ? (
          <ActivityIndicator size="small" color={colors.textSecondary} />
        ) : (
          <>
            <Text style={{ fontSize: 26, lineHeight: 30, fontWeight: '700', color: colors.textPrimary }}>
              {t(`workout:rotationLabel.${preview.key}`)}
            </Text>

            <Text
              variant="caption"
              color="textSecondary"
              style={{ marginTop: spacing.sm, marginBottom: spacing.lg, fontVariant: ['tabular-nums'] }}
            >
              {tCount(t, i18n.language, 'workout:preview.exercisesCount', preview.totalExercises)}
              {' · ≈ '}
              {t('home:durationMinutes', { minutes: preview.estimatedMinutes })}
              {' · '}
              {tCount(t, i18n.language, 'workout:setsCount', preview.totalTargetSets)}
            </Text>

            {preview.groups.map((group) => (
              <View key={group.groupName} style={{ marginBottom: spacing.lg }}>
                <Text
                  variant="caption"
                  color="textTertiary"
                  style={{ textTransform: 'uppercase', letterSpacing: 1, fontWeight: '600', marginBottom: spacing.xs }}
                >
                  {t(`muscleGroups:${group.groupName}`, { defaultValue: group.groupName })} · {group.exercises.length}
                </Text>
                <Card padded={false}>
                  {group.exercises.map((exercise, index) => (
                    <Pressable
                      key={exercise.exerciseId}
                      onPress={() => router.push(`/workout/${NO_SESSION_ID}/exercise/${exercise.exerciseId}`)}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: spacing.md,
                        paddingHorizontal: spacing.lg,
                        paddingVertical: spacing.md,
                        borderBottomWidth: index === group.exercises.length - 1 ? 0 : 1,
                        borderBottomColor: colors.border,
                      }}
                    >
                      <Text variant="body" numberOfLines={1} style={{ flex: 1, fontWeight: '500' }}>
                        {t(`exercises:${exercise.exerciseId}`, { defaultValue: exercise.name })}
                      </Text>
                      <Text
                        variant="body"
                        style={{ fontWeight: '700', fontVariant: ['tabular-nums'] }}
                      >
                        {exercise.targetSets} × {exercise.targetReps}
                      </Text>
                    </Pressable>
                  ))}
                </Card>
              </View>
            ))}
          </>
        )}
      </ScrollView>

      <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, paddingTop: spacing.sm }}>
        <Button
          label={isStarting ? t('home:starting') : t('home:startWorkout')}
          onPress={handleStart}
          disabled={isLoading || !preview || isStarting}
        />
      </View>
    </View>
  );
}
