import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { updateUser } from '../api';
import type { FitnessLevel, Goal, User } from '../types';

type ProfileFieldErrors = Partial<Record<'firstName' | 'lastName' | 'heightCm' | 'weightKg', string>>;

export type UseProfileEditor = {
  isEditing: boolean;
  startEditing: () => void;
  cancelEditing: () => void;
  firstName: string;
  lastName: string;
  heightCm: string;
  weightKg: string;
  fitnessLevel: FitnessLevel;
  goal: Goal;
  setFirstName: (value: string) => void;
  setLastName: (value: string) => void;
  setHeightCm: (value: string) => void;
  setWeightKg: (value: string) => void;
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
    fitnessLevel: user?.fitnessLevel ?? ('beginner' as FitnessLevel),
    goal: user?.goal ?? ('hypertrophy' as Goal),
  };
}

export function useProfileEditor(user: User | null, onSaved: () => void): UseProfileEditor {
  const { t } = useTranslation();
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState(() => toFormState(user));
  const [fieldErrors, setFieldErrors] = useState<ProfileFieldErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Resets the form to match freshly loaded/saved user data whenever it's
  // not actively being edited, so a background refetch can't clobber
  // in-progress edits.
  useEffect(() => {
    if (!isEditing) setForm(toFormState(user));
  }, [user, isEditing]);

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
    if (!form.firstName.trim()) errors.firstName = t('common:required');
    if (!form.lastName.trim()) errors.lastName = t('common:required');

    const height = Number(form.heightCm);
    if (!form.heightCm.trim() || !Number.isFinite(height) || height <= 0) {
      errors.heightCm = t('common:invalidHeight');
    }

    const weight = Number(form.weightKg);
    if (!form.weightKg.trim() || !Number.isFinite(weight) || weight <= 0) {
      errors.weightKg = t('common:invalidWeight');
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
        fitnessLevel: form.fitnessLevel,
        goal: form.goal,
      });
      setIsEditing(false);
      onSaved();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : t('common:genericError'));
    } finally {
      setIsSaving(false);
    }
  }

  return {
    isEditing,
    startEditing,
    cancelEditing,
    ...form,
    setFirstName: (value) => setForm((f) => ({ ...f, firstName: value })),
    setLastName: (value) => setForm((f) => ({ ...f, lastName: value })),
    setHeightCm: (value) => setForm((f) => ({ ...f, heightCm: value })),
    setWeightKg: (value) => setForm((f) => ({ ...f, weightKg: value })),
    setFitnessLevel: (value) => setForm((f) => ({ ...f, fitnessLevel: value })),
    setGoal: (value) => setForm((f) => ({ ...f, goal: value })),
    fieldErrors,
    isSaving,
    saveError,
    save,
  };
}
