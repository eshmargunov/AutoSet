import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { createUser } from '@/features/profile/api';
import type { FitnessLevel, Gender, Goal } from '@/features/profile/types';
import { sanitizeNumericInput, validateProfileForm, type ProfileFieldErrors } from '@/features/profile/validation';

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
  const [step, setStep] = useState<1 | 2>(1);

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
      router.replace('/');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : t('genericError'));
    } finally {
      setIsSubmitting(false);
    }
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
  };
}
