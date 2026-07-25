import * as Localization from 'expo-localization';
import { changeLanguage, init, use as registerI18nextPlugin } from 'i18next';
import type { TFunction } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { Storage } from 'expo-sqlite/kv-store';

import enCatalog from './locales/en/catalog.json';
import enCommon from './locales/en/common.json';
import enEnums from './locales/en/enums.json';
import enEquipment from './locales/en/equipment.json';
import enExerciseInstructions from './locales/en/exerciseInstructions.json';
import enExercises from './locales/en/exercises.json';
import enHome from './locales/en/home.json';
import enMuscleGroups from './locales/en/muscleGroups.json';
import enOnboarding from './locales/en/onboarding.json';
import enProfile from './locales/en/profile.json';
import enWorkout from './locales/en/workout.json';
import ruCatalog from './locales/ru/catalog.json';
import ruCommon from './locales/ru/common.json';
import ruEnums from './locales/ru/enums.json';
import ruEquipment from './locales/ru/equipment.json';
import ruExerciseInstructions from './locales/ru/exerciseInstructions.json';
import ruExercises from './locales/ru/exercises.json';
import ruHome from './locales/ru/home.json';
import ruMuscleGroups from './locales/ru/muscleGroups.json';
import ruOnboarding from './locales/ru/onboarding.json';
import ruProfile from './locales/ru/profile.json';
import ruWorkout from './locales/ru/workout.json';

const SUPPORTED_LANGUAGES = ['en', 'ru'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

const LANGUAGE_STORAGE_KEY = 'app_language';

const resources = {
  en: {
    catalog: enCatalog,
    common: enCommon,
    enums: enEnums,
    equipment: enEquipment,
    exerciseInstructions: enExerciseInstructions as Record<string, string[]>,
    exercises: enExercises as Record<string, string>,
    home: enHome,
    muscleGroups: enMuscleGroups,
    onboarding: enOnboarding,
    profile: enProfile,
    workout: enWorkout,
  },
  ru: {
    catalog: ruCatalog,
    common: ruCommon,
    enums: ruEnums,
    equipment: ruEquipment,
    exerciseInstructions: ruExerciseInstructions,
    exercises: ruExercises,
    home: ruHome,
    muscleGroups: ruMuscleGroups,
    onboarding: ruOnboarding,
    profile: ruProfile,
    workout: ruWorkout,
  },
} as const;

function isSupportedLanguage(value: string | null | undefined): value is SupportedLanguage {
  return SUPPORTED_LANGUAGES.includes(value as SupportedLanguage);
}

// Persisted override takes priority, then the device locale, then English.
// Read synchronously so the very first render already has the right
// language — an async lookup would flash English before switching.
function resolveInitialLanguage(): SupportedLanguage {
  const stored = Storage.getItemSync(LANGUAGE_STORAGE_KEY);
  if (isSupportedLanguage(stored)) return stored;

  const deviceLanguageCode = Localization.getLocales()[0]?.languageCode;
  if (isSupportedLanguage(deviceLanguageCode)) return deviceLanguageCode;

  return 'en';
}

export function setAppLanguage(language: SupportedLanguage): void {
  changeLanguage(language);
  Storage.setItemSync(LANGUAGE_STORAGE_KEY, language);
}

// muscleGroupNames come straight from the DB (English, e.g. "lower back") —
// translate each before joining for display, falling back to the English
// name for any group not yet in the muscleGroups dictionary.
export function translateMuscleGroupNames(t: TFunction<any>, names: string[]): string {
  return names
    .map((name) => t(`muscleGroups:${name}`, { defaultValue: name }) as string)
    .join(' + ');
}

// Re-exported so call sites can `import { tCount } from '@/i18n'` alongside
// translateMuscleGroupNames above, instead of reaching into './plural'
// directly. See that module for why this bypasses i18next's own
// pluralization rather than using its automatic count-based key suffixing.
export { tCount } from './plural';

// Resources are bundled JSON and the language lookup above is synchronous, so
// there's no real async work here — init at module load (rather than in a
// useEffect) so i18next is already registered with react-i18next before the
// first component ever calls useTranslation(). initAsync: false makes
// i18next.init() resolve synchronously instead of deferring to the next tick
// (its default, meant for async backends), which is what let a first render
// slip in before initialization and trip the NO_I18NEXT_INSTANCE warning.
registerI18nextPlugin(initReactI18next);
init({
  resources,
  lng: resolveInitialLanguage(),
  fallbackLng: 'en',
  defaultNS: 'common',
  ns: Object.keys(resources.en),
  interpolation: { escapeValue: false },
  initAsync: false,
  // Explicit (not just relying on the ':' default) so i18next always treats
  // "ns:key" as namespace+key. Without this, its "seems like natural
  // language" heuristic skips the split for any key containing a space,
  // comma, '?', '!', or ';' — which broke multi-word muscle group ids like
  // "muscleGroups:lower back" (silently fell through to defaultValue).
  nsSeparator: ':',
});
