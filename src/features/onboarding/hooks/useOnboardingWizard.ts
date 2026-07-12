import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { createUser } from '@/features/profile/api';
import type { FitnessLevel, Gender, Goal } from '@/features/profile/types';

type ProfileFieldErrors = Partial<
  Record<'firstName' | 'lastName' | 'heightCm' | 'weightKg' | 'age', string>
>;

export function useOnboardingWizard() {
  const { t } = useTranslation('common');
  const router = useRouter();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [gender, setGender] = useState<Gender>('male');
  const [age, setAge] = useState('');
  const [fitnessLevel, setFitnessLevel] = useState<FitnessLevel>('beginner');
  const [goal, setGoal] = useState<Goal>('hypertrophy');
  const [profileErrors, setProfileErrors] = useState<ProfileFieldErrors>({});

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  function validateProfile(): boolean {
    const errors: ProfileFieldErrors = {};
    if (!firstName.trim()) errors.firstName = t('required');
    if (!lastName.trim()) errors.lastName = t('required');

    const height = Number(heightCm);
    if (!heightCm.trim() || !Number.isFinite(height) || height <= 0) {
      errors.heightCm = t('invalidHeight');
    }

    const weight = Number(weightKg);
    if (!weightKg.trim() || !Number.isFinite(weight) || weight <= 0) {
      errors.weightKg = t('invalidWeight');
    }

    const ageValue = Number(age);
    if (!age.trim() || !Number.isInteger(ageValue) || ageValue <= 0) {
      errors.age = t('invalidAge');
    }

    setProfileErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function submit() {
    if (!validateProfile()) return;

    setSubmitError(null);
    setIsSubmitting(true);
    try {
      await createUser({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        heightCm: Number(heightCm),
        weightKg: Number(weightKg),
        gender,
        age: Number(age),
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
    profile: { firstName, lastName, heightCm, weightKg, gender, age, fitnessLevel, goal },
    profileErrors,
    setFirstName,
    setLastName,
    setHeightCm,
    setWeightKg,
    setGender,
    setAge,
    setFitnessLevel,
    setGoal,
    isSubmitting,
    submitError,
    submit,
  };
}
