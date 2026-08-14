import { View } from 'react-native';

import { colors, radii, spacing } from '@/theme/tokens';

import { Text } from './Text';

type Tone = 'neutral' | 'success' | 'warning' | 'danger';
type Variant = 'compact' | 'hero' | 'delta';

type Props = {
  variant?: Variant;
  label: string;
  value?: string | number;
  unit?: string;
  tone?: Tone;
};

const deltaColor: Record<Tone, keyof typeof colors> = {
  neutral: 'textSecondary',
  success: 'success',
  warning: 'warning',
  danger: 'danger',
};

// Small label + tabular value (HANDOFF.md §4). `compact` is the metric-row
// trio (volume/sets/time), `hero` is a single earned stat (e.g. Profile's
// workout count), `delta` is a one-line directional caption ("+2.5 kg vs
// last") — `value`/`unit` are ignored for `delta`, `label` is the full text.
export function Metric({ variant = 'compact', label, value, unit, tone = 'neutral' }: Props) {
  if (variant === 'delta') {
    return (
      <Text variant="caption" color={deltaColor[tone]} style={{ fontWeight: '600' }}>
        {label}
      </Text>
    );
  }

  if (variant === 'hero') {
    return (
      <View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
          <Text variant="numericHero" style={{ letterSpacing: -1.5 }}>
            {value}
          </Text>
          {unit && (
            <Text variant="body" color="textTertiary" style={{ marginLeft: 4, marginBottom: 8 }}>
              {unit}
            </Text>
          )}
        </View>
        <Text variant="caption" color="textTertiary">
          {label}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.surface,
        borderRadius: radii.control,
        paddingVertical: spacing.md,
        paddingHorizontal: spacing.sm + 2,
      }}
    >
      <Text variant="micro" color="textTertiary" style={{ marginBottom: spacing.xs + 3 }}>
        {label}
      </Text>
      <Text variant="numeric">
        {value}
        {unit && (
          <Text variant="micro" color="textTertiary">
            {' '}
            {unit}
          </Text>
        )}
      </Text>
    </View>
  );
}
