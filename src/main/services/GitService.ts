import simpleGit, {
  SimpleGit,
  StatusResult,
} from 'simple-git';
import path from 'path';
import fs from 'fs/promises';
import { storageService } from './StorageService';
import type {
  GitStatus,
  GitDiff,
  CommitNode,
  BranchInfo,
  AheadBehind,
  GitFile,
  StashEntry,
  CommitDetail,
  CommitFileChange,
  FileHistoryEntry,
  CheckoutResult,
  ConflictFile,
  ConflictVersions,
  MergeConflictState,
  MergeResult,
} from '../../shared/types';

export class GitService {
  private git: SimpleGit;
  public repoPath: string;
  /** Repos where the settings-folder untracking check already ran this session. */
  private static settingsEnsured = new Set<string>();

  constructor(repoPath: string) {
    this.repoPath = repoPath;
    // simple-git rejects every command when env vars like GIT_PAGER / GIT_EDITOR /
    // GIT_ASKPASS are present (server-side hardening). This is a desktop app
    // spawning git with the user's own environment — exactly as trusted as their
    // terminal — so allow those categories through.
    this.git = simpleGit(repoPath, {
      unsafe: {
        allowUnsafePager: true,
        allowUnsafeEditor: true,
        allowUnsafeAskPass: true,
        allowUnsafeSshCommand: true,
        allowUnsafeConfigPaths: true,
        allowUnsafeConfigEnvCount: true,
        allowUnsafeTemplateDir: true,
      },
    });
    // Never let a git subcommand (rebase --continue …) block on an editor.
    this.git.env({ ...process.env, GIT_EDITOR: 'true', GIT_SEQUENCE_EDITOR: 'true' });
  }

  /**
   * Relative path of the Super MD settings folder when it lives INSIDE this
   * repo (user moved storage into the workspace), else null. That folder is
   * rewritten on nearly every UI action, so versioning it guarantees rebase
   * conflicts — it must stay out of Git.
   */
  private settingsRelDir(): string | null {
    try {
      const { settingsFile } = storageService.getStorageInfo();
      const rel = path.relative(this.repoPath, path.dirname(settingsFile));
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
      return rel.replace(/\\/g, '/');
    } catch {
      return null;
    }
  }

  /**
   * One-time per session: if the settings folder sits inside the repo, add it
   * to .gitignore and untrack it (auto-commit) so it can never cause push/pull
   * conflicts again. Best-effort — any failure just leaves things as they were.
   */
  private async ensureSettingsUntracked(): Promise<void> {
    const key = this.repoPath.toLowerCase();
    if (GitService.settingsEnsured.has(key)) return;
    GitService.settingsEnsured.add(key);
    const relDir = this.settingsRelDir();
    if (!relDir) return;
    try {
      // 1. Make sure .gitignore excludes the folder.
      const giPath = path.join(this.repoPath, '.gitignore');
      let gi = '';
      try {
        gi = await fs.readFile(giPath, 'utf-8');
      } catch {
        gi = '';
      }
      const entry = `${relDir}/`;
      const hasEntry = gi
        .split(/\r?\n/)
        .some((l) => l.trim() === entry || l.trim() === relDir);
      let gitignoreChanged = false;
      if (!hasEntry) {
        if (gi.length > 0 && !gi.endsWith('\n')) gi += '\n';
        gi += `# Super MD app settings — rewritten constantly, kept out of Git to avoid conflicts\n${entry}\n`;
        await fs.writeFile(giPath, gi, 'utf-8');
        gitignoreChanged = true;
      }

      // 2. Untrack any already-committed settings files.
      const tracked = (await this.git.raw(['ls-files', '--', relDir])).trim();
      if (!tracked) return;
      // Don't sweep unrelated staged work into the auto commit.
      const staged = (await this.git.raw(['diff', '--cached', '--name-only'])).trim();
      if (staged) {
        GitService.settingsEnsured.delete(key); // retry on a later refresh
        return;
      }
      await this.git.raw(['rm', '-r', '--cached', '--ignore-unmatch', '-q', '--', relDir]);
      if (gitignoreChanged || hasEntry) {
        await this.git.raw(['add', '--', '.gitignore']);
      }
      await this.git.raw([
        'commit',
        '-m',
        'chore: stop tracking Super MD settings folder (auto)',
      ]);
    } catch {
      // Repo without commits / no user identity / … — push-time auto-resolve still covers us.
    }
  }

