import { View, type ViewProps } from 'react-native';

import { colors, radii, spacing } from '@/theme/tokens';

type Props = ViewProps & {
  raised?: boolean;
  padded?: boolean;
};

export function Card({ raised = false, padded = true, style, children, ...props }: Props) {
  return (
    <View
      style={[
        {
          backgroundColor: raised ? colors.surfaceRaised : colors.surface,
          borderRadius: radii.card,
          borderWidth: 1,
          borderColor: colors.border,
          padding: padded ? spacing.lg : 0,
        },
        // Subtle depth cue for the one card that's meant to read as "the
        // thing you're doing right now" (the active exercise card) — every
        // other card stays flat so this doesn't get diluted into a default.
        raised && {
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.3,
          shadowRadius: 12,
          elevation: 6,
        },
        style,
      ]}
      {...props}
    >
      {children}
    </View>
  );
}
