import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image, ScrollView, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { exerciseImages } from '@/db/seed/imageMap.generated';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { useExerciseDetail } from '@/features/workout/hooks/useExerciseDetail';
import { useExercisePreference } from '@/features/workout/hooks/useExercisePreference';

export default function ExerciseDetailScreen() {
  const { exerciseId } = useLocalSearchParams<{ exerciseId: string }>();
  const router = useRouter();
  const { user } = useCurrentUser();
  const { exercise, isLoading } = useExerciseDetail(exerciseId);
  const preference = useExercisePreference(user?.id, exerciseId);

  if (isLoading || !exercise) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <Text>Loading...</Text>
      </View>
    );
  }

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="p-5 pt-16">
      <Text className="mb-4 text-2xl font-bold">{exercise.name}</Text>

      {exerciseImages[exercise.id] && (
        <Image
          source={exerciseImages[exercise.id]}
          className="mb-4 h-56 w-full rounded-lg"
          resizeMode="contain"
        />
      )}

      <Text className="mb-4 text-[#757575]">
        Target: {exercise.targetSetsDefault} sets x {exercise.targetRepsDefault} reps
      </Text>

      <Text className="mb-2 text-lg font-semibold">Instructions</Text>
      {exercise.instructions.map((step, index) => (
        <Text key={index} className="mb-2">
          {index + 1}. {step}
        </Text>
      ))}

      <View className="mt-4 flex-row gap-3">
        <View className="flex-1">
          <Button
            title={preference.preference === 'liked' ? 'Liked' : 'Like this exercise'}
            variant={preference.preference === 'liked' ? 'success' : 'secondary'}
            onPress={preference.like}
          />
        </View>
        <View className="flex-1">
          <Button
            title={preference.preference === 'disliked' ? "Won't suggest again" : "Don't suggest again"}
            variant={preference.preference === 'disliked' ? 'danger' : 'secondary'}
            onPress={preference.dislike}
          />
        </View>
      </View>

      <View className="mt-3">
        <Button title="Back to workout" variant="secondary" onPress={() => router.back()} />
      </View>
    </ScrollView>
  );
}
