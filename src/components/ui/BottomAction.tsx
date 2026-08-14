import type { ReactNode } from 'react';
import { View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, spacing } from '@/theme/tokens';

type Props = {
  children: ReactNode;
};

// Pinned CTA container used by Preview, Add exercise and Profile edit
// (HANDOFF.md §4) — fades scrollable content out underneath it instead of
// hard-clipping, and clears the device's bottom safe-area inset itself so
// callers never need a manual bottom-padding fudge factor.
export function BottomAction({ children }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }} pointerEvents="box-none">
      <LinearGradient
        colors={['transparent', 'rgba(9, 10, 9, 0.94)', colors.background]}
        locations={[0, 0.32, 1]}
        style={{
          paddingHorizontal: spacing.screen,
          paddingTop: spacing.xl,
          paddingBottom: insets.bottom + spacing.md,
        }}
      >
        {children}
      </LinearGradient>
    </View>
  );
}
