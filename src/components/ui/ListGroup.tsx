import { Children, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, opacity, radii, spacing } from '@/theme/tokens';

import { Text } from './Text';

type GroupProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

// Row anatomy shared by both grouping mechanisms below: ListGroup (wraps
// non-virtualized children and owns one shared surface + inter-row
// dividers) and ListRow's own `groupedPosition` prop (a virtualized
// FlatList can't be wrapped in ListGroup, so a row rendered there has to
// own its own surface/rounding/divider — see handoff §6). Both still read
// from these same two constants so the two mechanisms can never drift.
const LIST_ROW_HORIZONTAL_PADDING = spacing.md + 2;
const LIST_ROW_MIN_HEIGHT = 62;

// One surface with separators between rows — not one Card per row
// (HANDOFF.md §4/§5). Inserts a divider before every row after the first.
export function ListGroup({ children, style }: GroupProps) {
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <View style={[styles.group, style]}>
      {rows.map((row, index) => (
        <View key={index}>
          {index > 0 && <View style={styles.divider} />}
          {row}
        </View>
      ))}
    </View>
  );
}

// A row's place within a *virtualized* group it renders inside on its own
// (see `groupedPosition` below) — 'only' is both the first and last row.
export type GroupedPosition = 'first' | 'middle' | 'last' | 'only';

// Shared by every FlatList that renders grouped rows (exercise catalog,
// add-exercise flow, …) so "first row in a virtualized list" always maps to
// the same position value instead of each screen re-deriving it.
export function toGroupedPosition(isFirst: boolean, isLast: boolean): GroupedPosition {
  if (isFirst && isLast) return 'only';
  if (isFirst) return 'first';
  if (isLast) return 'last';
  return 'middle';
}

type RowProps = {
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  // Secondary gesture for rows whose tap is already spoken for (e.g. the
  // workout screen's exercise rows: tap jumps to the exercise, long-press
  // offers to remove it). Only takes effect alongside onPress — a row
  // without a primary action isn't rendered as a Pressable at all.
  onLongPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  // Set only when this row is rendered outside a ListGroup (e.g. inside a
  // FlatList) and needs to own its own surface color, corner rounding and
  // top divider instead of inheriting them from ListGroup's wrapper.
  // Omit entirely for a normal ListGroup child.
  groupedPosition?: GroupedPosition;
};

export function ListRow({
  leading,
  title,
  subtitle,
  trailing,
  onPress,
  onLongPress,
  disabled,
  accessibilityLabel,
  groupedPosition,
}: RowProps) {
  const [pressed, setPressed] = useState(false);

  const content = (
    <View
      style={[
        styles.row,
        groupedPosition && styles.groupedSurface,
        groupedPosition && (groupedPosition === 'first' || groupedPosition === 'only') && styles.groupedTopRadius,
        groupedPosition && (groupedPosition === 'last' || groupedPosition === 'only') && styles.groupedBottomRadius,
        groupedPosition && (groupedPosition === 'middle' || groupedPosition === 'last') && styles.groupedDivider,
        pressed && !disabled && styles.pressed,
      ]}
    >
      {leading}
      <View style={styles.flex}>
        {typeof title === 'string' ? (
          <Text variant="bodyStrong" numberOfLines={1}>
            {title}
          </Text>
        ) : (
          title
        )}
        {subtitle != null &&
          (typeof subtitle === 'string' ? (
            <Text variant="caption" color="textSecondary" style={styles.subtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : (
            subtitle
          ))}
      </View>
      {trailing}
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: {
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    overflow: 'hidden',
  },
  divider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
    marginHorizontal: LIST_ROW_HORIZONTAL_PADDING,
  },
  row: {
    minHeight: LIST_ROW_MIN_HEIGHT,
    paddingHorizontal: LIST_ROW_HORIZONTAL_PADDING,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  pressed: {
    opacity: opacity.pressed,
  },
  flex: {
    flex: 1,
  },
  subtitle: {
    marginTop: spacing.xs,
  },
  groupedSurface: {
    backgroundColor: colors.surface,
  },
  groupedTopRadius: {
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
  },
  groupedBottomRadius: {
    borderBottomLeftRadius: radii.card,
    borderBottomRightRadius: radii.card,
  },
  groupedDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
});
