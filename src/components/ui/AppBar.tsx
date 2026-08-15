import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { spacing, type TypographyVariant } from '@/theme/tokens';

import { ChevronLeftIcon } from './ChevronLeftIcon';
import { IconButton } from './IconButton';
import { Text } from './Text';

type Props = {
  title?: string;
  subtitle?: string;
  titleVariant?: TypographyVariant;
  back?: boolean;
  onBack?: () => void;
  rightAction?: ReactNode;
  // Escape hatch for center content that isn't a simple title/subtitle pair
  // (e.g. Active Workout's "3 of 6" progress caption) — overrides title/subtitle.
  centerSlot?: ReactNode;
};

const RIGHT_SLOT_SIZE = 40;

// Do not rebuild top chrome per route (HANDOFF.md §4). Renders left-aligned
// when `subtitle` is present (title block grows to fill), otherwise the
// title/centerSlot sits visually centered between a `back` button and
// `rightAction` of matching width.
export function AppBar({ title, subtitle, titleVariant = 'title', back, onBack, rightAction, centerSlot }: Props) {
  const router = useRouter();
  const { t } = useTranslation('common');
  const hasSubtitle = Boolean(subtitle);

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 46, marginBottom: spacing.sm }}>
      {back && (
        <IconButton accessibilityLabel={t('back')} onPress={onBack ?? (() => router.back())}>
          {(color) => <ChevronLeftIcon color={color} />}
        </IconButton>
      )}
      <View style={hasSubtitle ? { flex: 1, paddingHorizontal: back ? spacing.sm : 0 } : { flex: 1, alignItems: 'center' }}>
        {centerSlot ??
          (title || subtitle ? (
            <>
              {subtitle && (
                <Text variant="caption" color="textSecondary">
                  {subtitle}
                </Text>
              )}
              {title && (
                <Text variant={titleVariant} numberOfLines={1} style={hasSubtitle ? { marginTop: 2 } : undefined}>
                  {title}
                </Text>
              )}
            </>
          ) : null)}
      </View>
      {rightAction ?? (back ? <View style={{ width: RIGHT_SLOT_SIZE }} /> : null)}
    </View>
  );
}
