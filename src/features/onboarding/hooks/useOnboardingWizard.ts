import { useRouter } from 'expo-router';
import { useState } from 'react';

import { createUser } from '@/features/profile/api';
import type { FitnessLevel, Goal } from '@/features/profile/types';

type ProfileFieldErrors = Partial<Record<'firstName' | 'lastName' | 'heightCm' | 'weightKg', string>>;

export function useOnboardingWizard() {
  const router = useRouter();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [fitnessLevel, setFitnessLevel] = useState<FitnessLevel>('beginner');
  const [goal, setGoal] = useState<Goal>('hypertrophy');
  const [profileErrors, setProfileErrors] = useState<ProfileFieldErrors>({});

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  function validateProfile(): boolean {
    const errors: ProfileFieldErrors = {};
    if (!firstName.trim()) errors.firstName = 'Required';
    if (!lastName.trim()) errors.lastName = 'Required';

    const height = Number(heightCm);
    if (!heightCm.trim() || !Number.isFinite(height) || height <= 0) {
      errors.heightCm = 'Enter a valid height';
    }

    const weight = Number(weightKg);
    if (!weightKg.trim() || !Number.isFinite(weight) || weight <= 0) {
      errors.weightKg = 'Enter a valid weight';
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
        fitnessLevel,
        goal,
      });
      router.replace('/');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setIsSubmitting(false);
    }
  }

  return {
    profile: { firstName, lastName, heightCm, weightKg, fitnessLevel, goal },
    profileErrors,
    setFirstName,
    setLastName,
    setHeightCm,
    setWeightKg,
    setFitnessLevel,
    setGoal,
    isSubmitting,
    submitError,
    submit,
  };
}
