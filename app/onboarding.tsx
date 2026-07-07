import { ScrollView, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Input } from '@/components/Input';
import { SegmentedControl } from '@/components/SegmentedControl';
import { DAYS_OF_WEEK } from '@/constants/days';
import { useOnboardingWizard } from '@/features/onboarding/hooks/useOnboardingWizard';

const FITNESS_LEVEL_OPTIONS = [
  { value: 'beginner' as const, label: 'Beginner' },
  { value: 'intermediate' as const, label: 'Intermediate' },
  { value: 'advanced' as const, label: 'Advanced' },
];

export default function OnboardingScreen() {
  const wizard = useOnboardingWizard();

  if (wizard.step === 1) {
    return (
      <ScrollView className="flex-1 bg-white" contentContainerClassName="p-5 pt-16">
        <Text className="mb-1 text-2xl font-bold">Tell us about yourself</Text>
        <Text className="mb-6 text-[#757575]">Step 1 of 2</Text>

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
        <View className="mb-8">
          <SegmentedControl
            options={FITNESS_LEVEL_OPTIONS}
            value={wizard.profile.fitnessLevel}
            onChange={wizard.setFitnessLevel}
          />
        </View>

        <Button title="Next" onPress={wizard.goToSchedule} />
      </ScrollView>
    );
  }

  const musclesForSelectedDay = wizard.scheduleByDay[wizard.selectedDay];

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="p-5 pt-16">
      <Text className="mb-1 text-2xl font-bold">Your weekly schedule</Text>
      <Text className="mb-6 text-[#757575]">
        Step 2 of 2 — pick which muscle groups you train on each day
      </Text>

      <View className="mb-5 flex-row flex-wrap gap-2">
        {DAYS_OF_WEEK.map((day) => (
          <Chip
            key={day.value}
            label={day.label}
            selected={wizard.selectedDay === day.value}
            badge={wizard.daysWithSelections.has(day.value)}
            onPress={() => wizard.setSelectedDay(day.value)}
          />
        ))}
      </View>

      <View className="mb-6 flex-row flex-wrap gap-2">
        {wizard.muscleGroups.map((group) => (
          <Chip
            key={group.id}
            label={group.name}
            selected={musclesForSelectedDay.includes(group.id)}
            onPress={() => wizard.toggleMuscleGroup(wizard.selectedDay, group.id)}
          />
        ))}
      </View>

      {wizard.scheduleError && (
        <Text className="mb-4 text-[#B00020]">{wizard.scheduleError}</Text>
      )}
      {wizard.submitError && <Text className="mb-4 text-[#B00020]">{wizard.submitError}</Text>}

      <View className="flex-row gap-3">
        <View className="flex-1">
          <Button title="Back" variant="secondary" onPress={wizard.goBackToProfile} />
        </View>
        <View className="flex-1">
          <Button
            title={wizard.isSubmitting ? 'Saving...' : 'Finish'}
            onPress={wizard.submit}
          />
        </View>
      </View>
    </ScrollView>
  );
}
