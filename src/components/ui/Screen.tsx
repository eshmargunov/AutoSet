import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, spacing } from '@/theme/tokens';

type Variant = 'tab' | 'pushed' | 'workout';

type Props = {
  children: ReactNode;
  variant?: Variant;
  // Wraps children in a ScrollView. Screens with their own scrollable root
  // (SectionList, FlatList, a bottom sheet) should leave this false and
  // apply spacing.screen horizontal padding to their own list themselves.
  scroll?: boolean;
  padded?: boolean;
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
};

// Owns background, safe-area top inset and default horizontal screen
// padding so individual routes stop hardcoding paddingTop/status-bar magic
// numbers. Bottom safe-area is intentionally left to BottomAction / the tab
// bar itself, not this component, to avoid double-padding scrollable content.
export function Screen({
  children,
  variant = 'pushed',
  scroll = false,
  padded = true,
  contentContainerStyle,
  style,
}: Props) {
  const insets = useSafeAreaInsets();
  const topPadding = variant === 'tab' ? insets.top + spacing.xs : insets.top + spacing.sm;

  const body = scroll ? (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[padded && styles.horizontalPadding, contentContainerStyle]}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.flex, padded && styles.horizontalPadding, contentContainerStyle]}>{children}</View>
  );

  return (
    <View style={[styles.screen, { paddingTop: topPadding }, style]}>
      <StatusBar style="light" />
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  horizontalPadding: {
    paddingHorizontal: spacing.screen,
  },
});
