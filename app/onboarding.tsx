import { Image, type ImageSource } from 'expo-image';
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

import { Button } from '@/components/ui/Button';
import { Callout } from '@/components/ui/Callout';
import { CloseIcon } from '@/components/ui/CloseIcon';
import { DateField } from '@/components/ui/DateField';
import { IconButton } from '@/components/ui/IconButton';
import { InfoIcon } from '@/components/ui/InfoIcon';
import { Input } from '@/components/ui/Input';
import { NumericControl } from '@/components/ui/NumericControl';
import { Screen } from '@/components/ui/Screen';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Text } from '@/components/ui/Text';
import { useFitnessLevelOptions, useGenderOptions, useGoalOptions } from '@/constants/enumOptions';
import { ONBOARDING_FORM_STEPS, useOnboardingWizard } from '@/features/onboarding/hooks/useOnboardingWizard';
import { EquipmentPicker } from '@/features/profile/components/EquipmentPicker';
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
    <Screen variant="pushed" scroll contentContainerStyle={{ paddingTop: spacing.xl, paddingBottom: spacing.xxxl }}>
      <StepDots step={wizard.step} total={ONBOARDING_FORM_STEPS} />

      {wizard.step === 1 ? (
        <>
          <Text variant="pageTitle">{t('onboarding:title')}</Text>
          <Text variant="body" color="textSecondary" style={{ marginTop: spacing.sm, marginBottom: spacing.xl }}>
            {t('onboarding:subtitle')}
          </Text>

          <Input
            label={t('common:firstName')}
            value={wizard.profile.firstName}
            onChangeText={wizard.setFirstName}
            error={wizard.profileErrors.firstName}
          />

          <View style={{ flexDirection: 'row', gap: spacing.md, marginBottom: spacing.lg }}>
            <LabeledStepper
              label={t('common:heightCm')}
              value={Number(wizard.profile.heightCm) || DEFAULT_HEIGHT_CM}
              min={MIN_HEIGHT_CM}
              max={MAX_HEIGHT_CM}
              step={HEIGHT_STEP}
              onChange={(n) => wizard.setHeightCm(String(n))}
            />
            <LabeledStepper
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

          <SectionHeader label={t('common:gender')} />
          <View style={{ marginBottom: spacing.xl }}>
            <SegmentedControl options={genderOptions} value={wizard.profile.gender} onChange={wizard.setGender} />
          </View>

          <Button label={t('onboarding:next')} onPress={wizard.goNext} />
        </>
      ) : (
        <>
          <Text variant="pageTitle">{t('onboarding:step2Title')}</Text>
          <Text variant="body" color="textSecondary" style={{ marginTop: spacing.sm, marginBottom: spacing.xl }}>
            {t('onboarding:step2Subtitle')}
          </Text>

          <SectionHeader label={t('common:fitnessLevel')} />
          <View style={{ marginBottom: spacing.lg }}>
            <ChoiceCardGroup
              options={fitnessLevelOptions}
              value={wizard.profile.fitnessLevel}
              onChange={wizard.setFitnessLevel}
            />
            <HintRow text={t(`enums:fitnessLevelHint.${wizard.profile.fitnessLevel}`)} />
          </View>

          <SectionHeader label={t('common:goal')} />
          <View style={{ marginBottom: spacing.xl }}>
            <SegmentedControl options={goalOptions} value={wizard.profile.goal} onChange={wizard.setGoal} />
            <HintRow text={t(`enums:goalHint.${wizard.profile.goal}`)} />
          </View>

          {wizard.submitError && (
            <Callout tone="danger" style={{ marginBottom: spacing.lg }}>
              {wizard.submitError}
            </Callout>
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
    </Screen>
  );
}

// Caption above a bare NumericControl (compact, no internal `label`) rather
// than passing the label into NumericControl itself — the existing
// common:heightCm/weightKg strings ("Height (cm)"/"Рост (см)") are too long
// to share a single row with the −/value/+ cluster at half screen width
// (two side by side, per 02_onboarding_profile.html); stacked as its own
// Text above, a long label just wraps instead of overflowing the row.
function LabeledStepper({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <View style={{ flex: 1 }}>
      <Text variant="caption" color="textTertiary" style={{ marginBottom: spacing.xs }}>
        {label}
      </Text>
      <NumericControl value={value} min={min} max={max} step={step} onChange={onChange} />
    </View>
  );
}

type ChoiceOption<T extends string> = { value: T; label: string };

// Vertical radio-card list (04_onboarding_training.html's fitness-level
// choice cards) — selected state uses a neutral raised surface + border, not
// a primary fill (HANDOFF.md §4/§5), same rule EquipmentPicker's rows
// follow. Goal stays on SegmentedControl (matches the mockup's horizontal
// segmented control for that field) — only fitness level moves to cards,
// since its options carry enough explanatory weight to want a full row each.
function ChoiceCardGroup<T extends string>({
  options,
  value,
  onChange,
}: {
  options: ChoiceOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={{ gap: spacing.sm }} accessibilityRole="radiogroup">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              minHeight: 44,
              paddingVertical: spacing.md,
              paddingHorizontal: spacing.md + 3,
              borderRadius: radii.card - 2,
              backgroundColor: selected ? colors.surfaceRaised : colors.surface,
              borderWidth: 1,
              borderColor: selected ? colors.textTertiary : 'transparent',
            }}
          >
            <Text variant="bodyStrong">{option.label}</Text>
            <ChoiceDot selected={selected} />
          </Pressable>
        );
      })}
    </View>
  );
}

