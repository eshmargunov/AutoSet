import '../global.css';
// Side-effect import: registers and initializes i18next synchronously at
// module load, before RootLayout's first render ever calls useTranslation().
import '../src/i18n';
// Side-effect import: registers the notification handler (suppresses the
// foreground banner for rest-timer notifications) before any workout screen
// could schedule one — see src/utils/notifications.ts.
import '../src/utils/notifications';

import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { useTranslation } from 'react-i18next';

import { Text } from '../src/components/ui/Text';
import { db } from '../src/db/client';
import { seedDatabase } from '../src/db/seed';
import migrations from '../drizzle/migrations';
import { colors, spacing } from '../src/theme/tokens';

export default function RootLayout() {
  const { t } = useTranslation('common');
  const { success, error } = useMigrations(db, migrations);
  const [seeded, setSeeded] = useState(false);
  const [seedError, setSeedError] = useState<Error | null>(null);

  useEffect(() => {
    if (!success) return;
    seedDatabase(db)
      .then(() => setSeeded(true))
      .catch(setSeedError);
  }, [success]);

  if (error || seedError) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          padding: spacing.lg,
          backgroundColor: colors.background,
        }}
      >
        <Text color="danger" style={{ textAlign: 'center' }}>
          {t('databaseSetupFailed', { message: (error ?? seedError)?.message })}
        </Text>
      </View>
    );
  }

  if (!success || !seeded) {
    return (
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}
      >
        <Text>{t('loading')}</Text>
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Stack screenOptions={{ headerShown: false }}></Stack>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
}
