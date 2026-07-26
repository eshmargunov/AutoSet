// Unit test for src/features/workout/restDuration.ts — flat rest-timer
// duration, regardless of goal or exercise mechanic (see ALGORITHM.md §1f).

import { estimateRestSeconds } from '../src/features/workout/restDuration';

describe('estimateRestSeconds', () => {
  test('is always 60 seconds', () => {
    expect(estimateRestSeconds()).toBe(60);
  });
});
