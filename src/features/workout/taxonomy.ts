// src/features/workout/taxonomy.ts
//
// Single source of truth for the Region/Pattern/Priority taxonomy used by
// both the scoring algorithm (scoring.ts) and the seed-time classifier
// (src/db/seed/enrichment.ts). Previously each module re-declared its own
// copy (scoring.ts even fell back to plain `string`); see ALGORITHM.md's
// "Open coupling note". Keep these as closed sets — the seed script asserts
// every derived value is a member (see enrichment.ts's assertEnrichment), so
// a typo here fails loudly instead of silently widening a column to `string`.

export const REGIONS = [
  'chest_upper', 'chest_mid', 'chest_lower',
  'back_vertical', 'back_horizontal', 'back_lower', 'traps', 'posterior_chain',
  'delt_front', 'delt_side', 'delt_rear',
  'quad', 'quad_unilateral', 'quad_isolation',
  'ham_hinge', 'ham_curl',
  'glute',
  'bicep', 'bicep_stretch',
  'tricep', 'tricep_longhead',
  'calf_gastroc', 'calf_soleus',
] as const;
export type Region = (typeof REGIONS)[number];

export const PATTERNS = [
  // push
  'horizontal_press', 'incline_press', 'decline_press', 'chest_fly',
  'overhead_press', 'lateral_raise', 'front_raise', 'rear_delt', 'upright_row',
  // pull
  'vertical_pull', 'horizontal_pull', 'straight_arm', 'shrug',
  // legs / posterior chain
  'squat', 'lunge', 'leg_press', 'knee_extension',
  'hip_hinge', 'knee_flexion', 'hip_thrust', 'glute_kickback',
  'calf_raise',
  // arms
  'curl', 'hammer_curl', 'preacher_curl', 'concentration_curl',
  'pushdown', 'skullcrusher', 'overhead_extension', 'close_grip_press', 'dip',
] as const;
export type Pattern = (typeof PATTERNS)[number];

export type Priority = 1 | 2 | 3;