  /** Clone a remote repository into `targetPath` (its parent must exist). */
  static async clone(url: string, targetPath: string): Promise<void> {
    const parent = path.dirname(targetPath);
    await simpleGit(parent, {
      unsafe: {
        allowUnsafePager: true,
        allowUnsafeEditor: true,
        allowUnsafeAskPass: true,
        allowUnsafeSshCommand: true,
        allowUnsafeConfigPaths: true,
        allowUnsafeConfigEnvCount: true,
        allowUnsafeTemplateDir: true,
      },
    }).clone(url, targetPath);
  }

  async isRepo(): Promise<boolean> {
    try {
      return await this.git.checkIsRepo();
    } catch {
      return false;
    }
  }

  async getStatus(): Promise<GitStatus> {
    try {
      await this.ensureSettingsUntracked();
      const status: StatusResult = await this.git.status();
      const result: GitStatus = {
        staged: [],
        unstaged: [],
        untracked: [],
        conflicted: [],
      };

      for (const file of status.files) {
        const repoPath = this.repoPath;
        // Renamed entries come as "old -> new"; keep the new path.
        let relativePath = file.path;
        let oldPath: string | undefined;
        const renameMatch = relativePath.match(/^(.+) -> (.+)$/);
        if (renameMatch) {
          oldPath = renameMatch[1].replace(/^"|"$/g, '');
          relativePath = renameMatch[2].replace(/^"|"$/g, '');
        }
        const fullPath = path.join(repoPath, relativePath);
        const indexStatus = file.index.trim();
        const workingStatus = file.working_dir.trim();

        // Conflicted files
        if (indexStatus === 'U' || workingStatus === 'U') {
          result.conflicted.push({
            path: fullPath,
            relativePath,
            status: 'conflicted',
          });
          continue;
        }

        // Untracked entries come as "??" — handle them first, otherwise the
        // '?' in the index column is mistaken for a staged change and the
        // same file shows up twice (a fake "M" plus the real "U").
        if (indexStatus === '?' || workingStatus === '?') {
          result.untracked.push({
            path: fullPath,
            relativePath,
            status: 'untracked',
          });
          continue;
        }

        // Staged changes (index has a status)
        if (indexStatus !== '') {
          let statusType: GitFile['status'];
          switch (indexStatus) {
            case 'A':
              statusType = 'added';
              break;
            case 'D':
              statusType = 'deleted';
              break;
            case 'R':
              statusType = 'renamed';
              break;
            default:
              statusType = 'modified';
          }
          const stagedFile: GitFile = {
            path: fullPath,
            relativePath,
            status: statusType,
            oldPath,
          };
          result.staged.push(stagedFile);
        }

        // Unstaged changes (working tree has a status)
        if (workingStatus !== '') {
          let statusType: GitFile['status'];
          switch (workingStatus) {
            case 'A':
              statusType = 'added';
              break;
            case 'D':
              statusType = 'deleted';
              break;
            default:
              statusType = 'modified';
          }
          result.unstaged.push({
            path: fullPath,
            relativePath,
            status: statusType,
          });
        }
      }

      return result;
    } catch {
      return { staged: [], unstaged: [], untracked: [], conflicted: [] };
    }
  }

  async getDiff(filePath: string, staged: boolean): Promise<GitDiff> {
    try {
      // git's `<rev>:<path>` syntax only accepts forward slashes — a Windows
      // backslash path silently yields "empty before" for any nested file.
      const relativePath = path.relative(this.repoPath, filePath).replace(/\\/g, '/');
      let oldContent = '';
      let newContent = '';

      if (staged) {
        // Staged: compare HEAD vs index
        try {
          oldContent = await this.git.show([`HEAD:${relativePath}`]);
        } catch {
          oldContent = '';
        }
        try {
          newContent = await this.git.show([`:${relativePath}`]);
        } catch {
          try {
            newContent = await fs.readFile(filePath, 'utf-8');
          } catch {
            newContent = '';
          }
        }
      } else {
        // Unstaged: compare index vs working tree
        try {
          oldContent = await this.git.show([`:${relativePath}`]);
        } catch {
          oldContent = '';
        }
        try {
          newContent = await fs.readFile(filePath, 'utf-8');
        } catch {
          newContent = '';
        }
      }

      return {
        path: filePath,
        oldContent,
        newContent,
        type: staged ? 'staged' : 'unstaged',
      };
    } catch {
      return {
        path: filePath,
        oldContent: '',
        newContent: '',
        type: staged ? 'staged' : 'unstaged',
      };
    }
  }

