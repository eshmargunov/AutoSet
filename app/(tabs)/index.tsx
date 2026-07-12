import { useRouter } from 'expo-router';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { useHomeWorkout } from '@/features/workout/hooks/useHomeWorkout';
import { translateMuscleGroupNames } from '@/i18n';

export default function WorkoutsScreen() {
  const { t, i18n } = useTranslation(['home', 'muscleGroups']);
  const router = useRouter();
  const { user } = useCurrentUser();
  const { inProgressSessionId, history, isStarting, start } = useHomeWorkout(user?.id);

  async function handlePress() {
    if (inProgressSessionId) {
      router.push(`/workout/${inProgressSessionId}`);
      return;
    }
    const sessionId = await start();
    router.push(`/workout/${sessionId}`);
  }

  return (
    <View className="flex-1 bg-white p-5 pt-16">
      <Text className="mb-5 text-2xl font-bold">{t('home:title')}</Text>

      <View className="mb-6">
        <Button
          title={
            isStarting
              ? t('home:starting')
              : inProgressSessionId
                ? t('home:resumeWorkout')
                : t('home:startWorkout')
          }
          onPress={handlePress}
        />
      </View>

      <Text className="mb-2 text-sm font-semibold text-[#757575]">{t('home:history')}</Text>
      <FlatList
        data={history}
        keyExtractor={(item) => item.id.toString()}
        renderItem={({ item }) => (
          <Pressable
            className="border-b border-[#eee] py-3 active:opacity-60"
            onPress={() => router.push(`/workout/${item.id}`)}
          >
            <Text className="font-semibold">{translateMuscleGroupNames(t, item.muscleGroupNames)}</Text>
            <Text className="text-[#757575]">{item.startedAt.toLocaleDateString(i18n.language)}</Text>
          </Pressable>
        )}
        ListEmptyComponent={<Text className="text-[#757575]">{t('home:noWorkouts')}</Text>}
      />
    </View>
  );
}
