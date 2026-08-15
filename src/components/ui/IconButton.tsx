import * as Haptics from 'expo-haptics';
import { useState, type ReactNode } from 'react';
import { Pressable } from 'react-native';

import { colors, controlSize, opacity, radii } from '@/theme/tokens';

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

const dimensionBySize: Record<Size, number> = { default: controlSize.default, small: controlSize.small };
// 11 is specific to the small IconButton's own proportions (not a shape
// reused elsewhere), so it stays a local constant rather than a new global
// radii step — same reasoning as ListGroup's row-anatomy constants.
const SMALL_RADIUS = 11;
const radiusBySize: Record<Size, number> = { default: radii.control, small: SMALL_RADIUS };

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
        disabled && { opacity: opacity.disabled },
        pressed && !disabled && { opacity: opacity.pressed },
      ]}
    >
      {children(colors.textPrimary)}
    </Pressable>
  );
}