function ChoiceDot({ selected }: { selected: boolean }) {
  return (
    <View
      style={{
        width: 18,
        height: 18,
        borderRadius: 9,
        borderWidth: 1.5,
        borderColor: selected ? colors.textPrimary : colors.textTertiary,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {selected && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.textPrimary }} />}
    </View>
  );
}

// Small "what this choice does" caption under a level/goal choice group —
// see the design audit's rationale: these two fields directly steer the
// selection algorithm (level penalizes advanced movements, goal shifts the
// compound/isolation balance) but were previously picked blind.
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

  return (
    <Screen variant="pushed" scroll contentContainerStyle={{ paddingTop: spacing.xl, paddingBottom: spacing.xxxl }}>
      <StepDots step={3} total={ONBOARDING_FORM_STEPS} />

      <Text variant="pageTitle">{t('onboarding:step3Title')}</Text>
      <Text variant="body" color="textSecondary" style={{ marginTop: spacing.sm, marginBottom: spacing.xl }}>
        {t('onboarding:step3Subtitle')}
      </Text>

      <View style={{ marginBottom: spacing.xl }}>
        <EquipmentPicker userId={userId} />
      </View>

      <Button label={t('onboarding:next')} onPress={onNext} />
    </Screen>
  );
}

function StepDots({ step, total }: { step: number; total: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xl }}>
      {Array.from({ length: total }, (_, i) => i + 1).map((dot) => (
        <View
          key={dot}
          style={{
            flex: 1,
            height: 3,
            borderRadius: radii.pill,
            backgroundColor: dot <= step ? colors.primary : colors.border,
          }}
        />
      ))}
    </View>
  );
}

// Same mint-accent illustration set as the explainer carousel, trimmed the
// same way (see EXPLAINER_KEYS above) — the welcome screen's own hero shot,
// shown once before the form wall.
const WELCOME_HERO_IMAGE: ImageSource = require('../assets/onboarding/welcome-hero.webp');
const WELCOME_HERO_ASPECT_RATIO = 1.1704;

