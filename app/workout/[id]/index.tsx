import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { useWorkoutSession } from '@/features/workout/hooks/useWorkoutSession';
import type { WorkoutExerciseWithDetails } from '@/features/workout/types';

export default function WorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessionId = Number(id);
  const router = useRouter();
  const { user } = useCurrentUser();
  const { session, isLoading, logSet, toggleCompleted, finish, swapExercise } = useWorkoutSession(
    sessionId,
    user?.id,
  );

  if (isLoading || !session) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <Text>Loading...</Text>
      </View>
    );
  }

  const isReadOnly = session.status === 'completed';

  async function handleFinish() {
    await finish();
    router.replace(`/workout/${sessionId}/summary`);
  }

  async function handleSwap(workoutExerciseId: number) {
    const result = await swapExercise(workoutExerciseId);
    if (!result.ok) {
      Alert.alert('Cannot swap exercise', result.reason);
    }
  }

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="p-5 pt-16">
      <Text className="mb-1 text-2xl font-bold">{session.muscleGroupNames.join(' + ')}</Text>
      <Text className="mb-6 text-[#757575]">
        {isReadOnly ? 'Completed workout' : 'In progress'}
      </Text>

      {session.exercises.map((workoutExercise) => (
        <ExerciseCard
          key={workoutExercise.id}
          workoutExercise={workoutExercise}
          readOnly={isReadOnly}
          onOpenDetail={() =>
            router.push(
              `/workout/${sessionId}/exercise/${workoutExercise.exerciseId}?workoutExerciseId=${workoutExercise.id}`,
            )
          }
          onLogSet={(weight, reps) => logSet(workoutExercise.id, weight, reps)}
          onToggleCompleted={(completed) => toggleCompleted(workoutExercise.id, completed)}
          onSwap={() => handleSwap(workoutExercise.id)}
        />
      ))}

      {!isReadOnly && (
        <View className="mt-2">
          <Button title="Finish Workout" onPress={handleFinish} />
        </View>
      )}
    </ScrollView>
  );
}

type ExerciseCardProps = {
  workoutExercise: WorkoutExerciseWithDetails;
  readOnly: boolean;
  onOpenDetail: () => void;
  onLogSet: (weight: number, reps: number) => void;
  onToggleCompleted: (completed: boolean) => void;
  onSwap: () => Promise<void>;
};

function ExerciseCard({
  workoutExercise,
  readOnly,
  onOpenDetail,
  onLogSet,
  onToggleCompleted,
  onSwap,
}: ExerciseCardProps) {
  const [weight, setWeight] = useState('');
  const [reps, setReps] = useState('');
  const [isSwapping, setIsSwapping] = useState(false);

  function handleAddSet() {
    const weightValue = Number(weight);
    const repsValue = Number(reps);
    if (!Number.isFinite(weightValue) || !Number.isFinite(repsValue)) return;
    onLogSet(weightValue, repsValue);
    setWeight('');
    setReps('');
  }

  async function handleSwap() {
    setIsSwapping(true);
    try {
      await onSwap();
    } finally {
      setIsSwapping(false);
    }
  }

  return (
    <View className="mb-5 rounded-lg border border-[#ddd] p-4">
      <Pressable onPress={onOpenDetail}>
        <Text className="mb-1 text-lg font-semibold text-[#6200EE]">
          {workoutExercise.exercise.name}
        </Text>
      </Pressable>
      <Text className="mb-3 text-[#757575]">
        Target: {workoutExercise.targetSets} sets x {workoutExercise.targetReps} reps
      </Text>

      {workoutExercise.sets.map((set) => (
        <Text key={set.id} className="mb-1 text-sm">
          Set {set.setNumber}: {set.weight} kg x {set.reps} reps
        </Text>
      ))}

      {!readOnly && (
        <>
          <View className="mt-2 flex-row gap-3">
            <View className="flex-1">
              <Input
                placeholder="Weight (kg)"
                value={weight}
                onChangeText={setWeight}
                keyboardType="numeric"
              />
            </View>
            <View className="flex-1">
              <Input placeholder="Reps" value={reps} onChangeText={setReps} keyboardType="numeric" />
            </View>
          </View>
          <View className="mb-3">
            <Button title="Add set" variant="secondary" onPress={handleAddSet} />
          </View>
          <Button
            title={workoutExercise.completed ? 'Completed' : 'Mark done'}
            variant={workoutExercise.completed ? 'secondary' : 'primary'}
            onPress={() => onToggleCompleted(!workoutExercise.completed)}
          />
          <View className="mt-3">
            <Button
              title={isSwapping ? 'Swapping...' : 'Machine busy / broken? Swap exercise'}
              variant="secondary"
              onPress={handleSwap}
              disabled={isSwapping}
            />
          </View>
        </>
      )}
    </View>
  );
}
