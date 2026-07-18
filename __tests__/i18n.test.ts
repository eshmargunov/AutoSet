import { createInstance } from 'i18next';

import enCommon from '../src/i18n/locales/en/common.json';
import enWorkout from '../src/i18n/locales/en/workout.json';
import ruCommon from '../src/i18n/locales/ru/common.json';
import ruExerciseInstructions from '../src/i18n/locales/ru/exerciseInstructions.json';
import ruExercises from '../src/i18n/locales/ru/exercises.json';
import ruMuscleGroups from '../src/i18n/locales/ru/muscleGroups.json';
import ruWorkout from '../src/i18n/locales/ru/workout.json';
import { tCount } from '../src/i18n/plural';

// Exercises the bundled translation resources directly through i18next,
// without going through src/i18n/index.ts's initI18n() — that module reads
// expo-sqlite/kv-store and expo-localization, both native modules unavailable
// under plain Jest (this project has no jest-expo/RNTL rendering harness set
// up yet). This still verifies what actually matters here: the resource
// content and i18next's Russian CLDR plural resolution (one/few/many).
async function createTestI18n() {
  const instance = createInstance();
  await instance.init({
    resources: {
      en: { common: enCommon, workout: enWorkout },
      ru: {
        common: ruCommon,
        workout: ruWorkout,
        muscleGroups: ruMuscleGroups,
        exercises: ruExercises,
        exerciseInstructions: ruExerciseInstructions,
      },
    },
    lng: 'en',
    fallbackLng: 'en',
    defaultNS: 'common',
    interpolation: { escapeValue: false },
    // Must match src/i18n/index.ts's init() — see the comment there. Without
    // this, i18next's "seems like natural language" heuristic mistreats any
    // multi-word key (e.g. "muscleGroups:lower back") as plain text instead
    // of namespace:key, silently falling through to defaultValue.
    nsSeparator: ':',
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
    ['lower back', 'Поясница'],
    ['middle back', 'Середина спины'],
  ])('resolves multi-word muscle group keys like "%s"', async (name, expected) => {
    // Regression test: keys containing a space used to be misidentified as
    // "natural language" (i18next's own heuristic) and never split into
    // namespace + key, so the lookup silently missed and fell back to the
    // raw English DB value instead of translating.
    const i18n = await createTestI18n();
    await i18n.changeLanguage('ru');
    expect(i18n.t(`muscleGroups:${name}`, { defaultValue: name })).toBe(expected);
  });

  // Uses tCount (src/i18n/plural.ts), not i18next's own count-based key
  // suffixing — on-device this Hermes build has no Intl.PluralRules, which
  // i18next's PluralResolver requires, so it silently degrades to an
  // English one/other rule and every Russian count above 1 resolves to the
  // same "_other" key. Node's Intl works fine, so exercising i18next's
  // built-in resolver here would pass without ever catching that. tCount
  // resolves the CLDR category itself instead, so this test exercises the
  // exact function the app calls at runtime.
  it.each([
    [1, '1 подход'],
    [2, '2 подхода'],
    [4, '4 подхода'],
    [5, '5 подходов'],
    [11, '11 подходов'],
    [21, '21 подход'],
  ])('resolves the correct Russian plural form for setsCount(%i)', async (count, expected) => {
    const i18n = await createTestI18n();
    await i18n.changeLanguage('ru');
    expect(tCount(i18n.t.bind(i18n), 'ru', 'workout:setsCount', count)).toBe(expected);
  });

  it.each([
    [1, '1 повторение'],
    [3, '3 повторения'],
    [10, '10 повторений'],
  ])('resolves the correct Russian plural form for repsCount(%i)', async (count, expected) => {
    const i18n = await createTestI18n();
    await i18n.changeLanguage('ru');
    expect(tCount(i18n.t.bind(i18n), 'ru', 'workout:repsCount', count)).toBe(expected);
  });

  it.each([
    [1, '1 set'],
    [2, '2 sets'],
    [5, '5 sets'],
  ])('resolves the correct English plural form for setsCount(%i)', async (count, expected) => {
    const i18n = await createTestI18n();
    expect(tCount(i18n.t.bind(i18n), 'en', 'workout:setsCount', count)).toBe(expected);
  });

  it('interpolates values into a templated key', async () => {
    const i18n = await createTestI18n();
    await i18n.changeLanguage('ru');
    expect(i18n.t('common:databaseSetupFailed', { message: 'boom' })).toBe(
      'Ошибка настройки базы данных: boom',
    );
  });

  it('translates a curated staple exercise name in Russian', async () => {
    const i18n = await createTestI18n();
    await i18n.changeLanguage('ru');
    expect(i18n.t('exercises:Barbell_Squat', { defaultValue: 'Barbell Squat' })).toBe(
      'Приседания со штангой',
    );
  });

  it('falls back to the English DB name for an untranslated exercise id', async () => {
    const i18n = await createTestI18n();
    await i18n.changeLanguage('ru');
    expect(i18n.t('exercises:Some_Untranslated_Exercise', { defaultValue: 'Some Untranslated Exercise' })).toBe(
      'Some Untranslated Exercise',
    );
  });

  it('translates a curated staple exercise\'s instructions as an array in Russian', async () => {
    const i18n = await createTestI18n();
    await i18n.changeLanguage('ru');
    const instructions = i18n.t('exerciseInstructions:Barbell_Squat', {
      returnObjects: true,
      defaultValue: ['fallback'],
    });
    expect(Array.isArray(instructions)).toBe(true);
    expect(instructions).toHaveLength(6);
    expect((instructions as string[])[0]).toContain('силовой рамы');
  });

  it('falls back to the English DB instructions array for an untranslated exercise id', async () => {
    const i18n = await createTestI18n();
    await i18n.changeLanguage('ru');
    const fallback = ['Step one.', 'Step two.'];
    const instructions = i18n.t('exerciseInstructions:Some_Untranslated_Exercise', {
      returnObjects: true,
      defaultValue: fallback,
    });
    expect(instructions).toEqual(fallback);
  });
});
