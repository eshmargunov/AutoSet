import { selectHomeStateType } from '../src/features/workout/homeState';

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
