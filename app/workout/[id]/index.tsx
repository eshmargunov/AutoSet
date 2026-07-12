import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import type { User } from '@/features/profile/types';
import type { WorkoutFeedback } from '@/features/workout/api';
import { useLastWorkoutFeedback } from '@/features/workout/hooks/useLastWorkoutFeedback';
import { useWorkoutSession } from '@/features/workout/hooks/useWorkoutSession';
import type { WorkoutExerciseWithDetails } from '@/features/workout/types';
import { estimateStartingWeightKg } from '@/features/workout/weightEstimation';
import { translateMuscleGroupNames } from '@/i18n';

export default function WorkoutScreen() {
  const { t } = useTranslation(['workout', 'common', 'muscleGroups']);
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessionId = Number(id);
  const router = useRouter();
  const { user } = useCurrentUser();
  const { session, isLoading, logSet, toggleCompleted, finish, swapExercise } = useWorkoutSession(
    sessionId,
    user?.id,
  );
  const lastFeedback = useLastWorkoutFeedback(user?.id);

  if (isLoading || !session) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <Text>{t('common:loading')}</Text>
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
      Alert.alert(t('workout:cannotSwapTitle'), result.reason);
    }
  }

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="p-5 pt-16">
      <Text className="mb-1 text-2xl font-bold">
        {translateMuscleGroupNames(t, session.muscleGroupNames)}
      </Text>
      <Text className="mb-6 text-[#757575]">
        {isReadOnly ? t('workout:completedWorkout') : t('workout:inProgress')}
      </Text>

      {session.exercises.map((workoutExercise) => (
        <ExerciseCard
          key={workoutExercise.id}
          workoutExercise={workoutExercise}
          user={user}
          lastFeedback={lastFeedback}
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
          <Button title={t('workout:finishWorkout')} onPress={handleFinish} />
        </View>
      )}
    </ScrollView>
  );
}

type ExerciseCardProps = {
  workoutExercise: WorkoutExerciseWithDetails;
  user: User | null;
  lastFeedback: WorkoutFeedback | null;
  readOnly: boolean;
  onOpenDetail: () => void;
  onLogSet: (weight: number, reps: number) => void;
  onToggleCompleted: (completed: boolean) => void;
  onSwap: () => Promise<void>;
};

// Prefill: repeat the last logged set's weight (most reliable signal once
// one exists), otherwise fall back to a rough estimate from the user's
// height/weight/fitness level, autoregulated by how the user's last
// completed workout felt (see estimateStartingWeightKg). Always just a
// starting point — the field stays freely editable.
function initialWeight(
  workoutExercise: WorkoutExerciseWithDetails,
  user: User | null,
  lastFeedback: WorkoutFeedback | null,
): string {
  const lastSet = workoutExercise.sets[workoutExercise.sets.length - 1];
  if (lastSet) return String(lastSet.weight);
  if (!user) return '';
  const estimate = estimateStartingWeightKg(workoutExercise.exercise, user, lastFeedback);
  return estimate > 0 ? String(estimate) : '';
}

function ExerciseCard({
  workoutExercise,
  user,
  lastFeedback,
  readOnly,
  onOpenDetail,
  onLogSet,
  onToggleCompleted,
  onSwap,
}: ExerciseCardProps) {
  const { t } = useTranslation(['workout', 'common', 'exercises']);
  const [weight, setWeight] = useState(() => initialWeight(workoutExercise, user, lastFeedback));
  const [reps, setReps] = useState('');
  const [isSwapping, setIsSwapping] = useState(false);

  function handleAddSet() {
    const weightValue = Number(weight);
    const repsValue = Number(reps);
    if (!Number.isFinite(weightValue) || !Number.isFinite(repsValue)) return;
    onLogSet(weightValue, repsValue);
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
      <View className="mb-1 flex-row items-start justify-between">
        <Pressable onPress={onOpenDetail} className="flex-1 pr-2">
          <Text className="text-lg font-semibold text-[#6200EE]">
            {t(`exercises:${workoutExercise.exercise.id}`, {
              defaultValue: workoutExercise.exercise.name,
            })}
          </Text>
        </Pressable>
        {!readOnly && (
          <Pressable
            onPress={handleSwap}
            disabled={isSwapping}
            accessibilityLabel={t('workout:swapAccessibility')}
            hitSlop={8}
            className={`active:opacity-60 ${isSwapping ? 'opacity-50' : ''}`}
          >
            <Text className="text-lg leading-none text-[#757575]">⟳</Text>
          </Pressable>
        )}
      </View>
      <Text className="mb-3 text-[#757575]">
        {t('workout:targetPrefix')} {t('workout:setsCount', { count: workoutExercise.targetSets })} x{' '}
        {t('workout:repsCount', { count: workoutExercise.targetReps })}
      </Text>

      {workoutExercise.sets.map((set) => (
        <Text key={set.id} className="mb-1 text-sm">
          {t('workout:setLinePrefix', { number: set.setNumber })} {set.weight} {t('common:kg')} x{' '}
          {t('workout:repsCount', { count: set.reps })}
        </Text>
      ))}

      {!readOnly && (
        <>
          <View className="mt-2 flex-row items-start gap-3">
            <View className="flex-1">
              <Input
                placeholder={t('workout:weightPlaceholder')}
                value={weight}
                onChangeText={setWeight}
                keyboardType="numeric"
              />
            </View>
            <View className="flex-1">
              <Input
                placeholder={t('workout:repsPlaceholder')}
                value={reps}
                onChangeText={setReps}
                keyboardType="numeric"
              />
            </View>
            <Pressable
              onPress={handleAddSet}
              accessibilityLabel={t('workout:addSetAccessibility')}
              className="mb-4 h-[46px] w-[46px] items-center justify-center rounded-lg bg-[#6200EE] active:opacity-80"
            >
              <Text className="text-2xl font-bold leading-none text-white">+</Text>
            </Pressable>
          </View>
          <Button
            title={workoutExercise.completed ? t('workout:completed') : t('workout:markDone')}
            variant={workoutExercise.completed ? 'secondary' : 'primary'}
            onPress={() => onToggleCompleted(!workoutExercise.completed)}
          />
        </>
      )}
    </View>
  );
}
