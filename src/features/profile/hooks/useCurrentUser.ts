import { useEffect, useState } from 'react';

import { getUser } from '../api';
import type { User } from '../types';

export type UseCurrentUser = {
  user: User | null;
  isLoading: boolean;
  refetch: () => void;
};

export function useCurrentUser(): UseCurrentUser {
  const [user, setUser] = useState<User | null>(null);
  const [refetchToken, setRefetchToken] = useState(0);
  // Loading is derived by comparing the token a fetch resolved for against
  // the current one, rather than toggled imperatively — avoids an extra
  // synchronous render on every refetch (see useEffect below).
  const [loadedToken, setLoadedToken] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    getUser().then((result) => {
      if (!cancelled) {
        setUser(result);
        setLoadedToken(refetchToken);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [refetchToken]);

  return {
    user,
    isLoading: loadedToken !== refetchToken,
    refetch: () => setRefetchToken((t) => t + 1),
  };
}
