import type { ReactNode } from 'react';
import { View } from 'react-native';

import { spacing } from '@/theme/tokens';

import { Text } from './Text';

type Props = {
  title?: string;
  description?: string;
  icon?: ReactNode;

  primaryAction?: ReactNode;
  secondaryAction?: ReactNode;

  // Tighter vertical padding for an empty state nested inside an already-
  // padded section (e.g. Home's history list) rather than filling a whole
  // screen (e.g. a filtered/searched list with nothing matching).
  compact?: boolean;
};

// Recurring "nothing here yet" pattern (design-system hardening pass, see
// AutoSet_esign_System_Hardening_Handoff.md §5) — previously a local
// centered View + Text re-implemented at each empty-list call site
// (workout history, exercise catalog, add-exercise search). A minimal
// text-only empty state (just `description`, or just `title`) is valid —
// don't force an icon/illustration.
export function EmptyState({ title, description, icon, primaryAction, secondaryAction, compact = false }: Props) {
  return (
    <View style={{ paddingVertical: compact ? spacing.xl : spacing.xxxl, alignItems: 'center' }}>
      {icon}
      {title && (
        <Text
          variant="body"
          color="textSecondary"
          style={{ marginBottom: description ? spacing.xs : 0, textAlign: 'center' }}
        >
          {title}
        </Text>
      )}
      {description && (
        <Text variant="caption" color="textTertiary" style={{ textAlign: 'center' }}>
          {description}
        </Text>
      )}
      {(primaryAction || secondaryAction) && (
        <View style={{ marginTop: spacing.md, alignSelf: 'stretch', gap: spacing.sm }}>
          {primaryAction}
          {secondaryAction}
        </View>
      )}
    </View>
  );
}
