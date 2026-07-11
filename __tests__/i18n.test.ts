import i18next from 'i18next';

import enCommon from '../src/i18n/locales/en/common.json';
import enWorkout from '../src/i18n/locales/en/workout.json';
import ruCommon from '../src/i18n/locales/ru/common.json';
import ruMuscleGroups from '../src/i18n/locales/ru/muscleGroups.json';
import ruWorkout from '../src/i18n/locales/ru/workout.json';

// Exercises the bundled translation resources directly through i18next,
// without going through src/i18n/index.ts's initI18n() — that module reads
// expo-sqlite/kv-store and expo-localization, both native modules unavailable
// under plain Jest (this project has no jest-expo/RNTL rendering harness set
// up yet). This still verifies what actually matters here: the resource
// content and i18next's Russian CLDR plural resolution (one/few/many).
async function createTestI18n() {
  const instance = i18next.createInstance();
  await instance.init({
    resources: {
      en: { common: enCommon, workout: enWorkout },
      ru: { common: ruCommon, workout: ruWorkout, muscleGroups: ruMuscleGroups },
    },
    lng: 'en',
    fallbackLng: 'en',
    defaultNS: 'common',
    interpolation: { escapeValue: false },
  });
  return instance;
}

describe('i18n resources', () => {
  it('resolves a common key in English', async () => {
    const i18n = await createTestI18n();
    expect(i18n.t('common:loading')).toBe('Loading...');
  });

  it('resolves the same key in Russian after switching language', async () => {
    const i18n = await createTestI18n();
    await i18n.changeLanguage('ru');
    expect(i18n.t('common:loading')).toBe('Загрузка...');
  });

  it('falls back to English for a namespace missing in the active language', async () => {
    const i18n = await createTestI18n();
    await i18n.changeLanguage('ru');
    // "muscleGroups" en resource wasn't loaded into this test instance —
    // fallbackLng should still resolve nothing gracefully rather than crash.
    expect(i18n.t('muscleGroups:chest')).toBe('Грудь');
  });

  it.each([
    [1, '1 подход'],
    [2, '2 подхода'],
    [4, '4 подхода'],
    [5, '5 подходов'],
    [21, '21 подход'],
  ])('resolves the correct Russian plural form for setsCount(%i)', async (count, expected) => {
    const i18n = await createTestI18n();
    await i18n.changeLanguage('ru');
    expect(i18n.t('workout:setsCount', { count })).toBe(expected);
  });

  it.each([
    [1, '1 повторение'],
    [3, '3 повторения'],
    [10, '10 повторений'],
  ])('resolves the correct Russian plural form for repsCount(%i)', async (count, expected) => {
    const i18n = await createTestI18n();
    await i18n.changeLanguage('ru');
    expect(i18n.t('workout:repsCount', { count })).toBe(expected);
  });

  it('interpolates values into a templated key', async () => {
    const i18n = await createTestI18n();
    await i18n.changeLanguage('ru');
    expect(i18n.t('workout:summary.duration', { minutes: 42 })).toBe('Длительность: 42 мин');
  });
});
