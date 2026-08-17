import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radii, spacing } from '@/theme/tokens';

import { Text } from './Text';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';

type Props = {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  disabled?: boolean;
  fullWidth?: boolean;
  icon?: (color: string) => React.ReactNode;
};

const textColorByVariant: Record<Variant, keyof typeof colors> = {
  primary: 'onPrimary',
  secondary: 'textPrimary',
  ghost: 'textSecondary',
  danger: 'danger',
  success: 'success',
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  fullWidth = true,
  icon,
}: Props) {
  const [pressed, setPressed] = useState(false);
  const textColor = colors[textColorByVariant[variant]];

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
      // Deliberately not the `style={(state) => [...]}` function form —
      // NativeWind's global Pressable/View/Text patching (jsxImportSource:
      // 'nativewind' in babel.config.js) doesn't resolve a function style
      // prop, so the whole array silently fails to apply (button renders as
      // bare text, no background/padding). Track pressed state ourselves and
      // pass a plain array instead.
      style={[
        styles.base,
        variantStyles[variant],
        fullWidth && styles.fullWidth,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <View style={styles.content}>
        {icon && icon(textColor)}
        <Text variant="body" color={textColorByVariant[variant]} style={styles.label}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.control,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
  },
  fullWidth: {
    alignSelf: 'stretch',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  label: {
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.8,
  },
});

const variantStyles = StyleSheet.create({
  primary: { backgroundColor: colors.primary },
  secondary: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  ghost: { backgroundColor: 'transparent' },
  // Muted treatment, not a solid danger fill — matches the danger button in
  // autoset_minimal_handoff/00_ui-kit.html (dangerMuted bg, danger text/border).
  danger: { backgroundColor: colors.dangerMuted, borderWidth: 1, borderColor: colors.dangerBorder },
  // Same muted-fill-plus-border treatment as danger, in the palette's
  // success color — used to highlight "Finish workout" once every
  // exercise/set is logged (colors.success is reserved for
  // success/completed/positive progression, see tokens.ts).
  success: { backgroundColor: colors.successMuted, borderWidth: 1, borderColor: colors.successBorder },
});
