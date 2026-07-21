import { Pressable, View } from 'react-native';
import { Trans, useTranslation } from 'react-i18next';

import { CheckIcon } from '@/components/ui/CheckIcon';
import { EquipmentIcon } from '@/components/ui/EquipmentIcons';
import { Text } from '@/components/ui/Text';
import { useEquipmentSelection } from '@/features/profile/hooks/useEquipmentSelection';
import { colors, radii, spacing } from '@/theme/tokens';

type GroupId = 'group_free' | 'group_machines' | 'group_bodyweight' | 'group_accessories';

const GROUP_ORDER: GroupId[] = ['group_free', 'group_machines', 'group_bodyweight', 'group_accessories'];

// Static UI grouping, independent of getAllEquipmentTypes()'s unordered DB
// result — keeps the most-used equipment (barbell/dumbbell) above
// accessories regardless of row order. Any DB value not listed here (a new
// equipment type added later) falls back to "Accessories" below so it never
// silently disappears from the screen.
const EQUIPMENT_GROUPS: Record<string, GroupId> = {
  barbell: 'group_free',
  dumbbell: 'group_free',
  kettlebells: 'group_free',
  'e-z curl bar': 'group_free',
  cable: 'group_machines',
  machine: 'group_machines',
  'body only': 'group_bodyweight',
  bands: 'group_accessories',
  'exercise ball': 'group_accessories',
  'medicine ball': 'group_accessories',
  'foam roll': 'group_accessories',
  other: 'group_accessories',
};

type Props = {
  userId: number | undefined;
};

// Reusable equipment list — mounted by both app/onboarding.tsx's
// EquipmentStep and app/profile/equipment.tsx so the icon/group/overview
// behavior lives in exactly one place. Same useEquipmentSelection(userId)
// hook and toggle()/setAll() as before; this only changes how the list is
// presented.
export function EquipmentPicker({ userId }: Props) {
  const { t } = useTranslation(['equipment']);
  const { options, selected, isLoading, toggle, setAll } = useEquipmentSelection(userId);

  if (isLoading) return null;

  const allSelected = options.length > 0 && selected.size === options.length;
  const groups = GROUP_ORDER.map((groupId) => ({
    groupId,
    items: options.filter((value) => (EQUIPMENT_GROUPS[value] ?? 'group_accessories') === groupId),
  })).filter((group) => group.items.length > 0);

  return (
    <View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: spacing.lg,
        }}
      >
        <Text variant="caption" color="textSecondary">
          <Trans
            ns="equipment"
            i18nKey="countSelected"
            values={{ count: selected.size, total: options.length }}
            components={{ b: <Text variant="caption" color="textPrimary" style={{ fontWeight: '600' }} /> }}
          />
        </Text>
        <Pressable
          hitSlop={8}
          onPress={() => setAll(allSelected ? new Set() : new Set(options))}
        >
          <Text variant="caption" color="primary" style={{ fontWeight: '600' }}>
            {t(allSelected ? 'equipment:deselectAll' : 'equipment:selectAll')}
          </Text>
        </Pressable>
      </View>

      {groups.map((group) => (
        <View key={group.groupId} style={{ marginBottom: spacing.lg }}>
          <Text
            variant="caption"
            color="textTertiary"
            style={{ textTransform: 'uppercase', letterSpacing: 1, marginBottom: spacing.sm }}
          >
            {t(`equipment:${group.groupId}`)}
          </Text>
          <View style={{ gap: spacing.xs }}>
            {group.items.map((value) => {
              const isSelected = selected.has(value);
              return (
                <Pressable
                  key={value}
                  onPress={() => toggle(value)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: spacing.md,
                    minHeight: 44,
                    backgroundColor: isSelected ? colors.primaryMuted : colors.surface,
                    borderWidth: 1,
                    borderColor: isSelected ? colors.primary : colors.border,
                    borderRadius: radii.card,
                    padding: spacing.md,
                  }}
                >
                  <EquipmentIcon type={value} color={isSelected ? colors.primary : colors.textSecondary} />
                  <Text
                    variant="body"
                    color={isSelected ? 'textPrimary' : 'textSecondary'}
                    style={{ flex: 1, fontWeight: '500' }}
                  >
                    {t(`equipment:${value}`, { defaultValue: value })}
                  </Text>
                  <View
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: isSelected ? colors.primary : 'transparent',
                      borderWidth: isSelected ? 0 : 2,
                      borderColor: colors.border,
                    }}
                  >
                    {isSelected && <CheckIcon size={14} color={colors.onPrimary} />}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}
