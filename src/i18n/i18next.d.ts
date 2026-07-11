import 'i18next';

import type common from './locales/en/common.json';
import type enums from './locales/en/enums.json';
import type home from './locales/en/home.json';
// exercises is keyed by DB exercise id, an open-ended set (currently only
// the curated "staple" ids are translated — see enrichment.ts's STAPLES) —
// typed loosely rather than to the literal keys of one locale's JSON.
import type muscleGroups from './locales/en/muscleGroups.json';
import type onboarding from './locales/en/onboarding.json';
import type profile from './locales/en/profile.json';
import type progress from './locales/en/progress.json';
import type workout from './locales/en/workout.json';

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common';
    resources: {
      common: typeof common;
      enums: typeof enums;
      exerciseInstructions: Record<string, string[]>;
      exercises: Record<string, string>;
      home: typeof home;
      muscleGroups: typeof muscleGroups;
      onboarding: typeof onboarding;
      profile: typeof profile;
      progress: typeof progress;
      workout: typeof workout;
    };
  }
}