  async stage(filePaths: string[]): Promise<void> {
    await this.git.add(filePaths);
  }

  async unstage(filePaths: string[]): Promise<void> {
    await this.git.reset(['HEAD', '--', ...filePaths]);
  }

  async stageAll(): Promise<void> {
    await this.git.add('-A');
  }

  async unstageAll(): Promise<void> {
    await this.git.reset(['HEAD']);
  }

  async commit(message: string, amend?: boolean, files?: string[]): Promise<string> {
    if (files && files.length > 0) {
      // Commit exactly the checked files: rebuild the index from scratch so
      // anything staged earlier can't leak into this commit.
      try {
        await this.git.raw(['reset', '-q']);
      } catch {
        // Initial repo without HEAD — nothing to reset.
      }
      await this.git.raw(['add', '-A', '--', ...files]);
    }
    if (amend) {
      await this.git.raw(['commit', '--amend', '-m', message]);
      const sha = await this.git.revparse(['HEAD']);
      return sha.trim();
    }
    const result = await this.git.commit(message);
    return result.commit || '';
  }

  async getLog(maxCount?: number): Promise<CommitNode[]> {
    try {
      // NOTE: git only accepts the --format=<fmt> form (a separate value
      // argument is treated as a revision and makes git exit with fatal).
      // Tab-delimited fields keep parsing safe for author names with spaces.
      const args = ['log', '--format=%H%x09%P%x09%an%x09%aI%x09%D%x09%s'];
      if (maxCount) {
        args.push(`--max-count=${maxCount}`);
      }
      const raw = await this.git.raw(args);
      return this.parseLogOutput(raw);
    } catch {
      return [];
    }
  }

