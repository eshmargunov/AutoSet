import { ScrollView, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { SegmentedControl } from '@/components/SegmentedControl';
import { useCurrentUser } from '@/features/profile/hooks/useCurrentUser';
import { useProfileEditor } from '@/features/profile/hooks/useProfileEditor';
import { useProfileStats } from '@/features/profile/hooks/useProfileStats';

const FITNESS_LEVEL_OPTIONS = [
  { value: 'beginner' as const, label: 'Beginner' },
  { value: 'intermediate' as const, label: 'Intermediate' },
  { value: 'advanced' as const, label: 'Advanced' },
];

const GOAL_OPTIONS = [
  { value: 'strength' as const, label: 'Strength' },
  { value: 'hypertrophy' as const, label: 'Muscle growth' },
  { value: 'endurance' as const, label: 'Endurance' },
];

const GOAL_LABELS: Record<string, string> = {
  strength: 'Strength',
  hypertrophy: 'Muscle growth',
  endurance: 'Endurance',
};

const LEVEL_LABELS: Record<string, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
};

export default function ProfileScreen() {
  const { user, isLoading, refetch } = useCurrentUser();
  const editor = useProfileEditor(user, refetch);
  const { totalWorkouts } = useProfileStats(user?.id);

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-white">
        <Text className="text-[#757575]">Loading...</Text>
      </View>
    );
  }

  if (!user) {
    return (
      <View className="flex-1 items-center justify-center bg-white p-5">
        <Text className="text-[#757575]">No profile found</Text>
      </View>
    );
  }

  if (editor.isEditing) {
    return (
      <ScrollView className="flex-1 bg-white" contentContainerClassName="p-5 pt-16">
        <Text className="mb-6 text-2xl font-bold">Edit profile</Text>

        <Input
          label="First name"
          value={editor.firstName}
          onChangeText={editor.setFirstName}
          error={editor.fieldErrors.firstName}
        />
        <Input
          label="Last name"
          value={editor.lastName}
          onChangeText={editor.setLastName}
          error={editor.fieldErrors.lastName}
        />
        <Input
          label="Height (cm)"
          value={editor.heightCm}
          onChangeText={editor.setHeightCm}
          error={editor.fieldErrors.heightCm}
          keyboardType="numeric"
        />
        <Input
          label="Weight (kg)"
          value={editor.weightKg}
          onChangeText={editor.setWeightKg}
          error={editor.fieldErrors.weightKg}
          keyboardType="numeric"
        />

        <Text className="mb-2 text-sm font-semibold">Fitness level</Text>
        <View className="mb-6">
          <SegmentedControl
            options={FITNESS_LEVEL_OPTIONS}
            value={editor.fitnessLevel}
            onChange={editor.setFitnessLevel}
          />
        </View>

        <Text className="mb-2 text-sm font-semibold">Goal</Text>
        <View className="mb-8">
          <SegmentedControl options={GOAL_OPTIONS} value={editor.goal} onChange={editor.setGoal} />
        </View>

        {editor.saveError && <Text className="mb-4 text-[#B00020]">{editor.saveError}</Text>}

        <View className="mb-3">
          <Button title={editor.isSaving ? 'Saving...' : 'Save'} onPress={editor.save} disabled={editor.isSaving} />
        </View>
        <Button title="Cancel" variant="secondary" onPress={editor.cancelEditing} disabled={editor.isSaving} />
      </ScrollView>
    );
  }

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="p-5 pt-16">
      <View className="mb-6 items-center">
        <View className="mb-3 h-20 w-20 items-center justify-center rounded-full bg-[#6200EE]">
          <Text className="text-2xl font-bold text-white">
            {user.firstName.charAt(0).toUpperCase()}
            {user.lastName.charAt(0).toUpperCase()}
          </Text>
        </View>
        <Text className="text-2xl font-bold">
          {user.firstName} {user.lastName}
        </Text>
      </View>

      <View className="mb-6 flex-row justify-around rounded-lg border border-[#eee] py-4">
        <View className="items-center">
          <Text className="text-xl font-bold">{totalWorkouts}</Text>
          <Text className="text-xs text-[#757575]">Workouts</Text>
        </View>
        <View className="items-center">
          <Text className="text-xl font-bold">{user.heightCm}</Text>
          <Text className="text-xs text-[#757575]">Height (cm)</Text>
        </View>
        <View className="items-center">
          <Text className="text-xl font-bold">{user.weightKg}</Text>
          <Text className="text-xs text-[#757575]">Weight (kg)</Text>
        </View>
      </View>

      <View className="mb-8">
        <View className="flex-row justify-between border-b border-[#eee] py-3">
          <Text className="text-[#757575]">Fitness level</Text>
          <Text className="font-semibold">{LEVEL_LABELS[user.fitnessLevel]}</Text>
        </View>
        <View className="flex-row justify-between border-b border-[#eee] py-3">
          <Text className="text-[#757575]">Goal</Text>
          <Text className="font-semibold">{GOAL_LABELS[user.goal]}</Text>
        </View>
      </View>

      <Button title="Edit profile" onPress={editor.startEditing} />
    </ScrollView>
  );
}
