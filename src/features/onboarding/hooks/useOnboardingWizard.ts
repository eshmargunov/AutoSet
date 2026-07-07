import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { DAYS_OF_WEEK } from '@/constants/days';
import { createUser } from '@/features/profile/api';
import type { FitnessLevel } from '@/features/profile/types';
import { getMuscleGroups, saveSchedule } from '@/features/schedule/api';
import type { DayOfWeek, MuscleGroup, ScheduleByDay } from '@/features/schedule/types';

const EMPTY_SCHEDULE: ScheduleByDay = {
  mon: [],
  tue: [],
  wed: [],
  thu: [],
  fri: [],
  sat: [],
  sun: [],
};

type ProfileFieldErrors = Partial<Record<'firstName' | 'lastName' | 'heightCm' | 'weightKg', string>>;

export function useOnboardingWizard() {
  const router = useRouter();

  const [step, setStep] = useState<1 | 2>(1);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [fitnessLevel, setFitnessLevel] = useState<FitnessLevel>('beginner');
  const [profileErrors, setProfileErrors] = useState<ProfileFieldErrors>({});

  const [muscleGroups, setMuscleGroups] = useState<MuscleGroup[]>([]);
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>('mon');
  const [scheduleByDay, setScheduleByDay] = useState<ScheduleByDay>(EMPTY_SCHEDULE);
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    getMuscleGroups().then(setMuscleGroups);
  }, []);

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

  function goToSchedule() {
    if (validateProfile()) setStep(2);
  }

  function goBackToProfile() {
    setStep(1);
  }

  function toggleMuscleGroup(day: DayOfWeek, muscleGroupId: number) {
    setScheduleByDay((prev) => {
      const current = prev[day];
      const next = current.includes(muscleGroupId)
        ? current.filter((id) => id !== muscleGroupId)
        : [...current, muscleGroupId];
      return { ...prev, [day]: next };
    });
  }

  const daysWithSelections = new Set(
    DAYS_OF_WEEK.filter((day) => scheduleByDay[day.value].length > 0).map((day) => day.value),
  );

  async function submit() {
    const hasAnySelection = Object.values(scheduleByDay).some((ids) => ids.length > 0);
    if (!hasAnySelection) {
      setScheduleError('Pick at least one muscle group for at least one day');
      return;
    }
    setScheduleError(null);
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      const user = await createUser({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        heightCm: Number(heightCm),
        weightKg: Number(weightKg),
        fitnessLevel,
      });
      await saveSchedule(user.id, scheduleByDay);
      router.replace('/');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setIsSubmitting(false);
    }
  }

  return {
    step,
    profile: { firstName, lastName, heightCm, weightKg, fitnessLevel },
    profileErrors,
    setFirstName,
    setLastName,
    setHeightCm,
    setWeightKg,
    setFitnessLevel,
    goToSchedule,
    goBackToProfile,
    muscleGroups,
    selectedDay,
    setSelectedDay,
    scheduleByDay,
    toggleMuscleGroup,
    daysWithSelections,
    scheduleError,
    isSubmitting,
    submitError,
    submit,
  };
}
