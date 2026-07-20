import { StatusBar } from 'expo-status-bar';
import { useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { BarbellIcon } from '@/components/ui/BarbellIcon';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { DateField } from '@/components/ui/DateField';
import { InfoIcon } from '@/components/ui/InfoIcon';
import { Input } from '@/components/ui/Input';
import { NumericStepper } from '@/components/ui/NumericStepper';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Text } from '@/components/ui/Text';
import { useFitnessLevelOptions, useGenderOptions, useGoalOptions } from '@/constants/enumOptions';
import { ONBOARDING_FORM_STEPS, useOnboardingWizard } from '@/features/onboarding/hooks/useOnboardingWizard';
import { useEquipmentSelection } from '@/features/profile/hooks/useEquipmentSelection';
import { MAX_HEIGHT_CM, MAX_WEIGHT_KG } from '@/features/profile/validation';
import { setAppLanguage, type SupportedLanguage } from '@/i18n';
import { colors, radii, spacing } from '@/theme/tokens';

const MIN_BIRTH_DATE = new Date(new Date().getFullYear() - 100, 0, 1);
const MIN_HEIGHT_CM = 120;
const MIN_WEIGHT_KG = 30;
const HEIGHT_STEP = 1;
const WEIGHT_STEP = 0.5;
const DEFAULT_HEIGHT_CM = 175;
const DEFAULT_WEIGHT_KG = 75;

export default function OnboardingScreen() {
  const { t, i18n } = useTranslation(['onboarding', 'common', 'enums']);
  const wizard = useOnboardingWizard();
  const fitnessLevelOptions = useFitnessLevelOptions();
  const goalOptions = useGoalOptions();
  const genderOptions = useGenderOptions();

  if (wizard.phase === 'welcome') {
    return <WelcomeScreen onBegin={wizard.beginForm} />;
  }

  if (wizard.step >= 4) {
    return <ExplainerCarousel onFinish={wizard.finishOnboarding} />;
  }

  if (wizard.step === 3) {
    return <EquipmentStep userId={wizard.user?.id} onNext={wizard.finishEquipmentStep} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: 64, paddingBottom: spacing.xxxl }}>
        <StepDots step={wizard.step} total={ONBOARDING_FORM_STEPS} />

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
            <View style={{ marginBottom: spacing.lg }}>
              <NumericStepper
                label={t('common:heightCm')}
                value={Number(wizard.profile.heightCm) || DEFAULT_HEIGHT_CM}
                min={MIN_HEIGHT_CM}
                max={MAX_HEIGHT_CM}
                step={HEIGHT_STEP}
                onChange={(n) => wizard.setHeightCm(String(n))}
              />
            </View>
            <View style={{ marginBottom: spacing.lg }}>
              <NumericStepper
                label={t('common:weightKg')}
                value={Number(wizard.profile.weightKg) || DEFAULT_WEIGHT_KG}
                min={MIN_WEIGHT_KG}
                max={MAX_WEIGHT_KG}
                step={WEIGHT_STEP}
                onChange={(n) => wizard.setWeightKg(String(n))}
              />
            </View>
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
        ) : (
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
              <HintRow text={t(`enums:fitnessLevelHint.${wizard.profile.fitnessLevel}`)} />
            </View>

            <Text variant="caption" color="textSecondary" style={{ marginBottom: spacing.sm }}>
              {t('common:goal')}
            </Text>
            <View style={{ marginBottom: spacing.xl }}>
              <SegmentedControl options={goalOptions} value={wizard.profile.goal} onChange={wizard.setGoal} />
              <HintRow text={t(`enums:goalHint.${wizard.profile.goal}`)} />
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
        )}
      </ScrollView>
    </View>
  );
}

// Small "what this choice does" caption under a level/goal segment — see the
// design audit's rationale: these two fields directly steer the selection
// algorithm (level penalizes advanced movements, goal shifts the compound/
// isolation balance) but were previously picked blind.
function HintRow({ text }: { text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs, marginTop: spacing.sm }}>
      <View style={{ marginTop: 2 }}>
        <InfoIcon size={15} color={colors.textTertiary} />
      </View>
      <Text variant="caption" color="textTertiary" style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}

// Third onboarding step, shown right after the profile is saved — needs a
// real userId (equipment rows key off it), so it can only run once step 2's
// submit has created the user. Reuses the same useEquipmentSelection hook
// as the profile screen's standalone equipment picker (app/profile/
// equipment.tsx): a user who hasn't touched anything yet has no
// user_equipment rows, which buildWorkoutContext treats as "everything
// available," so this starts fully checked to match, and doubles as an
// implicit "skip" if the user just taps Next.
function EquipmentStep({ userId, onNext }: { userId: number | undefined; onNext: () => void }) {
  const { t } = useTranslation(['onboarding', 'common', 'equipment']);
  const equipment = useEquipmentSelection(userId);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingTop: 64, paddingBottom: spacing.xxxl }}>
        <StepDots step={3} total={ONBOARDING_FORM_STEPS} />

        <Text variant="display" style={{ marginBottom: spacing.xs }}>
          {t('onboarding:step3Title')}
        </Text>
        <Text variant="body" color="textSecondary" style={{ marginBottom: spacing.xl }}>
          {t('onboarding:step3Subtitle')}
        </Text>

        {!equipment.isLoading && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.xl }}>
            {equipment.options.map((value) => (
              <Chip
                key={value}
                label={t(`equipment:${value}`, { defaultValue: value })}
                selected={equipment.selected.has(value)}
                onPress={() => equipment.toggle(value)}
              />
            ))}
          </View>
        )}

        <Button label={t('onboarding:next')} onPress={onNext} />
      </ScrollView>
    </View>
  );
}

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

