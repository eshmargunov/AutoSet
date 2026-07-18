import {
  MAX_AGE_YEARS,
  MAX_HEIGHT_CM,
  MAX_NAME_LENGTH,
  MAX_WEIGHT_KG,
  sanitizeNumericInput,
  validateProfileForm,
  type ProfileFormValues,
} from '../src/features/profile/validation';

// Stub translator: returns the key itself (with interpolated {{count}}) so
// assertions can check which rule fired without depending on locale copy.
const t = ((key: string, options?: { count?: number }) =>
  options ? key.replace('{{count}}', String(options.count)) : key) as any;

function makeValues(o: Partial<ProfileFormValues> = {}): ProfileFormValues {
  return {
    firstName: 'John',
    lastName: 'Doe',
    heightCm: '180',
    weightKg: '80',
    birthDate: new Date(2000, 0, 1),
    ...o,
  };
}

describe('validateProfileForm', () => {
  test('accepts valid values', () => {
    expect(validateProfileForm(makeValues(), t)).toEqual({});
  });

  test('rejects empty or whitespace-only names', () => {
    expect(validateProfileForm(makeValues({ firstName: '' }), t).firstName).toBe('required');
    expect(validateProfileForm(makeValues({ lastName: '   ' }), t).lastName).toBe('required');
  });

  test('rejects names longer than the max length', () => {
    const tooLong = 'a'.repeat(MAX_NAME_LENGTH + 1);
    expect(validateProfileForm(makeValues({ firstName: tooLong }), t).firstName).toBe('nameTooLong');
    expect(validateProfileForm(makeValues({ lastName: tooLong }), t).lastName).toBe('nameTooLong');
    expect(
      validateProfileForm(makeValues({ firstName: 'a'.repeat(MAX_NAME_LENGTH) }), t).firstName,
    ).toBeUndefined();
  });

  test('rejects height at or below zero and above 2.5m', () => {
    expect(validateProfileForm(makeValues({ heightCm: '0' }), t).heightCm).toBe('invalidHeight');
    expect(validateProfileForm(makeValues({ heightCm: '-5' }), t).heightCm).toBe('invalidHeight');
    expect(validateProfileForm(makeValues({ heightCm: String(MAX_HEIGHT_CM + 1) }), t).heightCm).toBe(
      'invalidHeight',
    );
    expect(validateProfileForm(makeValues({ heightCm: String(MAX_HEIGHT_CM) }), t).heightCm).toBeUndefined();
  });

  test('rejects weight at or below zero and above 250kg', () => {
    expect(validateProfileForm(makeValues({ weightKg: '0' }), t).weightKg).toBe('invalidWeight');
    expect(validateProfileForm(makeValues({ weightKg: '-1' }), t).weightKg).toBe('invalidWeight');
    expect(validateProfileForm(makeValues({ weightKg: String(MAX_WEIGHT_KG + 1) }), t).weightKg).toBe(
      'invalidWeight',
    );
    expect(validateProfileForm(makeValues({ weightKg: String(MAX_WEIGHT_KG) }), t).weightKg).toBeUndefined();
  });

  test('sanitizeNumericInput strips letters and other non-numeric characters', () => {
    expect(sanitizeNumericInput('abc')).toBe('');
    expect(sanitizeNumericInput('1a8b0')).toBe('180');
    expect(sanitizeNumericInput('72.5kg')).toBe('72.5');
  });

  test('sanitizeNumericInput keeps only the first decimal point', () => {
    expect(sanitizeNumericInput('7.2.5')).toBe('7.25');
    expect(sanitizeNumericInput('.')).toBe('.');
  });

  test('sanitizeNumericInput drops minus signs (height/weight are never negative)', () => {
    expect(sanitizeNumericInput('-5')).toBe('5');
  });

  test('rejects missing birth date or age over 100 years', () => {
    expect(validateProfileForm(makeValues({ birthDate: null }), t).birthDate).toBe('invalidBirthDate');

    const today = new Date();
    const tooOld = new Date(today.getFullYear() - MAX_AGE_YEARS - 1, today.getMonth(), today.getDate());
    expect(validateProfileForm(makeValues({ birthDate: tooOld }), t).birthDate).toBe('invalidBirthDate');

    const justUnderLimit = new Date(today.getFullYear() - MAX_AGE_YEARS, today.getMonth(), today.getDate());
    expect(validateProfileForm(makeValues({ birthDate: justUnderLimit }), t).birthDate).toBeUndefined();
  });
});
