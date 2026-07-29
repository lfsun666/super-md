import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  X,
  FileText,
  RefreshCw,
  Plus,
  Minus,
  Undo2,
  ExternalLink,
  Columns2,
  Rows3,
} from 'lucide-react';
import { toast } from 'sonner';
import { useGitStore } from '../../stores/gitStore';
import { useWorkspaceStore } from '../../stores/workspaceStore';
import { useEditorStore } from '../../stores/editorStore';
import { computeDiff, buildSplitRows, DiffLineRow, SplitDiffRow } from './GitDiff';
import type { GitDiff as GitDiffType } from '../../../shared/types';

/**
 * Full-size diff viewer rendered in the main editor area. Opened by
 * clicking a file in the Git panel (see gitStore.diffView) — replaces
 * the old cramped in-panel diff.
 */
export default function DiffViewer() {
  const diffView = useGitStore((s) => s.diffView);
  const closeDiff = useGitStore((s) => s.closeDiff);
  const refresh = useGitStore((s) => s.refresh);
  const { repoPath } = useWorkspaceStore();

  const [diff, setDiff] = useState<GitDiffType | null>(null);
  const [loading, setLoading] = useState(false);
  const [acting, setActing] = useState(false);
  // Side-by-side (old left / new right) or unified single-column view.
  const [splitView, setSplitView] = useState(true);
  useEffect(() => {
    window.api?.settings?.get('diffViewMode').then((m) => {
      if (m === 'unified') setSplitView(false);
    });
  }, []);
  const toggleSplitView = useCallback(() => {
    setSplitView((v) => {
      window.api?.settings?.set('diffViewMode', v ? 'unified' : 'split');
      return !v;
    });
  }, []);

  // (Re)load the diff whenever the requested file/side changes.
  useEffect(() => {
    if (!diffView || !repoPath) return;
    let cancelled = false;
    setLoading(true);
    setDiff(null);
    window.api.git
      .diff(repoPath, diffView.filePath, diffView.staged)
      .then((result) => {
        if (!cancelled) setDiff(result);
      })
      .catch((err) => {
        console.error('Diff failed:', err);
        if (!cancelled) {
          toast.error('Failed to load diff', {
            description: err instanceof Error ? err.message : String(err),
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [diffView, repoPath]);

  const diffLines = useMemo(
    () => (diff ? computeDiff(diff.oldContent, diff.newContent) : []),
    [diff]
  );
  const splitRows = useMemo(
    () => (splitView ? buildSplitRows(diffLines) : []),
    [diffLines, splitView]
  );

  // Stage (unstaged view) or unstage (staged view), then flip the view
  // to the opposite side so the user can keep following the file.
  const handleStageToggle = useCallback(async () => {
    if (!diffView || !repoPath) return;
    try {
      setActing(true);
      if (diffView.staged) {
        await window.api.git.unstage(repoPath, [diffView.filePath]);
        toast.success(`Unstaged ${diffView.relativePath}`);
      } else {
        await window.api.git.stage(repoPath, [diffView.filePath]);
        toast.success(`Staged ${diffView.relativePath}`);
      }
      await refresh();
      useGitStore.getState().openDiff({ ...diffView, staged: !diffView.staged });
    } catch (err) {
      toast.error(diffView.staged ? 'Unstage failed' : 'Stage failed', {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setActing(false);
    }
  }, [diffView, repoPath, refresh]);

  // Discard working-tree changes (rollback) — destructive, so confirm.
  const handleRollback = useCallback(async () => {
    if (!diffView || !repoPath) return;
    const ok = await window.api.dialog.confirm({
      message: `Discard changes in "${diffView.relativePath}"?`,
      detail: 'This cannot be undone.',
      confirmLabel: 'Discard',
      danger: true,
    });
    if (!ok) return;
    try {
      setActing(true);
      await window.api.git.discard(repoPath, [diffView.filePath]);
      toast.success(`Discarded ${diffView.relativePath}`);
      await refresh();
      closeDiff();
    } catch (err) {
      toast.error('Discard failed', {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setActing(false);
    }
  }, [diffView, repoPath, refresh, closeDiff]);

  // Open the working-tree file in a normal editor tab.
  const handleOpenFile = useCallback(async () => {
    if (!diffView) return;
    try {
      const content = await window.api.fs.readFile(diffView.filePath);
      useEditorStore.getState().openFile({
        path: diffView.filePath,
        name: diffView.filePath.split(/[\\/]/).pop() || diffView.filePath,
        content,
        isDirty: false,
      });
      closeDiff();
    } catch (err) {
      toast.error('Failed to open file', {
        description: err instanceof Error ? err.message : String(err),
      });
    }
  }, [diffView, closeDiff]);

  // Esc closes the diff view.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDiff();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeDiff]);

  if (!diffView) return null;

  const addedCount = diffLines.filter((l) => l.type === 'add').length;
  const removedCount = diffLines.filter((l) => l.type === 'del').length;
  const fileName = diffView.relativePath.split(/[\\/]/).pop() || diffView.relativePath;
  const isDeleted = diffView.fileStatus === 'deleted';

  return (
    <div className="flex flex-col h-full bg-jb-bg">
      {/* Header */}
      <div className="flex items-center gap-2 px-3 h-9 border-b border-jb-border bg-jb-bg-dark flex-shrink-0">
        <FileText size={13} className="text-jb-accent flex-shrink-0" />
        <span className="text-xs text-jb-text font-medium flex-shrink-0">{fileName}</span>
        <span className="text-2xs text-jb-text-dim truncate min-w-0" title={diffView.relativePath}>
          {diffView.relativePath}
        </span>
        <span
          className={`text-2xs px-1.5 py-px rounded-full flex-shrink-0 leading-none ${
            diffView.staged
              ? 'bg-jb-green/15 text-jb-green'
              : diffView.fileStatus === 'untracked'
                ? 'bg-jb-bg-light text-jb-text-dim'
                : 'bg-jb-yellow/15 text-jb-yellow'
          }`}
        >
          {diffView.staged
            ? 'Staged'
            : diffView.fileStatus === 'untracked'
              ? 'Untracked'
              : 'Unstaged'}
        </span>
        <span className="text-2xs text-jb-green flex-shrink-0">+{addedCount}</span>
        <span className="text-2xs text-jb-red flex-shrink-0">-{removedCount}</span>
        <div className="flex-1" />
        {/* Quick actions */}
        <button
          onClick={() => void handleStageToggle()}
          disabled={acting}
          className="flex items-center gap-1 px-1.5 py-0.5 rounded text-2xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light disabled:opacity-50 transition-colors"
          title={diffView.staged ? 'Unstage this file' : 'Stage this file'}
        >
          {acting ? (
            <RefreshCw size={11} className="animate-spin" />
          ) : diffView.staged ? (
            <Minus size={11} />
          ) : (
            <Plus size={11} />
          )}
          {diffView.staged ? 'Unstage' : 'Stage'}
        </button>
        {!diffView.staged && (
          <button
            onClick={() => void handleRollback()}
            disabled={acting}
            className="flex items-center gap-1 px-1.5 py-0.5 rounded text-2xs text-jb-text-dim hover:text-jb-red hover:bg-jb-bg-light disabled:opacity-50 transition-colors"
            title="Discard changes (rollback)"
          >
            <Undo2 size={11} />
            Rollback
          </button>
        )}
        {!isDeleted && (
          <button
            onClick={() => void handleOpenFile()}
            className="flex items-center gap-1 px-1.5 py-0.5 rounded text-2xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors"
            title="Open file in editor"
          >
            <ExternalLink size={11} />
            Open File
          </button>
        )}
        <div className="w-px h-3.5 bg-jb-border mx-0.5" />
        <button
          onClick={toggleSplitView}
          className="flex items-center gap-1 px-1.5 py-0.5 rounded text-2xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors"
          title={splitView ? 'Switch to unified view' : 'Switch to side-by-side view'}
        >
          {splitView ? <Rows3 size={11} /> : <Columns2 size={11} />}
          {splitView ? 'Unified' : 'Side-by-side'}
        </button>
        <div className="w-px h-3.5 bg-jb-border mx-0.5" />
        <button
          onClick={closeDiff}
          className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors"
          title="Close diff (Esc)"
        >
          <X size={14} />
        </button>
      </div>

      {/* Column headers for the side-by-side view */}
      {splitView && !loading && diffLines.length > 0 && (
        <div className="flex items-stretch h-6 border-b border-jb-border bg-jb-bg-dark flex-shrink-0 text-2xs text-jb-text-dim select-none">
          <div className="flex-1 min-w-0 flex items-center gap-1.5 px-3">
            <span className="w-1.5 h-1.5 rounded-full bg-jb-red/70 inline-block" />
            Before — {diffView.staged ? 'HEAD (last commit)' : 'HEAD / index'}
          </div>
          <div className="w-px bg-jb-border flex-shrink-0" />
          <div className="flex-1 min-w-0 flex items-center gap-1.5 px-3">
            <span className="w-1.5 h-1.5 rounded-full bg-jb-green/70 inline-block" />
            After — {diffView.staged ? 'Staged' : 'Working tree (local)'}
          </div>
        </div>
      )}

      {/* Diff content */}
      <div className="flex-1 overflow-auto font-code text-xs leading-5">
        {loading ? (
          <div className="flex items-center justify-center h-32 text-xs text-jb-text-dim gap-2">
            <RefreshCw size={14} className="animate-spin" />
            <span>Loading diff...</span>
          </div>
        ) : diffLines.length === 0 ? (
          <div className="flex items-center justify-center h-32 text-xs text-jb-text-dim">
            No changes detected
          </div>
        ) : splitView ? (
          splitRows.map((row, idx) => <SplitDiffRow key={idx} row={row} />)
        ) : (
          diffLines.map((line, idx) => <DiffLineRow key={idx} line={line} />)
        )}
      </div>
    </div>
  );
}
