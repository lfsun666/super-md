import { create } from 'zustand';

interface WorkspaceState {
  repoPath: string | null;
  repoName: string;
  isRepo: boolean;
  setWorkspace: (path: string | null, name: string, isRepo: boolean) => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  repoPath: null,
  repoName: '',
  isRepo: false,
  setWorkspace: (path, name, isRepo) => set({ repoPath: path, repoName: name, isRepo }),
}));
