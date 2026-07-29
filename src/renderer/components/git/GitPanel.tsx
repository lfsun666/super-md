import React, { useState, useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import {
  GitBranch,
  GitCommit,
  Plus,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  FolderGit2,
  ChevronDown,
  Check,
  X,
  CloudDownload,
  FileDown,
  FileUp,
  History,
  AlertTriangle,
} from 'lucide-react';
import { useGitStore } from '../../stores/gitStore';
import { useWorkspaceStore } from '../../stores/workspaceStore';
import GitStatus from './GitStatus';
import GitLog from './GitLog';
import GitGraph from './GitGraph';
import GitBranchView from './GitBranch';
import GitStash from './GitStash';
import GitCommitDetail from './GitCommitDetail';
import CheckoutConflictModal from './CheckoutConflictModal';
import MergeConflictModal from './MergeConflictModal';
import type { GitFile, CheckoutStrategy, MergeConflictState } from '../../../shared/types';

type Tab = 'changes' | 'stashes' | 'log';

export default function GitPanel() {
  const {
    status,
    currentBranch,
    branches,
    aheadBehind,
    log,
    stashes,
    loading,
    refresh,
    openDiff,
  } = useGitStore();

  const { repoPath, isRepo } = useWorkspaceStore();

  const [activeTab, setActiveTab] = useState<Tab>('changes');
  const [showBranchList, setShowBranchList] = useState(false);
  const [opLoading, setOpLoading] = useState<string | null>(null);
  const [selectedCommit, setSelectedCommit] = useState<string | null>(null);
  // Checkout blocked by local changes — branch + blocking files for the modal
  const [checkoutConflict, setCheckoutConflict] = useState<{
    branch: string;
    files: string[];
  } | null>(null);
  // Merge hit conflicts — state for the JetBrains-style resolve dialog
  const [mergeConflicts, setMergeConflicts] = useState<MergeConflictState | null>(null);
  // Inline commit box state (JetBrains-style bottom commit area)
  const [commitMsg, setCommitMsg] = useState('');
  const [amend, setAmend] = useState(false);
  // Commit box height — resizable via the drag handle, persisted in settings.
  const [commitBoxHeight, setCommitBoxHeight] = useState(96);
  const commitDragRef = useRef<{ startY: number; startHeight: number } | null>(null);
  const [msgHistory, setMsgHistory] = useState<string[]>([]);
  const [msgHistoryOpen, setMsgHistoryOpen] = useState(false);

  // Restore the saved commit box height and recent commit messages.
  useEffect(() => {
    window.api?.settings?.get('commitBoxHeight').then((h) => {
      if (typeof h === 'number' && h >= 60 && h <= 400) setCommitBoxHeight(h);
    });
    window.api?.settings?.get('commitMsgHistory').then((list) => {
      if (Array.isArray(list)) {
        setMsgHistory(list.filter((m): m is string => typeof m === 'string'));
      }
    });
  }, []);

  // Vertical drag-to-resize for the commit box.
  const handleCommitResizeStart = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      commitDragRef.current = { startY: e.clientY, startHeight: commitBoxHeight };
      const onMove = (ev: MouseEvent) => {
        if (!commitDragRef.current) return;
        const delta = commitDragRef.current.startY - ev.clientY;
        const next = Math.max(60, Math.min(400, commitDragRef.current.startHeight + delta));
        setCommitBoxHeight(next);
      };
      const onUp = () => {
        if (commitDragRef.current) {
          // Persist the final height once the drag ends.
          setCommitBoxHeight((h) => {
            window.api?.settings?.set('commitBoxHeight', h);
            return h;
          });
        }
        commitDragRef.current = null;
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      document.body.style.cursor = 'row-resize';
      document.body.style.userSelect = 'none';
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [commitBoxHeight]
  );

  // Close the message history dropdown when clicking anywhere else.
  useEffect(() => {
    if (!msgHistoryOpen) return;
    const handler = () => setMsgHistoryOpen(false);
    window.addEventListener('click', handler);
    return () => window.removeEventListener('click', handler);
  }, [msgHistoryOpen]);

  // Remember a committed message (dedup, newest first, max 20).
  const rememberCommitMsg = useCallback((message: string) => {
    setMsgHistory((prev) => {
      const next = [message, ...prev.filter((m) => m !== message)].slice(0, 20);
      window.api?.settings?.set('commitMsgHistory', next);
      return next;
    });
  }, []);

  const gitError = (title: string, err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    // Strip Electron's IPC prefix for readability.
    toast.error(title, {
      description: msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''),
    });
  };

  // Initial load and periodic refresh
  useEffect(() => {
    if (!repoPath || !isRepo) return;
    refresh();
    // Keep status fresh: poll + refresh when the window regains focus.
    const interval = window.setInterval(() => refresh(), 5000);
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [repoPath, isRepo]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close branch dropdown when clicking outside
  useEffect(() => {
    if (!showBranchList) return;
    const handler = () => setShowBranchList(false);
    window.addEventListener('click', handler);
    return () => window.removeEventListener('click', handler);
  }, [showBranchList]);

  // ---- Action handlers ----

  // Checked files reported by the changes list — commit targets exactly these.
  const [checkedPaths, setCheckedPaths] = useState<string[]>([]);
  const handleSelectionChange = useCallback((paths: string[]) => {
    setCheckedPaths(paths);
  }, []);

  // Shelve the checked files: they leave the changes list and the working tree
  // becomes clean for them; restore later from the Stashes tab.
  const handleStashSelected = useCallback(
    async (files: string[]) => {
      if (!repoPath || files.length === 0) return;
      try {
        setOpLoading('stash');
        await window.api.git.stashPush(repoPath, undefined, files);
        toast.success(`Stashed ${files.length} file(s)`, {
          description: 'Restore them anytime from the Stashes tab.',
        });
        await refresh();
      } catch (err) {
        gitError('Stash failed', err);
      } finally {
        setOpLoading(null);
      }
    },
    [repoPath, refresh]
  );

  // Clicking a file opens its diff full-size in the main editor area.
  const handleFileClick = useCallback(
    (file: GitFile, staged: boolean) => {
      if (!repoPath) return;
      openDiff({
        filePath: file.path,
        relativePath: file.relativePath,
        staged,
        fileStatus: file.status,
      });
    },
    [repoPath, openDiff]
  );

  // One-click commit (and optionally push) from the inline commit box.
  // Commits exactly the files checked in the changes list.
  const handleQuickCommit = useCallback(
    async (push: boolean) => {
      if (!repoPath) return;
      const message = commitMsg.trim();
      if (!message) {
        toast.warning('Enter a commit message first');
        return;
      }
      if (checkedPaths.length === 0 && !amend) {
        toast.warning('Check at least one file to commit');
        return;
      }
      // Amending a commit that is already on the remote rewrites history and
      // makes the next push non-fast-forward — confirm before letting it happen.
      if (amend && (aheadBehind?.ahead ?? 0) === 0) {
        const ok = await window.api.dialog.confirm({
          message: 'Amend a pushed commit?',
          detail:
            'The last commit is already on the remote. Amending rewrites it, so the next push will be rejected unless the remote is force-updated.',
          confirmLabel: 'Amend Anyway',
          danger: true,
        });
        if (!ok) return;
      }
      try {
        setOpLoading(push ? 'commitPush' : 'commit');
        await window.api.git.commit(repoPath, message, amend, checkedPaths);
        rememberCommitMsg(message);
        if (push) {
          await window.api.git.push(repoPath);
          toast.success('Committed and pushed');
        } else {
          toast.success(amend ? 'Commit amended' : 'Committed');
        }
        setCommitMsg('');
        setAmend(false);
        await refresh();
      } catch (err) {
        gitError(push ? 'Commit & push failed' : 'Commit failed', err);
        await refresh();
      } finally {
        setOpLoading(null);
      }
    },
    [repoPath, commitMsg, amend, checkedPaths, aheadBehind, refresh, rememberCommitMsg]
  );

  const handleCheckout = useCallback(
    async (branch: string) => {
      if (!repoPath) return;
      try {
        setOpLoading('checkout');
        const result = await window.api.git.checkout(repoPath, branch);
        if (result && result.ok === false) {
          // Local changes block the switch — let the user pick a strategy.
          setCheckoutConflict({ branch, files: result.blockedFiles ?? [] });
          return;
        }
        setShowBranchList(false);
        toast.success(`Switched to ${branch}`);
        await refresh();
      } catch (err) {
        gitError('Checkout failed', err);
      } finally {
        setOpLoading(null);
      }
    },
    [repoPath, refresh]
  );

  const handleResolveCheckout = useCallback(
    async (strategy: CheckoutStrategy) => {
      if (!repoPath || !checkoutConflict) return;
      try {
        setOpLoading('checkoutResolve');
        await window.api.git.checkoutResolve(
          repoPath,
          checkoutConflict.branch,
          strategy,
          checkoutConflict.files
        );
        toast.success(`Switched to ${checkoutConflict.branch}`, {
          description:
            strategy === 'smart'
              ? 'Your changes were carried over.'
              : strategy === 'shelve'
                ? 'Your changes are waiting in the STASHES tab.'
                : undefined,
        });
        setCheckoutConflict(null);
        setShowBranchList(false);
        await refresh();
      } catch (err) {
        gitError('Checkout failed', err);
      } finally {
        setOpLoading(null);
      }
    },
    [repoPath, checkoutConflict, refresh]
  );

  const handleCreateBranch = useCallback(
    async (name: string) => {
      if (!repoPath) return;
      try {
        setOpLoading('createBranch');
        await window.api.git.createBranch(repoPath, name, true);
        toast.success(`Branch ${name} created`);
        await refresh();
      } catch (err) {
        gitError('Create branch failed', err);
      } finally {
        setOpLoading(null);
      }
    },
    [repoPath, refresh]
  );

  const handleDeleteBranch = useCallback(
    async (name: string) => {
      if (!repoPath) return;
      try {
        setOpLoading('deleteBranch');
        await window.api.git.deleteBranch(repoPath, name);
        toast.success(`Branch ${name} deleted`);
        await refresh();
      } catch (err) {
        gitError('Delete branch failed', err);
      } finally {
        setOpLoading(null);
      }
    },
    [repoPath, refresh]
  );

  const handleMerge = useCallback(
    async (branch: string) => {
      if (!repoPath) return;
      try {
        setOpLoading('merge');
        await window.api.git.merge(repoPath, branch);
        setShowBranchList(false);
        toast.success(`Merged ${branch} into ${currentBranch}`);
        await refresh();
      } catch (err) {
        // Conflicts leave the merge in progress — open the resolver instead of a raw error.
        const conflicts = await window.api.git.conflictState(repoPath).catch(() => null);
        if (conflicts && conflicts.files.length > 0) {
          setShowBranchList(false);
          setMergeConflicts(conflicts);
        } else {
          gitError('Merge failed', err);
        }
        await refresh();
      } finally {
        setOpLoading(null);
      }
    },
    [repoPath, currentBranch, refresh]
  );

  const handlePush = useCallback(async () => {
    if (!repoPath) return;
    try {
      setOpLoading('push');
      await window.api.git.push(repoPath);
      toast.success('Pushed');
      await refresh();
    } catch (err) {
      gitError('Push failed', err);
    } finally {
      setOpLoading(null);
    }
  }, [repoPath, refresh]);

  const handlePull = useCallback(async () => {
    if (!repoPath) return;
    try {
      setOpLoading('pull');
      await window.api.git.pull(repoPath);
      toast.success('Pulled');
      await refresh();
    } catch (err) {
      gitError('Pull failed', err);
    } finally {
      setOpLoading(null);
    }
  }, [repoPath, refresh]);

  const handleFetch = useCallback(async () => {
    if (!repoPath) return;
    try {
      setOpLoading('fetch');
      await window.api.git.fetch(repoPath);
      toast.success('Fetched');
      await refresh();
    } catch (err) {
      gitError('Fetch failed', err);
    } finally {
      setOpLoading(null);
    }
  }, [repoPath, refresh]);

  const handleDiscard = useCallback(
    async (file: GitFile) => {
      if (!repoPath) return;
      // Native async confirm — window.confirm() breaks textarea input on Windows.
      const ok = await window.api.dialog.confirm({
        message: `Discard changes in "${file.relativePath}"?`,
        detail: 'This cannot be undone.',
        confirmLabel: 'Discard',
        danger: true,
      });
      if (!ok) return;
      try {
        setOpLoading('discard');
        await window.api.git.discard(repoPath, [file.path]);
        toast.success(`Discarded ${file.relativePath}`);
        await refresh();
      } catch (err) {
        gitError('Discard failed', err);
      } finally {
        setOpLoading(null);
      }
    },
    [repoPath, refresh]
  );

  const handleDiscardAll = useCallback(async () => {
    if (!repoPath || !status) return;
    // The UI shows one merged list, so "all" covers staged files too.
    const stagedExtra = status.staged.filter(
      (f) => !status.unstaged.some((u) => u.path === f.path)
    );
    const targets = [...stagedExtra, ...status.unstaged, ...status.untracked];
    if (targets.length === 0) return;
    const ok = await window.api.dialog.confirm({
      message: `Discard ALL ${targets.length} change(s)?`,
      detail: 'This cannot be undone.',
      confirmLabel: 'Discard All',
      danger: true,
    });
    if (!ok) return;
    try {
      setOpLoading('discardAll');
      // Staged content must go back to the worktree first, otherwise
      // checkout -- keeps the staged version.
      if (status.staged.length > 0) {
        await window.api.git.unstageAll(repoPath);
      }
      await window.api.git.discard(
        repoPath,
        targets.map((f) => f.path)
      );
      toast.success(`Discarded ${targets.length} file(s)`);
      await refresh();
    } catch (err) {
      gitError('Discard all failed', err);
    } finally {
      setOpLoading(null);
    }
  }, [repoPath, status, refresh]);

  const handleIgnore = useCallback(
    async (file: GitFile) => {
      if (!repoPath) return;
      try {
        setOpLoading('ignore');
        const gitignorePath = `${repoPath}\\.gitignore`;
        let content = '';
        try {
          content = (await window.api.fs.readFile(gitignorePath)) ?? '';
        } catch {
          content = '';
        }
        const entry = file.relativePath.replace(/\\/g, '/');
        const lines = content.split(/\r?\n/);
        if (lines.includes(entry)) {
          toast.info(`${entry} is already in .gitignore`);
          return;
        }
        const next =
          content.length === 0 || content.endsWith('\n')
            ? `${content}${entry}\n`
            : `${content}\n${entry}\n`;
        await window.api.fs.writeFile(gitignorePath, next);
        toast.success(`Added ${entry} to .gitignore`);
        await refresh();
      } catch (err) {
        gitError('Add to .gitignore failed', err);
      } finally {
        setOpLoading(null);
      }
    },
    [repoPath, refresh]
  );

  const handleStashPush = useCallback(
    async (message: string) => {
      if (!repoPath) return;
      try {
        setOpLoading('stash');
        await window.api.git.stashPush(repoPath, message || undefined);
        toast.success('Changes stashed');
        await refresh();
      } catch (err) {
        gitError('Stash failed', err);
      } finally {
        setOpLoading(null);
      }
    },
    [repoPath, refresh]
  );

  const handleStashApply = useCallback(
    async (id: string) => {
      if (!repoPath) return;
      try {
        setOpLoading('stashApply');
        await window.api.git.stashApply(repoPath, id);
        toast.success('Stash applied');
        await refresh();
      } catch (err) {
        gitError('Apply stash failed', err);
        await refresh();
      } finally {
        setOpLoading(null);
      }
    },
    [repoPath, refresh]
  );

  const handleStashPop = useCallback(
    async (id: string) => {
      if (!repoPath) return;
      try {
        setOpLoading('stashPop');
        await window.api.git.stashPop(repoPath, id);
        toast.success('Stash restored and removed');
        await refresh();
      } catch (err) {
        gitError('Pop stash failed', err);
        await refresh();
      } finally {
        setOpLoading(null);
      }
    },
    [repoPath, refresh]
  );

  const handleStashDrop = useCallback(
    async (id: string) => {
      if (!repoPath) return;
      const ok = await window.api.dialog.confirm({
        message: 'Drop this stash?',
        detail: 'The stashed changes will be permanently deleted.',
        confirmLabel: 'Drop',
        danger: true,
      });
      if (!ok) return;
      try {
        setOpLoading('stashDrop');
        await window.api.git.stashDrop(repoPath, id);
        toast.success('Stash dropped');
        await refresh();
      } catch (err) {
        gitError('Drop stash failed', err);
      } finally {
        setOpLoading(null);
      }
    },
    [repoPath, refresh]
  );

  const handleStashRename = useCallback(
    async (id: string, newMessage: string) => {
      if (!repoPath) return;
      try {
        setOpLoading('stashRename');
        await window.api.git.stashRename(repoPath, id, newMessage);
        toast.success('Stash renamed');
        await refresh();
      } catch (err) {
        gitError('Rename stash failed', err);
      } finally {
        setOpLoading(null);
      }
    },
    [repoPath, refresh]
  );

  const handleExportPatch = useCallback(async () => {
    if (!repoPath) return;
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      const outFile = await window.api.dialog.saveFile({
        defaultPath: `changes-${stamp}.patch`,
        filters: [
          { name: 'Patch', extensions: ['patch', 'diff'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });
      if (!outFile) return;
      setOpLoading('exportPatch');
      const result = await window.api.git.exportPatch(repoPath, outFile);
      toast.success('Patch exported', { description: result.file });
    } catch (err) {
      gitError('Export patch failed', err);
    } finally {
      setOpLoading(null);
    }
  }, [repoPath]);

  const handleImportPatch = useCallback(async () => {
    if (!repoPath) return;
    try {
      const patchFile = await window.api.dialog.openFile();
      if (!patchFile) return;
      setOpLoading('applyPatch');
      await window.api.git.applyPatch(repoPath, patchFile);
      toast.success('Patch applied');
      await refresh();
    } catch (err) {
      gitError('Apply patch failed', err);
    } finally {
      setOpLoading(null);
    }
  }, [repoPath, refresh]);

  // ---- Render ----

  // staged ∪ unstaged can overlap — count each file once, like the merged list.
  const totalChanges = status
    ? status.staged.length +
      status.unstaged.filter((u) => !status.staged.some((s) => s.path === u.path)).length +
      status.untracked.length
    : 0;

  // Not a git repo state
  if (!repoPath || !isRepo) {
    return (
      <div className="flex flex-col h-full">
        <div className="flex items-center justify-between px-3 h-8 border-b border-jb-border bg-jb-bg-dark">
          <span className="text-2xs font-semibold uppercase tracking-wider text-jb-text-dim">
            Git
          </span>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center text-xs text-jb-text-dim gap-2 p-4">
          <FolderGit2 size={32} className="opacity-30" />
          <span className="text-center">
            {!repoPath
              ? 'Open a folder to use Git features'
              : 'Not a Git repository'}
          </span>
          {!repoPath && (
            <span className="text-2xs text-center">
              Open a folder containing a .git directory
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-1 px-2 h-8 border-b border-jb-border bg-jb-bg-dark">
        {/* Branch selector */}
        <div className="relative" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => setShowBranchList(!showBranchList)}
            className="flex items-center gap-1 px-1.5 py-0.5 rounded text-xs text-jb-text hover:bg-jb-bg-light"
            title="Switch branch"
          >
            <GitBranch size={12} className="text-jb-accent" />
            <span className="truncate max-w-32">{currentBranch}</span>
            <ChevronDown size={10} className="text-jb-text-dim" />
          </button>
          {showBranchList && (
            <div className="jb-pop absolute top-full left-0 mt-0.5 w-64 bg-jb-bg border border-jb-border rounded shadow-xl z-50 max-h-80 overflow-hidden flex flex-col">
              <GitBranchView
                branches={branches}
                currentBranch={currentBranch}
                onCheckout={handleCheckout}
                onCreateBranch={handleCreateBranch}
                onDeleteBranch={handleDeleteBranch}
                onMerge={handleMerge}
              />
            </div>
          )}
        </div>

        {/* Ahead/behind badges */}
        {(aheadBehind.ahead > 0 || aheadBehind.behind > 0) && (
          <div className="flex items-center gap-0.5">
            {aheadBehind.ahead > 0 && (
              <span className="text-2xs text-jb-green flex items-center gap-0.5">
                <ArrowUp size={9} />
                {aheadBehind.ahead}
              </span>
            )}
            {aheadBehind.behind > 0 && (
              <span className="text-2xs text-jb-orange flex items-center gap-0.5">
                <ArrowDown size={9} />
                {aheadBehind.behind}
              </span>
            )}
          </div>
        )}

        <div className="flex-1" />

        {/* Action buttons */}
        <button
          onClick={handleFetch}
          disabled={!!opLoading}
          className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light disabled:opacity-50"
          title="Fetch"
        >
          {opLoading === 'fetch' ? (
            <RefreshCw size={12} className="animate-spin" />
          ) : (
            <CloudDownload size={12} />
          )}
        </button>
        <button
          onClick={handlePull}
          disabled={!!opLoading}
          className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light disabled:opacity-50"
          title="Pull"
        >
          {opLoading === 'pull' ? (
            <RefreshCw size={12} className="animate-spin" />
          ) : (
            <ArrowDown size={12} />
          )}
        </button>
        <button
          onClick={handlePush}
          disabled={!!opLoading}
          className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light disabled:opacity-50"
          title="Push"
        >
          {opLoading === 'push' ? (
            <RefreshCw size={12} className="animate-spin" />
          ) : (
            <ArrowUp size={12} />
          )}
        </button>
        <button
          onClick={() => refresh()}
          disabled={loading}
          className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light disabled:opacity-50"
          title="Refresh"
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center border-b border-jb-border bg-jb-bg-dark">
        <button
          onClick={() => setActiveTab('changes')}
          title="Working tree changes — check files to commit them"
          className={`px-3 py-1 text-2xs font-medium uppercase tracking-wider border-b-2 transition-colors ${
            activeTab === 'changes'
              ? 'text-jb-text border-jb-accent'
              : 'text-jb-text-dim border-transparent hover:text-jb-text'
          }`}
        >
          Changes
        </button>
        <button
          onClick={() => setActiveTab('stashes')}
          title="Shelved changes — files stashed from the Changes tab live here until you restore them"
          className={`px-3 py-1 text-2xs font-medium uppercase tracking-wider border-b-2 transition-colors ${
            activeTab === 'stashes'
              ? 'text-jb-text border-jb-accent'
              : 'text-jb-text-dim border-transparent hover:text-jb-text'
          }`}
        >
          Stashes{stashes.length > 0 ? ` (${stashes.length})` : ''}
        </button>
        <button
          onClick={() => setActiveTab('log')}
          title="Commit history"
          className={`px-3 py-1 text-2xs font-medium uppercase tracking-wider border-b-2 transition-colors ${
            activeTab === 'log'
              ? 'text-jb-text border-jb-accent'
              : 'text-jb-text-dim border-transparent hover:text-jb-text'
          }`}
        >
          Log
        </button>
        <div className="flex-1" />
        {activeTab === 'changes' && (
          <>
            <button
              onClick={handleImportPatch}
              disabled={!!opLoading}
              className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light disabled:opacity-50"
              title="Apply patch from file"
            >
              {opLoading === 'applyPatch' ? (
                <RefreshCw size={11} className="animate-spin" />
              ) : (
                <FileDown size={11} />
              )}
            </button>
            <button
              onClick={handleExportPatch}
              disabled={!!opLoading}
              className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light disabled:opacity-50"
              title="Export changes as patch file"
            >
              {opLoading === 'exportPatch' ? (
                <RefreshCw size={11} className="animate-spin" />
              ) : (
                <FileUp size={11} />
              )}
            </button>
          </>
        )}
      </div>

      {/* Content */}
      {activeTab === 'changes' ? (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Top: changes list (clicking a file opens the diff in the editor area) */}
          <div className="flex-1 overflow-y-auto">
            {/* Unresolved conflicts banner — reopens the resolver (also after an app restart) */}
            {status && status.conflicted.length > 0 && (
              <button
                onClick={async () => {
                  if (!repoPath) return;
                  const conflicts = await window.api.git
                    .conflictState(repoPath)
                    .catch(() => null);
                  if (conflicts && conflicts.files.length > 0) setMergeConflicts(conflicts);
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 bg-jb-red/15 border-b border-jb-red/30 text-2xs text-jb-red hover:bg-jb-red/25 transition-colors"
                title="Open the conflict resolver"
              >
                <AlertTriangle size={12} className="flex-shrink-0" />
                <span className="flex-1 text-left">
                  {status.conflicted.length} conflict
                  {status.conflicted.length === 1 ? '' : 's'} to resolve
                </span>
                <span className="font-semibold underline">Resolve…</span>
              </button>
            )}
            <GitStatus
              status={status}
              loading={loading}
              onSelectionChange={handleSelectionChange}
              onStashSelected={handleStashSelected}
              onFileClick={handleFileClick}
              onDiscard={handleDiscard}
              onDiscardAll={handleDiscardAll}
              onIgnore={handleIgnore}
            />
          </div>

          {/* Bottom: inline commit area (drag the handle to resize; height persists) */}
          <div className="flex-shrink-0 border-t border-jb-border bg-jb-bg-dark flex flex-col">
            {/* Resize handle */}
            <div
              onMouseDown={handleCommitResizeStart}
              title="Drag to resize the commit box"
              className="h-1.5 -mt-0.5 cursor-row-resize hover:bg-jb-accent/50 transition-colors flex-shrink-0"
            />
            <div className="p-2 pt-0.5 flex flex-col gap-1.5">
              <div className="relative">
                <textarea
                  value={commitMsg}
                  onChange={(e) => setCommitMsg(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      void handleQuickCommit(e.shiftKey);
                    }
                  }}
                  placeholder="Commit message… (Ctrl+Enter commit, Ctrl+Shift+Enter commit & push)"
                  style={{ height: commitBoxHeight }}
                  className="w-full text-xs font-code bg-jb-bg border border-jb-border rounded px-2 py-1.5 pr-7 text-jb-text resize-none focus:outline-none focus:border-jb-accent placeholder:text-jb-text-dim/70"
                />
                {/* Recent commit messages */}
                {msgHistory.length > 0 && (
                  <div
                    className="absolute top-1.5 right-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => setMsgHistoryOpen((v) => !v)}
                      title="Recent commit messages"
                      className={`p-1 rounded transition-colors ${
                        msgHistoryOpen
                          ? 'text-jb-accent bg-jb-accent/10'
                          : 'text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light'
                      }`}
                    >
                      <History size={12} />
                    </button>
                    {msgHistoryOpen && (
                      <div className="jb-pop absolute bottom-full right-0 mb-1 w-72 max-h-56 overflow-y-auto bg-jb-bg border border-jb-border rounded-md shadow-2xl z-50 py-1">
                        <div className="px-3 py-1 text-2xs font-semibold uppercase tracking-wider text-jb-text-dim">
                          Recent Messages
                        </div>
                        {msgHistory.map((m, i) => (
                          <button
                            key={`${i}-${m.slice(0, 24)}`}
                            onClick={() => {
                              setCommitMsg(m);
                              setMsgHistoryOpen(false);
                            }}
                            title={m}
                            className="block w-full text-left px-3 py-1 text-xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors truncate"
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
              <label className="flex items-center gap-1 text-2xs text-jb-text-dim cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={amend}
                  onChange={(e) => setAmend(e.target.checked)}
                  className="w-3 h-3 accent-jb-accent"
                />
                Amend
              </label>
              {/* Colored summary — the commit targets exactly the checked files */}
              <span
                className={`text-2xs truncate ${
                  checkedPaths.length > 0
                    ? 'text-jb-green'
                    : totalChanges > 0
                      ? 'text-jb-yellow'
                      : 'text-jb-text-dim'
                }`}
              >
                {checkedPaths.length > 0
                  ? `will commit ${checkedPaths.length} of ${totalChanges} file(s)`
                  : totalChanges > 0
                    ? 'no files checked'
                    : 'no changes'}
              </span>
              <div className="flex-1" />
              <button
                onClick={() => void handleQuickCommit(false)}
                disabled={!!opLoading || !commitMsg.trim() || (checkedPaths.length === 0 && !amend)}
                className="flex items-center gap-1 px-2.5 py-1 rounded text-2xs bg-jb-accent text-white hover:bg-jb-accent-hover disabled:opacity-40 disabled:cursor-not-allowed"
                title="Commit checked files (Ctrl+Enter)"
              >
                {opLoading === 'commit' ? (
                  <RefreshCw size={10} className="animate-spin" />
                ) : (
                  <GitCommit size={10} />
                )}
                Commit
              </button>
              <button
                onClick={() => void handleQuickCommit(true)}
                disabled={!!opLoading || !commitMsg.trim() || (checkedPaths.length === 0 && !amend)}
                className="flex items-center gap-1 px-2.5 py-1 rounded text-2xs border border-jb-accent text-jb-accent hover:bg-jb-accent hover:text-white disabled:opacity-40 disabled:cursor-not-allowed"
                title="Commit checked files & Push (Ctrl+Shift+Enter)"
              >
                {opLoading === 'commitPush' ? (
                  <RefreshCw size={10} className="animate-spin" />
                ) : (
                  <ArrowUp size={10} />
                )}
                Commit &amp; Push
              </button>
              </div>
            </div>
          </div>
        </div>
      ) : activeTab === 'stashes' ? (
        <div className="flex-1 overflow-hidden">
          <GitStash
            repoPath={repoPath}
            stashes={stashes}
            hasChanges={
              !!status &&
              (status.staged.length > 0 ||
                status.unstaged.length > 0 ||
                status.untracked.length > 0)
            }
            onStashPush={handleStashPush}
            onApply={handleStashApply}
            onPop={handleStashPop}
            onDrop={handleStashDrop}
            onRename={handleStashRename}
          />
        </div>
      ) : (
        // Log tab: commit detail overrides the list when a commit is selected
        selectedCommit ? (
          <div className="flex-1 overflow-hidden">
            <GitCommitDetail
              repoPath={repoPath}
              sha={selectedCommit}
              onBack={() => setSelectedCommit(null)}
            />
          </div>
        ) : (
          // Graph on left, log list on right, shared scroll
          <div className="flex flex-1 overflow-y-auto">
            <div className="flex-shrink-0 sticky left-0 bg-jb-bg z-10">
              <GitGraph commits={log} loading={loading} />
            </div>
            <GitLog
              commits={log}
              loading={loading}
              onCommitClick={(sha) => setSelectedCommit(sha)}
            />
          </div>
        )
      )}

      {/* Checkout blocked by local changes — pick a strategy */}
      {checkoutConflict && (
        <CheckoutConflictModal
          branch={checkoutConflict.branch}
          files={checkoutConflict.files}
          busy={opLoading === 'checkoutResolve'}
          onResolve={handleResolveCheckout}
          onCancel={() => setCheckoutConflict(null)}
        />
      )}

      {/* Merge produced conflicts — JetBrains-style resolver */}
      {mergeConflicts && repoPath && (
        <MergeConflictModal
          repoPath={repoPath}
          initialState={mergeConflicts}
          onClose={async (completed) => {
            setMergeConflicts(null);
            if (completed) toast.success('Merge completed');
            await refresh();
          }}
        />
      )}
    </div>
  );
}
