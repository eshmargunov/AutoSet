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
        style,
      ]}
      {...props}
    >
      {children}
    </View>
  );
}
