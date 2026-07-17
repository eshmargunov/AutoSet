import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { colors, radii, spacing } from '@/theme/tokens';

import { Card } from './Card';
import { Text } from './Text';

type Props = {
  remainingSeconds: number;
  durationSeconds: number;
  onAddTime: () => void;
  onSkip: () => void;
};

function formatSeconds(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

// Floating bar (not a modal sheet) so the exercise list stays scrollable and
// interactive while resting — see app/workout/[id]/index.tsx, which mounts
// this only while a rest timer from useRestTimer is running.
export function RestTimerBar({ remainingSeconds, durationSeconds, onAddTime, onSkip }: Props) {
  const { t } = useTranslation('workout');
  const progress = durationSeconds > 0 ? Math.min(1, Math.max(0, 1 - remainingSeconds / durationSeconds)) : 0;

  return (
    <View style={{ position: 'absolute', left: spacing.lg, right: spacing.lg, bottom: spacing.lg }}>
      <Card raised style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Text variant="numeric" style={{ minWidth: 72 }}>
          {formatSeconds(remainingSeconds)}
        </Text>

        <View style={{ flex: 1 }}>
          <Text variant="caption" color="textSecondary">
            {t('restTimer.label')}
          </Text>
          <View
            style={{
              height: 4,
              borderRadius: radii.pill,
              backgroundColor: colors.border,
              marginTop: spacing.xs,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                height: 4,
                borderRadius: radii.pill,
                backgroundColor: colors.primary,
                width: `${progress * 100}%`,
              }}
            />
          </View>
        </View>

        <Pressable
          onPress={onAddTime}
          accessibilityLabel={t('restTimer.addSecondsAccessibility')}
          style={{
            paddingVertical: spacing.sm,
            paddingHorizontal: spacing.md,
            borderRadius: radii.card,
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
          <Text variant="caption">{t('restTimer.addSeconds')}</Text>
        </Pressable>

        <Pressable
          onPress={onSkip}
          accessibilityLabel={t('restTimer.skipAccessibility')}
          style={{
            paddingVertical: spacing.sm,
            paddingHorizontal: spacing.md,
            borderRadius: radii.card,
            backgroundColor: colors.primaryMuted,
          }}
        >
          <Text variant="caption" color="primary">
            {t('restTimer.skip')}
          </Text>
        </Pressable>
      </Card>
    </View>
  );
}
