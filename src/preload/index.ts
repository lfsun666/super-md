import { contextBridge, ipcRenderer } from 'electron';
import type {
  FileNode,
  GitStatus,
  GitDiff,
  CommitNode,
  BranchInfo,
  AheadBehind,
  AppSettings,
  ShelfEntry,
  CommitDetail,
  CommitFileChange,
  FileHistoryEntry,
  SearchMatch,
  ImageScanEntry,
  CheckoutResult,
  CheckoutStrategy,
  MergeResult,
  MergeConflictState,
  ConflictVersions,
} from '../shared/types';

import {
  FS_READ_FILE,
  FS_WRITE_FILE,
  FS_READ_DIR_TREE,
  FS_OPEN_FOLDER,
  FS_CREATE_FILE,
  FS_CREATE_DIR,
  FS_RENAME,
  FS_DELETE,
  FS_WRITE_FILE_BASE64,
  FS_READ_FILE_BASE64,
  FS_COPY_FILE,
  FS_WATCH_START,
  FS_WATCH_STOP,
  FS_CHANGED,
  GIT_STATUS,
  GIT_DIFF,
  GIT_STAGE,
  GIT_UNSTAGE,
  GIT_STAGE_ALL,
  GIT_UNSTAGE_ALL,
  GIT_COMMIT,
  GIT_LOG,
  GIT_BRANCHES,
  GIT_CHECKOUT,
  GIT_CHECKOUT_RESOLVE,
  GIT_CREATE_BRANCH,
  GIT_DELETE_BRANCH,
  GIT_PUSH,
  GIT_PULL,
  GIT_FETCH,
  GIT_MERGE,
  GIT_PUSH_BRANCH,
  GIT_PULL_BRANCH,
  GIT_MERGE_INTO,
  GIT_CONFLICT_STATE,
  GIT_CONFLICT_VERSIONS,
  GIT_CONFLICT_RESOLVE,
  GIT_CONFLICT_SAVE,
  GIT_MERGE_COMPLETE,
  GIT_MERGE_ABORT,
  GIT_CURRENT_BRANCH,
  GIT_AHEAD_BEHIND,
  GIT_IS_REPO,
  GIT_CLONE,
  GIT_DISCARD,
  GIT_STASH_LIST,
  GIT_STASH_PUSH,
  GIT_STASH_APPLY,
  GIT_STASH_POP,
  GIT_STASH_DROP,
  GIT_STASH_FILES,
  GIT_STASH_FILE_DIFF,
  GIT_STASH_RENAME,
  GIT_EXPORT_PATCH,
  GIT_APPLY_PATCH,
  GIT_COMMIT_DETAIL,
  GIT_COMMIT_FILE_DIFF,
  GIT_FILE_HISTORY,
  GIT_PROGRESS,
  GIT_OPERATION_COMPLETE,
  SETTINGS_GET,
  SETTINGS_SET,
  SETTINGS_STORAGE_INFO,
  SETTINGS_SET_DATA_DIR,
  DIALOG_OPEN_FOLDER,
  DIALOG_OPEN_FILE,
  DIALOG_SAVE_FILE,
  DIALOG_CONFIRM,
  EXPORT_PDF,
  SEARCH_IN_FILES,
  IMAGES_SCAN,
  SHELL_SHOW_ITEM,
  SHELL_OPEN_EXTERNAL,
} from '../shared/ipcChannels';

export interface SaveDialogOptions {
  defaultPath?: string;
  filters?: { name: string; extensions: string[] }[];
}

export interface ConfirmDialogOptions {
  message: string;
  detail?: string;
  confirmLabel?: string;
  danger?: boolean;
}

export interface StorageInfo {
  settingsFile: string;
  dataDir: string | null;
  defaultDir: string;
}

