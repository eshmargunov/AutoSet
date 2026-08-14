import { Text as RNText, StyleSheet, type TextProps as RNTextProps } from 'react-native';

import { colors, typography, type TypographyVariant } from '@/theme/tokens';

type Props = RNTextProps & {
  variant?: TypographyVariant;
  color?: keyof typeof colors;
};

export function Text({ variant = 'body', color = 'textPrimary', style, ...props }: Props) {
  return <RNText style={[styles[variant], { color: colors[color] }, style]} {...props} />;
}

const styles = StyleSheet.create({
  display: typography.display,
  pageTitle: typography.pageTitle,
  sectionTitle: typography.sectionTitle,
  title: typography.title,
  bodyStrong: typography.bodyStrong,
  body: typography.body,
  caption: typography.caption,
  micro: typography.micro,
  sectionLabel: typography.sectionLabel,
  numeric: typography.numeric,
  numericHero: typography.numericHero,
});
