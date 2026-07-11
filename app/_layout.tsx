import '../global.css';

import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { useTranslation } from 'react-i18next';

import { db } from '../src/db/client';
import { seedDatabase } from '../src/db/seed';
import { initI18n } from '../src/i18n';
import migrations from '../drizzle/migrations';

export default function RootLayout() {
  const { success, error } = useMigrations(db, migrations);
  const [seeded, setSeeded] = useState(false);
  const [seedError, setSeedError] = useState<Error | null>(null);
  const [i18nReady, setI18nReady] = useState(false);
  // i18next resources are bundled synchronously, but useTranslation defaults
  // to Suspense while i18next.isInitialized is false during the initI18n()
  // effect below — disable that since RootLayout has no Suspense boundary.
  const { t } = useTranslation(undefined, { useSuspense: false });

  useEffect(() => {
    initI18n().then(() => setI18nReady(true));
  }, []);

  useEffect(() => {
    if (!success) return;
    seedDatabase(db)
      .then(() => setSeeded(true))
      .catch(setSeedError);
  }, [success]);

  if (i18nReady && (error || seedError)) {
    return (
      <View className="flex-1 items-center justify-center p-5">
        <Text className="text-center text-[#B00020]">
          {t('common:databaseSetupFailed', { message: (error ?? seedError)?.message })}
        </Text>
      </View>
    );
  }

  if (!i18nReady || !success || !seeded) {
    return (
      <View className="flex-1 items-center justify-center">
        <Text>{i18nReady ? t('common:loading') : 'Loading...'}</Text>
      </View>
    );
  }

  return <Stack screenOptions={{ headerShown: false }}></Stack>;
}
