import { StatusBar } from 'expo-status-bar';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { DateField } from '@/components/ui/DateField';
import { Input } from '@/components/ui/Input';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Text } from '@/components/ui/Text';
import { useFitnessLevelOptions, useGenderOptions, useGoalOptions } from '@/constants/enumOptions';
import { ONBOARDING_TOTAL_STEPS, useOnboardingWizard } from '@/features/onboarding/hooks/useOnboardingWizard';
import { colors, radii, spacing } from '@/theme/tokens';

const MIN_BIRTH_DATE = new Date(new Date().getFullYear() - 100, 0, 1);

export default function OnboardingScreen() {
  const { t, i18n } = useTranslation(['onboarding', 'common']);
  const wizard = useOnboardingWizard();
  const fitnessLevelOptions = useFitnessLevelOptions();
  const goalOptions = useGoalOptions();
  const genderOptions = useGenderOptions();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: 64, paddingBottom: spacing.xxxl }}>
        <StepDots step={wizard.step} total={ONBOARDING_TOTAL_STEPS} />

        {wizard.step === 1 ? (
          <>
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
              keyboardType="decimal-pad"
            />
            <Input
              label={t('common:weightKg')}
              value={wizard.profile.weightKg}
              onChangeText={wizard.setWeightKg}
              error={wizard.profileErrors.weightKg}
              keyboardType="decimal-pad"
            />
            <DateField
              label={t('common:birthDate')}
              value={wizard.profile.birthDate}
              onChange={wizard.setBirthDate}
              error={wizard.profileErrors.birthDate}
              maximumDate={new Date()}
              minimumDate={MIN_BIRTH_DATE}
              formatValue={(date) => date.toLocaleDateString(i18n.language)}
            />

            <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.sm }}>
              {t('common:gender')}
            </Text>
            <View style={{ marginBottom: spacing.xl }}>
              <SegmentedControl options={genderOptions} value={wizard.profile.gender} onChange={wizard.setGender} />
            </View>

            <Button label={t('onboarding:next')} onPress={wizard.goNext} />
          </>
        ) : wizard.step === 2 ? (
          <>
            <Text variant="display" style={{ marginBottom: spacing.xs }}>
              {t('onboarding:step2Title')}
            </Text>
            <Text variant="body" color="textSecondary" style={{ marginBottom: spacing.xl }}>
              {t('onboarding:step2Subtitle')}
            </Text>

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
            <View style={{ marginTop: spacing.md }}>
              <Button
                label={t('onboarding:back')}
                onPress={wizard.goBack}
                variant="ghost"
                disabled={wizard.isSubmitting}
              />
            </View>
          </>
        ) : (
          <ExplainerCard
            cardIndex={wizard.step - 3}
            isLast={wizard.step === ONBOARDING_TOTAL_STEPS}
            onContinue={wizard.continueFromExplainer}
          />
        )}
      </ScrollView>
    </View>
  );
}

// One of the 4 read-only "how it works" cards shown after the profile form —
// see useOnboardingWizard's ONBOARDING_TOTAL_STEPS comment for why these
// exist. cardIndex is 0-based (step 3 -> index 0, ... step 6 -> index 3).
function ExplainerCard({
  cardIndex,
  isLast,
  onContinue,
}: {
  cardIndex: number;
  isLast: boolean;
  onContinue: () => void;
}) {
  const { t } = useTranslation('onboarding');
  const keys = EXPLAINER_KEYS[cardIndex];

  return (
    <>
      <View
        style={{
          width: 80,
          height: 80,
          borderRadius: radii.pill,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.primaryMuted,
          marginBottom: spacing.xl,
        }}
      >
        <Text style={{ fontSize: 36 }}>{t(keys.emoji)}</Text>
      </View>

      <Text variant="display" style={{ marginBottom: spacing.md }}>
        {t(keys.title)}
      </Text>
      <Text variant="body" color="textSecondary" style={{ marginBottom: spacing.xl }}>
        {t(keys.body)}
      </Text>

      <Button label={isLast ? t('getStarted') : t('next')} onPress={onContinue} />
    </>
  );
}

// Explicit literal keys (rather than a template-string lookup) so this stays
// type-checked against onboarding.json's closed key set.
const EXPLAINER_KEYS = [
  { emoji: 'explainer1Emoji', title: 'explainer1Title', body: 'explainer1Body' },
  { emoji: 'explainer2Emoji', title: 'explainer2Title', body: 'explainer2Body' },
  { emoji: 'explainer3Emoji', title: 'explainer3Title', body: 'explainer3Body' },
  { emoji: 'explainer4Emoji', title: 'explainer4Title', body: 'explainer4Body' },
] as const;

function StepDots({ step, total }: { step: number; total: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: spacing.xs, marginBottom: spacing.xl }}>
      {Array.from({ length: total }, (_, i) => i + 1).map((dot) => (
        <View
          key={dot}
          style={{
            flex: 1,
            height: 4,
            borderRadius: radii.pill,
            backgroundColor: dot <= step ? colors.primary : colors.border,
          }}
        />
      ))}
    </View>
  );
}
