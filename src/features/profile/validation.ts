import type { TFunction } from 'i18next';

import { calculateAge } from '../../utils/date';

export const MAX_NAME_LENGTH = 50;
export const MIN_HEIGHT_CM = 0;
export const MAX_HEIGHT_CM = 250;
export const MIN_WEIGHT_KG = 0;
export const MAX_WEIGHT_KG = 250;
export const MAX_AGE_YEARS = 100;

export type ProfileFormValues = {
  firstName: string;
  lastName: string;
  heightCm: string;
  weightKg: string;
  birthDate: Date | null;
};

export type ProfileFieldErrors = Partial<
  Record<'firstName' | 'lastName' | 'heightCm' | 'weightKg' | 'birthDate', string>
>;

export function validateProfileForm(values: ProfileFormValues, t: TFunction): ProfileFieldErrors {
  const errors: ProfileFieldErrors = {};

  const firstName = values.firstName.trim();
  if (!firstName) {
    errors.firstName = t('required');
  } else if (firstName.length > MAX_NAME_LENGTH) {
    errors.firstName = t('nameTooLong', { count: MAX_NAME_LENGTH });
  }

  const lastName = values.lastName.trim();
  if (!lastName) {
    errors.lastName = t('required');
  } else if (lastName.length > MAX_NAME_LENGTH) {
    errors.lastName = t('nameTooLong', { count: MAX_NAME_LENGTH });
  }

  const height = Number(values.heightCm);
  if (!values.heightCm.trim() || !Number.isFinite(height) || height <= MIN_HEIGHT_CM || height > MAX_HEIGHT_CM) {
    errors.heightCm = t('invalidHeight');
  }

  const weight = Number(values.weightKg);
  if (!values.weightKg.trim() || !Number.isFinite(weight) || weight <= MIN_WEIGHT_KG || weight > MAX_WEIGHT_KG) {
    errors.weightKg = t('invalidWeight');
  }

  if (!values.birthDate || calculateAge(values.birthDate) > MAX_AGE_YEARS) {
    errors.birthDate = t('invalidBirthDate');
  }

  return errors;
}
