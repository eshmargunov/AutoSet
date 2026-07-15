import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { createUser } from '@/features/profile/api';
import type { FitnessLevel, Gender, Goal } from '@/features/profile/types';
import { validateProfileForm, type ProfileFieldErrors } from '@/features/profile/validation';

export function useOnboardingWizard() {
  const { t } = useTranslation('common');
  const router = useRouter();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [gender, setGender] = useState<Gender>('male');
  const [birthDate, setBirthDate] = useState<Date | null>(null);
  const [fitnessLevel, setFitnessLevel] = useState<FitnessLevel>('beginner');
  const [goal, setGoal] = useState<Goal>('hypertrophy');
  const [profileErrors, setProfileErrors] = useState<ProfileFieldErrors>({});

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  function validateProfile(): boolean {
    const errors = validateProfileForm({ firstName, lastName, heightCm, weightKg, birthDate }, t);
    setProfileErrors(errors);
    return Object.keys(errors).length === 0;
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
    setFirstName,
    setLastName,
    setHeightCm,
    setWeightKg,
    setGender,
    setBirthDate,
    setFitnessLevel,
    setGoal,
    isSubmitting,
    submitError,
    submit,
  };
}
