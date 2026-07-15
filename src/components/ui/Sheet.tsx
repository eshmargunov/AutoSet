import BottomSheet, {
  BottomSheetBackdrop,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { forwardRef, useMemo, type ReactNode } from 'react';

import { colors, radii, spacing } from '@/theme/tokens';

type Props = {
  children: ReactNode;
  snapPoints?: (string | number)[];
  onClose?: () => void;
};

export const Sheet = forwardRef<BottomSheet, Props>(function Sheet({ children, snapPoints, onClose }, ref) {
  const points = useMemo(() => snapPoints ?? ['40%'], [snapPoints]);

  return (
    <BottomSheet
      ref={ref}
      index={-1}
      snapPoints={points}
      enablePanDownToClose
      onClose={onClose}
      backgroundStyle={{ backgroundColor: colors.surfaceRaised, borderRadius: radii.card }}
      handleIndicatorStyle={{ backgroundColor: colors.border }}
      backdropComponent={renderBackdrop}
    >
      <BottomSheetView style={{ flex: 1, padding: spacing.lg }}>{children}</BottomSheetView>
    </BottomSheet>
  );
});

function renderBackdrop(props: BottomSheetBackdropProps) {
  return <BottomSheetBackdrop {...props} disappearsOnIndex={-1} appearsOnIndex={0} opacity={0.6} />;
}
