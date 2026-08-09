import type { Exercise } from './types';

// How many physical dumbbells/kettlebells an exercise uses, and which kind —
// purely for *display* under WeightHero (see app/workout/[id]/index.tsx):
// "25 kg" for a two-dumbbell row is ambiguous (per hand, or total?), since
// the DB always stores/logs the weight of a single implement (see
// weightEstimation.ts's "Dumbbell/kettlebell figures are per-hand" comment).
// This never feeds scoring, logging, or the DB — only which caption/total
// line renders under the number.

export type ImplementKey = 'dumbbell' | 'kettlebell';

export type LoadLayout = {
  implementCount: 1 | 2;
  implementKey: ImplementKey;
  // Always true: the weight the user enters/logs is for one implement,
  // regardless of implementCount. Kept as an explicit field (rather than
  // inlined into callers) so that invariant is documented at the type level.
  perHand: true;
};

// Checked before ONE_IMPLEMENT_PATTERN below — some ids match both (e.g.
// "Double_Kettlebell_Alternating_Hang_Clean" contains both "Double_" and
// "Alternating"); the explicit "two implements" signal in the name wins,
// since alternating just describes the tempo, not the count.
const TWO_IMPLEMENT_PATTERN = /two[-_](arm|dumbbell|kettlebell)|double_(kettlebell|dumbbell)/i;

// "Alternate/Alternating" means one implement moves at a time (the other
// hand rests mid-rep) — treated as a single-implement layout for display,
// same as an explicit "One-Arm_" name.
const ONE_IMPLEMENT_PATTERN = /one[-_]arm|alternat|single[-_]/i;

// Exceptions for ids that don't carry an explicit two/one-implement marker
// in their name but aren't the dumbbell/kettlebell default either. Verified
// against the seeded exercise list (by equipment); kept as an explicit table
// rather than a bigger regex — same approach as the curated exception sets
// in src/db/seed/enrichment.ts (STAPLES, PARTNER_REQUIRED, ...).
//
// The single-kettlebell entries below lean on this dataset's own naming
// convention: every genuine two-kettlebell movement is prefixed "Two-Arm_
// Kettlebell_" or "Double_Kettlebell_" (already caught by
// TWO_IMPLEMENT_PATTERN) — so an unprefixed "Kettlebell_X" name is, by that
// same convention, single-implement even without "one-arm"/"alternate"
// wording (classic single-kettlebell movements: get-ups, windmills, goblet
// squat, cleans, swings-style pulls).
const SINGLE_IMPLEMENT_EXCEPTIONS: ReadonlySet<string> = new Set([
  'Advanced_Kettlebell_Windmill',
  'Bent_Press',
  'Bottoms-Up_Clean_From_The_Hang_Position',
  'Goblet_Squat',
  'Kettlebell_Dead_Clean',
  'Kettlebell_Figure_8',
  'Kettlebell_Hang_Clean',
  'Kettlebell_One-Legged_Deadlift',
  'Kettlebell_Pass_Between_The_Legs',
  'Kettlebell_Pirate_Ships',
  'Kettlebell_Pistol_Squat',
  'Kettlebell_Seated_Press',
  'Kettlebell_Seesaw_Press',
  'Kettlebell_Sumo_High_Pull',
  'Kettlebell_Thruster',
  'Kettlebell_Turkish_Get-Up_Lunge_style',
  'Kettlebell_Turkish_Get-Up_Squat_style',
  'Kettlebell_Windmill',
  'Leg-Over_Floor_Press',
  'Lunge_Pass_Through',
  'Open_Palm_Kettlebell_Clean',
  // Dumbbell movements held as a single implement (in one or both hands)
  // despite no one-arm/alternate wording in the name.
  'Around_The_Worlds',
  'Calf_Raise_On_A_Dumbbell',
  'Spell_Caster',
  'Vertical_Swing',
]);

const TWO_IMPLEMENT_EXCEPTIONS: ReadonlySet<string> = new Set(['Plyo_Kettlebell_Pushups']);

export function loadLayout(exercise: Pick<Exercise, 'id' | 'equipment'>): LoadLayout | null {
  if (exercise.equipment !== 'dumbbell' && exercise.equipment !== 'kettlebells') return null;

  const implementKey: ImplementKey = exercise.equipment === 'kettlebells' ? 'kettlebell' : 'dumbbell';
  const implementCount: 1 | 2 =
    TWO_IMPLEMENT_EXCEPTIONS.has(exercise.id) || TWO_IMPLEMENT_PATTERN.test(exercise.id)
      ? 2
      : SINGLE_IMPLEMENT_EXCEPTIONS.has(exercise.id) || ONE_IMPLEMENT_PATTERN.test(exercise.id)
        ? 1
        // Default: paired dumbbell/kettlebell press/row/curl/raise work,
        // the dominant case for this equipment (see module doc comment).
        : 2;

  return { implementCount, implementKey, perHand: true };
}
