import { ScrollView, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { SegmentedControl } from '@/components/SegmentedControl';
import { useOnboardingWizard } from '@/features/onboarding/hooks/useOnboardingWizard';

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

export default function OnboardingScreen() {
  const wizard = useOnboardingWizard();

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="p-5 pt-16">
      <Text className="mb-1 text-2xl font-bold">Tell us about yourself</Text>
      <Text className="mb-6 text-[#757575]">This helps us tailor your workouts</Text>

      <Input
        label="First name"
        value={wizard.profile.firstName}
        onChangeText={wizard.setFirstName}
        error={wizard.profileErrors.firstName}
      />
      <Input
        label="Last name"
        value={wizard.profile.lastName}
        onChangeText={wizard.setLastName}
        error={wizard.profileErrors.lastName}
      />
      <Input
        label="Height (cm)"
        value={wizard.profile.heightCm}
        onChangeText={wizard.setHeightCm}
        error={wizard.profileErrors.heightCm}
      />
      <Input
        label="Weight (kg)"
        value={wizard.profile.weightKg}
        onChangeText={wizard.setWeightKg}
        error={wizard.profileErrors.weightKg}
      />

      <Text className="mb-2 text-sm font-semibold">Fitness level</Text>
      <View className="mb-6">
        <SegmentedControl
          options={FITNESS_LEVEL_OPTIONS}
          value={wizard.profile.fitnessLevel}
          onChange={wizard.setFitnessLevel}
        />
      </View>

      <Text className="mb-2 text-sm font-semibold">Goal</Text>
      <View className="mb-8">
        <SegmentedControl
          options={GOAL_OPTIONS}
          value={wizard.profile.goal}
          onChange={wizard.setGoal}
        />
      </View>

      {wizard.submitError && <Text className="mb-4 text-[#B00020]">{wizard.submitError}</Text>}

      <Button title={wizard.isSubmitting ? 'Saving...' : 'Finish'} onPress={wizard.submit} />
    </ScrollView>
  );
}
