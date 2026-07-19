import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { createUser } from '@/features/profile/api';
import type { FitnessLevel, Gender, Goal } from '@/features/profile/types';
import { sanitizeNumericInput, validateProfileForm, type ProfileFieldErrors } from '@/features/profile/validation';

// Steps 1-2 are the profile form; 3-6 are read-only "how it works" cards
// shown once, right after the profile is saved — explaining the rotation/
// selection/weight-estimate/swap mechanics up front so the automatic session
// generation doesn't feel unexplained the first time it happens (see
// PRODUCT.md's onboarding section and ROADMAP.md's Backlog for the "feels
// like magic" feedback this addresses).
export type OnboardingStep = 1 | 2 | 3 | 4 | 5 | 6;
export const ONBOARDING_TOTAL_STEPS = 6;
const FIRST_EXPLAINER_STEP: OnboardingStep = 3;

export function useOnboardingWizard() {
  const { t } = useTranslation('common');
  const router = useRouter();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [heightCm, setHeightCmState] = useState('');
  const [weightKg, setWeightKgState] = useState('');
  const [gender, setGender] = useState<Gender>('male');
  const [birthDate, setBirthDate] = useState<Date | null>(null);
  const [fitnessLevel, setFitnessLevel] = useState<FitnessLevel>('beginner');
  const [goal, setGoal] = useState<Goal>('hypertrophy');
  const [profileErrors, setProfileErrors] = useState<ProfileFieldErrors>({});
  const [step, setStep] = useState<OnboardingStep>(1);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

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
      // Profile is saved — hand off to the "how it works" explainer cards
      // rather than navigating to Home immediately.
      setStep(FIRST_EXPLAINER_STEP);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : t('genericError'));
    } finally {
      setIsSubmitting(false);
    }
  }

  // Advances through the explainer cards; the last one navigates to Home
  // instead of advancing further. No "back" among explainer steps — by this
  // point the profile is already saved, so there's nothing to revise here.
  function continueFromExplainer() {
    if (step >= ONBOARDING_TOTAL_STEPS) {
      router.replace('/');
      return;
    }
    setStep((step + 1) as OnboardingStep);
  }

  return {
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
    continueFromExplainer,
  };
}
