import '../global.css';
// Side-effect import: registers and initializes i18next synchronously at
// module load, before RootLayout's first render ever calls useTranslation().
import '../src/i18n';

import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { useTranslation } from 'react-i18next';

import { db } from '../src/db/client';
import { seedDatabase } from '../src/db/seed';
import migrations from '../drizzle/migrations';

export default function RootLayout() {
  const { t } = useTranslation();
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
      <View className="flex-1 items-center justify-center p-5">
        <Text className="text-center text-[#B00020]">
          {t('common:databaseSetupFailed', { message: (error ?? seedError)?.message })}
        </Text>
      </View>
    );
  }

  if (!success || !seeded) {
    return (
      <View className="flex-1 items-center justify-center">
        <Text>{t('common:loading')}</Text>
      </View>
    );
  }

  return <Stack screenOptions={{ headerShown: false }}></Stack>;
}
