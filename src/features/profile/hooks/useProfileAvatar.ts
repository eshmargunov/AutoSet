import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { updateUserAvatar } from '../api';
import { deleteAvatarFile, saveAvatarFile } from '../avatarStorage';
import type { User } from '../types';

export type UseProfileAvatar = {
  isUpdating: boolean;
  avatarError: string | null;
  pickAvatar: () => Promise<void>;
  removeAvatar: () => Promise<void>;
};

// Reads/writes avatarPath through onSaved (a refetch of the current user)
// rather than holding its own copy — same pattern as useProfileDeletion,
// keeps the DB the single source of truth instead of duplicating user state.
export function useProfileAvatar(user: User | null, onSaved: () => void): UseProfileAvatar {
  const { t } = useTranslation(['profile', 'common']);
  const [isUpdating, setIsUpdating] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  async function pickAvatar() {
    if (!user) return;

    setAvatarError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setAvatarError(t('profile:photoPermissionDenied'));
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.6,
    });
    if (result.canceled) return;

    const previousAvatarPath = user.avatarPath;
    setIsUpdating(true);
    try {
      const avatarPath = await saveAvatarFile(user.id, result.assets[0].uri);
      await updateUserAvatar(user.id, avatarPath);
      // Old file is a distinct path from the new one (saveAvatarFile always
      // returns the same fixed per-user filename), so this only ever fires
      // on a genuinely stale leftover — never right after overwriting it.
      if (previousAvatarPath && previousAvatarPath !== avatarPath) {
        deleteAvatarFile(previousAvatarPath);
      }
      onSaved();
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : t('common:genericError'));
    } finally {
      setIsUpdating(false);
    }
  }

  async function removeAvatar() {
    if (!user?.avatarPath) return;

    const previousAvatarPath = user.avatarPath;
    setAvatarError(null);
    setIsUpdating(true);
    try {
      await updateUserAvatar(user.id, null);
      deleteAvatarFile(previousAvatarPath);
      onSaved();
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : t('common:genericError'));
    } finally {
      setIsUpdating(false);
    }
  }

  return { isUpdating, avatarError, pickAvatar, removeAvatar };
}
