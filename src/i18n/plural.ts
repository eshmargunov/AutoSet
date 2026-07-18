import type { TFunction } from 'i18next';

function russianPluralCategory(count: number): 'one' | 'few' | 'many' {
  const n = Math.abs(Math.trunc(count));
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'one';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return 'few';
  return 'many';
}

// i18next's own pluralization resolves the CLDR category via
// `new Intl.PluralRules(lng)` (see PluralResolver.getRule in i18next's
// source). On this RN/Expo version's Hermes, Intl.PluralRules doesn't exist
// at all (verified on-device: the constructor throws "undefined cannot be
// used as a constructor"), so i18next silently falls back to its English-only
// one/other dummy rule for *every* language — every Russian count above 1
// (2, 4, 5, 10...) collapsed onto the "_other" key ("5 подхода" instead of
// "5 подходов"). This resolves the category ourselves and calls the fully
// suffixed key directly (e.g. "workout:setsCount_many"), bypassing i18next's
// Intl-dependent resolver entirely. Only needed for keys with _one/_few/_many/
// _other variants (currently setsCount, repsCount in workout.json).
//
// Kept in its own side-effect-free module (no expo-sqlite/expo-localization
// imports) so __tests__/i18n.test.ts can exercise it directly under plain
// Jest, the same way it exercises i18next's resources.
export function tCount(t: TFunction<any>, language: string, key: string, count: number): string {
  const category = language === 'ru' ? russianPluralCategory(count) : count === 1 ? 'one' : 'other';
  return t(`${key}_${category}`, { count }) as string;
}
