import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { RestContext } from '@/store/restTimerStore';
import { colors, radii, spacing } from '@/theme/tokens';

import { Text } from './Text';

type Props =
  | {
      state: 'working';
      label: string;
      onPress: () => void;
      disabled?: boolean;
    }
  | {
      state: 'rest';
      remainingSeconds: number;
      durationSeconds: number;
      // What to log next — shown under the countdown when known (design
      // handoff §12's minimum transferable payload: exercise, set number,
      // weight, reps, remaining rest). Falls back to just the countdown
      // when the exercise being finished was the last one in the session.
      nextSet: RestContext | null;
      onAddTime: () => void;
      onSkip: () => void;
    };

function formatSeconds(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

const CONTAINER_STYLE = {
  backgroundColor: colors.primary,
  borderRadius: 20,
  shadowColor: '#000000',
  shadowOffset: { width: 0, height: 10 },
  shadowOpacity: 0.3,
  shadowRadius: 22,
  elevation: 10,
} as const;

// Persistent bottom workout action (design handoff §11/§12/§30) — evolves
// the original rest-only "live activity" bar into a two-state component:
// `working` pins the Complete/Finish-set action so it's reachable without
// scrolling, `rest` is the original floating countdown, now also surfacing
// what's coming up next instead of that living only in the OS notification
// text. Floating, non-modal in both states, so the exercise list underneath
// stays scrollable/interactive.
export function BottomLiveActivity(props: Props) {
  if (props.state === 'working') {
    return (
      <View style={{ position: 'absolute', left: 14, right: 14, bottom: spacing.lg }}>
        <Pressable
          onPress={props.onPress}
          disabled={props.disabled}
          accessibilityRole="button"
          style={{
            ...CONTAINER_STYLE,
            paddingVertical: spacing.md,
            alignItems: 'center',
            opacity: props.disabled ? 0.6 : 1,
          }}
        >
          <Text style={{ fontSize: 16, fontWeight: '700', color: colors.onPrimary }}>{props.label}</Text>
        </Pressable>
      </View>
    );
  }

  return <RestBar {...props} />;
}

function RestBar({ remainingSeconds, durationSeconds, nextSet, onAddTime, onSkip }: Extract<Props, { state: 'rest' }>) {
  const { t } = useTranslation(['workout', 'common']);
  const progress = durationSeconds > 0 ? Math.min(1, Math.max(0, 1 - remainingSeconds / durationSeconds)) : 0;

  return (
    <View style={{ position: 'absolute', left: 14, right: 14, bottom: spacing.lg }}>
      <View style={{ ...CONTAINER_STYLE, paddingVertical: spacing.md - 1, paddingHorizontal: spacing.md + 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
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

        {nextSet && (
          <Text style={{ marginTop: spacing.xs, fontSize: 11, fontWeight: '600', color: '#50534E' }} numberOfLines={1}>
            {t('restTimer.notificationNextSet', {
              exercise: nextSet.exerciseName,
              current: nextSet.setNumber,
              total: nextSet.totalSets,
              reps: nextSet.targetReps,
              weight: nextSet.weight,
              unit: t('common:kg'),
            })}
          </Text>
        )}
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
