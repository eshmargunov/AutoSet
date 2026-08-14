import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { colors, radii, spacing } from '@/theme/tokens';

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

// Compact bottom live state (HANDOFF.md §4/§6) replacing the old ring-heavy
// RestTimerBar card — floating, non-modal, so the exercise list underneath
// stays scrollable/interactive while resting.
export function BottomLiveActivity({ remainingSeconds, durationSeconds, onAddTime, onSkip }: Props) {
  const { t } = useTranslation('workout');
  const progress = durationSeconds > 0 ? Math.min(1, Math.max(0, 1 - remainingSeconds / durationSeconds)) : 0;

  return (
    <View style={{ position: 'absolute', left: 14, right: 14, bottom: spacing.lg }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          backgroundColor: colors.primary,
          borderRadius: 20,
          paddingVertical: spacing.md - 1,
          paddingHorizontal: spacing.md + 2,
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: 0.3,
          shadowRadius: 22,
          elevation: 10,
        }}
      >
        <View>
          <Text style={{ fontSize: 10, letterSpacing: 1, textTransform: 'uppercase', fontWeight: '700', color: '#50534E' }}>
            {t('restTimer.label')}
          </Text>
          <Text style={{ fontSize: 24, lineHeight: 27, fontWeight: '700', color: colors.onPrimary, fontVariant: ['tabular-nums'] }}>
            {formatSeconds(remainingSeconds)}
          </Text>
        </View>

        <View style={{ flex: 1, height: 4, backgroundColor: colors.progressTrackOnLight, borderRadius: radii.pill, overflow: 'hidden' }}>
          <View style={{ width: `${progress * 100}%`, height: '100%', backgroundColor: colors.onPrimary }} />
        </View>

        <SmallAction
          label={t('restTimer.addSeconds')}
          accessibilityLabel={t('restTimer.addSecondsAccessibility')}
          onPress={onAddTime}
        />
        <SmallAction
          label={t('restTimer.skip')}
          accessibilityLabel={t('restTimer.skipAccessibility')}
          onPress={onSkip}
          tone="dark"
        />
      </View>
    </View>
  );
}

function SmallAction({
  label,
  onPress,
  accessibilityLabel,
  tone = 'light',
}: {
  label: string;
  onPress: () => void;
  accessibilityLabel: string;
  tone?: 'light' | 'dark';
}) {
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={6}
      style={{
        paddingVertical: 9,
        paddingHorizontal: 12,
        borderRadius: 11,
        backgroundColor: tone === 'dark' ? colors.onPrimary : '#E3E6DF',
        opacity: pressed ? 0.7 : 1,
      }}
    >
      <Text style={{ fontSize: 11, fontWeight: '600', color: tone === 'dark' ? '#FFFFFF' : '#171917' }}>
        {label}
      </Text>
    </Pressable>
  );
}
