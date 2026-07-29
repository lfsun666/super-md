import { useEffect } from 'react';

// Stub — full implementation in Phase 3 with chokidar IPC events
export function useFileWatcher(_dirPath: string | null, _onChanged: () => void) {
  useEffect(() => {
    if (!_dirPath) return;
    const unsub = window.api.fs.onChanged((event) => {
      _onChanged();
    });
    return unsub;
  }, [_dirPath]); // eslint-disable-line react-hooks/exhaustive-deps
}
