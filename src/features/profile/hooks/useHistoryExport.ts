import * as MailComposer from 'expo-mail-composer';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getWorkoutHistoryExport } from '@/features/workout/api';

import { buildHistoryExportPayload } from '../historyExport';
import { writeHistoryExportFile } from '../historyExportFile';

export type UseHistoryExport = {
  isExporting: boolean;
  exportError: string | null;
  exportHistory: (email: string) => Promise<boolean>;
};

// Sends the full workout history as a JSON attachment through the device's
// own mail app (expo-mail-composer) rather than a backend email service —
// this project has no server component, and the managed-Expo-workflow rule
// (CLAUDE.md) rules out a custom native mailer. The user still reviews and
// taps Send themselves; this only pre-fills the recipient/subject/body/attachment.
export function useHistoryExport(userId: number | undefined, firstName: string | undefined): UseHistoryExport {
  const { t } = useTranslation(['profile', 'common']);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  async function exportHistory(email: string): Promise<boolean> {
    if (!userId) return false;

    setExportError(null);
    setIsExporting(true);
    try {
      const available = await MailComposer.isAvailableAsync();
      if (!available) {
        setExportError(t('profile:historyExport.noMailApp'));
        return false;
      }

      const sessions = await getWorkoutHistoryExport(userId);
      const payload = buildHistoryExportPayload(firstName ?? '', sessions);
      const file = writeHistoryExportFile(payload);
      try {
        const result = await MailComposer.composeAsync({
          recipients: [email],
          subject: t('profile:historyExport.emailSubject'),
          body: t('profile:historyExport.emailBody', { count: sessions.length }),
          attachments: [file.uri],
        });
        return (
          result.status === MailComposer.MailComposerStatus.SENT ||
          result.status === MailComposer.MailComposerStatus.SAVED
        );
      } finally {
        if (file.exists) file.delete();
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : t('common:genericError'));
      return false;
    } finally {
      setIsExporting(false);
    }
  }

  return { isExporting, exportError, exportHistory };
}
