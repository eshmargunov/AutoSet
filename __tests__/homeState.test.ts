import { isSessionCompletedToday, selectHomeStateType } from '../src/features/workout/homeState';

describe('isSessionCompletedToday', () => {
  test('a session that started and ended the same day counts as completed today', () => {
    const session = { startedAt: new Date(2026, 7, 15, 18, 0), endedAt: new Date(2026, 7, 15, 18, 46) };
    expect(isSessionCompletedToday(session, new Date(2026, 7, 15, 20, 0))).toBe(true);
  });

  test('a session started late and finished just after midnight counts as today relative to when it ended, not when it started', () => {
    const session = { startedAt: new Date(2026, 7, 14, 23, 50), endedAt: new Date(2026, 7, 15, 0, 40) };
    // "now" is shortly after finishing, on the day it ended — this must not
    // read as yesterday's session (which would skip completed_today and
    // show tomorrow's plan instead of the workout just finished).
    expect(isSessionCompletedToday(session, new Date(2026, 7, 15, 0, 45))).toBe(true);
  });

  test('a session from a genuinely earlier day is not completed today', () => {
    const session = { startedAt: new Date(2026, 7, 14, 18, 0), endedAt: new Date(2026, 7, 14, 18, 46) };
    expect(isSessionCompletedToday(session, new Date(2026, 7, 15, 9, 0))).toBe(false);
  });
});

describe('selectHomeStateType', () => {
  test('an in-progress session always wins, regardless of deload/completion', () => {
    expect(
      selectHomeStateType({
        hasInProgress: true,
        hasCompletedToday: true,
        deloadStatus: 'recommended',
        hasNextRotation: true,
      }),
    ).toBe('in_progress');
  });

  test('a session completed today wins over deload framing', () => {
    expect(
      selectHomeStateType({
        hasInProgress: false,
        hasCompletedToday: true,
        deloadStatus: 'active',
        hasNextRotation: true,
      }),
    ).toBe('completed_today');
  });

  test('an active deload with a next rotation reads as deload_active', () => {
    expect(
      selectHomeStateType({
        hasInProgress: false,
        hasCompletedToday: false,
        deloadStatus: 'active',
        hasNextRotation: true,
      }),
    ).toBe('deload_active');
  });

  test('a recommended deload with a next rotation reads as deload_suggested', () => {
    expect(
      selectHomeStateType({
        hasInProgress: false,
        hasCompletedToday: false,
        deloadStatus: 'recommended',
        hasNextRotation: true,
      }),
    ).toBe('deload_suggested');
  });

  test('no deload and a next rotation reads as ready', () => {
    expect(
      selectHomeStateType({
        hasInProgress: false,
        hasCompletedToday: false,
        deloadStatus: 'none',
        hasNextRotation: true,
      }),
    ).toBe('ready');
  });

  test('a deload status without a next rotation still falls back to neutral', () => {
    expect(
      selectHomeStateType({
        hasInProgress: false,
        hasCompletedToday: false,
        deloadStatus: 'active',
        hasNextRotation: false,
      }),
    ).toBe('neutral');
  });

  test('nothing at all reads as neutral', () => {
    expect(
      selectHomeStateType({
        hasInProgress: false,
        hasCompletedToday: false,
        deloadStatus: 'none',
        hasNextRotation: false,
      }),
    ).toBe('neutral');
  });
});
