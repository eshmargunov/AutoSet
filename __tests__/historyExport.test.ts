import { buildHistoryExportPayload } from '../src/features/profile/historyExport';

describe('historyExport', () => {
  describe('buildHistoryExportPayload', () => {
    test('carries the session count and list through unchanged', () => {
      const sessions = [
        {
          id: 1,
          startedAt: '2026-01-01T00:00:00.000Z',
          endedAt: '2026-01-01T01:00:00.000Z',
          feedback: null,
          muscleGroupNames: ['chest'],
          exercises: [],
        },
      ];

      const payload = buildHistoryExportPayload('Alex', sessions);

      expect(payload.firstName).toBe('Alex');
      expect(payload.sessionCount).toBe(1);
      expect(payload.sessions).toBe(sessions);
      expect(typeof payload.exportedAt).toBe('string');
    });
  });
});
