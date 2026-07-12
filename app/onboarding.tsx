import { ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Input } from '@/components/Input';
import { SegmentedControl } from '@/components/SegmentedControl';
import { useFitnessLevelOptions, useGenderOptions, useGoalOptions } from '@/constants/enumOptions';
import { useOnboardingWizard } from '@/features/onboarding/hooks/useOnboardingWizard';

export default function OnboardingScreen() {
  const { t } = useTranslation(['onboarding', 'common']);
  const wizard = useOnboardingWizard();
  const fitnessLevelOptions = useFitnessLevelOptions();
  const goalOptions = useGoalOptions();
  const genderOptions = useGenderOptions();

  return (
    <ScrollView className="flex-1 bg-white" contentContainerClassName="p-5 pt-16">
      <Text className="mb-1 text-2xl font-bold">{t('onboarding:title')}</Text>
      <Text className="mb-6 text-[#757575]">{t('onboarding:subtitle')}</Text>

      <Input
        label={t('common:firstName')}
        value={wizard.profile.firstName}
        onChangeText={wizard.setFirstName}
        error={wizard.profileErrors.firstName}
      />
      <Input
        label={t('common:lastName')}
        value={wizard.profile.lastName}
        onChangeText={wizard.setLastName}
        error={wizard.profileErrors.lastName}
      />
      <Input
        label={t('common:heightCm')}
        value={wizard.profile.heightCm}
        onChangeText={wizard.setHeightCm}
        error={wizard.profileErrors.heightCm}
      />
      <Input
        label={t('common:weightKg')}
        value={wizard.profile.weightKg}
        onChangeText={wizard.setWeightKg}
        error={wizard.profileErrors.weightKg}
      />
      <Input
        label={t('common:age')}
        value={wizard.profile.age}
        onChangeText={wizard.setAge}
        error={wizard.profileErrors.age}
        keyboardType="numeric"
      />

      <Text className="mb-2 text-sm font-semibold">{t('common:gender')}</Text>
      <View className="mb-6">
        <SegmentedControl options={genderOptions} value={wizard.profile.gender} onChange={wizard.setGender} />
      </View>

      <Text className="mb-2 text-sm font-semibold">{t('common:fitnessLevel')}</Text>
      <View className="mb-6">
        <SegmentedControl
          options={fitnessLevelOptions}
          value={wizard.profile.fitnessLevel}
          onChange={wizard.setFitnessLevel}
        />
      </View>

      <Text className="mb-2 text-sm font-semibold">{t('common:goal')}</Text>
      <View className="mb-8">
        <SegmentedControl options={goalOptions} value={wizard.profile.goal} onChange={wizard.setGoal} />
      </View>

      {wizard.submitError && <Text className="mb-4 text-[#B00020]">{wizard.submitError}</Text>}

      <Button
        title={wizard.isSubmitting ? t('common:saving') : t('onboarding:finish')}
        onPress={wizard.submit}
      />
    </ScrollView>
  );
}
