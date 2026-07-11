import * as Localization from 'expo-localization';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { Storage } from 'expo-sqlite/kv-store';

import enCommon from './locales/en/common.json';
import enEnums from './locales/en/enums.json';
import enHome from './locales/en/home.json';
import enMuscleGroups from './locales/en/muscleGroups.json';
import enOnboarding from './locales/en/onboarding.json';
import enProfile from './locales/en/profile.json';
import enProgress from './locales/en/progress.json';
import enWorkout from './locales/en/workout.json';
import ruCommon from './locales/ru/common.json';
import ruEnums from './locales/ru/enums.json';
import ruHome from './locales/ru/home.json';
import ruMuscleGroups from './locales/ru/muscleGroups.json';
import ruOnboarding from './locales/ru/onboarding.json';
import ruProfile from './locales/ru/profile.json';
import ruProgress from './locales/ru/progress.json';
import ruWorkout from './locales/ru/workout.json';

export const SUPPORTED_LANGUAGES = ['en', 'ru'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

const LANGUAGE_STORAGE_KEY = 'app_language';

const resources = {
  en: {
    common: enCommon,
    enums: enEnums,
    home: enHome,
    muscleGroups: enMuscleGroups,
    onboarding: enOnboarding,
    profile: enProfile,
    progress: enProgress,
    workout: enWorkout,
  },
  ru: {
    common: ruCommon,
    enums: ruEnums,
    home: ruHome,
    muscleGroups: ruMuscleGroups,
    onboarding: ruOnboarding,
    profile: ruProfile,
    progress: ruProgress,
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
  i18next.changeLanguage(language);
  Storage.setItemSync(LANGUAGE_STORAGE_KEY, language);
}

// Resources are bundled JSON and the language lookup above is synchronous, so
// there's no real async work here — init at module load (rather than in a
// useEffect) so i18next is already registered with react-i18next before the
// first component ever calls useTranslation(). initImmediate: false makes
// i18next.init() resolve synchronously instead of deferring to the next tick
// (its default, meant for async backends), which is what let a first render
// slip in before initialization and trip the NO_I18NEXT_INSTANCE warning.
i18next.use(initReactI18next).init({
  resources,
  lng: resolveInitialLanguage(),
  fallbackLng: 'en',
  defaultNS: 'common',
  ns: Object.keys(resources.en),
  interpolation: { escapeValue: false },
  initImmediate: false,
});

export default i18next;