  async getBranches(): Promise<{
    local: BranchInfo[];
    remote: BranchInfo[];
    current: string;
  }> {
    try {
      const summary = await this.git.branch(['-a']);
      const local: BranchInfo[] = [];
      const remote: BranchInfo[] = [];
      let current = '';

      for (const branchName of summary.all) {
        const isCurrent = branchName === summary.current;
        if (isCurrent) {
          current = branchName;
        }

        if (branchName.startsWith('remotes/')) {
          const name = branchName.replace(/^remotes\/[^/]+\//, '');
          remote.push({
            name,
            isRemote: true,
            isCurrent: false,
          });
        } else {
          local.push({
            name: branchName,
            isRemote: false,
            isCurrent,
          });
        }
      }

      return { local, remote, current };
    } catch {
      return { local: [], remote: [], current: '' };
    }
  }

  async checkout(branchName: string): Promise<CheckoutResult> {
    try {
      await this.git.checkout(branchName);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const blocked = this.parseBlockedFiles(msg);
      if (!blocked) throw err;
      // App-owned settings files are rewritten on every UI action anyway —
      // silently drop their local edits and retry instead of bothering the user.
      if (blocked.every((f) => this.isSettingsPath(f))) {
        await this.discard(blocked.map((f) => path.join(this.repoPath, f)));
        await this.git.checkout(branchName);
        return { ok: true };
      }
      return { ok: false, blockedFiles: blocked };
    }
  }

  /**
   * Extract the repo-relative paths from a "Your local changes to the
   * following files would be overwritten by checkout" error. Returns null
   * when the error is something else entirely.
   */
  private parseBlockedFiles(message: string): string[] | null {
    if (!/would be (overwritten|removed) by (checkout|merge)/i.test(message)) {
      return null;
    }
    const files: string[] = [];
    let collecting = false;
    for (const line of message.split('\n')) {
      if (/would be (overwritten|removed) by/i.test(line)) {
        collecting = true;
        continue;
      }
      if (!collecting) continue;
      // Blocked paths are the indented lines right after the header.
      if (/^\s+\S/.test(line)) {
        files.push(line.trim());
      } else {
        collecting = false;
      }
    }
    return files.length > 0 ? [...new Set(files)] : null;
  }

  /** True when the repo-relative path lives inside the Super MD settings folder. */
  private isSettingsPath(relativePath: string): boolean {
    const relDir = this.settingsRelDir();
    if (!relDir) return false;
    const norm = relativePath.replace(/\\/g, '/');
    return norm === relDir || norm.startsWith(`${relDir}/`);
  }

  async createBranch(
    branchName: string,
    shouldCheckout?: boolean
  ): Promise<void> {
    if (shouldCheckout) {
      await this.git.checkoutLocalBranch(branchName);
    } else {
      await this.git.branch([branchName]);
    }
  }

  async deleteBranch(branchName: string): Promise<void> {
    await this.git.deleteLocalBranch(branchName);
  }

  async push(): Promise<void> {
    try {
      await this.git.push();
    } catch (err) {
      // No upstream configured yet: push and set it in one go.
      const msg = err instanceof Error ? err.message : String(err);
      if (/set-upstream|no upstream/i.test(msg)) {
        const branch = await this.getCurrentBranch();
        if (!branch || branch === 'HEAD') throw err;
        await this.git.push(['-u', 'origin', branch]);
        return;
      }
      // Non-fast-forward: remote has new commits. Rebase ours on top and retry,
      // JetBrains-style. --autostash keeps any dirty working tree safe.
      if (/non-fast-forward|fetch first|rejected|behind/i.test(msg)) {
        try {
          await this.git.raw(['pull', '--rebase', '--autostash']);
        } catch (pullErr) {
          // Conflicts that only touch the Super MD settings folder are noise —
          // resolve them automatically with our local version and carry on.
          const resolved = await this.autoResolveSettingsConflicts();
          if (!resolved) {
            // Real conflicts: abort so the repo is never left mid-rebase.
            const conflictList = await this.listConflictedFiles();
            try {
              await this.git.rebase(['--abort']);
            } catch {
              // not in a rebase — nothing to abort
            }
            const pullMsg =
              pullErr instanceof Error ? pullErr.message : String(pullErr);
            const filesNote = conflictList.length
              ? `\nConflicting files: ${conflictList.join(', ')}`
              : '';
            throw new Error(
              `Push rejected: the remote branch has new commits that conflict with yours. The rebase was aborted — your local state is unchanged. Pull, resolve the conflicts, then push again.${filesNote}\n${pullMsg}`
            );
          }
        }
        await this.git.push();
        return;
      }
      throw err;
    }
  }

  /** Relative paths of files currently in conflict. */
  private async listConflictedFiles(): Promise<string[]> {
    try {
      const status = await this.git.status();
      return status.conflicted;
    } catch {
      return [];
    }
  }

  /** True while .git/rebase-merge or .git/rebase-apply exists. */
  private async rebaseInProgress(): Promise<boolean> {
    try {
      const gitDir = (await this.git.raw(['rev-parse', '--git-dir'])).trim();
      const abs = path.isAbsolute(gitDir) ? gitDir : path.join(this.repoPath, gitDir);
      const exists = async (p: string) =>
        fs.stat(p).then(() => true).catch(() => false);
      return (await exists(path.join(abs, 'rebase-merge'))) ||
        (await exists(path.join(abs, 'rebase-apply')));
    } catch {
      return false;
    }
  }

  /**
   * During a conflicted rebase/stash-pop: when EVERY conflicted file lives in
   * the Super MD settings folder, keep our local version (--theirs while
   * rebasing = the commit being replayed) and continue until the rebase is
   * done. Returns false as soon as a real (non-settings) conflict shows up —
   * the caller then aborts. Bounded to avoid looping forever.
   */
  private async autoResolveSettingsConflicts(): Promise<boolean> {
    const relDir = this.settingsRelDir();
    if (!relDir) return false;
    const prefix = `${relDir}/`;
    for (let round = 0; round < 30; round++) {
      const conflicted = await this.listConflictedFiles();
      if (conflicted.length > 0) {
        const onlySettings = conflicted.every((f) => {
          const norm = f.replace(/\\/g, '/');
          return norm === relDir || norm.startsWith(prefix);
        });
        if (!onlySettings) return false;
        for (const f of conflicted) {
          try {
            await this.git.raw(['checkout', '--theirs', '--', f]);
            await this.git.raw(['add', '--', f]);
          } catch {
            // Deleted on one side — dropping it is fine for app settings.
            await this.git.raw(['rm', '-f', '-q', '--', f]).catch(() => {});
          }
        }
      }
      if (!(await this.rebaseInProgress())) {
        // Rebase finished (or this was a stash-pop conflict) — make sure
        // nothing is left half-merged before declaring success.
        return (await this.listConflictedFiles()).length === 0;
      }
      try {
        await this.git.raw(['rebase', '--continue']);
      } catch {
        if ((await this.listConflictedFiles()).length === 0) {
          // Resolution left the commit empty — git wants an explicit skip.
          try {
            await this.git.raw(['rebase', '--skip']);
          } catch {
            return false;
          }
        }
      }
    }
    return false;
  }

  async pull(): Promise<void> {
    await this.git.pull();
  }

  async fetch(): Promise<void> {
    await this.git.fetch();
  }

  async merge(branchName: string): Promise<void> {
    await this.git.merge([branchName]);
  }

  /** Push a specific branch; the current branch reuses the auto-rebase retry. */
  async pushBranch(branchName: string): Promise<void> {
    const current = await this.getCurrentBranch();
    if (branchName === current) {
      await this.push();
      return;
    }
    // A non-checked-out branch can be pushed directly; -u sets its upstream.
    await this.git.push(['-u', 'origin', `${branchName}:${branchName}`]);
  }

  /** Pull a specific branch; non-current branches fast-forward without checkout. */
  async pullBranch(branchName: string): Promise<void> {
    const current = await this.getCurrentBranch();
    if (branchName === current) {
      await this.git.pull();
      return;
    }
    try {
      // `fetch origin b:b` fast-forwards the local branch in place.
      await this.git.fetch(['origin', `${branchName}:${branchName}`]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/non-fast-forward|rejected|refusing/i.test(msg)) {
        throw new Error(
          `"${branchName}" has diverged from its remote. Check it out and pull there to resolve.`
        );
      }
      throw err;
    }
  }

  /**
   * Merge `sourceBranch` into `targetBranch` while staying on the current branch.
   * Fast-forwards in place when possible; otherwise checks the target out and
   * merges. On conflicts the merge is LEFT IN PROGRESS and the conflict state
   * is returned so the UI can open the resolve dialog (JetBrains-style).
   */
  async mergeBranchInto(sourceBranch: string, targetBranch: string): Promise<MergeResult> {
    const original = await this.getCurrentBranch();
    if (targetBranch === original) {
      try {
        await this.git.merge([sourceBranch]);
        return { ok: true };
      } catch (err) {
        const conflicts = await this.getConflictState();
        if (conflicts.files.length > 0) return { ok: false, conflicts };
        throw err;
      }
    }
    try {
      // `fetch . src:target` fast-forwards target without touching the working tree.
      await this.git.raw(['fetch', '.', `${sourceBranch}:${targetBranch}`]);
      return { ok: true };
    } catch {
      // Not a fast-forward — do a real merge on the target branch.
    }
    const switched = await this.checkout(targetBranch);
    if (!switched.ok) {
      const list = (switched.blockedFiles ?? []).join(', ');
      throw new Error(
        `Cannot switch to ${targetBranch} to merge: your local changes to ${list} would be overwritten. Commit or shelve them first.`
      );
    }
    try {
      await this.git.merge([sourceBranch]);
    } catch (err) {
      const conflicts = await this.getConflictState();
      if (conflicts.files.length > 0) {
        // Stay on the target branch so the user can resolve right here.
        return { ok: false, conflicts };
      }
      try {
        await this.git.raw(['merge', '--abort']);
      } catch {
        // no merge in progress
      }
      try {
        await this.git.checkout(original);
      } catch {
        // stay on target if switching back fails
      }
      throw err;
    }
    await this.git.checkout(original);
    return { ok: true };
  }

  // ---- Merge-conflict resolution ----

  /** Unmerged files with their index stages, plus merge metadata for the UI. */
  async getConflictState(): Promise<MergeConflictState> {
    const raw = await this.git.raw(['ls-files', '-u', '-z']).catch(() => '');
    // Entries look like "mode SP sha SP stage TAB path", NUL-terminated.
    const stagesByPath = new Map<string, Set<number>>();
    for (const entry of raw.split('\0')) {
      const tab = entry.indexOf('\t');
      if (tab < 0) continue;
      const stage = Number(entry.slice(0, tab).split(' ')[2]);
      const rel = entry.slice(tab + 1);
      if (!stagesByPath.has(rel)) stagesByPath.set(rel, new Set());
      stagesByPath.get(rel)!.add(stage);
    }
    const files: ConflictFile[] = [...stagesByPath.entries()]
      .map(([relativePath, stages]) => {
        const hasBase = stages.has(1);
        const hasOurs = stages.has(2);
        const hasTheirs = stages.has(3);
        let kind = 'content';
        if (hasOurs && hasTheirs && !hasBase) kind = 'add/add';
        else if (hasOurs && !hasTheirs) kind = 'deleted by them';
        else if (!hasOurs && hasTheirs) kind = 'deleted by us';
        return { relativePath, kind, hasBase, hasOurs, hasTheirs };
      })
      .sort((a, b) => a.relativePath.localeCompare(b.relativePath));

    let inMerge = false;
    let theirsLabel = 'incoming';
    try {
      const gitDir = (await this.git.raw(['rev-parse', '--git-dir'])).trim();
      const abs = path.isAbsolute(gitDir) ? gitDir : path.join(this.repoPath, gitDir);
      await fs.stat(path.join(abs, 'MERGE_HEAD'));
      inMerge = true;
      const name = (await this.git.raw(['name-rev', '--name-only', 'MERGE_HEAD'])).trim();
      if (name && name !== 'undefined') theirsLabel = name;
    } catch {
      // No merge in progress (conflicts can also come from a shelf pop etc.).
    }
    return { inMerge, oursLabel: await this.getCurrentBranch(), theirsLabel, files };
  }

  /** Base / ours / theirs / working-tree content of one conflicted file. */
  async getConflictVersions(relativePath: string): Promise<ConflictVersions> {
    const rel = relativePath.replace(/\\/g, '/');
    const read = (stage: number) =>
      this.git.show([`:${stage}:${rel}`]).then((c) => c as string).catch(() => null);
    const [base, ours, theirs] = await Promise.all([read(1), read(2), read(3)]);
    let merged = '';
    try {
      merged = await fs.readFile(path.join(this.repoPath, rel), 'utf-8');
    } catch {
      merged = ours ?? theirs ?? '';
    }
    return { base, ours, theirs, merged };
  }

  /** Resolve one file by taking a whole side. Deleting side wins with `git rm`. */
  async resolveConflictSide(relativePath: string, side: 'ours' | 'theirs'): Promise<void> {
    const rel = relativePath.replace(/\\/g, '/');
    try {
      await this.git.raw(['checkout', side === 'ours' ? '--ours' : '--theirs', '--', rel]);
      await this.git.raw(['add', '--', rel]);
    } catch {
      // The chosen side has no content (delete conflict) — removing IS the resolution.
      await this.git.raw(['rm', '-f', '-q', '--', rel]);
    }
  }

  /** Resolve one file with hand-merged content from the resolve dialog. */
  async resolveConflictContent(relativePath: string, content: string): Promise<void> {
    const rel = relativePath.replace(/\\/g, '/');
    await fs.writeFile(path.join(this.repoPath, rel), content, 'utf-8');
    await this.git.raw(['add', '--', rel]);
  }

  /** Commit the merge once every conflict is resolved. */
  async completeMerge(): Promise<void> {
    const state = await this.getConflictState();
    if (state.files.length > 0) {
      throw new Error(`${state.files.length} conflict(s) still unresolved`);
    }
    if (state.inMerge) {
      await this.git.raw(['commit', '--no-edit']);
    }
  }

  /** Throw everything away and return to the pre-merge state. */
  async abortMerge(): Promise<void> {
    await this.git.raw(['merge', '--abort']);
  }

  /**
   * Discard local changes for the given files:
   * tracked files are restored from the index/HEAD, untracked files are removed.
   */
  async discard(filePaths: string[]): Promise<void> {
    const tracked: string[] = [];
    const untracked: string[] = [];
    const status = await this.git.status();
    const untrackedSet = new Set(
      status.not_added.map((p) => path.resolve(this.repoPath, p))
    );
    for (const fp of filePaths) {
      if (untrackedSet.has(path.resolve(fp))) untracked.push(fp);
      else tracked.push(fp);
    }
    if (tracked.length > 0) {
      await this.git.checkout(['--', ...tracked]);
    }
    for (const fp of untracked) {
      await fs.rm(fp, { force: true });
    }
  }

  // ---- Stash (read-only — kept for the one-time migration into the app shelf) ----

  async stashList(): Promise<StashEntry[]> {
    // %gd = reflog selector (stash@{0}), %ci = date, %gs = subject
    const raw = await this.git.raw([
      'stash',
      'list',
      '--format=%gd%x09%ci%x09%gs',
    ]);
    const entries: StashEntry[] = [];
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      const [selector, date, subject] = line.split('\t');
      const idxMatch = selector?.match(/stash@\{(\d+)\}/);
      if (!idxMatch) continue;
      // Subject looks like "WIP on main: abc1234 msg" or "On main: custom msg"
      const branchMatch = subject?.match(/^(?:WIP on|On) ([^:]+):/);
      entries.push({
        index: parseInt(idxMatch[1], 10),
        message: subject ?? '',
        date: date ?? '',
        branch: branchMatch ? branchMatch[1] : '',
      });
    }
    return entries;
  }

