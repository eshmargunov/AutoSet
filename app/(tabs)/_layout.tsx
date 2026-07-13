import { Redirect, Tabs } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui/Text';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { colors } from '@/theme/tokens';

export default function TabsLayout() {
  const { t } = useTranslation(['common', 'home', 'progress', 'profile']);
  const { user, isLoading } = useCurrentUser();

  if (isLoading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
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
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textTertiary,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('home:title') }} />
      <Tabs.Screen name="progress" options={{ title: t('progress:title') }} />
      <Tabs.Screen name="profile" options={{ title: t('profile:title') }} />
    </Tabs>
  );
}
