import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Text } from './Text';

type Props = {
  label: string;
  // Trailing value ("2 of 3") or action (a pressable) shown on the same row.
  trailing?: ReactNode;
};

// 2px past spacing.sm — this row anatomy is specific to SectionHeader, so it
// stays a local named constant rather than a new global spacing step.
const HEADER_MARGIN_BOTTOM = 10;

// Uppercase micro label + optional trailing value/action (HANDOFF.md §4).
export function SectionHeader({ label, trailing }: Props) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: HEADER_MARGIN_BOTTOM }}>
      <Text variant="sectionLabel" color="textTertiary" style={{ textTransform: 'uppercase' }}>
        {label}
      </Text>
      {trailing}
    </View>
  );
}
