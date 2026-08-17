import * as Application from 'expo-application';
import { useRouter } from 'expo-router';
import { Alert, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppBar } from '@/components/ui/AppBar';
import { ListGroup, ListRow } from '@/components/ui/ListGroup';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { useHistoryExport } from '@/features/profile/hooks/useHistoryExport';
import { useProfileDeletion } from '@/features/profile/hooks/useProfileDeletion';
import { colors, spacing } from '@/theme/tokens';

// Pushed from the profile screen's version footer — technical/utility
// actions (data export, account deletion, build info) that don't belong
// among the everyday profile settings rows, same split rationale as
// app/profile/equipment.tsx.
export default function AboutScreen() {
  const { t } = useTranslation(['common', 'profile']);
  const router = useRouter();
  const { user } = useCurrentUser();
  const historyExport = useHistoryExport(user?.id, user?.firstName);
  const deletion = useProfileDeletion(user?.id, user?.avatarPath);

  function confirmDelete() {
    Alert.alert(t('profile:deleteConfirmTitle'), t('profile:deleteConfirmMessage'), [
      { text: t('common:cancel'), style: 'cancel' },
      { text: t('profile:deleteConfirmConfirm'), style: 'destructive', onPress: deletion.deleteProfile },
    ]);
  }

  return (
    <Screen variant="pushed" scroll contentContainerStyle={{ paddingBottom: spacing.screen }}>
      <AppBar title={t('profile:about.title')} back onBack={() => router.back()} />

      <ListGroup>
        <ListRow
          title={
            historyExport.isExporting ? t('profile:historyExport.exporting') : t('profile:historyExport.button')
          }
          onPress={historyExport.exportHistory}
          disabled={historyExport.isExporting}
        />
      </ListGroup>

      {historyExport.exportError && (
        <Text color="danger" style={{ marginTop: spacing.sm, textAlign: 'center' }}>
          {historyExport.exportError}
        </Text>
      )}

      {deletion.deleteError && (
        <Text color="danger" style={{ marginTop: spacing.xl, textAlign: 'center' }}>
          {deletion.deleteError}
        </Text>
      )}

      <Pressable
        onPress={confirmDelete}
        disabled={deletion.isDeleting}
        style={[
          { alignItems: 'center', justifyContent: 'center', minHeight: 44, marginTop: spacing.xl },
          deletion.isDeleting && { opacity: 0.5 },
        ]}
      >
        <Text variant="caption" style={{ color: colors.danger }}>
          {deletion.isDeleting ? t('common:saving') : t('profile:deleteProfile')}
        </Text>
      </Pressable>

      {Application.nativeApplicationVersion && Application.nativeBuildVersion && (
        <Text variant="caption" color="textTertiary" style={{ marginTop: spacing.screen, textAlign: 'center' }}>
          {t('profile:version', {
            version: Application.nativeApplicationVersion,
            build: Application.nativeBuildVersion,
          })}
        </Text>
      )}
    </Screen>
  );
}
