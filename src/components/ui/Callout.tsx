import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radii, spacing } from '@/theme/tokens';

import { Text } from './Text';

type Tone = 'neutral' | 'success' | 'warning' | 'danger';

type Props = {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

const backgroundByTone: Record<Tone, string> = {
  neutral: colors.surface,
  success: colors.successMuted,
  warning: colors.warningMuted,
  danger: colors.dangerMuted,
};

const borderByTone: Record<Tone, string> = {
  neutral: colors.borderSubtle,
  success: colors.successBorder,
  warning: colors.warningBorder,
  danger: colors.dangerBorder,
};

// 2px past spacing.md — Callout's own anatomy, not a repeated system rule,
// so it stays a local named constant rather than a new global spacing step.
const CALLOUT_PADDING = spacing.md + 2;

// Deload, PR, recommendation and validation-summary messaging (HANDOFF.md
// §4) — replaces bespoke bordered-Card banners with one shared tone system.
export function Callout({ tone = 'neutral', title, children, action, style }: Props) {
  return (
    <View
      style={[
        {
          borderRadius: radii.card,
          padding: CALLOUT_PADDING,
          backgroundColor: backgroundByTone[tone],
          borderWidth: 1,
          borderColor: borderByTone[tone],
        },
        style,
      ]}
    >
      {title && (
        <Text variant="bodyStrong" style={{ marginBottom: children ? 4 : 0 }}>
          {title}
        </Text>
      )}
      {typeof children === 'string' ? (
        <Text variant="caption" color="textSecondary">
          {children}
        </Text>
      ) : (
        children
      )}
      {action && <View style={{ marginTop: spacing.sm }}>{action}</View>}
    </View>
  );
}
