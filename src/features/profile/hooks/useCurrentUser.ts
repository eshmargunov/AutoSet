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
  const [isLoading, setIsLoading] = useState(true);
  const [refetchToken, setRefetchToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    getUser().then((result) => {
      if (!cancelled) {
        setUser(result);
        setIsLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [refetchToken]);

  return { user, isLoading, refetch: () => setRefetchToken((t) => t + 1) };
}
