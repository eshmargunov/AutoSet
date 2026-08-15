import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getWorkoutHistoryExport } from '@/features/workout/api';

import { buildHistoryExportPayload } from '../historyExport';
import { writeHistoryExportFile } from '../historyExportFile';

export type UseHistoryExport = {
  isExporting: boolean;
  exportError: string | null;
  exportHistory: () => Promise<void>;
};

// Hands the full workout history off as a JSON file through the OS share
// sheet (expo-sharing) rather than a backend email service — this project
// has no server component, and the managed-Expo-workflow rule (CLAUDE.md)
// rules out a custom native mailer. The user picks whichever app they want
// to send it through (mail, Drive, messenger, ...) from the system sheet
// Android/iOS already provide.
export function useHistoryExport(userId: number | undefined, firstName: string | undefined): UseHistoryExport {
  const { t } = useTranslation(['profile', 'common']);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  async function exportHistory(): Promise<void> {
    if (!userId) return;

    setExportError(null);
    setIsExporting(true);
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        setExportError(t('profile:historyExport.noShareTarget'));
        return;
      }

      const sessions = await getWorkoutHistoryExport(userId);
      const payload = buildHistoryExportPayload(firstName ?? '', sessions);
      const file = writeHistoryExportFile(payload);
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/json',
        dialogTitle: t('profile:historyExport.shareDialogTitle'),
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : t('common:genericError'));
    } finally {
      setIsExporting(false);
    }
  }

  return { isExporting, exportError, exportHistory };
}
