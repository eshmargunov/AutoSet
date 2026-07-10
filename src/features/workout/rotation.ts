// Push/Pull/Legs, grouped by movement pattern rather than raw body part —
// e.g. shoulders sit on Push (heavily recruited by bench/overhead press,
// research consistently shows synergist-first ordering trains better),
// not Legs. Each muscle gets hit 2x/week if the app is used ~6x/week and
// 1x/week at 3x/week — both within the frequency range shown to beat
// classic 1x/week "bro splits" for hypertrophy at equal volume (Schoenfeld
// et al., 2016 meta-analysis and later work). See ALGORITHM.md.
export const MUSCLE_GROUP_ROTATION = [
  { label: 'Push (Chest, Shoulders, Triceps)', muscleNames: ['chest', 'shoulders', 'triceps'] },
  { label: 'Pull (Back, Biceps)', muscleNames: ['lats', 'middle back', 'lower back', 'biceps'] },
  {
    label: 'Legs',
    muscleNames: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors'],
  },
] as const;
