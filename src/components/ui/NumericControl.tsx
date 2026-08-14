import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { colors, controlSize, opacity, radii, spacing } from '@/theme/tokens';

import { Text } from './Text';

type Variant = 'compact' | 'hero';

type Props = {
  // Inline label: to the left of the bar in `compact`, a small caption under
  // the value in `hero` (e.g. "per hand").
  label?: string;
  value: number;
  unit?: string;
  step?: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
  variant?: Variant;
  // `compact` only — groups the label + stepper together in the middle of
  // the row instead of pushing the label left / stepper right. Off by
  // default so existing `compact` call sites (Profile, onboarding) are
  // unaffected.
  centered?: boolean;
  formatValue?: (value: number) => string;
};

// Generic minus/value/plus control (HANDOFF.md §4). `hero` is the visual
// reference for the working-weight control — the active workout screen's
// WeightHero has extra tap-to-edit/locale behavior and stays a bespoke
// component, restyled to match this look rather than using it directly.
export function NumericControl({
  label,
  value,
  unit,
  step = 1,
  min = 0,
  max,
  onChange,
  variant = 'compact',
  centered = false,
  formatValue = defaultFormatValue,
}: Props) {
  function bump(delta: number) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onChange(Math.min(max ?? Infinity, Math.max(min, roundToStep(value + delta, step))));
  }

  const minusLabel = label ? `${label} -${step}` : `-${step}`;
  const plusLabel = label ? `${label} +${step}` : `+${step}`;

  if (variant === 'hero') {
    return (
      <View style={{ alignItems: 'center', paddingTop: spacing.lg, paddingBottom: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <RoundStepButton symbol="−" onPress={() => bump(-step)} accessibilityLabel={minusLabel} />
          <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <Text variant="numericHero">{formatValue(value)}</Text>
            {unit && (
              <Text variant="body" color="textSecondary" style={{ marginLeft: 3, marginBottom: 8, fontWeight: '500' }}>
                {unit}
              </Text>
            )}
          </View>
          <RoundStepButton symbol="+" onPress={() => bump(step)} accessibilityLabel={plusLabel} />
        </View>
        {label && (
          <Text variant="caption" color="textTertiary" style={{ marginTop: 3 }}>
            {label}
          </Text>
        )}
      </View>
    );
  }

  const stepper = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <StepButton symbol="−" onPress={() => bump(-step)} accessibilityLabel={minusLabel} />
      <Text variant="numeric" style={{ minWidth: 44, textAlign: 'center' }}>
        {formatValue(value)}
      </Text>
      <StepButton symbol="+" onPress={() => bump(step)} accessibilityLabel={plusLabel} />
    </View>
  );

  // Label stacked above the stepper, both centered — a smaller echo of
  // `hero`'s shape (used for the reps control under the workout screen's
  // weight hero) rather than the default label-left/stepper-right row.
  if (centered) {
    return (
      <View
        style={{
          minHeight: 54,
          backgroundColor: colors.surface,
          borderRadius: radii.control,
          alignItems: 'center',
          justifyContent: 'center',
          paddingVertical: spacing.sm,
        }}
      >
        {label && (
          <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.xs }}>
            {label}
          </Text>
        )}
        {stepper}
      </View>
    );
  }

  return (
    <View
      style={{
        minHeight: 54,
        backgroundColor: colors.surface,
        borderRadius: radii.control,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingLeft: spacing.lg,
        paddingRight: spacing.sm,
      }}
    >
      {label ? (
        <Text variant="caption" color="textSecondary">
          {label}
        </Text>
      ) : (
        <View />
      )}
      {stepper}
    </View>
  );
}

function StepButton({
  symbol,
  onPress,
  accessibilityLabel,
}: {
  symbol: string;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      hitSlop={8}
      accessibilityLabel={accessibilityLabel}
      style={{
        width: 38,
        height: 38,
        borderRadius: radii.control - 2,
        backgroundColor: colors.surfaceRaised,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
      }}
    >
      <Text variant="title" color="textSecondary">
        {symbol}
      </Text>
    </Pressable>
  );
}

function RoundStepButton({
  symbol,
  onPress,
  accessibilityLabel,
}: {
  symbol: string;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      hitSlop={4}
      accessibilityLabel={accessibilityLabel}
      style={{
        width: controlSize.large,
        height: controlSize.large,
        borderRadius: controlSize.large / 2,
        backgroundColor: colors.surfaceRaised,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? opacity.pressed : 1,
      }}
    >
      <Text variant="sectionTitle" color="textSecondary">
        {symbol}
      </Text>
    </Pressable>
  );
}

function roundToStep(n: number, step: number): number {
  return Math.round(n / step) * step;
}

function defaultFormatValue(n: number): string {
  return Number.isInteger(n)
    ? String(n)
    : n.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}
