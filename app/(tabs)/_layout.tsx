import { Redirect, Tabs } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { BarbellIcon } from '@/components/ui/BarbellIcon';
import { Text } from '@/components/ui/Text';
import { HomeIcon, UserIcon } from '@/components/ui/TabIcons';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { colors } from '@/theme/tokens';

export default function TabsLayout() {
  const { t } = useTranslation(['common', 'home', 'profile', 'catalog']);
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
      <Tabs.Screen
        name="index"
        options={{
          title: t('home:title'),
          tabBarIcon: ({ color, size }) => <HomeIcon color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="exercises"
        options={{
          title: t('catalog:tab_title'),
          tabBarIcon: ({ color, size }) => <BarbellIcon size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('profile:title'),
          tabBarIcon: ({ color, size }) => <UserIcon color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}
