import { ipcMain } from 'electron';
import path from 'path';
import { GitService } from '../services/GitService';
import { ShelfService } from '../services/ShelfService';
import type { CheckoutStrategy } from '../../shared/types';
import {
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
} from '../../shared/ipcChannels';

const gitServices = new Map<string, GitService>();
const shelfServices = new Map<string, ShelfService>();

function getOrCreateGitService(repoPath: string): GitService {
  let service = gitServices.get(repoPath);
  if (!service) {
    service = new GitService(repoPath);
    gitServices.set(repoPath, service);
  }
  return service;
}

function getOrCreateShelfService(repoPath: string): ShelfService {
  let service = shelfServices.get(repoPath);
  if (!service) {
    service = new ShelfService(repoPath, getOrCreateGitService(repoPath));
    shelfServices.set(repoPath, service);
  }
  return service;
}

export function registerGitHandlers(): void {
  ipcMain.handle(GIT_IS_REPO, async (_event, repoPath: string) => {
    try {
      const service = new GitService(repoPath);
      return await service.isRepo();
    } catch {
      return false;
    }
  });

  ipcMain.handle(GIT_CLONE, async (_event, url: string, targetPath: string) => {
    await GitService.clone(url, targetPath);
  });

  ipcMain.handle(GIT_STATUS, async (_event, repoPath: string) => {
    try {
      const service = getOrCreateGitService(repoPath);
      return await service.getStatus();
    } catch {
      return { staged: [], unstaged: [], untracked: [], conflicted: [] };
    }
  });

  ipcMain.handle(
    GIT_FILE_HISTORY,
    async (_event, repoPath: string, filePath: string, maxCount?: number) => {
      try {
        const service = getOrCreateGitService(repoPath);
        return await service.getFileHistory(filePath, maxCount);
      } catch {
        return [];
      }
    }
  );

  ipcMain.handle(
    GIT_DIFF,
    async (_event, repoPath: string, filePath: string, staged: boolean) => {
      try {
        const service = getOrCreateGitService(repoPath);
        return await service.getDiff(filePath, staged);
      } catch {
        return {
          path: filePath,
          oldContent: '',
          newContent: '',
          type: staged ? 'staged' : 'unstaged' as const,
        };
      }
    }
  );

  ipcMain.handle(
    GIT_STAGE,
    async (_event, repoPath: string, filePaths: string[]) => {
      const service = getOrCreateGitService(repoPath);
      await service.stage(filePaths);
    }
  );

  ipcMain.handle(
    GIT_UNSTAGE,
    async (_event, repoPath: string, filePaths: string[]) => {
      const service = getOrCreateGitService(repoPath);
      await service.unstage(filePaths);
    }
  );

  ipcMain.handle(GIT_STAGE_ALL, async (_event, repoPath: string) => {
    const service = getOrCreateGitService(repoPath);
    await service.stageAll();
  });

  ipcMain.handle(GIT_UNSTAGE_ALL, async (_event, repoPath: string) => {
    const service = getOrCreateGitService(repoPath);
    await service.unstageAll();
  });

  ipcMain.handle(
    GIT_COMMIT,
    async (_event, repoPath: string, message: string, amend?: boolean, files?: string[]) => {
      const service = getOrCreateGitService(repoPath);
      return await service.commit(message, amend, files);
    }
  );

  ipcMain.handle(
    GIT_LOG,
    async (_event, repoPath: string, maxCount?: number) => {
      try {
        const service = getOrCreateGitService(repoPath);
        return await service.getLog(maxCount);
      } catch {
        return [];
      }
    }
  );

  ipcMain.handle(GIT_BRANCHES, async (_event, repoPath: string) => {
    try {
      const service = getOrCreateGitService(repoPath);
      return await service.getBranches();
    } catch {
      return { local: [], remote: [], current: '' };
    }
  });

  ipcMain.handle(
    GIT_CHECKOUT,
    async (_event, repoPath: string, branchName: string) => {
      const service = getOrCreateGitService(repoPath);
      return await service.checkout(branchName);
    }
  );

  ipcMain.handle(
    GIT_CHECKOUT_RESOLVE,
    async (
      _event,
      repoPath: string,
      branchName: string,
      strategy: CheckoutStrategy,
      files: string[]
    ) => {
      const service = getOrCreateGitService(repoPath);
      const shelf = getOrCreateShelfService(repoPath);
      const absFiles = files.map((f) => path.join(repoPath, f));
      let shelfId: string | null = null;
      if (strategy === 'discard') {
        await service.discard(absFiles);
      } else {
        const label =
          strategy === 'smart'
            ? `Auto-shelf: switching to ${branchName}`
            : `Before switching to ${branchName}`;
        shelfId = await shelf.shelve(label, absFiles);
      }
      const result = await service.checkout(branchName);
      if (!result.ok) {
        // Bring the shelved files back so nothing is lost, then report.
        if (shelfId) await shelf.pop(shelfId).catch(() => {});
        throw new Error(
          `Checkout is still blocked by: ${(result.blockedFiles ?? []).join(', ')}`
        );
      }
      // Smart switch: restore the changes on the new branch right away.
      if (strategy === 'smart' && shelfId) {
        await shelf.pop(shelfId);
      }
    }
  );

  ipcMain.handle(
    GIT_CREATE_BRANCH,
    async (
      _event,
      repoPath: string,
      branchName: string,
      shouldCheckout?: boolean
    ) => {
      const service = getOrCreateGitService(repoPath);
      await service.createBranch(branchName, shouldCheckout);
    }
  );

  ipcMain.handle(
    GIT_DELETE_BRANCH,
    async (_event, repoPath: string, branchName: string) => {
      const service = getOrCreateGitService(repoPath);
      await service.deleteBranch(branchName);
    }
  );

  ipcMain.handle(GIT_PUSH, async (_event, repoPath: string) => {
    const service = getOrCreateGitService(repoPath);
    await service.push();
  });

  ipcMain.handle(GIT_PULL, async (_event, repoPath: string) => {
    const service = getOrCreateGitService(repoPath);
    await service.pull();
  });

  ipcMain.handle(GIT_FETCH, async (_event, repoPath: string) => {
    const service = getOrCreateGitService(repoPath);
    await service.fetch();
  });

  ipcMain.handle(
    GIT_MERGE,
    async (_event, repoPath: string, branchName: string) => {
      const service = getOrCreateGitService(repoPath);
      await service.merge(branchName);
    }
  );

  ipcMain.handle(
    GIT_PUSH_BRANCH,
    async (_event, repoPath: string, branchName: string) => {
      const service = getOrCreateGitService(repoPath);
      await service.pushBranch(branchName);
    }
  );

  ipcMain.handle(
    GIT_PULL_BRANCH,
    async (_event, repoPath: string, branchName: string) => {
      const service = getOrCreateGitService(repoPath);
      await service.pullBranch(branchName);
    }
  );

  ipcMain.handle(
    GIT_MERGE_INTO,
    async (_event, repoPath: string, sourceBranch: string, targetBranch: string) => {
      const service = getOrCreateGitService(repoPath);
      return await service.mergeBranchInto(sourceBranch, targetBranch);
    }
  );

  ipcMain.handle(GIT_CONFLICT_STATE, async (_event, repoPath: string) => {
    const service = getOrCreateGitService(repoPath);
    return await service.getConflictState();
  });

  ipcMain.handle(
    GIT_CONFLICT_VERSIONS,
    async (_event, repoPath: string, relativePath: string) => {
      const service = getOrCreateGitService(repoPath);
      return await service.getConflictVersions(relativePath);
    }
  );

  ipcMain.handle(
    GIT_CONFLICT_RESOLVE,
    async (_event, repoPath: string, relativePath: string, side: 'ours' | 'theirs') => {
      const service = getOrCreateGitService(repoPath);
      await service.resolveConflictSide(relativePath, side);
    }
  );

  ipcMain.handle(
    GIT_CONFLICT_SAVE,
    async (_event, repoPath: string, relativePath: string, content: string) => {
      const service = getOrCreateGitService(repoPath);
      await service.resolveConflictContent(relativePath, content);
    }
  );

  ipcMain.handle(GIT_MERGE_COMPLETE, async (_event, repoPath: string) => {
    const service = getOrCreateGitService(repoPath);
    await service.completeMerge();
  });

  ipcMain.handle(GIT_MERGE_ABORT, async (_event, repoPath: string) => {
    const service = getOrCreateGitService(repoPath);
    await service.abortMerge();
  });

  ipcMain.handle(
    GIT_DISCARD,
    async (_event, repoPath: string, filePaths: string[]) => {
      const service = getOrCreateGitService(repoPath);
      await service.discard(filePaths);
    }
  );

  // The "stash" channels are backed by the app-owned shelf (ShelfService),
  // not by `git stash` — entries live in the app's own storage.
  ipcMain.handle(GIT_STASH_LIST, async (_event, repoPath: string) => {
    try {
      return await getOrCreateShelfService(repoPath).list();
    } catch {
      return [];
    }
  });

  ipcMain.handle(
    GIT_STASH_PUSH,
    async (_event, repoPath: string, message?: string, files?: string[]) => {
      await getOrCreateShelfService(repoPath).shelve(message, files);
    }
  );

  ipcMain.handle(
    GIT_STASH_APPLY,
    async (_event, repoPath: string, id: string) => {
      await getOrCreateShelfService(repoPath).apply(id);
    }
  );

  ipcMain.handle(
    GIT_STASH_POP,
    async (_event, repoPath: string, id: string) => {
      await getOrCreateShelfService(repoPath).pop(id);
    }
  );

  ipcMain.handle(
    GIT_STASH_DROP,
    async (_event, repoPath: string, id: string) => {
      await getOrCreateShelfService(repoPath).drop(id);
    }
  );

  ipcMain.handle(
    GIT_STASH_FILES,
    async (_event, repoPath: string, id: string) => {
      try {
        return await getOrCreateShelfService(repoPath).files(id);
      } catch {
        return [];
      }
    }
  );

  ipcMain.handle(
    GIT_STASH_FILE_DIFF,
    async (_event, repoPath: string, id: string, relativePath: string) => {
      return await getOrCreateShelfService(repoPath).fileDiff(id, relativePath);
    }
  );

  ipcMain.handle(
    GIT_STASH_RENAME,
    async (_event, repoPath: string, id: string, newMessage: string) => {
      await getOrCreateShelfService(repoPath).rename(id, newMessage);
    }
  );

  ipcMain.handle(
    GIT_EXPORT_PATCH,
    async (_event, repoPath: string, outFile: string) => {
      const service = getOrCreateGitService(repoPath);
      return await service.exportPatch(outFile);
    }
  );

  ipcMain.handle(
    GIT_APPLY_PATCH,
    async (_event, repoPath: string, patchFile: string) => {
      const service = getOrCreateGitService(repoPath);
      await service.applyPatch(patchFile);
    }
  );

  ipcMain.handle(
    GIT_COMMIT_DETAIL,
    async (_event, repoPath: string, sha: string) => {
      const service = getOrCreateGitService(repoPath);
      return await service.getCommitDetail(sha);
    }
  );

  ipcMain.handle(
    GIT_COMMIT_FILE_DIFF,
    async (
      _event,
      repoPath: string,
      sha: string,
      relativePath: string,
      oldPath?: string
    ) => {
      const service = getOrCreateGitService(repoPath);
      return await service.getCommitFileDiff(sha, relativePath, oldPath);
    }
  );

  ipcMain.handle(GIT_CURRENT_BRANCH, async (_event, repoPath: string) => {
    try {
      const service = getOrCreateGitService(repoPath);
      return await service.getCurrentBranch();
    } catch {
      return '';
    }
  });

  ipcMain.handle(GIT_AHEAD_BEHIND, async (_event, repoPath: string) => {
    try {
      const service = getOrCreateGitService(repoPath);
      return await service.getAheadBehind();
    } catch {
      return { ahead: 0, behind: 0 };
    }
  });
}
