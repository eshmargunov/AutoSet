import type { WorkoutHistoryExportSession } from '../workout/types';

export type HistoryExportPayload = {
  exportedAt: string;
  firstName: string;
  sessionCount: number;
  sessions: WorkoutHistoryExportSession[];
};

export function buildHistoryExportPayload(
  firstName: string,
  sessions: WorkoutHistoryExportSession[],
): HistoryExportPayload {
  return {
    exportedAt: new Date().toISOString(),
    firstName,
    sessionCount: sessions.length,
    sessions,
  };
}
