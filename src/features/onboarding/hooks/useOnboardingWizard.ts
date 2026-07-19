import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { createUser } from '@/features/profile/api';
import type { FitnessLevel, Gender, Goal } from '@/features/profile/types';
import { sanitizeNumericInput, validateProfileForm, type ProfileFieldErrors } from '@/features/profile/validation';

// 1-2 are the profile form; 3 is the "how it works" explainer carousel shown
// once, right after the profile is saved — explaining the rotation/
// selection/weight-estimate/swap mechanics up front so the automatic session
// generation doesn't feel unexplained the first time it happens (see
// PRODUCT.md's onboarding section and ROADMAP.md's Backlog for the "feels
// like magic" feedback this addresses). The carousel's own slide index is
// local UI state (see ExplainerCarousel in app/onboarding.tsx) — this step
// value is just the form/carousel switch, not a per-slide position.
export type OnboardingStep = 1 | 2 | 3;
export const ONBOARDING_FORM_STEPS = 2;
const CAROUSEL_STEP: OnboardingStep = 3;

export function useOnboardingWizard() {
  const { t } = useTranslation('common');
  const router = useRouter();

  // Shown once before the form: sells the "auto-picks everything" value prop
  // and lets the user pick a language before anything else asks them for
  // input — see the design audit's welcome-screen rationale.
  const [phase, setPhase] = useState<'welcome' | 'form'>('welcome');

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  // Median-ish defaults (rather than '') so the height/weight steppers start
  // on a valid, in-range value instead of surfacing "enter a valid height"
  // before the user has touched anything.
  const [heightCm, setHeightCmState] = useState('175');
  const [weightKg, setWeightKgState] = useState('75');
  const [gender, setGender] = useState<Gender>('male');
  const [birthDate, setBirthDate] = useState<Date | null>(null);
  const [fitnessLevel, setFitnessLevel] = useState<FitnessLevel>('beginner');
  const [goal, setGoal] = useState<Goal>('hypertrophy');
  const [profileErrors, setProfileErrors] = useState<ProfileFieldErrors>({});
  const [step, setStep] = useState<OnboardingStep>(1);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  function beginForm() {
    setPhase('form');
  }

  function validateProfile(): boolean {
    const errors = validateProfileForm({ firstName, lastName, heightCm, weightKg, birthDate }, t);
    setProfileErrors(errors);
    return Object.keys(errors).length === 0;
  }

  function goNext() {
    if (!validateProfile()) return;
    setStep(2);
  }

  function goBack() {
    setStep(1);
  }

  function setHeightCm(value: string) {
    setHeightCmState(sanitizeNumericInput(value));
  }

  function setWeightKg(value: string) {
    setWeightKgState(sanitizeNumericInput(value));
  }

  async function submit() {
    if (!validateProfile()) return;

    if (!birthDate) return;

    setSubmitError(null);
    setIsSubmitting(true);
    try {
      await createUser({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        heightCm: Number(heightCm),
        weightKg: Number(weightKg),
        gender,
        birthDate,
        fitnessLevel,
        goal,
      });
      // Profile is saved — hand off to the "how it works" explainer carousel
      // rather than navigating to Home immediately.
      setStep(CAROUSEL_STEP);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : t('genericError'));
    } finally {
      setIsSubmitting(false);
    }
  }

  // Called once, when the explainer carousel's own slide index reaches its
  // last slide — the profile is already saved by this point, so there's
  // nothing left to do but hand off to Home.
  function finishOnboarding() {
    router.replace('/');
  }

  return {
    phase,
    beginForm,
    profile: { firstName, lastName, heightCm, weightKg, gender, birthDate, fitnessLevel, goal },
    profileErrors,
    step,
    setFirstName,
    setLastName,
    setHeightCm,
    setWeightKg,
    setGender,
    setBirthDate,
    setFitnessLevel,
    setGoal,
    goNext,
    goBack,
    isSubmitting,
    submitError,
    submit,
    finishOnboarding,
  };
}
