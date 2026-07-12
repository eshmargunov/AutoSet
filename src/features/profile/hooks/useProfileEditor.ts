import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { updateUser } from '../api';
import type { FitnessLevel, Gender, Goal, User } from '../types';

type ProfileFieldErrors = Partial<
  Record<'firstName' | 'lastName' | 'heightCm' | 'weightKg' | 'age', string>
>;

export type UseProfileEditor = {
  isEditing: boolean;
  startEditing: () => void;
  cancelEditing: () => void;
  firstName: string;
  lastName: string;
  heightCm: string;
  weightKg: string;
  gender: Gender;
  age: string;
  fitnessLevel: FitnessLevel;
  goal: Goal;
  setFirstName: (value: string) => void;
  setLastName: (value: string) => void;
  setHeightCm: (value: string) => void;
  setWeightKg: (value: string) => void;
  setGender: (value: Gender) => void;
  setAge: (value: string) => void;
  setFitnessLevel: (value: FitnessLevel) => void;
  setGoal: (value: Goal) => void;
  fieldErrors: ProfileFieldErrors;
  isSaving: boolean;
  saveError: string | null;
  save: () => Promise<void>;
};

function toFormState(user: User | null) {
  return {
    firstName: user?.firstName ?? '',
    lastName: user?.lastName ?? '',
    heightCm: user ? String(user.heightCm) : '',
    weightKg: user ? String(user.weightKg) : '',
    gender: user?.gender ?? ('male' as Gender),
    age: user ? String(user.age) : '',
    fitnessLevel: user?.fitnessLevel ?? ('beginner' as FitnessLevel),
    goal: user?.goal ?? ('hypertrophy' as Goal),
  };
}

export function useProfileEditor(user: User | null, onSaved: () => void): UseProfileEditor {
  const { t } = useTranslation('common');
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState(() => toFormState(user));
  const [fieldErrors, setFieldErrors] = useState<ProfileFieldErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // While not editing, the displayed fields track the latest loaded user
  // directly (computed during render) so a background refetch can't show
  // stale data — `form` only becomes the source of truth once editing starts.
  const displayedForm = isEditing ? form : toFormState(user);

  function startEditing() {
    setForm(toFormState(user));
    setFieldErrors({});
    setSaveError(null);
    setIsEditing(true);
  }

  function cancelEditing() {
    setForm(toFormState(user));
    setFieldErrors({});
    setSaveError(null);
    setIsEditing(false);
  }

  function validate(): boolean {
    const errors: ProfileFieldErrors = {};
    if (!form.firstName.trim()) errors.firstName = t('required');
    if (!form.lastName.trim()) errors.lastName = t('required');

    const height = Number(form.heightCm);
    if (!form.heightCm.trim() || !Number.isFinite(height) || height <= 0) {
      errors.heightCm = t('invalidHeight');
    }

    const weight = Number(form.weightKg);
    if (!form.weightKg.trim() || !Number.isFinite(weight) || weight <= 0) {
      errors.weightKg = t('invalidWeight');
    }

    const age = Number(form.age);
    if (!form.age.trim() || !Number.isInteger(age) || age <= 0) {
      errors.age = t('invalidAge');
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function save() {
    if (!user || !validate()) return;

    setSaveError(null);
    setIsSaving(true);
    try {
      await updateUser(user.id, {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        heightCm: Number(form.heightCm),
        weightKg: Number(form.weightKg),
        gender: form.gender,
        age: Number(form.age),
        fitnessLevel: form.fitnessLevel,
        goal: form.goal,
      });
      setIsEditing(false);
      onSaved();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : t('genericError'));
    } finally {
      setIsSaving(false);
    }
  }

  return {
    isEditing,
    startEditing,
    cancelEditing,
    ...displayedForm,
    setFirstName: (value) => setForm((f) => ({ ...f, firstName: value })),
    setLastName: (value) => setForm((f) => ({ ...f, lastName: value })),
    setHeightCm: (value) => setForm((f) => ({ ...f, heightCm: value })),
    setWeightKg: (value) => setForm((f) => ({ ...f, weightKg: value })),
    setGender: (value) => setForm((f) => ({ ...f, gender: value })),
    setAge: (value) => setForm((f) => ({ ...f, age: value })),
    setFitnessLevel: (value) => setForm((f) => ({ ...f, fitnessLevel: value })),
    setGoal: (value) => setForm((f) => ({ ...f, goal: value })),
    fieldErrors,
    isSaving,
    saveError,
    save,
  };
}
