import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Minus,
  Square,
  X,
  FolderOpen,
  Save,
  Search,
  Settings,
  GitBranch,
  GitMerge,
  ChevronDown,
  Check,
  PanelLeft,
  RefreshCw,
  Plus,
  Trash2,
  CloudDownload,
  ArrowDown,
  ArrowUp,
  ArrowRightToLine,
} from 'lucide-react';
import { toast } from 'sonner';
import { useGitStore } from '../../stores/gitStore';
import { useWorkspaceStore } from '../../stores/workspaceStore';
import SpaceMenu from './SpaceMenu';
import CheckoutConflictModal from '../git/CheckoutConflictModal';
import MergeConflictModal from '../git/MergeConflictModal';
import type { CheckoutStrategy, MergeConflictState } from '../../../shared/types';

interface TitleBarProps {
  onOpenFolder?: () => void;
  onSave?: () => void;
  onToggleSearch?: () => void;
  onOpenSettings?: () => void;
  sidebarVisible?: boolean;
  onToggleLeftPanel?: () => void;
  onToggleGitView?: () => void;
}

export default function TitleBar({
  onOpenFolder,
  onSave,
  onToggleSearch,
  onOpenSettings,
  sidebarVisible = true,
  onToggleLeftPanel,
  onToggleGitView,
}: TitleBarProps) {
  const [isMaximized, setIsMaximized] = useState(false);
  const [branchListOpen, setBranchListOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [filter, setFilter] = useState('');
  const [creating, setCreating] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');
  // Checkout blocked by local changes — branch + blocking files for the modal
  const [checkoutConflict, setCheckoutConflict] = useState<{
    branch: string;
    files: string[];
  } | null>(null);
  const [resolving, setResolving] = useState(false);
  // Merge hit conflicts — state for the JetBrains-style resolve dialog
  const [mergeConflicts, setMergeConflicts] = useState<MergeConflictState | null>(null);
  const filterRef = useRef<HTMLInputElement>(null);

  const { currentBranch, branches, aheadBehind, refresh } = useGitStore();
  const { repoPath, isRepo } = useWorkspaceStore();

  useEffect(() => {
    window.api?.window?.isMaximized().then(setIsMaximized);
    const unsub = window.api?.window?.onMaximizeChange?.(setIsMaximized);
    return () => unsub?.();
  }, []);

  // Close the branch dropdown when clicking anywhere else
  useEffect(() => {
    if (!branchListOpen) return;
    const handler = () => setBranchListOpen(false);
    window.addEventListener('click', handler);
    return () => window.removeEventListener('click', handler);
  }, [branchListOpen]);

  // Reset transient dropdown state on open + focus the filter box
  useEffect(() => {
    if (branchListOpen) {
      setFilter('');
      setCreating(false);
      setNewBranchName('');
      requestAnimationFrame(() => filterRef.current?.focus());
    }
  }, [branchListOpen]);

  const gitError = (title: string, err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    toast.error(title, {
      description: msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''),
    });
  };

  const handleCheckout = useCallback(
    async (branch: string, isRemote = false) => {
      if (!repoPath || switching) return;
      setSwitching(true);
      try {
        // "origin/feature" → "feature": git creates a tracking branch for us.
        const target = isRemote ? branch.replace(/^[^/]+\//, '') : branch;
        const result = await window.api.git.checkout(repoPath, target);
        if (result && result.ok === false) {
          // Local changes block the switch — let the user pick a strategy.
          setCheckoutConflict({ branch: target, files: result.blockedFiles ?? [] });
          setBranchListOpen(false);
          return;
        }
        toast.success(`Switched to ${target}`);
        setBranchListOpen(false);
        await refresh();
      } catch (err) {
        gitError('Checkout failed', err);
      } finally {
        setSwitching(false);
      }
    },
    [repoPath, switching, refresh]
  );

  const handleResolveCheckout = useCallback(
    async (strategy: CheckoutStrategy) => {
      if (!repoPath || !checkoutConflict || resolving) return;
      setResolving(true);
      try {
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
        await refresh();
      } catch (err) {
        gitError('Checkout failed', err);
      } finally {
        setResolving(false);
      }
    },
    [repoPath, checkoutConflict, resolving, refresh]
  );

  const handleCreateBranch = useCallback(async () => {
    const name = newBranchName.trim();
    if (!repoPath || !name || switching) return;
    if (!/^[\w./-]+$/.test(name) || name.startsWith('-')) {
      toast.warning('Invalid branch name', { description: name });
      return;
    }
    setSwitching(true);
    try {
      await window.api.git.createBranch(repoPath, name, true);
      toast.success(`Created and switched to ${name}`);
      setBranchListOpen(false);
      await refresh();
    } catch (err) {
      gitError('Create branch failed', err);
    } finally {
      setSwitching(false);
    }
  }, [repoPath, newBranchName, switching, refresh]);

  const handleDeleteBranch = useCallback(
    async (branch: string) => {
      if (!repoPath || switching) return;
      const ok = await window.api.dialog.confirm({
        message: `Delete branch "${branch}"?`,
        detail: 'This cannot be undone.',
        confirmLabel: 'Delete',
        danger: true,
      });
      if (!ok) return;
      setSwitching(true);
      try {
        await window.api.git.deleteBranch(repoPath, branch);
        toast.success(`Deleted branch ${branch}`);
        await refresh();
      } catch (err) {
        gitError('Delete branch failed', err);
      } finally {
        setSwitching(false);
      }
    },
    [repoPath, switching, refresh]
  );

  const handleFetch = useCallback(async () => {
    if (!repoPath || switching) return;
    setSwitching(true);
    try {
      await window.api.git.fetch(repoPath);
      toast.success('Fetched from remote');
      await refresh();
    } catch (err) {
      gitError('Fetch failed', err);
    } finally {
      setSwitching(false);
    }
  }, [repoPath, switching, refresh]);

  const handlePullBranch = useCallback(
    async (branch: string) => {
      if (!repoPath || switching) return;
      setSwitching(true);
      try {
        await window.api.git.pullBranch(repoPath, branch);
        toast.success(`Pulled ${branch}`);
        await refresh();
      } catch (err) {
        gitError(`Pull ${branch} failed`, err);
      } finally {
        setSwitching(false);
      }
    },
    [repoPath, switching, refresh]
  );

  const handlePushBranch = useCallback(
    async (branch: string) => {
      if (!repoPath || switching) return;
      setSwitching(true);
      try {
        await window.api.git.pushBranch(repoPath, branch);
        toast.success(`Pushed ${branch}`);
        await refresh();
      } catch (err) {
        gitError(`Push ${branch} failed`, err);
      } finally {
        setSwitching(false);
      }
    },
    [repoPath, switching, refresh]
  );

  const handleMergeBranches = useCallback(
    async (source: string, target: string) => {
      if (!repoPath || switching) return;
      const ok = await window.api.dialog.confirm({
        message: `Merge "${source}" into "${target}"?`,
        detail:
          target === currentBranch
            ? undefined
            : 'Fast-forwards in place when possible; otherwise the branch is briefly checked out to merge, then you are switched back.',
        confirmLabel: 'Merge',
      });
      if (!ok) return;
      setSwitching(true);
      try {
        const result = await window.api.git.mergeInto(repoPath, source, target);
        if (result && result.ok === false && result.conflicts) {
          // Conflicts — merge stays in progress, open the resolve dialog.
          setBranchListOpen(false);
          setMergeConflicts(result.conflicts);
          await refresh();
          return;
        }
        toast.success(`Merged ${source} into ${target}`);
        setBranchListOpen(false);
        await refresh();
      } catch (err) {
        gitError('Merge failed', err);
      } finally {
        setSwitching(false);
      }
    },
    [repoPath, switching, currentBranch, refresh]
  );

  const q = filter.trim().toLowerCase();
  const localBranches = useMemo(
    () => branches.local.filter((b) => !q || b.name.toLowerCase().includes(q)),
    [branches.local, q]
  );
  const remoteBranches = useMemo(
    () =>
      branches.remote.filter(
        (b) => !/\/HEAD$/.test(b.name) && (!q || b.name.toLowerCase().includes(q))
      ),
    [branches.remote, q]
  );

  const toolBtn =
    'w-8 h-7 flex items-center justify-center rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg transition-colors';
  const branchBtn =
    'p-0.5 rounded text-jb-text-dim hover:text-jb-text disabled:opacity-50 flex-shrink-0';

  return (
    <div
      className="flex items-center justify-between h-9 bg-jb-bg-dark border-b border-jb-border"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      {/* Left: app title + branch switcher */}
      <div className="flex items-center pl-3 gap-2 text-xs text-jb-text-dim font-ui select-none">
        <span className="font-semibold text-jb-text text-sm tracking-tight">
          Super MD
        </span>

        {/* Space (workspace) switcher — new/open/clone/recent */}
        <SpaceMenu />

        {/* Branch switcher (visible when a git repo is open) */}
        {isRepo && currentBranch && (
          <div
            className="relative"
            style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setBranchListOpen((v) => !v)}
              disabled={switching}
              title="Switch branch"
              className="flex items-center gap-1 px-2 py-0.5 rounded border border-jb-border text-xs text-jb-text hover:bg-jb-bg transition-colors disabled:opacity-60"
            >
              {switching ? (
                <RefreshCw size={11} className="animate-spin text-jb-accent" />
              ) : (
                <GitBranch size={11} className="text-jb-accent" />
              )}
              <span className="truncate max-w-40">{currentBranch}</span>
              {aheadBehind.ahead > 0 && (
                <span className="text-2xs text-jb-green">↑{aheadBehind.ahead}</span>
              )}
              {aheadBehind.behind > 0 && (
                <span className="text-2xs text-jb-orange">↓{aheadBehind.behind}</span>
              )}
              <ChevronDown size={10} className="text-jb-text-dim" />
            </button>

            {branchListOpen && (
              <div className="jb-pop absolute top-full left-0 mt-1 w-80 bg-jb-bg border border-jb-border rounded-md shadow-2xl z-50 flex flex-col overflow-hidden">
                {/* Filter + fetch row */}
                <div className="flex items-center gap-1 p-1.5 border-b border-jb-border bg-jb-bg-dark">
                  <input
                    ref={filterRef}
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder="Filter branches…"
                    className="flex-1 min-w-0 bg-jb-bg border border-jb-border rounded px-2 py-1 text-xs text-jb-text outline-none focus:border-jb-accent placeholder:text-jb-text-dim"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setBranchListOpen(false);
                      if (e.key === 'Enter' && q) {
                        const first =
                          localBranches.find((b) => !b.isCurrent) ?? remoteBranches[0];
                        if (first) void handleCheckout(first.name, first.isRemote);
                      }
                    }}
                  />
                  <button
                    onClick={handleFetch}
                    disabled={switching}
                    title="Fetch from remote"
                    className="p-1.5 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light disabled:opacity-50"
                  >
                    <CloudDownload size={12} />
                  </button>
                </div>

                <div className="max-h-72 overflow-y-auto py-1">
                  {/* Local branches */}
                  <div className="px-3 py-1 text-2xs font-semibold uppercase tracking-wider text-jb-text-dim">
                    Local
                  </div>
                  {localBranches.map((b) => (
                    <div
                      key={b.name}
                      className={`group flex items-center gap-2 w-full px-3 py-1 text-xs transition-colors ${
                        b.isCurrent
                          ? 'text-jb-accent'
                          : 'text-jb-text hover:bg-jb-bg-light cursor-pointer'
                      }`}
                      onClick={() => {
                        if (!b.isCurrent && !switching) void handleCheckout(b.name);
                      }}
                    >
                      <span className="w-3 flex-shrink-0">
                        {b.isCurrent && <Check size={11} />}
                      </span>
                      <span className="flex-1 min-w-0 truncate">{b.name}</span>
                      {b.tracking && (
                        <span className="truncate max-w-24 text-2xs text-jb-text-dim group-hover:hidden">
                          {b.tracking}
                        </span>
                      )}
                      {/* Hover actions: pull / push / merge both ways / delete */}
                      <span
                        className="hidden group-hover:flex items-center gap-0.5 flex-shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          onClick={() => void handlePullBranch(b.name)}
                          disabled={switching}
                          title={
                            b.isCurrent
                              ? `Pull ${b.name}`
                              : `Pull ${b.name} (fast-forward from remote)`
                          }
                          className={branchBtn}
                        >
                          <ArrowDown size={11} />
                        </button>
                        <button
                          onClick={() => void handlePushBranch(b.name)}
                          disabled={switching}
                          title={`Push ${b.name}`}
                          className={branchBtn}
                        >
                          <ArrowUp size={11} />
                        </button>
                        {!b.isCurrent && (
                          <>
                            <button
                              onClick={() =>
                                void handleMergeBranches(b.name, currentBranch)
                              }
                              disabled={switching}
                              title={`Merge ${b.name} into ${currentBranch}`}
                              className={branchBtn}
                            >
                              <GitMerge size={11} />
                            </button>
                            <button
                              onClick={() =>
                                void handleMergeBranches(currentBranch, b.name)
                              }
                              disabled={switching}
                              title={`Merge ${currentBranch} into ${b.name}`}
                              className={branchBtn}
                            >
                              <ArrowRightToLine size={11} />
                            </button>
                            <button
                              onClick={() => void handleDeleteBranch(b.name)}
                              disabled={switching}
                              title={`Delete ${b.name}`}
                              className="p-0.5 rounded text-jb-text-dim hover:text-jb-red disabled:opacity-50 flex-shrink-0"
                            >
                              <Trash2 size={11} />
                            </button>
                          </>
                        )}
                      </span>
                    </div>
                  ))}
                  {localBranches.length === 0 && (
                    <div className="px-3 py-1.5 text-2xs text-jb-text-dim">
                      No matching local branches
                    </div>
                  )}

                  {/* Remote branches */}
                  {remoteBranches.length > 0 && (
                    <>
                      <div className="px-3 pt-2 pb-1 text-2xs font-semibold uppercase tracking-wider text-jb-text-dim border-t border-jb-border mt-1">
                        Remote
                      </div>
                      {remoteBranches.map((b) => (
                        <button
                          key={b.name}
                          onClick={() => void handleCheckout(b.name, true)}
                          disabled={switching}
                          title={`Checkout ${b.name} as a local branch`}
                          className="flex items-center gap-2 w-full text-left px-3 py-1 text-xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors"
                        >
                          <CloudDownload size={10} className="w-3 flex-shrink-0 opacity-60" />
                          <span className="truncate">{b.name}</span>
                        </button>
                      ))}
                    </>
                  )}
                </div>

                {/* New branch row */}
                <div className="border-t border-jb-border p-1.5 bg-jb-bg-dark">
                  {creating ? (
                    <div className="flex items-center gap-1">
                      <input
                        autoFocus
                        value={newBranchName}
                        onChange={(e) => setNewBranchName(e.target.value)}
                        placeholder="New branch name…"
                        className="flex-1 min-w-0 bg-jb-bg border border-jb-border rounded px-2 py-1 text-xs text-jb-text outline-none focus:border-jb-accent placeholder:text-jb-text-dim"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleCreateBranch();
                          if (e.key === 'Escape') setCreating(false);
                        }}
                      />
                      <button
                        onClick={() => void handleCreateBranch()}
                        disabled={!newBranchName.trim() || switching}
                        className="px-2 py-1 rounded bg-jb-accent text-white text-xs hover:bg-jb-accent-hover disabled:opacity-50"
                      >
                        Create
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setCreating(true)}
                      className="flex items-center gap-1.5 w-full px-1.5 py-1 rounded text-xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors"
                    >
                      <Plus size={12} />
                      New Branch from {currentBranch}…
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Center: toolbar */}
      <div
        className="flex items-center gap-0.5 px-2"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        <button
          onClick={onOpenFolder}
          title="Open Folder"
          className={toolBtn}
        >
          <FolderOpen size={15} />
        </button>
        <button onClick={onSave} title="Save (Ctrl+S)" className={toolBtn}>
          <Save size={14} />
        </button>
        <div className="w-px h-4 bg-jb-border mx-1" />
        <button onClick={onToggleSearch} title="Search (Ctrl+F)" className={toolBtn}>
          <Search size={14} />
        </button>
        <button
          onClick={onOpenSettings}
          title="Settings (Ctrl+,)"
          className={toolBtn}
        >
          <Settings size={14} />
        </button>
        <div className="w-px h-4 bg-jb-border mx-1" />
        {/* Panel toggles */}
        <button
          onClick={onToggleLeftPanel}
          title="Toggle side panel (Ctrl+B)"
          className={`${toolBtn} ${sidebarVisible ? 'text-jb-accent' : ''}`}
        >
          <PanelLeft size={14} />
        </button>
        <button
          onClick={onToggleGitView}
          title="Toggle Git panel (Ctrl+Shift+B)"
          className={toolBtn}
        >
          <GitBranch size={14} />
        </button>
      </div>

      {/* Right: window controls */}
      <div
        className="flex h-full"
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      >
        <button
          onClick={() => window.api?.window?.minimize()}
          className="w-11 h-full flex items-center justify-center hover:bg-jb-bg transition-colors text-jb-text-dim hover:text-jb-text"
        >
          <Minus size={14} />
        </button>
        <button
          onClick={() => window.api?.window?.maximize()}
          className="w-11 h-full flex items-center justify-center hover:bg-jb-bg transition-colors text-jb-text-dim hover:text-jb-text"
        >
          <Square size={12} />
        </button>
        <button
          onClick={() => window.api?.window?.close()}
          className="w-11 h-full flex items-center justify-center hover:bg-red-600 transition-colors text-jb-text-dim hover:text-white"
        >
          <X size={14} />
        </button>
      </div>

      {/* Checkout blocked by local changes — pick a strategy */}
      {checkoutConflict && (
        <CheckoutConflictModal
          branch={checkoutConflict.branch}
          files={checkoutConflict.files}
          busy={resolving}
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
