import BottomSheet, {
  BottomSheetBackdrop,
  BottomSheetScrollView,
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
  // Renders `children` inside a BottomSheetScrollView instead of the default
  // static BottomSheetView — required whenever content height isn't
  // guaranteed to fit the snap point (e.g. ExerciseFilterSheet's chip
  // sections, whose total height depends on locale — Russian labels like
  // "Тяжёлая атлетика" wrap to more rows than their English equivalents).
  // BottomSheetView never scrolls, so without this, content taller than the
  // snap point on a given device is silently clipped with **no way to reach
  // it** — this is what made the filter sheet's apply button completely
  // unreachable on a real device despite fitting fine on the emulator used
  // during development.
  scrollable?: boolean;
};

export const Sheet = forwardRef<BottomSheet, Props>(function Sheet(
  { children, snapPoints, onClose, onChange, scrollable = false },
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
      {scrollable ? (
        <BottomSheetScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: spacing.lg }}
          showsVerticalScrollIndicator={false}
        >
          {children}
        </BottomSheetScrollView>
      ) : (
        <BottomSheetView style={{ flex: 1, padding: spacing.lg }}>{children}</BottomSheetView>
      )}
    </BottomSheet>
  );
});

function renderBackdrop(props: BottomSheetBackdropProps) {
  return <BottomSheetBackdrop {...props} disappearsOnIndex={-1} appearsOnIndex={0} opacity={0.6} />;
}
