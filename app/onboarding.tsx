import { StatusBar } from 'expo-status-bar';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Text } from '@/components/ui/Text';
import { useFitnessLevelOptions, useGenderOptions, useGoalOptions } from '@/constants/enumOptions';
import { useOnboardingWizard } from '@/features/onboarding/hooks/useOnboardingWizard';
import { colors, spacing } from '@/theme/tokens';

export default function OnboardingScreen() {
  const { t } = useTranslation(['onboarding', 'common']);
  const wizard = useOnboardingWizard();
  const fitnessLevelOptions = useFitnessLevelOptions();
  const goalOptions = useGoalOptions();
  const genderOptions = useGenderOptions();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: 64, paddingBottom: spacing.xxxl }}>
        <Text variant="display" style={{ marginBottom: spacing.xs }}>
          {t('onboarding:title')}
        </Text>
        <Text variant="body" color="textSecondary" style={{ marginBottom: spacing.xl }}>
          {t('onboarding:subtitle')}
        </Text>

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

        <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.sm }}>
          {t('common:gender')}
        </Text>
        <View style={{ marginBottom: spacing.lg }}>
          <SegmentedControl options={genderOptions} value={wizard.profile.gender} onChange={wizard.setGender} />
        </View>

        <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.sm }}>
          {t('common:fitnessLevel')}
        </Text>
        <View style={{ marginBottom: spacing.lg }}>
          <SegmentedControl
            options={fitnessLevelOptions}
            value={wizard.profile.fitnessLevel}
            onChange={wizard.setFitnessLevel}
          />
        </View>

        <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.sm }}>
          {t('common:goal')}
        </Text>
        <View style={{ marginBottom: spacing.xl }}>
          <SegmentedControl options={goalOptions} value={wizard.profile.goal} onChange={wizard.setGoal} />
        </View>

        {wizard.submitError && (
          <Text color="danger" style={{ marginBottom: spacing.lg }}>
            {wizard.submitError}
          </Text>
        )}

        <Button
          label={wizard.isSubmitting ? t('common:saving') : t('onboarding:finish')}
          onPress={wizard.submit}
          disabled={wizard.isSubmitting}
        />
      </ScrollView>
    </View>
  );
}
