import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { AppBar } from '@/components/ui/AppBar';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { EquipmentPicker } from '@/features/profile/components/EquipmentPicker';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { spacing } from '@/theme/tokens';

// Pushed from the profile screen's "Equipment" summary row rather than
// inlined there — a 12-chip grid made the profile screen read as "half about
// gym machines" (user feedback), so it's split out like the exercise detail
// screen's own sub-view instead of trying to fit everything on one screen.
export default function EquipmentScreen() {
  const { t } = useTranslation(['common', 'profile', 'equipment']);
  const router = useRouter();
  const { user } = useCurrentUser();

  return (
    <Screen variant="pushed" scroll contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
      <AppBar title={t('profile:equipment')} back onBack={() => router.back()} />

      <Text variant="body" color="textSecondary" style={{ marginBottom: spacing.xl }}>
        {t('profile:equipmentHint')}
      </Text>

      <EquipmentPicker userId={user?.id} />

      <Text variant="caption" color="textTertiary" style={{ marginTop: spacing.xl, textAlign: 'center' }}>
        {t('equipment:savesImmediately')}
      </Text>
    </Screen>
  );
}
