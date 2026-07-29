import { useEffect } from 'react';
import { useGitStore } from '../stores/gitStore';

export function useGitStatus() {
  const { status, loading, refresh } = useGitStore();

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 3000);
    return () => clearInterval(interval);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return { status, loading, refresh };
}
