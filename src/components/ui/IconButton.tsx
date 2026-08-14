import * as Haptics from 'expo-haptics';
import { useState, type ReactNode } from 'react';
import { Pressable } from 'react-native';

import { colors, radii } from '@/theme/tokens';

type Variant = 'plain' | 'surface';
type Size = 'default' | 'small';

type Props = {
  children: (color: string) => ReactNode;
  onPress?: () => void;
  variant?: Variant;
  size?: Size;
  accessibilityLabel: string;
  disabled?: boolean;
};

const dimensionBySize: Record<Size, number> = { default: 40, small: 34 };
const radiusBySize: Record<Size, number> = { default: radii.control, small: 11 };

// Shared `.icon-btn` / `.icon-btn.surface` / `.icon-btn.small` treatment from
// the design handoff — back/overflow/close/swap actions across the app.
export function IconButton({
  children,
  onPress,
  variant = 'plain',
  size = 'default',
  accessibilityLabel,
  disabled = false,
}: Props) {
  const [pressed, setPressed] = useState(false);
  const dimension = dimensionBySize[size];

  function handlePress() {
    if (disabled) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPress?.();
  }

  return (
    <Pressable
      onPress={handlePress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={8}
      // See Button.tsx: function-form `style` props silently no-op under
      // NativeWind's Pressable patching, so pressed state is tracked manually.
      style={[
        {
          width: dimension,
          height: dimension,
          borderRadius: radiusBySize[size],
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: variant === 'surface' ? colors.surface : 'transparent',
        },
        disabled && { opacity: 0.4 },
        pressed && !disabled && { opacity: 0.6 },
      ]}
    >
      {children(colors.textPrimary)}
    </Pressable>
  );
}
