import { useWorkspaceStore } from '../stores/workspaceStore';
import { useGitStore } from '../stores/gitStore';
import { addRecentWorkspace } from './recentWorkspaces';

/**
 * Open a folder as the current Space — the ONE place that wires up the
 * workspace store, last-workspace persistence, the MRU list and git refresh.
 * (Title bar Space menu, left dock and command palette all share this.)
 */
export async function openWorkspacePath(folderPath: string): Promise<void> {
  const name = folderPath.split(/[/\\]/).pop() || folderPath;
  const isGitRepo = (await window.api?.git?.isRepo(folderPath)) ?? false;
  useWorkspaceStore.getState().setWorkspace(folderPath, name, isGitRepo);
  window.api?.settings?.set('lastWorkspace', folderPath);
  await addRecentWorkspace(folderPath);
  if (isGitRepo) useGitStore.getState().refresh();
}

/** Repository name derived from a clone URL ("…/super-md.git" → "super-md"). */
export function repoNameFromUrl(url: string): string {
  const last = url.replace(/[/\\]+$/, '').split(/[/\\:]/).pop() || '';
  return last.replace(/\.git$/i, '');
}