  /** Files touched by a stash — tracked changes plus stashed untracked files. */
  async stashFiles(index: number): Promise<CommitFileChange[]> {
    const ref = `stash@{${index}}`;
    let raw = '';
    try {
      // --include-untracked lists stashed untracked files too (git >= 2.32).
      raw = await this.git.raw(['stash', 'show', '--name-status', '--include-untracked', ref]);
    } catch {
      raw = await this.git.raw(['stash', 'show', '--name-status', ref]);
    }
    const files: CommitFileChange[] = [];
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      const parts = line.split('\t');
      const code = (parts[0] ?? '').trim();
      if (!code) continue;
      let status: CommitFileChange['status'];
      let filePath = parts[1] ?? '';
      let oldPath: string | undefined;
      switch (code[0]) {
        case 'A':
          status = 'added';
          break;
        case 'D':
          status = 'deleted';
          break;
        case 'R':
          status = 'renamed';
          oldPath = parts[1];
          filePath = parts[2] ?? parts[1] ?? '';
          break;
        default:
          status = 'modified';
      }
      if (!filePath) continue;
      files.push({ path: filePath, status, oldPath });
    }
    return files;
  }

  /** Before/after content of one file inside a stash. */
  async stashFileDiff(index: number, relativePath: string): Promise<GitDiff> {
    const ref = `stash@{${index}}`;
    let newContent = '';
    try {
      newContent = await this.git.show([`${ref}:${relativePath}`]);
    } catch {
      // Stashed untracked files live in the third-parent commit.
      try {
        newContent = await this.git.show([`${ref}^3:${relativePath}`]);
      } catch {
        newContent = '';
      }
    }
    let oldContent = '';
    try {
      oldContent = await this.git.show([`${ref}^1:${relativePath}`]);
    } catch {
      oldContent = '';
    }
    return {
      path: relativePath,
      oldContent,
      newContent,
      type: 'commit',
    };
  }

  async stashDrop(index: number): Promise<void> {
    await this.git.raw(['stash', 'drop', `stash@{${index}}`]);
  }

  // ---- Patch import/export ----

  /** Export all local changes (staged + unstaged) vs HEAD into a .patch file. */
  async exportPatch(outFile: string): Promise<{ file: string; bytes: number }> {
    let diff = await this.git.raw(['diff', 'HEAD']);
    // Include untracked files so the patch is complete.
    const status = await this.git.status();
    for (const rel of status.not_added) {
      try {
        const untrackedDiff = await this.git.raw([
          'diff',
          '--no-index',
          '--',
          process.platform === 'win32' ? 'NUL' : '/dev/null',
          rel,
        ]);
        diff += untrackedDiff;
      } catch (err) {
        // git diff --no-index exits 1 when files differ; grab stdout from the error
        const msg = err instanceof Error ? err.message : '';
        const start = msg.indexOf('diff --git');
        if (start !== -1) diff += msg.substring(start);
      }
    }
    if (!diff.trim()) {
      throw new Error('No local changes to export');
    }
    await fs.writeFile(outFile, diff, 'utf-8');
    return { file: outFile, bytes: Buffer.byteLength(diff, 'utf-8') };
  }

  /** Apply a .patch file onto the working tree. */
  async applyPatch(patchFile: string): Promise<void> {
    await this.git.raw(['apply', '--whitespace=nowarn', patchFile]);
  }

  // ---- Commit details ----

  /** Commit history of a single file, following renames. */
  async getFileHistory(filePath: string, maxCount = 100): Promise<FileHistoryEntry[]> {
    const rel = path.relative(this.repoPath, filePath).replace(/\\/g, '/');
    const out = await this.git.raw([
      'log',
      '--follow',
      `--max-count=${maxCount}`,
      '--format=%H%x09%h%x09%an%x09%aI%x09%s',
      '--',
      rel,
    ]);
    const entries: FileHistoryEntry[] = [];
    for (const line of out.split('\n')) {
      if (!line.trim()) continue;
      const [sha, shortSha, author, date, ...rest] = line.split('\t');
      entries.push({ sha, shortSha, author, date, message: rest.join('\t') });
    }
    return entries;
  }

  /** Metadata + changed file list for a single commit. */
  async getCommitDetail(sha: string): Promise<CommitDetail> {
    const meta = await this.git.raw([
      'show',
      '--no-patch',
      '--format=%H%n%an%n%ae%n%aI%n%B',
      sha,
    ]);
    const lines = meta.split('\n');
    const fullSha = (lines[0] ?? '').trim();
    const author = lines[1] ?? '';
    const email = lines[2] ?? '';
    const date = lines[3] ?? '';
    const message = lines.slice(4).join('\n').trim();

    const nameStatus = await this.git.raw([
      'show',
      '--name-status',
      '--format=',
      sha,
    ]);
    const files: CommitFileChange[] = [];
    for (const line of nameStatus.split('\n')) {
      if (!line.trim()) continue;
      const parts = line.split('\t');
      const code = parts[0] ?? '';
      if (code.startsWith('R') || code.startsWith('C')) {
        // R100\told\tnew
        files.push({
          path: parts[2] ?? '',
          status: 'renamed',
          oldPath: parts[1],
        });
      } else {
        let status: CommitFileChange['status'];
        switch (code) {
          case 'A':
            status = 'added';
            break;
          case 'D':
            status = 'deleted';
            break;
          default:
            status = 'modified';
        }
        files.push({ path: parts[1] ?? '', status });
      }
    }

    return {
      sha: fullSha || sha,
      shortSha: (fullSha || sha).substring(0, 7),
      author,
      email,
      date,
      message,
      files,
    };
  }

  /** Diff of a single file inside a commit (parent vs commit). */
  async getCommitFileDiff(
    sha: string,
    relativePath: string,
    oldPath?: string
  ): Promise<GitDiff> {
    let oldContent = '';
    let newContent = '';
    try {
      oldContent = await this.git.show([`${sha}^:${oldPath || relativePath}`]);
    } catch {
      oldContent = '';
    }
    try {
      newContent = await this.git.show([`${sha}:${relativePath}`]);
    } catch {
      newContent = '';
    }
    return {
      path: path.join(this.repoPath, relativePath),
      oldContent,
      newContent,
      type: 'commit',
    };
  }

  async getCurrentBranch(): Promise<string> {
    try {
      const result = (await this.git.revparse(['--abbrev-ref', 'HEAD'])).trim();
      if (result && result !== 'HEAD') return result;
    } catch {
      // Unborn branch (repo without commits) — revparse can't resolve HEAD.
    }
    try {
      // Reads the HEAD symref directly, so it works even before the first
      // commit; it only fails on a detached HEAD.
      return (await this.git.raw(['symbolic-ref', '--short', 'HEAD'])).trim();
    } catch {
      return 'HEAD';
    }
  }

  /** Raw content of `<rev>:<path>` — throws if the object doesn't exist. */
  async showFile(spec: string): Promise<string> {
    return await this.git.show([spec]);
  }

  async getAheadBehind(): Promise<AheadBehind> {
    try {
      const raw = await this.git.raw([
        'rev-list',
        '--left-right',
        '--count',
        'HEAD...@{upstream}',
      ]);
      const parts = raw.trim().split('\t');
      const ahead = parseInt(parts[0], 10) || 0;
      const behind = parseInt(parts[1], 10) || 0;
      return { ahead, behind };
    } catch {
      return { ahead: 0, behind: 0 };
    }
  }

  private parseLogOutput(raw: string): CommitNode[] {
    const commits: CommitNode[] = [];

    // Each line: %H \t %P \t %an \t %aI \t %D \t %s
    // %D is the bare ref list ("HEAD -> main, origin/main") — no parentheses.
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      const [sha, parentsStr, author, date, refsStr, ...rest] = line.split('\t');
      if (!sha || !date) continue;

      const parents = (parentsStr ?? '').split(' ').filter(Boolean);
      const refs = (refsStr ?? '')
        .split(',')
        .map((r) => r.trim())
        .filter((r) => r.length > 0);

      commits.push({
        sha,
        shortSha: sha.substring(0, 7),
        parents,
        author: author ?? '',
        date,
        message: rest.join('\t'),
        refs,
      });
    }

    return commits;
  }
}
