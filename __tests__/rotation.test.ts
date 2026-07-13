// Unit tests for matchRotationKey in src/features/workout/rotation.ts — the
// display-only helper that maps a session's stored muscle-group names back
// to the Push/Pull/Legs entry that most likely produced it (see the active
// workout screen's short title heading).

import { matchRotationKey } from '../src/features/workout/rotation';

describe('matchRotationKey', () => {
  test('matches a push session', () => {
    expect(matchRotationKey(['chest', 'shoulders', 'triceps'])).toBe('push');
  });

  test('matches a pull session', () => {
    expect(matchRotationKey(['lats', 'biceps'])).toBe('pull');
  });

  test('matches a legs session with a partial subset of leg muscle groups', () => {
    expect(matchRotationKey(['quadriceps', 'hamstrings', 'glutes', 'calves'])).toBe('legs');
  });

  test('picks the entry with the highest overlap when names could ambiguously match more than one', () => {
    // 'biceps' alone overlaps only Pull; adding a second Pull-only name
    // should keep it Pull rather than flip to another entry.
    expect(matchRotationKey(['biceps', 'lats', 'middle back'])).toBe('pull');
  });

  test('returns null when no muscle group name overlaps any rotation entry', () => {
    expect(matchRotationKey(['forearms'])).toBeNull();
  });

  test('returns null for an empty list', () => {
    expect(matchRotationKey([])).toBeNull();
  });
});