// Sells the "auto-picks everything" value proposition before the form wall,
// and lets the user pick a language first — the first thing a brand-new user
// needs, before anything else asks them for input.
function WelcomeScreen({ onBegin }: { onBegin: () => void }) {
  const { t } = useTranslation(['onboarding', 'common']);

  return (
    <Screen variant="pushed">
      <View style={{ flex: 1, justifyContent: 'space-between', paddingBottom: spacing.lg }}>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <LanguageToggle />
        </View>

        <View style={{ alignItems: 'center' }}>
          <Image
            source={WELCOME_HERO_IMAGE}
            style={{ width: 240, aspectRatio: WELCOME_HERO_ASPECT_RATIO, marginBottom: spacing.xl }}
            contentFit="contain"
          />
          <Text variant="display" style={{ textAlign: 'center', marginBottom: spacing.md }}>
            {t('onboarding:welcomeTitle')}
          </Text>
          <Text variant="body" color="textSecondary" style={{ textAlign: 'center' }}>
            {t('onboarding:welcomeSubtitle')}
          </Text>
        </View>

        <View>
          <Button label={t('onboarding:welcomeCta')} onPress={onBegin} />
          <Text variant="caption" color="textTertiary" style={{ textAlign: 'center', marginTop: spacing.md }}>
            {t('onboarding:welcomeHint')}
          </Text>
        </View>
      </View>
    </Screen>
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
// type-checked against onboarding.json's closed key set. Illustrations come
// from autoset_onboarding_handoff_v2 (mint-accent, no baked-in text), trimmed
// of their transparent 1:1 canvas down to each composition's actual content
// box (see scripts' one-off trim step) — the source art is a wide horizontal
// scene on a square canvas, so rendering the untrimmed square left most of
// the box empty. aspectRatio is each trimmed image's own width/height, baked
// in rather than measured at runtime, so every slide can size off a shared
// EXPLAINER_IMAGE_WIDTH without a layout jump while the image decodes.
const EXPLAINER_KEYS = [
  { image: require('../assets/onboarding/auto-split.webp'), aspectRatio: 2.2826, title: 'explainer1Title', body: 'explainer1Body' },
  { image: require('../assets/onboarding/exercise-selection.webp'), aspectRatio: 1.4634, title: 'explainer2Title', body: 'explainer2Body' },
  { image: require('../assets/onboarding/weight-and-sets.webp'), aspectRatio: 1.5701, title: 'explainer3Title', body: 'explainer3Body' },
  { image: require('../assets/onboarding/exercise-replacement.webp'), aspectRatio: 1.8834, title: 'explainer4Title', body: 'explainer4Body' },
] as const satisfies readonly { image: ImageSource; aspectRatio: number; title: string; body: string }[];

const EXPLAINER_IMAGE_WIDTH = 280;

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
    <Screen variant="pushed" padded={false}>
      <View style={{ paddingHorizontal: spacing.screen }}>
        <ExplainerHeader current={activeIndex + 1} total={EXPLAINER_KEYS.length} onClose={onFinish} />
      </View>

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
            <Image
              source={keys.image}
              style={{ width: EXPLAINER_IMAGE_WIDTH, aspectRatio: keys.aspectRatio, marginBottom: spacing.xl }}
              contentFit="contain"
            />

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

      <View style={{ paddingHorizontal: spacing.screen }}>
        <Button label={isLast ? t('getStarted') : t('next')} onPress={handleNextPress} />
      </View>
    </Screen>
  );
}

// Mirrors AppBar's own row (IconButton + centered slot + a same-width
// balancing spacer) rather than reusing AppBar itself — AppBar's `back` prop
// is hardcoded to a ChevronLeftIcon, but 05_onboarding_explainer.html calls
// for a close "×" affordance instead, since this is a dismissible tutorial
// overlay, not a back-navigable step. There's no separate "skip" handler on
// the wizard hook, so the × reuses the same onFinish the last slide's
// "Get started" button calls — both close the carousel and land on Home.
function ExplainerHeader({ current, total, onClose }: { current: number; total: number; onClose: () => void }) {
  const { t } = useTranslation('onboarding');

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 46, marginBottom: spacing.sm }}>
      <IconButton accessibilityLabel={t('explainerCloseAccessibility')} onPress={onClose}>
        {(color) => <CloseIcon size={18} color={color} />}
      </IconButton>
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Text variant="caption" color="textSecondary" style={{ fontVariant: ['tabular-nums'] }}>
          {t('explainerStep', { current, total })}
        </Text>
      </View>
      <View style={{ width: 40 }} />
    </View>
  );
}