// Sells the "auto-picks everything" value proposition before the form wall,
// and lets the user pick a language first — the first thing a brand-new user
// needs, before anything else asks them for input.
function WelcomeScreen({ onBegin }: { onBegin: () => void }) {
  const { t } = useTranslation(['onboarding', 'common']);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
        padding: spacing.lg,
        paddingTop: 64,
        paddingBottom: spacing.xxxl,
        justifyContent: 'space-between',
      }}
    >
      <StatusBar style="light" />

      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
        <LanguageToggle />
      </View>

      <View style={{ alignItems: 'center' }}>
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: radii.card,
            backgroundColor: colors.primary,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: spacing.xl,
          }}
        >
          <BarbellIcon size={28} color={colors.onPrimary} />
        </View>
        <Text variant="display" style={{ textAlign: 'center', marginBottom: spacing.md }}>
          {t('onboarding:welcomeTitle')}
        </Text>
        <Text variant="body" color="textSecondary" style={{ textAlign: 'center' }}>
          {t('onboarding:welcomeSubtitle')}
        </Text>
      </View>

      <Button label={t('onboarding:welcomeCta')} onPress={onBegin} />
    </View>
  );
}

const LANGUAGES: SupportedLanguage[] = ['ru', 'en'];

function LanguageToggle() {
  const { i18n } = useTranslation();

  return (
    <View
      style={{
        flexDirection: 'row',
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: radii.pill,
        overflow: 'hidden',
      }}
    >
      {LANGUAGES.map((lang) => {
        const active = i18n.language === lang;
        return (
          <Pressable
            key={lang}
            onPress={() => setAppLanguage(lang)}
            style={{
              minWidth: 44,
              minHeight: 44,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: spacing.md,
              backgroundColor: active ? colors.primary : 'transparent',
            }}
          >
            <Text
              variant="caption"
              color={active ? 'onPrimary' : 'textSecondary'}
              style={{ fontWeight: '600' }}
            >
              {lang.toUpperCase()}
            </Text>
          </Pressable>
        );
      })}
    </View>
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

// Single swipeable carousel replacing the old 4 full-screen taps — see the
// design audit's rationale: 4 sequential screens right after the form felt
// like a long tutorial, and reusing the form's 6-dot scale for them made the
// tutorial read as more form to fill in. This carousel keeps its own slide
// index entirely locally; the wizard hook only needs a single "done" callback
// for the last slide.
function ExplainerCarousel({ onFinish }: { onFinish: () => void }) {
  const { t } = useTranslation('onboarding');
  const { width } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const isLast = activeIndex === EXPLAINER_KEYS.length - 1;

  function goToIndex(index: number) {
    scrollRef.current?.scrollTo({ x: index * width, animated: true });
    setActiveIndex(index);
  }

  function handleMomentumScrollEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    setActiveIndex(Math.round(event.nativeEvent.contentOffset.x / width));
  }

  function handleNextPress() {
    if (isLast) {
      onFinish();
      return;
    }
    goToIndex(activeIndex + 1);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: 64, paddingBottom: spacing.xxxl }}>
      <StatusBar style="light" />

      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        style={{ flex: 1 }}
      >
        {EXPLAINER_KEYS.map((keys, index) => (
          <View
            key={index}
            style={{ width, alignItems: 'center', justifyContent: 'center', padding: spacing.xl }}
          >
            <View
              style={{
                width: 84,
                height: 84,
                borderRadius: radii.pill,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.primaryMuted,
                marginBottom: spacing.xl,
              }}
            >
              <Text style={{ fontSize: 38 }}>{t(keys.emoji)}</Text>
            </View>

            <Text variant="display" style={{ textAlign: 'center', marginBottom: spacing.md }}>
              {t(keys.title)}
            </Text>
            <Text variant="body" color="textSecondary" style={{ textAlign: 'center' }}>
              {t(keys.body)}
            </Text>
          </View>
        ))}
      </ScrollView>

      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'center',
          alignItems: 'center',
          marginBottom: spacing.xl,
        }}
      >
        {EXPLAINER_KEYS.map((_, index) => (
          <Pressable
            key={index}
            onPress={() => goToIndex(index)}
            hitSlop={16}
            style={{ padding: spacing.xs }}
            accessibilityLabel={`${index + 1}`}
          >
            <View
              style={{
                width: index === activeIndex ? 20 : 6,
                height: 6,
                borderRadius: radii.pill,
                backgroundColor: index === activeIndex ? colors.primary : colors.border,
              }}
            />
          </Pressable>
        ))}
      </View>

      <View style={{ paddingHorizontal: spacing.lg }}>
        <Button label={isLast ? t('getStarted') : t('next')} onPress={handleNextPress} />
      </View>
    </View>
  );
}
