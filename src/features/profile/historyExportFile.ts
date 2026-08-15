import { File, Paths } from 'expo-file-system';

import type { HistoryExportPayload } from './historyExport';

// Written to the cache dir, not the document dir — this is a throwaway mail
// attachment, not app data that needs to survive a restart. Callers delete it
// themselves once MailComposer.composeAsync resolves (see useHistoryExport).
// Kept out of historyExport.ts so that file (pure validation/payload logic,
// unit-tested) doesn't drag in expo-file-system — same split as
// avatarStorage.ts vs. the rest of the profile feature.
export function writeHistoryExportFile(payload: HistoryExportPayload): File {
  const file = new File(Paths.cache, `autoset-history-${Date.now()}.json`);
  file.write(JSON.stringify(payload, null, 2));
  return file;
}
