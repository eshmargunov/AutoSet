import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppBar } from '@/components/ui/AppBar';
import { BottomAction } from '@/components/ui/BottomAction';
import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { InfoIcon } from '@/components/ui/InfoIcon';
import { ListGroup, ListRow } from '@/components/ui/ListGroup';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { useWorkoutPreview } from '@/features/workout/hooks/useWorkoutPreview';
import { tCount } from '@/i18n';
import { colors, radii, spacing } from '@/theme/tokens';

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
  const { t, i18n } = useTranslation(['common', 'home', 'workout', 'muscleGroups', 'exercises', 'enums']);
  const router = useRouter();
  const { user } = useCurrentUser();
  const { preview, isLoading, isStarting, start } = useWorkoutPreview(user?.id);

  async function handleStart() {
    const sessionId = await start();
    router.replace(`/workout/${sessionId}`);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Screen
        scroll
        contentContainerStyle={{ paddingBottom: spacing.huge + 96 }}
      >
        <AppBar
          back
          centerSlot={
            <Text variant="caption" color="textSecondary">
              {t('workout:preview.title')}
            </Text>
          }
        />

        {isLoading || !preview ? (
          <>
            <Skeleton width={160} height={32} />
            <View style={{ height: spacing.sm }} />
            <Skeleton width={220} height={16} />
            <View style={{ height: spacing.xl }} />
            <Skeleton height={72} />
            <View style={{ height: spacing.md }} />
            <Skeleton height={72} />
          </>
        ) : (
          <>
            <Text variant="display">{t(`workout:rotationLabel.${preview.key}`)}</Text>

            <Text
              variant="caption"
              color="textSecondary"
              style={{ marginTop: spacing.xs, fontVariant: ['tabular-nums'] }}
            >
              {tCount(t, i18n.language, 'workout:preview.exercisesCount', preview.totalExercises)}
              {' · ≈ '}
              {t('home:durationMinutes', { minutes: preview.estimatedMinutes })}
              {' · '}
              {tCount(t, i18n.language, 'workout:setsCount', preview.totalTargetSets)}
            </Text>

            {user && (
              <Callout tone="neutral" style={{ marginTop: spacing.lg, marginBottom: spacing.xl }}>
                <View style={{ flexDirection: 'row', gap: spacing.md }}>
                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: radii.control,
                      backgroundColor: colors.surfaceRaised,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <InfoIcon size={15} color={colors.textSecondary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong">{t('workout:preview.builtForYou.title')}</Text>
                    <Text variant="caption" color="textSecondary" style={{ marginTop: 3 }}>
                      {t('workout:preview.builtForYou.summary', {
                        goal: t(`enums:goal.${user.goal}`),
                        level: t(`enums:fitnessLevel.${user.fitnessLevel}`),
                      })}
                    </Text>
                  </View>
                </View>
              </Callout>
            )}

            {preview.groups.map((group) => (
              <View key={group.groupName} style={{ marginBottom: spacing.lg }}>
                <SectionHeader
                  label={`${t(`muscleGroups:${group.groupName}`, { defaultValue: group.groupName })} · ${group.exercises.length}`}
                />
                <ListGroup>
                  {group.exercises.map((exercise) => (
                    <ListRow
                      key={exercise.exerciseId}
                      onPress={() => router.push(`/workout/${NO_SESSION_ID}/exercise/${exercise.exerciseId}`)}
                      title={t(`exercises:${exercise.exerciseId}`, { defaultValue: exercise.name })}
                      trailing={
                        <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>
                          {exercise.targetSets} × {exercise.targetReps}
                        </Text>
                      }
                    />
                  ))}
                </ListGroup>
              </View>
            ))}
          </>
        )}
      </Screen>

      <BottomAction>
        <Button
          label={isStarting ? t('home:starting') : t('home:startWorkout')}
          onPress={handleStart}
          disabled={isLoading || !preview || isStarting}
        />
      </BottomAction>
    </View>
  );
}
