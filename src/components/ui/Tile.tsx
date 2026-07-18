import type { ReactNode } from 'react';
import { View } from 'react-native';

import { colors, radii, spacing } from '@/theme/tokens';

import { Text } from './Text';

type Props = {
  label: string;
  tone?: 'neutral' | 'success';
  children: ReactNode;
};

// Bordered stat box used for the weight/reps/progress readouts on the active
// exercise card — a 'success'-toned tile (progress/delta) gets a tinted
// background+border instead of the default neutral surface.
export function Tile({ label, tone = 'neutral', children }: Props) {
  const background = tone === 'success' ? colors.successMuted : colors.surfaceRaised;
  const borderColor = tone === 'success' ? colors.success : colors.border;

  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        borderRadius: radii.card,
        borderWidth: 1,
        borderColor,
        backgroundColor: background,
        paddingVertical: spacing.sm,
        paddingHorizontal: spacing.xs,
      }}
    >
      <Text
        variant="caption"
        color="textSecondary"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={{ textAlign: 'center' }}
      >
        {label}
      </Text>
      <View style={{ marginTop: spacing.xs }}>{children}</View>
    </View>
  );
}
