import type { WorkoutHistoryExportSession } from '../workout/types';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_PATTERN.test(email.trim());
}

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
