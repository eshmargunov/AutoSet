import { Directory, File, Paths } from 'expo-file-system';

// One fixed filename per user (not a fresh name per upload) so a new photo
// simply overwrites the old file in place — no orphaned files to track or
// garbage-collect.
const AVATARS_DIR_NAME = 'avatars';

function avatarFile(userId: number): File {
  return new File(Paths.document, AVATARS_DIR_NAME, `avatar-${userId}.jpg`);
}

// Copies the image picked from the library into a permanent local file
// (expo-image-picker's own result uri lives in a transient cache location
// that isn't guaranteed to survive), and returns the file:// uri to store on
// the user row.
export async function saveAvatarFile(userId: number, pickedUri: string): Promise<string> {
  const dir = new Directory(Paths.document, AVATARS_DIR_NAME);
  if (!dir.exists) {
    dir.create({ intermediates: true });
  }

  const destination = avatarFile(userId);
  await new File(pickedUri).copy(destination, { overwrite: true });
  return destination.uri;
}

// Best-effort cleanup (e.g. when removing/replacing a photo, or deleting the
// profile) — safe to call even if the file was already removed.
export function deleteAvatarFile(avatarPath: string): void {
  const file = new File(avatarPath);
  if (file.exists) {
    file.delete();
  }
}
