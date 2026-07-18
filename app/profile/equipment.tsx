import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { useEquipmentSelection } from '@/features/profile/hooks/useEquipmentSelection';
import { colors, spacing } from '@/theme/tokens';

// Pushed from the profile screen's "Equipment" summary row rather than
// inlined there — a 12-chip grid made the profile screen read as "half about
// gym machines" (user feedback), so it's split out like the exercise detail
// screen's own sub-view instead of trying to fit everything on one screen.
export default function EquipmentScreen() {
  const { t } = useTranslation(['common', 'profile', 'equipment']);
  const router = useRouter();
  const { user } = useCurrentUser();
  const equipment = useEquipmentSelection(user?.id);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: 64, paddingBottom: spacing.xxxl }}>
        <Text variant="display" style={{ marginBottom: spacing.sm }}>
          {t('profile:equipment')}
        </Text>
        <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.xl }}>
          {t('profile:equipmentHint')}
        </Text>

        {!equipment.isLoading && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.xl }}>
            {equipment.options.map((value) => (
              <Chip
                key={value}
                label={t(`equipment:${value}`, { defaultValue: value })}
                selected={equipment.selected.has(value)}
                onPress={() => equipment.toggle(value)}
              />
            ))}
          </View>
        )}

        <Button label={t('common:back')} variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </View>
  );
}
