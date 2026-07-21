import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { radii } from '@/theme/tokens';

import { Text } from './Text';
import { Tile } from './Tile';

type Props = {
  label: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
};

export function NumericStepper({ label, value, step = 1, min = 0, max, onChange }: Props) {
  function bump(delta: number) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onChange(Math.min(max ?? Infinity, Math.max(min, roundToStep(value + delta, step))));
  }

  return (
    <Tile label={label}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <StepButton symbol="–" onPress={() => bump(-step)} accessibilityLabel={`${label} -${step}`} />
        <Text variant="numeric" style={{ minWidth: 48, textAlign: 'center' }}>
          {formatValue(value)}
        </Text>
        <StepButton symbol="+" onPress={() => bump(step)} accessibilityLabel={`${label} +${step}`} />
      </View>
    </Tile>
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
      // See Button.tsx for why this isn't `style={(state) => ({...})}`.
      style={{
        width: 28,
        height: 28,
        borderRadius: radii.card,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
      }}
    >
      <Text variant="body" color="textSecondary">
        {symbol}
      </Text>
    </Pressable>
  );
}

function roundToStep(n: number, step: number): number {
  return Math.round(n / step) * step;
}

function formatValue(n: number): string {
  return Number.isInteger(n)
    ? String(n)
    : n.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}
