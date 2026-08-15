// Unit tests for src/utils/date.ts's calculateAge — previously just a
// display-only helper for the profile screen, now also load-bearing for
// three separate algorithm behaviors that all key off exact age thresholds
// (scoring.ts's ageFit, weightEstimation.ts's ageMultiplier and
// ageSetAdjustment — see ALGORITHM.md §1d/§1e). A birthday-boundary bug here
// would silently shift every one of those thresholds by up to a year.

import { calculateAge, daysAgo, getWeekStart, isSameDay } from '../src/utils/date';

describe('calculateAge', () => {
  test('a birthday that already happened this year counts the current year', () => {
    const birthDate = new Date(1990, 0, 1); // Jan 1
    const today = new Date(2024, 5, 15); // Jun 15 — birthday already passed
    expect(calculateAge(birthDate, today)).toBe(34);
  });

  test("a birthday that hasn't happened yet this year doesn't count the current year", () => {
    const birthDate = new Date(1990, 11, 31); // Dec 31
    const today = new Date(2024, 0, 1); // Jan 1 — birthday hasn't happened yet
    expect(calculateAge(birthDate, today)).toBe(33);
  });

  test('the birthday itself already counts as the new age (>=, not >)', () => {
    const birthDate = new Date(1990, 5, 15);
    const today = new Date(2024, 5, 15); // exactly on the birthday
    expect(calculateAge(birthDate, today)).toBe(34);
  });

  test('the day before the birthday is still the old age', () => {
    const birthDate = new Date(1990, 5, 15);
    const today = new Date(2024, 5, 14); // one day short
    expect(calculateAge(birthDate, today)).toBe(33);
  });

  test('a leap-day (Feb 29) birth date is handled without throwing, on both sides of the boundary', () => {
    const birthDate = new Date(2000, 1, 29); // Feb 29, 2000 (leap year)
    expect(calculateAge(birthDate, new Date(2024, 1, 28))).toBe(23); // day before
    expect(calculateAge(birthDate, new Date(2024, 2, 1))).toBe(24); // day after, non-leap year
  });

  test('defaults to the real current date when no reference date is passed', () => {
    const today = new Date();
    const twentyYearsAgo = new Date(today.getFullYear() - 20, today.getMonth(), today.getDate());
    expect(calculateAge(twentyYearsAgo)).toBe(20);
  });
});

describe('getWeekStart', () => {
  test('a Wednesday rolls back to that week\'s Monday', () => {
    expect(getWeekStart(new Date(2024, 5, 19))).toEqual(new Date(2024, 5, 17)); // Wed -> Mon
  });

  test('a Monday stays on itself', () => {
    expect(getWeekStart(new Date(2024, 5, 17))).toEqual(new Date(2024, 5, 17));
  });

  test('a Sunday rolls back to the previous Monday, not forward', () => {
    expect(getWeekStart(new Date(2024, 5, 23))).toEqual(new Date(2024, 5, 17)); // Sun -> preceding Mon
  });
});

describe('isSameDay', () => {
  test('same calendar day, different times, is the same day', () => {
    expect(isSameDay(new Date(2024, 5, 17, 8, 0), new Date(2024, 5, 17, 23, 59))).toBe(true);
  });

  test('different calendar days are not the same day', () => {
    expect(isSameDay(new Date(2024, 5, 17), new Date(2024, 5, 18))).toBe(false);
  });
});

describe('daysAgo', () => {
  test('the same calendar day is 0, regardless of time of day', () => {
    expect(daysAgo(new Date(2024, 5, 17, 8, 0), new Date(2024, 5, 17, 23, 59))).toBe(0);
  });

  test('yesterday is 1, even across a late-night boundary', () => {
    // 11pm to 1am the next day is a 1-day calendar gap despite being only
    // two hours apart — a raw ms/86400000 division would round this to 0.
    expect(daysAgo(new Date(2024, 5, 17, 23, 0), new Date(2024, 5, 18, 1, 0))).toBe(1);
  });

  test('counts whole calendar days for dates further apart', () => {
    expect(daysAgo(new Date(2024, 5, 10), new Date(2024, 5, 15))).toBe(5);
  });
});
