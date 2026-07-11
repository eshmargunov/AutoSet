import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import type { WorkoutFeedback } from '@/features/workout/api';
import { useWorkoutSession } from '@/features/workout/hooks/useWorkoutSession';

const FEEDBACK_OPTIONS: { value: WorkoutFeedback; emoji: string; label: string }[] = [
  { value: 'poor', emoji: '🙁', label: 'Poor' },
  { value: 'average', emoji: '😐', label: 'Average' },
  { value: 'excellent', emoji: '🙂', label: 'Excellent' },
];

export default function WorkoutSummaryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessionId = Number(id);
  const router = useRouter();
  const { session, isLoading, setFeedback } = useWorkoutSession(sessionId);

  if (isLoading || !session) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <Text>Loading...</Text>
      </View>
    );
  }

  const durationMinutes = session.endedAt
    ? Math.round((session.endedAt.getTime() - session.startedAt.getTime()) / 60000)
    : 0;

  const totalVolume = session.exercises.reduce(
    (sum, workoutExercise) =>
      sum + workoutExercise.sets.reduce((setSum, set) => setSum + set.weight * set.reps, 0),
    0,
  );

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="p-5 pt-16">
      <Text className="mb-1 text-2xl font-bold">Workout Complete</Text>
      <Text className="mb-6 text-[#757575]">{session.muscleGroupNames.join(' + ')}</Text>

      <Text className="mb-1 text-lg">Duration: {durationMinutes} min</Text>
      <Text className="mb-6 text-lg">Total volume: {totalVolume} kg</Text>

      <Text className="mb-2 text-lg font-semibold">Exercises</Text>
      {session.exercises.map((workoutExercise) => (
        <View key={workoutExercise.id} className="mb-4">
          <Text className="font-semibold">{workoutExercise.exercise.name}</Text>
          {workoutExercise.sets.map((set) => (
            <Text key={set.id} className="text-[#757575]">
              Set {set.setNumber}: {set.weight} kg x {set.reps} reps
            </Text>
          ))}
        </View>
      ))}

      <Text className="mb-2 text-lg font-semibold">How was this workout?</Text>
      <View className="mb-6 flex-row gap-3">
        {FEEDBACK_OPTIONS.map((option) => {
          const selected = session.feedback === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => setFeedback(option.value)}
              accessibilityLabel={option.label}
              className={`flex-1 items-center rounded-lg border p-3 active:opacity-80 ${
                selected ? 'border-[#6200EE] bg-[#EDE7F6]' : 'border-[#ddd]'
              }`}
            >
              <Text className="text-3xl">{option.emoji}</Text>
              <Text className={`mt-1 text-sm ${selected ? 'font-semibold text-[#6200EE]' : 'text-[#757575]'}`}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View className="mt-4">
        <Button title="Done" onPress={() => router.replace('/')} />
      </View>
    </ScrollView>
  );
}
