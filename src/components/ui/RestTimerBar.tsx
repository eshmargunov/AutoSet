import { Pressable, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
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

const RING_SIZE = 64;
const RING_STROKE = 5;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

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
  const dashOffset = RING_CIRCUMFERENCE * (1 - progress);

  return (
    <View style={{ position: 'absolute', left: spacing.lg, right: spacing.lg, bottom: spacing.lg }}>
      <Card raised style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={{ width: RING_SIZE, height: RING_SIZE }}>
          <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
            <Circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              stroke={colors.border}
              strokeWidth={RING_STROKE}
              fill="none"
            />
            <Circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              stroke={colors.primary}
              strokeWidth={RING_STROKE}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={`${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
            />
          </Svg>
          <View
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text variant="numeric" style={{ fontSize: 18, lineHeight: 20 }}>
              {formatSeconds(remainingSeconds)}
            </Text>
          </View>
        </View>

        <View style={{ flex: 1 }}>
          <Text variant="body" style={{ fontSize: 14, lineHeight: 18, fontWeight: '600' }}>
            {t('restTimer.label')}
          </Text>
          <Text variant="caption" color="textTertiary" style={{ marginTop: 2 }}>
            {t('restTimer.subtitle')}
          </Text>
        </View>

        <View style={{ gap: spacing.xs / 2 }}>
          <Pressable
            onPress={onAddTime}
            accessibilityLabel={t('restTimer.addSecondsAccessibility')}
            style={{
              paddingVertical: spacing.sm,
              paddingHorizontal: spacing.md,
              borderRadius: radii.card,
              borderWidth: 1,
              borderColor: colors.border,
              alignItems: 'center',
            }}
          >
            <Text variant="caption" style={{ fontWeight: '600' }}>
              {t('restTimer.addSeconds')}
            </Text>
          </Pressable>

          <Pressable
            onPress={onSkip}
            accessibilityLabel={t('restTimer.skipAccessibility')}
            style={{
              paddingVertical: spacing.sm,
              paddingHorizontal: spacing.md,
              borderRadius: radii.card,
              backgroundColor: colors.primaryMuted,
              alignItems: 'center',
            }}
          >
            <Text variant="caption" color="primary" style={{ fontWeight: '600' }}>
              {t('restTimer.skip')}
            </Text>
          </Pressable>
        </View>
      </Card>
    </View>
  );
}
