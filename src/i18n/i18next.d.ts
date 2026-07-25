import 'i18next';

import type catalog from './locales/en/catalog.json';
import type common from './locales/en/common.json';
import type enums from './locales/en/enums.json';
// equipment is keyed by free-exercise-db's own equipment strings, a small
// closed set confirmed against the actual dataset (see DATABASE.md) — typed
// strictly like muscleGroups below, not loosely like exercises/
// exerciseInstructions (whose keyspace is effectively open-ended).
import type equipment from './locales/en/equipment.json';
import type home from './locales/en/home.json';
// exercises is keyed by DB exercise id, an open-ended set (currently only
// the curated "staple" ids are translated — see enrichment.ts's STAPLES) —
// typed loosely rather than to the literal keys of one locale's JSON.
import type muscleGroups from './locales/en/muscleGroups.json';
import type onboarding from './locales/en/onboarding.json';
import type profile from './locales/en/profile.json';
import type workout from './locales/en/workout.json';

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common';
    resources: {
      catalog: typeof catalog;
      common: typeof common;
      enums: typeof enums;
      equipment: typeof equipment;
      exerciseInstructions: Record<string, string[]>;
      exercises: Record<string, string>;
      home: typeof home;
      muscleGroups: typeof muscleGroups;
      onboarding: typeof onboarding;
      profile: typeof profile;
      workout: typeof workout;
    };
  }
}
