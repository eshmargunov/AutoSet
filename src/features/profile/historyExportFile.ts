import { File, Paths } from 'expo-file-system';

import type { HistoryExportPayload } from './historyExport';

// Fixed filename (not timestamped) so a new export simply overwrites the
// previous one in place — same pattern as avatarStorage.ts's per-user avatar
// file, no orphaned exports to track or garbage-collect.
const EXPORT_FILE_NAME = 'autoset-history-export.json';

// Written to the cache dir, not the document dir — this is a throwaway
// share-sheet attachment, not app data that needs to survive a restart.
// Deliberately never deleted by the caller after Sharing.shareAsync resolves:
// that promise resolves once the share intent is dispatched, not once the
// receiving app has actually read the file (fire-and-forget on Android), so
// deleting it immediately races whichever app the user picked — this is what
// caused Gmail's "couldn't attach file" error under the previous
// mail-composer-based flow this replaced.
export function writeHistoryExportFile(payload: HistoryExportPayload): File {
  const file = new File(Paths.cache, EXPORT_FILE_NAME);
  file.write(JSON.stringify(payload, null, 2));
  return file;
}
