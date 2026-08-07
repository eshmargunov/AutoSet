import { View } from 'react-native';

import { colors, radii, spacing } from '@/theme/tokens';

import { Text } from './Text';

type Tone = 'primary' | 'success' | 'neutral' | 'warning' | 'danger';

type Props = {
  label: string;
  tone?: Tone;
};

const backgroundByTone: Record<Tone, string> = {
  primary: colors.primaryMuted,
  success: colors.successMuted,
  neutral: colors.surfaceRaised,
  warning: colors.warningMuted,
  danger: colors.dangerMuted,
};

const foregroundByTone: Record<Tone, string> = {
  primary: colors.primary,
  success: colors.success,
  neutral: colors.textSecondary,
  warning: colors.warning,
  danger: colors.danger,
};

export function Pill({ label, tone = 'neutral' }: Props) {
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        backgroundColor: backgroundByTone[tone],
        borderRadius: radii.pill,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.xs,
      }}
    >
      <Text variant="caption" style={{ color: foregroundByTone[tone], fontWeight: '600' }}>
        {label}
      </Text>
    </View>
  );
}
