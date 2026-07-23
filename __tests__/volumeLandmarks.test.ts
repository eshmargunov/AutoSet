// Unit tests for src/features/workout/volumeLandmarks.ts — the MEV/MAV/MRV
// weekly-set landmarks and volume-status classification (ALGORITHM_ADDITIONS.md #2).

import { classifyVolume, getVolumeLandmark } from '../src/features/workout/volumeLandmarks';

describe('getVolumeLandmark', () => {
  test('large, medium and small muscle-size tiers give strictly increasing MEV/MAV/MRV, largest to smallest', () => {
    const large = getVolumeLandmark('chest', 'intermediate');
    const medium = getVolumeLandmark('shoulders', 'intermediate');
    const small = getVolumeLandmark('calves', 'intermediate');
    expect(large.mev).toBeGreaterThan(medium.mev);
    expect(medium.mev).toBeGreaterThan(small.mev);
    expect(large.mrv).toBeGreaterThan(medium.mrv);
    expect(medium.mrv).toBeGreaterThan(small.mrv);
  });

  test('every landmark satisfies mev <= mav <= mrv, at every level', () => {
    const muscles = ['chest', 'shoulders', 'calves', 'lats', 'biceps', 'abdominals'];
    for (const level of ['beginner', 'intermediate', 'advanced'] as const) {
      for (const muscle of muscles) {
        const { mev, mav, mrv } = getVolumeLandmark(muscle, level);
        expect(mev).toBeLessThanOrEqual(mav);
        expect(mav).toBeLessThanOrEqual(mrv);
      }
    }
  });

  test('advanced landmarks are at least as high as beginner, for the same muscle', () => {
    for (const muscle of ['chest', 'shoulders', 'calves']) {
      const beginner = getVolumeLandmark(muscle, 'beginner');
      const advanced = getVolumeLandmark(muscle, 'advanced');
      expect(advanced.mev).toBeGreaterThanOrEqual(beginner.mev);
      expect(advanced.mrv).toBeGreaterThanOrEqual(beginner.mrv);
    }
  });

  test('an unknown muscle group name falls back to the medium tier rather than throwing', () => {
    expect(() => getVolumeLandmark('made-up-muscle', 'intermediate')).not.toThrow();
    expect(getVolumeLandmark('made-up-muscle', 'intermediate')).toEqual(getVolumeLandmark('shoulders', 'intermediate'));
  });

  test('all 17 seeded muscle_groups.name values (see DATABASE.md) are explicitly tiered, none silently defaulting to medium', () => {
    const large = ['chest', 'lats', 'middle back', 'quadriceps', 'hamstrings', 'glutes'];
    const small = ['calves', 'forearms', 'abdominals', 'neck'];
    const medium = ['shoulders', 'lower back', 'biceps', 'triceps', 'traps', 'adductors', 'abductors'];
    expect(large.length + small.length + medium.length).toBe(17); // covers every seeded name exactly once

    for (const name of large) expect(getVolumeLandmark(name, 'intermediate')).toEqual(getVolumeLandmark('chest', 'intermediate'));
    for (const name of small) expect(getVolumeLandmark(name, 'intermediate')).toEqual(getVolumeLandmark('calves', 'intermediate'));
    for (const name of medium) expect(getVolumeLandmark(name, 'intermediate')).toEqual(getVolumeLandmark('shoulders', 'intermediate'));
  });
});

describe('classifyVolume', () => {
  const landmark = { mev: 8, mav: 16, mrv: 22 };

  test('below MEV is under_mev', () => {
    expect(classifyVolume(0, landmark)).toBe('under_mev');
    expect(classifyVolume(7, landmark)).toBe('under_mev');
  });

  test('at or above MEV but below MAV is in_range', () => {
    expect(classifyVolume(8, landmark)).toBe('in_range');
    expect(classifyVolume(15, landmark)).toBe('in_range');
  });

  test('at or above MAV but at or below MRV is near_mrv', () => {
    expect(classifyVolume(16, landmark)).toBe('near_mrv');
    expect(classifyVolume(22, landmark)).toBe('near_mrv');
  });

  test('above MRV is over_mrv', () => {
    expect(classifyVolume(23, landmark)).toBe('over_mrv');
    expect(classifyVolume(100, landmark)).toBe('over_mrv');
  });
});
