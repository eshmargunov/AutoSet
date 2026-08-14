import type { ReactNode } from 'react';
import { View } from 'react-native';

import { colors, spacing } from '@/theme/tokens';

import { Text } from './Text';

type Props = {
  label: string;
  // Trailing value ("2 of 3") or action (a pressable) shown on the same row.
  trailing?: ReactNode;
};

// Uppercase micro label + optional trailing value/action (HANDOFF.md §4).
export function SectionHeader({ label, trailing }: Props) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm + 2 }}>
      <Text
        style={{
          fontSize: 11,
          lineHeight: 15,
          fontWeight: '700',
          letterSpacing: 1.1,
          textTransform: 'uppercase',
          color: colors.textTertiary,
        }}
      >
        {label}
      </Text>
      {trailing}
    </View>
  );
}
