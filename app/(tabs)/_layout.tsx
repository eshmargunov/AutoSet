import { Redirect, Tabs } from 'expo-router';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';

export default function TabsLayout() {
  const { t } = useTranslation(['common', 'home', 'progress', 'profile']);
  const { user, isLoading } = useCurrentUser();

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center">
        <Text>{t('common:loading')}</Text>
      </View>
    );
  }

  if (!user) {
    return <Redirect href="/onboarding" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#6200EE',
        tabBarInactiveTintColor: 'gray',
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('home:title') }} />
      <Tabs.Screen name="progress" options={{ title: t('progress:title') }} />
      <Tabs.Screen name="profile" options={{ title: t('profile:title') }} />
    </Tabs>
  );
}
