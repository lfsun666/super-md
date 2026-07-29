// ============ File System Types ============

export interface FileNode {
  name: string;
  path: string;
  relativePath: string;
  isDirectory: boolean;
  children?: FileNode[];
}

export interface OpenFile {
  path: string;
  name: string;
  content: string;
  isDirty: boolean;
}

// ============ Git Types ============

export interface GitFile {
  path: string;
  relativePath: string;
  status: 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked' | 'conflicted';
  oldPath?: string;
}

export interface GitStatus {
  staged: GitFile[];
  unstaged: GitFile[];
  untracked: GitFile[];
  conflicted: GitFile[];
}

export interface GitDiff {
  path: string;
  oldContent: string;
  newContent: string;
  type: 'staged' | 'unstaged' | 'commit';
}

export interface CommitNode {
  sha: string;
  shortSha: string;
  parents: string[];
  author: string;
  date: string;
  message: string;
  refs: string[];
}

export interface BranchInfo {
  name: string;
  isRemote: boolean;
  isCurrent: boolean;
  tracking?: string;
}

export interface AheadBehind {
  ahead: number;
  behind: number;
}

/** Result of a branch checkout attempt. */
export interface CheckoutResult {
  ok: boolean;
  /** Repo-relative paths whose local changes block the checkout. */
  blockedFiles?: string[];
}

/** How to resolve a checkout blocked by local changes. */
export type CheckoutStrategy = 'smart' | 'shelve' | 'discard';

/** One file in an unresolved merge conflict (from `git ls-files -u` stages). */
export interface ConflictFile {
  relativePath: string;
  /** 'content' | 'add/add' | 'deleted by them' | 'deleted by us' */
  kind: string;
  hasBase: boolean;
  hasOurs: boolean;
  hasTheirs: boolean;
}

export interface MergeConflictState {
  /** True while .git/MERGE_HEAD exists (a merge is waiting to be committed). */
  inMerge: boolean;
  oursLabel: string;
  theirsLabel: string;
  files: ConflictFile[];
}

/** The three index stages plus the working-tree content of a conflicted file. */
export interface ConflictVersions {
  base: string | null;
  ours: string | null;
  theirs: string | null;
  merged: string;
}

export interface MergeResult {
  ok: boolean;
  conflicts?: MergeConflictState;
}

export interface StashEntry {
  index: number;
  message: string;
  date: string;
  branch: string;
}

/** One entry in the app-owned shelf ("stash" tab) — stored by the app, not by git. */
export interface ShelfEntry {
  id: string;
  message: string;
  date: string;
  branch: string;
  fileCount: number;
}

export interface CommitFileChange {
  path: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  oldPath?: string;
}

export interface CommitDetail {
  sha: string;
  shortSha: string;
  author: string;
  email: string;
  date: string;
  message: string;
  files: CommitFileChange[];
}

export interface FileHistoryEntry {
  sha: string;
  shortSha: string;
  author: string;
  date: string;
  message: string;
}

// ============ Search Types ============

export interface SearchMatch {
  filePath: string;
  relativePath: string;
  /** 1-based line number. */
  line: number;
  /** 1-based column of the match start. */
  column: number;
  /** Trimmed text of the matching line. */
  preview: string;
}

/** One workspace image found by the image manager scan. */
export interface ImageScanEntry {
  path: string;
  relativePath: string;
  sizeBytes: number;
  /** How many times the image is referenced across workspace documents. */
  refCount: number;
}

// ============ Workspace Types ============

export interface WorkspaceInfo {
  path: string;
  name: string;
  isGitRepo: boolean;
}

// ============ Settings Types ============

export interface AppSettings {
  theme: 'light' | 'dark';
  /** Global UI scale — root font-size in px; menus/toolbars/panels follow it. */
  uiFontSize: number;
  /** File tree row font size in px (independent of the global UI scale). */
  treeFontSize: number;
  /** Document (markdown body) font size in px. */
  fontSize: number;
  codeFontSize: number;
  sidebarWidth: number;
  rightDockWidth: number;
  autoSave: boolean;
  /** Magnify the paragraph under the mouse while reading/editing. */
  hoverZoom: boolean;
  /** Hover magnification factor (1.05 – 1.5). */
  hoverZoomScale: number;
}
