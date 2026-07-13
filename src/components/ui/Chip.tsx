import { Pressable } from 'react-native';

import { colors, radii, spacing } from '@/theme/tokens';

import { Text } from './Text';

type Props = {
  label: string;
  selected: boolean;
  onPress: () => void;
};

// Interactive selectable chip (exercise picker, filters) — distinct from
// Pill, which is a static, non-pressable label.
export function Chip({ label, selected, onPress }: Props) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        borderRadius: radii.pill,
        borderWidth: 1,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primary : colors.surfaceRaised,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
      }}
    >
      <Text
        variant="body"
        color={selected ? 'onPrimary' : 'textSecondary'}
        style={{ fontWeight: selected ? '600' : '400' }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