export interface ElectronAPI {
  fs: {
    readFile: (filePath: string) => Promise<string>;
    writeFile: (filePath: string, content: string) => Promise<void>;
    readDirTree: (dirPath: string) => Promise<FileNode>;
    openFolder: (folderPath: string) => Promise<FileNode>;
    createFile: (dirPath: string, name: string) => Promise<string>;
    createDir: (parentPath: string, name: string) => Promise<string>;
    rename: (oldPath: string, newPath: string) => Promise<void>;
    delete: (targetPath: string) => Promise<void>;
    writeFileBase64: (filePath: string, base64: string) => Promise<void>;
    readFileBase64: (filePath: string) => Promise<string>;
    copyFile: (srcPath: string, destPath: string) => Promise<void>;
    watchStart: (dirPath: string) => Promise<void>;
    watchStop: () => Promise<void>;
    onChanged: (callback: (event: { type: string; path: string }) => void) => () => void;
  };
  git: {
    isRepo: (repoPath: string) => Promise<boolean>;
    clone: (url: string, targetPath: string) => Promise<void>;
    status: (repoPath: string) => Promise<GitStatus>;
    diff: (repoPath: string, filePath: string, staged: boolean) => Promise<GitDiff>;
    stage: (repoPath: string, filePaths: string[]) => Promise<void>;
    unstage: (repoPath: string, filePaths: string[]) => Promise<void>;
    stageAll: (repoPath: string) => Promise<void>;
    unstageAll: (repoPath: string) => Promise<void>;
    commit: (repoPath: string, message: string, amend?: boolean, files?: string[]) => Promise<string>;
    log: (repoPath: string, maxCount?: number) => Promise<CommitNode[]>;
    branches: (repoPath: string) => Promise<{
      local: BranchInfo[];
      remote: BranchInfo[];
      current: string;
    }>;
    checkout: (repoPath: string, branchName: string) => Promise<CheckoutResult>;
    checkoutResolve: (
      repoPath: string,
      branchName: string,
      strategy: CheckoutStrategy,
      files: string[]
    ) => Promise<void>;
    createBranch: (repoPath: string, branchName: string, checkout?: boolean) => Promise<void>;
    deleteBranch: (repoPath: string, branchName: string) => Promise<void>;
    push: (repoPath: string) => Promise<void>;
    pull: (repoPath: string) => Promise<void>;
    fetch: (repoPath: string) => Promise<void>;
    merge: (repoPath: string, branchName: string) => Promise<void>;
    pushBranch: (repoPath: string, branchName: string) => Promise<void>;
    pullBranch: (repoPath: string, branchName: string) => Promise<void>;
    mergeInto: (
      repoPath: string,
      sourceBranch: string,
      targetBranch: string
    ) => Promise<MergeResult>;
    conflictState: (repoPath: string) => Promise<MergeConflictState>;
    conflictVersions: (repoPath: string, relativePath: string) => Promise<ConflictVersions>;
    conflictResolve: (
      repoPath: string,
      relativePath: string,
      side: 'ours' | 'theirs'
    ) => Promise<void>;
    conflictSave: (repoPath: string, relativePath: string, content: string) => Promise<void>;
    mergeComplete: (repoPath: string) => Promise<void>;
    mergeAbort: (repoPath: string) => Promise<void>;
    currentBranch: (repoPath: string) => Promise<string>;
    aheadBehind: (repoPath: string) => Promise<AheadBehind>;
    discard: (repoPath: string, filePaths: string[]) => Promise<void>;
    stashList: (repoPath: string) => Promise<ShelfEntry[]>;
    stashPush: (repoPath: string, message?: string, files?: string[]) => Promise<void>;
    stashApply: (repoPath: string, id: string) => Promise<void>;
    stashPop: (repoPath: string, id: string) => Promise<void>;
    stashDrop: (repoPath: string, id: string) => Promise<void>;
    stashFiles: (repoPath: string, id: string) => Promise<CommitFileChange[]>;
    stashFileDiff: (repoPath: string, id: string, relativePath: string) => Promise<GitDiff>;
    stashRename: (repoPath: string, id: string, newMessage: string) => Promise<void>;
    exportPatch: (repoPath: string, outFile: string) => Promise<{ file: string; bytes: number }>;
    applyPatch: (repoPath: string, patchFile: string) => Promise<void>;
    commitDetail: (repoPath: string, sha: string) => Promise<CommitDetail>;
    commitFileDiff: (
      repoPath: string,
      sha: string,
      relativePath: string,
      oldPath?: string
    ) => Promise<GitDiff>;
    fileHistory: (
      repoPath: string,
      filePath: string,
      maxCount?: number
    ) => Promise<FileHistoryEntry[]>;
    onProgress: (callback: (event: { phase: string; progress: string }) => void) => () => void;
    onOperationComplete: (callback: (event: { operation: string }) => void) => () => void;
  };
  dialog: {
    openFolder: () => Promise<string | null>;
    openFile: () => Promise<string | null>;
    saveFile: (options?: SaveDialogOptions) => Promise<string | null>;
    confirm: (options: ConfirmDialogOptions) => Promise<boolean>;
  };
  export: {
    pdf: (html: string, outPath: string) => Promise<string>;
  };
  search: {
    inFiles: (
      rootPath: string,
      term: string,
      options?: { caseSensitive?: boolean }
    ) => Promise<SearchMatch[]>;
  };
  images: {
    scan: (rootPath: string) => Promise<ImageScanEntry[]>;
  };
  shell: {
    showInFolder: (targetPath: string) => Promise<void>;
    openExternal: (url: string) => Promise<void>;
  };
  settings: {
    get: (key: string) => Promise<unknown>;
    set: (key: string, value: unknown) => Promise<void>;
    storageInfo: () => Promise<StorageInfo>;
    setDataDir: (dir: string | null) => Promise<StorageInfo>;
  };
  window: {
    minimize: () => void;
    maximize: () => void;
    close: () => void;
    isMaximized: () => Promise<boolean>;
    onMaximizeChange: (callback: (isMaximized: boolean) => void) => () => void;
  };
}

