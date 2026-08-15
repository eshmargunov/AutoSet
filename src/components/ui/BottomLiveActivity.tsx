import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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

// Component-specific anatomy, not global tokens — this floating pill's
// corner radius sits between radii.card (18) and radii.hero (22) with no
// strong reason to snap to either, and the small-action chip's radius has
// no other consumer. Named constants (not bare literals) so the
// no-restricted-syntax guardrail's radius check passes on its own terms —
// see DESIGN_SYSTEM.md §1/§7.
const BAR_RADIUS = 20;
const SMALL_ACTION_RADIUS = 11;

const CONTAINER_STYLE = {
  backgroundColor: colors.primary,
  borderRadius: BAR_RADIUS,
  // Physical shadow constant, not a design decision — deliberately left raw
  // (see DESIGN_SYSTEM.md §2 "Not every color is a token").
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
  const insets = useSafeAreaInsets();

  if (props.state === 'working') {
    return (
      <View style={{ position: 'absolute', left: 14, right: 14, bottom: insets.bottom + spacing.md }}>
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
          <Text variant="body" color="onPrimary" style={{ fontWeight: '700' }}>
            {props.label}
          </Text>
        </Pressable>
      </View>
    );
  }

  return <RestBar {...props} />;
}

function RestBar({ remainingSeconds, durationSeconds, nextSet, onAddTime, onSkip }: Extract<Props, { state: 'rest' }>) {
  const { t } = useTranslation(['workout', 'common']);
  const insets = useSafeAreaInsets();
  const progress = durationSeconds > 0 ? Math.min(1, Math.max(0, 1 - remainingSeconds / durationSeconds)) : 0;

  return (
    <View style={{ position: 'absolute', left: 14, right: 14, bottom: insets.bottom + spacing.md }}>
      <View style={{ ...CONTAINER_STYLE, paddingVertical: spacing.md - 1, paddingHorizontal: spacing.md + 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View>
            <Text
              variant="sectionLabel"
              color="onPrimarySecondary"
              style={{ textTransform: 'uppercase' }}
            >
              {t('restTimer.label')}
            </Text>
            <Text variant="numeric" color="onPrimary">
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
          <Text variant="caption" color="onPrimarySecondary" style={{ marginTop: spacing.xs, fontWeight: '600' }} numberOfLines={1}>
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
        borderRadius: SMALL_ACTION_RADIUS,
        backgroundColor: tone === 'dark' ? colors.onPrimary : colors.onPrimarySurface,
        opacity: pressed ? 0.7 : 1,
      }}
    >
      <Text variant="caption" color={tone === 'dark' ? 'primary' : 'onPrimary'} style={{ fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}
