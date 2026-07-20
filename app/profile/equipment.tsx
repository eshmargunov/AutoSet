import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { EquipmentPicker } from '@/features/profile/components/EquipmentPicker';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { colors, spacing } from '@/theme/tokens';

// Pushed from the profile screen's "Equipment" summary row rather than
// inlined there — a 12-chip grid made the profile screen read as "half about
// gym machines" (user feedback), so it's split out like the exercise detail
// screen's own sub-view instead of trying to fit everything on one screen.
export default function EquipmentScreen() {
  const { t } = useTranslation(['common', 'profile', 'equipment']);
  const router = useRouter();
  const { user } = useCurrentUser();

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

        <View style={{ marginBottom: spacing.xl }}>
          <EquipmentPicker userId={user?.id} />
        </View>

        <Button label={t('common:back')} variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </View>
  );
}
