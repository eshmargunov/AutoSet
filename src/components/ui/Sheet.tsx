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
  // Fires on every index change (not just close) — e.g. ExerciseFilterSheet
  // uses this to reset its draft selection back to the committed filters
  // whenever the sheet is reopened (index goes 0), discarding any edits from
  // a previous open that was dismissed without hitting Apply.
  onChange?: (index: number) => void;
};

export const Sheet = forwardRef<BottomSheet, Props>(function Sheet(
  { children, snapPoints, onClose, onChange },
  ref,
) {
  const points = useMemo(() => snapPoints ?? ['40%'], [snapPoints]);

  return (
    <BottomSheet
      ref={ref}
      index={-1}
      snapPoints={points}
      enablePanDownToClose
      onClose={onClose}
      onChange={onChange}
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
