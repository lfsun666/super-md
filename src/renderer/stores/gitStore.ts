import { create } from 'zustand';
import type { GitStatus, GitFile, CommitNode, BranchInfo, AheadBehind, ShelfEntry } from '../../shared/types';
import { useWorkspaceStore } from './workspaceStore';

/** Request to show a file diff in the main editor area (set by the Git panel). */
export interface DiffViewRequest {
  filePath: string;
  relativePath: string;
  staged: boolean;
  fileStatus: GitFile['status'];
}

interface GitState {
  status: GitStatus | null;
  currentBranch: string;
  branches: { local: BranchInfo[]; remote: BranchInfo[] };
  aheadBehind: AheadBehind;
  log: CommitNode[];
  stashes: ShelfEntry[];
  loading: boolean;
  /** Non-null while the main window shows a diff instead of the editor. */
  diffView: DiffViewRequest | null;
  openDiff: (req: DiffViewRequest) => void;
  closeDiff: () => void;
  setStatus: (status: GitStatus | null) => void;
  setCurrentBranch: (branch: string) => void;
  setBranches: (branches: { local: BranchInfo[]; remote: BranchInfo[] }) => void;
  setAheadBehind: (ab: AheadBehind) => void;
  setLog: (log: CommitNode[]) => void;
  setLoading: (loading: boolean) => void;
  refresh: () => Promise<void>;
}

export const useGitStore = create<GitState>((set, get) => ({
  status: null,
  currentBranch: 'main',
  branches: { local: [], remote: [] },
  aheadBehind: { ahead: 0, behind: 0 },
  log: [],
  stashes: [],
  loading: false,
  diffView: null,
  openDiff: (req) => set({ diffView: req }),
  closeDiff: () => set({ diffView: null }),
  setStatus: (status) => set({ status }),
  setCurrentBranch: (branch) => set({ currentBranch: branch }),
  setBranches: (branches) => set({ branches }),
  setAheadBehind: (ab) => set({ aheadBehind: ab }),
  setLog: (log) => set({ log }),
  setLoading: (loading) => set({ loading }),
  refresh: async () => {
    set({ loading: true });
    try {
      const { repoPath } = useWorkspaceStore.getState();
      if (!repoPath) return;
      const [status, branch, branchList, ab, log, stashes] = await Promise.all([
        window.api.git.status(repoPath),
        window.api.git.currentBranch(repoPath),
        window.api.git.branches(repoPath),
        window.api.git.aheadBehind(repoPath),
        window.api.git.log(repoPath, 200),
        window.api.git.stashList(repoPath).catch(() => []),
      ]);
      set({
        status,
        currentBranch: branch,
        branches: { local: branchList.local, remote: branchList.remote },
        aheadBehind: ab,
        log,
        stashes,
      });
    } catch (err) {
      console.error('[gitStore] refresh failed:', err);
    } finally {
      set({ loading: false });
    }
  },
}));
