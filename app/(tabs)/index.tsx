import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChevronIcon } from '@/components/ui/ChevronIcon';
import { Text } from '@/components/ui/Text';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { useHomeWorkout } from '@/features/workout/hooks/useHomeWorkout';
import { matchRotationKey } from '@/features/workout/rotation';
import type { CompletedSessionSummary } from '@/features/workout/types';
import { translateMuscleGroupNames } from '@/i18n';
import { colors, radii, rotationAccent, spacing } from '@/theme/tokens';

type TFunc = ReturnType<typeof useTranslation>['t'];

export default function WorkoutsScreen() {
  const { t, i18n } = useTranslation(['home', 'workout', 'muscleGroups']);
  const router = useRouter();
  const { user } = useCurrentUser();
  const { inProgressSessionId, history, isStarting, start } = useHomeWorkout(user?.id);

  async function handlePress() {
    if (inProgressSessionId) {
      router.push(`/workout/${inProgressSessionId}`);
      return;
    }
    const sessionId = await start();
    router.push(`/workout/${sessionId}`);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="light" />
      <FlatList
        data={history}
        keyExtractor={(item) => item.id.toString()}
        contentContainerStyle={{ padding: spacing.lg, paddingTop: 64, paddingBottom: spacing.xxxl }}
        ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
        ListHeaderComponent={
          <View style={{ marginBottom: spacing.lg }}>
            <Text variant="display" style={{ marginBottom: spacing.lg }}>
              {t('home:title')}
            </Text>
            <Button
              label={
                isStarting
                  ? t('home:starting')
                  : inProgressSessionId
                    ? t('home:resumeWorkout')
                    : t('home:startWorkout')
              }
              onPress={handlePress}
              disabled={isStarting}
            />
            <Text variant="caption" color="textSecondary" style={{ marginTop: spacing.xl }}>
              {t('home:history')}
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <HistoryRow
            item={item}
            language={i18n.language}
            t={t}
            onPress={() => router.push(`/workout/${item.id}`)}
          />
        )}
        ListEmptyComponent={
          <Card style={{ alignItems: 'center', paddingVertical: spacing.xl }}>
            <Text variant="body" color="textSecondary">
              {t('home:noWorkouts')}
            </Text>
          </Card>
        }
      />
    </View>
  );
}

type HistoryRowProps = {
  item: CompletedSessionSummary;
  language: string;
  t: TFunc;
  onPress: () => void;
};

function HistoryRow({ item, language, t, onPress }: HistoryRowProps) {
  const [pressed, setPressed] = useState(false);
  const duration = formatDuration(item.startedAt, item.endedAt, t);
  const rotationKey = matchRotationKey(item.muscleGroupNames);
  const title = rotationKey
    ? t(`workout:rotationLabel.${rotationKey}`)
    : translateMuscleGroupNames(t, item.muscleGroupNames);

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={{ opacity: pressed ? 0.7 : 1 }}
    >
      <Card style={{ flexDirection: 'row', alignItems: 'stretch', justifyContent: 'space-between' }}>
        {rotationKey && (
          <View
            style={{
              width: 3,
              borderRadius: radii.pill,
              backgroundColor: rotationAccent[rotationKey],
              marginRight: spacing.md,
            }}
          />
        )}
        <View style={{ flex: 1, paddingRight: spacing.sm, justifyContent: 'center' }}>
          <Text variant="body">{title}</Text>
          <Text variant="caption" color="textTertiary" numberOfLines={1} style={{ marginTop: 2 }}>
            {translateMuscleGroupNames(t, item.muscleGroupNames)}
          </Text>
          <Text variant="caption" color="textSecondary" style={{ marginTop: 2 }}>
            {item.startedAt.toLocaleDateString(language)}
            {duration ? ` · ${duration}` : ''}
          </Text>
        </View>
        <View style={{ justifyContent: 'center' }}>
          <ChevronIcon color={colors.textTertiary} />
        </View>
      </Card>
    </Pressable>
  );
}

function formatDuration(startedAt: Date, endedAt: Date | null, t: TFunc): string | null {
  if (!endedAt) return null;
  const minutes = Math.round((endedAt.getTime() - startedAt.getTime()) / 60000);
  if (minutes <= 0) return null;
  return t('home:durationMinutes', { minutes });
}
