import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { deleteUser } from '../api';
import { deleteAvatarFile } from '../avatarStorage';

export type UseProfileDeletion = {
  isDeleting: boolean;
  deleteError: string | null;
  deleteProfile: () => Promise<void>;
};

export function useProfileDeletion(
  userId: number | undefined,
  avatarPath?: string | null,
): UseProfileDeletion {
  const { t } = useTranslation('common');
  const router = useRouter();
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function deleteProfile() {
    if (!userId) return;

    setDeleteError(null);
    setIsDeleting(true);
    try {
      await deleteUser(userId);
      if (avatarPath) deleteAvatarFile(avatarPath);
      router.replace('/onboarding');
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : t('genericError'));
      setIsDeleting(false);
    }
  }

  return { isDeleting, deleteError, deleteProfile };
}