contextBridge.exposeInMainWorld('api', {
  fs: {
    readFile: (filePath: string) => ipcRenderer.invoke(FS_READ_FILE, filePath),
    writeFile: (filePath: string, content: string) =>
      ipcRenderer.invoke(FS_WRITE_FILE, filePath, content),
    readDirTree: (dirPath: string) => ipcRenderer.invoke(FS_READ_DIR_TREE, dirPath),
    openFolder: (folderPath: string) => ipcRenderer.invoke(FS_OPEN_FOLDER, folderPath),
    createFile: (dirPath: string, name: string) =>
      ipcRenderer.invoke(FS_CREATE_FILE, dirPath, name),
    createDir: (parentPath: string, name: string) =>
      ipcRenderer.invoke(FS_CREATE_DIR, parentPath, name),
    rename: (oldPath: string, newPath: string) =>
      ipcRenderer.invoke(FS_RENAME, oldPath, newPath),
    delete: (targetPath: string) => ipcRenderer.invoke(FS_DELETE, targetPath),
    writeFileBase64: (filePath: string, base64: string) =>
      ipcRenderer.invoke(FS_WRITE_FILE_BASE64, filePath, base64),
    readFileBase64: (filePath: string) =>
      ipcRenderer.invoke(FS_READ_FILE_BASE64, filePath),
    copyFile: (srcPath: string, destPath: string) =>
      ipcRenderer.invoke(FS_COPY_FILE, srcPath, destPath),
    watchStart: (dirPath: string) => ipcRenderer.invoke(FS_WATCH_START, dirPath),
    watchStop: () => ipcRenderer.invoke(FS_WATCH_STOP),
    onChanged: (callback) => {
      const handler = (_event: Electron.IpcRendererEvent, data: { type: string; path: string }) =>
        callback(data);
      ipcRenderer.on(FS_CHANGED, handler);
      return () => ipcRenderer.removeListener(FS_CHANGED, handler);
    },
  },
  git: {
    isRepo: (repoPath: string) => ipcRenderer.invoke(GIT_IS_REPO, repoPath),
    clone: (url: string, targetPath: string) => ipcRenderer.invoke(GIT_CLONE, url, targetPath),
    status: (repoPath: string) => ipcRenderer.invoke(GIT_STATUS, repoPath),
    diff: (repoPath: string, filePath: string, staged: boolean) =>
      ipcRenderer.invoke(GIT_DIFF, repoPath, filePath, staged),
    stage: (repoPath: string, filePaths: string[]) =>
      ipcRenderer.invoke(GIT_STAGE, repoPath, filePaths),
    unstage: (repoPath: string, filePaths: string[]) =>
      ipcRenderer.invoke(GIT_UNSTAGE, repoPath, filePaths),
    stageAll: (repoPath: string) => ipcRenderer.invoke(GIT_STAGE_ALL, repoPath),
    unstageAll: (repoPath: string) => ipcRenderer.invoke(GIT_UNSTAGE_ALL, repoPath),
    commit: (repoPath: string, message: string, amend?: boolean, files?: string[]) =>
      ipcRenderer.invoke(GIT_COMMIT, repoPath, message, amend, files),
    log: (repoPath: string, maxCount?: number) =>
      ipcRenderer.invoke(GIT_LOG, repoPath, maxCount),
    branches: (repoPath: string) => ipcRenderer.invoke(GIT_BRANCHES, repoPath),
    checkout: (repoPath: string, branchName: string) =>
      ipcRenderer.invoke(GIT_CHECKOUT, repoPath, branchName),
    checkoutResolve: (
      repoPath: string,
      branchName: string,
      strategy: CheckoutStrategy,
      files: string[]
    ) => ipcRenderer.invoke(GIT_CHECKOUT_RESOLVE, repoPath, branchName, strategy, files),
    createBranch: (repoPath: string, branchName: string, checkout?: boolean) =>
      ipcRenderer.invoke(GIT_CREATE_BRANCH, repoPath, branchName, checkout),
    deleteBranch: (repoPath: string, branchName: string) =>
      ipcRenderer.invoke(GIT_DELETE_BRANCH, repoPath, branchName),
    push: (repoPath: string) => ipcRenderer.invoke(GIT_PUSH, repoPath),
    pull: (repoPath: string) => ipcRenderer.invoke(GIT_PULL, repoPath),
    fetch: (repoPath: string) => ipcRenderer.invoke(GIT_FETCH, repoPath),
    merge: (repoPath: string, branchName: string) =>
      ipcRenderer.invoke(GIT_MERGE, repoPath, branchName),
    pushBranch: (repoPath: string, branchName: string) =>
      ipcRenderer.invoke(GIT_PUSH_BRANCH, repoPath, branchName),
    pullBranch: (repoPath: string, branchName: string) =>
      ipcRenderer.invoke(GIT_PULL_BRANCH, repoPath, branchName),
    mergeInto: (repoPath: string, sourceBranch: string, targetBranch: string) =>
      ipcRenderer.invoke(GIT_MERGE_INTO, repoPath, sourceBranch, targetBranch),
    conflictState: (repoPath: string) => ipcRenderer.invoke(GIT_CONFLICT_STATE, repoPath),
    conflictVersions: (repoPath: string, relativePath: string) =>
      ipcRenderer.invoke(GIT_CONFLICT_VERSIONS, repoPath, relativePath),
    conflictResolve: (repoPath: string, relativePath: string, side: 'ours' | 'theirs') =>
      ipcRenderer.invoke(GIT_CONFLICT_RESOLVE, repoPath, relativePath, side),
    conflictSave: (repoPath: string, relativePath: string, content: string) =>
      ipcRenderer.invoke(GIT_CONFLICT_SAVE, repoPath, relativePath, content),
    mergeComplete: (repoPath: string) => ipcRenderer.invoke(GIT_MERGE_COMPLETE, repoPath),
    mergeAbort: (repoPath: string) => ipcRenderer.invoke(GIT_MERGE_ABORT, repoPath),
    currentBranch: (repoPath: string) => ipcRenderer.invoke(GIT_CURRENT_BRANCH, repoPath),
    aheadBehind: (repoPath: string) => ipcRenderer.invoke(GIT_AHEAD_BEHIND, repoPath),
    discard: (repoPath: string, filePaths: string[]) =>
      ipcRenderer.invoke(GIT_DISCARD, repoPath, filePaths),
    stashList: (repoPath: string) => ipcRenderer.invoke(GIT_STASH_LIST, repoPath),
    stashPush: (repoPath: string, message?: string, files?: string[]) =>
      ipcRenderer.invoke(GIT_STASH_PUSH, repoPath, message, files),
    stashApply: (repoPath: string, id: string) =>
      ipcRenderer.invoke(GIT_STASH_APPLY, repoPath, id),
    stashPop: (repoPath: string, id: string) =>
      ipcRenderer.invoke(GIT_STASH_POP, repoPath, id),
    stashDrop: (repoPath: string, id: string) =>
      ipcRenderer.invoke(GIT_STASH_DROP, repoPath, id),
    stashFiles: (repoPath: string, id: string) =>
      ipcRenderer.invoke(GIT_STASH_FILES, repoPath, id),
    stashFileDiff: (repoPath: string, id: string, relativePath: string) =>
      ipcRenderer.invoke(GIT_STASH_FILE_DIFF, repoPath, id, relativePath),
    stashRename: (repoPath: string, id: string, newMessage: string) =>
      ipcRenderer.invoke(GIT_STASH_RENAME, repoPath, id, newMessage),
    exportPatch: (repoPath: string, outFile: string) =>
      ipcRenderer.invoke(GIT_EXPORT_PATCH, repoPath, outFile),
    applyPatch: (repoPath: string, patchFile: string) =>
      ipcRenderer.invoke(GIT_APPLY_PATCH, repoPath, patchFile),
    commitDetail: (repoPath: string, sha: string) =>
      ipcRenderer.invoke(GIT_COMMIT_DETAIL, repoPath, sha),
    commitFileDiff: (repoPath: string, sha: string, relativePath: string, oldPath?: string) =>
      ipcRenderer.invoke(GIT_COMMIT_FILE_DIFF, repoPath, sha, relativePath, oldPath),
    fileHistory: (repoPath: string, filePath: string, maxCount?: number) =>
      ipcRenderer.invoke(GIT_FILE_HISTORY, repoPath, filePath, maxCount),
    onProgress: (callback) => {
      const handler = (
        _event: Electron.IpcRendererEvent,
        data: { phase: string; progress: string }
      ) => callback(data);
      ipcRenderer.on(GIT_PROGRESS, handler);
      return () => ipcRenderer.removeListener(GIT_PROGRESS, handler);
    },
    onOperationComplete: (callback) => {
      const handler = (
        _event: Electron.IpcRendererEvent,
        data: { operation: string }
      ) => callback(data);
      ipcRenderer.on(GIT_OPERATION_COMPLETE, handler);
      return () => ipcRenderer.removeListener(GIT_OPERATION_COMPLETE, handler);
    },
  },
  dialog: {
    openFolder: () => ipcRenderer.invoke(DIALOG_OPEN_FOLDER),
    openFile: () => ipcRenderer.invoke(DIALOG_OPEN_FILE),
    saveFile: (options?: SaveDialogOptions) => ipcRenderer.invoke(DIALOG_SAVE_FILE, options),
    confirm: (options: ConfirmDialogOptions) => ipcRenderer.invoke(DIALOG_CONFIRM, options),
  },
  export: {
    pdf: (html: string, outPath: string) => ipcRenderer.invoke(EXPORT_PDF, html, outPath),
  },
  search: {
    inFiles: (rootPath: string, term: string, options?: { caseSensitive?: boolean }) =>
      ipcRenderer.invoke(SEARCH_IN_FILES, rootPath, term, options),
  },
  images: {
    scan: (rootPath: string) => ipcRenderer.invoke(IMAGES_SCAN, rootPath),
  },
  shell: {
    showInFolder: (targetPath: string) => ipcRenderer.invoke(SHELL_SHOW_ITEM, targetPath),
    openExternal: (url: string) => ipcRenderer.invoke(SHELL_OPEN_EXTERNAL, url),
  },
  settings: {
    get: (key: string) => ipcRenderer.invoke(SETTINGS_GET, key),
    set: (key: string, value: unknown) => ipcRenderer.invoke(SETTINGS_SET, key, value),
    storageInfo: () => ipcRenderer.invoke(SETTINGS_STORAGE_INFO),
    setDataDir: (dir: string | null) => ipcRenderer.invoke(SETTINGS_SET_DATA_DIR, dir),
  },
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    onMaximizeChange: (callback) => {
      const handler = (_event: Electron.IpcRendererEvent, isMaximized: boolean) =>
        callback(isMaximized);
      ipcRenderer.on('window:maximizeChange', handler);
      return () => ipcRenderer.removeListener('window:maximizeChange', handler);
    },
  },
} as ElectronAPI);
