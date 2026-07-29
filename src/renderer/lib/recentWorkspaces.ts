/** MRU list of recently opened workspace folders, persisted via settings. */

const KEY = 'recentWorkspaces';
const MAX_ENTRIES = 8;

export async function getRecentWorkspaces(): Promise<string[]> {
  try {
    const raw = await window.api?.settings?.get(KEY);
    if (!Array.isArray(raw)) return [];
    return raw.filter((p): p is string => typeof p === 'string' && p.length > 0);
  } catch {
    return [];
  }
}

/** Move (or insert) the given path to the front of the MRU list. */
export async function addRecentWorkspace(folderPath: string): Promise<void> {
  try {
    const list = await getRecentWorkspaces();
    const next = [
      folderPath,
      ...list.filter((p) => p.toLowerCase() !== folderPath.toLowerCase()),
    ].slice(0, MAX_ENTRIES);
    await window.api?.settings?.set(KEY, next);
  } catch {
    // Persisting the MRU list is best-effort.
  }
}

export async function removeRecentWorkspace(folderPath: string): Promise<void> {
  try {
    const list = await getRecentWorkspaces();
    await window.api?.settings?.set(
      KEY,
      list.filter((p) => p.toLowerCase() !== folderPath.toLowerCase())
    );
  } catch {
    // Best-effort.
  }
}
