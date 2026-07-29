import React, { useState, useCallback, useEffect } from 'react';
import type { LeftView } from '../../App';
import { useWorkspaceStore } from '../../stores/workspaceStore';
import { useEditorStore } from '../../stores/editorStore';
import { FileTree, RevealRequest, FoldRequest, RootMenuRequest } from '../file/FileTree';
import { OutlineView } from '../file/OutlineView';
import GitPanel from '../git/GitPanel';
import GlobalSearch from '../search/GlobalSearch';
import {
  getRecentWorkspaces,
  removeRecentWorkspace,
} from '../../lib/recentWorkspaces';
import { openWorkspacePath } from '../../lib/workspaceActions';
import {
  FolderOpen,
  X,
  Clock,
  PanelLeftClose,
  Crosshair,
  ChevronsUpDown,
  ChevronsDownUp,
} from 'lucide-react';
import type { FileNode } from '../../../shared/types';
import { getFileKind, isByteBackedKind } from '../../lib/fileKind';

interface LeftDockProps {
  activeView: LeftView;
  onCollapse?: () => void;
}

const titles: Record<LeftView, string> = {
  files: 'Files',
  search: 'Search',
  outline: 'Outline',
  git: 'Git Changes',
};

export default function LeftDock({ activeView, onCollapse }: LeftDockProps) {
  const { repoPath, repoName, isRepo } = useWorkspaceStore();
  const [fileTree, setFileTree] = useState<FileNode | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [recents, setRecents] = useState<string[]>([]);

  const openFile = useEditorStore((s) => s.openFile);
  const setActive = useEditorStore((s) => s.setActive);
  const activePath = useEditorStore((s) => s.activePath);
  const headings = useEditorStore((s) => s.headings);
  const requestScrollToPos = useEditorStore((s) => s.requestScrollToPos);
  const requestSectionMove = useEditorStore((s) => s.requestSectionMove);

  // Reveal-in-tree request; the nonce lets repeated clicks re-trigger it.
  const [reveal, setReveal] = useState<RevealRequest | null>(null);
  // Expand-all / collapse-all request for the tree.
  const [fold, setFold] = useState<FoldRequest | null>(null);
  // Root context-menu request (right-click on the toolbar row).
  const [rootMenu, setRootMenu] = useState<RootMenuRequest | null>(null);

  const handleLocateActiveFile = useCallback(() => {
    const path = useEditorStore.getState().activePath;
    if (!path) return;
    setReveal((prev) => ({ path, nonce: (prev?.nonce ?? 0) + 1 }));
  }, []);

  const requestFold = useCallback((mode: 'expand' | 'collapse') => {
    setFold((prev) => ({ mode, nonce: (prev?.nonce ?? 0) + 1 }));
  }, []);

  const openWorkspace = useCallback(async (folderPath: string) => {
    setIsLoading(true);
    try {
      // Shared helper: workspace store + lastWorkspace + MRU + git refresh.
      // The repoPath effect below loads the file tree.
      await openWorkspacePath(folderPath);
    } catch (err) {
      console.error('Failed to open folder:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleOpenFolder = useCallback(async () => {
    const folderPath = await window.api?.dialog?.openFolder();
    if (!folderPath) return;
    await openWorkspace(folderPath);
  }, [openWorkspace]);

  const handleOpenRecent = useCallback(
    async (folderPath: string) => {
      // Drop entries whose folder no longer exists.
      const tree = await window.api?.fs?.readDirTree(folderPath).catch(() => null);
      if (!tree) {
        await removeRecentWorkspace(folderPath);
        setRecents(await getRecentWorkspaces());
        return;
      }
      await openWorkspace(folderPath);
    },
    [openWorkspace]
  );

  const handleRemoveRecent = useCallback(async (folderPath: string) => {
    await removeRecentWorkspace(folderPath);
    setRecents(await getRecentWorkspaces());
  }, []);

  // Load the recent list whenever we show the empty state.
  useEffect(() => {
    if (!repoPath) {
      getRecentWorkspaces().then(setRecents);
    }
  }, [repoPath]);

  // Refresh file tree when repoPath changes
  useEffect(() => {
    if (repoPath) {
      window.api?.fs?.openFolder(repoPath).then((tree) => {
        if (tree) setFileTree(tree);
      });
    } else {
      setFileTree(null);
    }
  }, [repoPath]);

  // Listen for fs change events to refresh the tree (debounced — bulk
  // operations like git checkout fire many events in a burst).
  useEffect(() => {
    if (!repoPath) return;
    let timer: number | null = null;
    const unsub = window.api?.fs?.onChanged(() => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        window.api?.fs?.openFolder(repoPath).then((tree) => {
          if (tree) setFileTree(tree);
        });
      }, 300);
    });
    return () => {
      unsub?.();
      if (timer) window.clearTimeout(timer);
    };
  }, [repoPath]);

  const handleFileClick = useCallback(
    async (filePath: string) => {
      // If already open, just activate the tab.
      const existing = useEditorStore
        .getState()
        .openTabs.find((t) => t.path === filePath);
      if (existing) {
        setActive(filePath);
        return;
      }

      const name = filePath.split(/[/\\]/).pop() || filePath;
      // Every kind opens in a tab now (FileViewer handles non-markdown);
      // extension-less files count as markdown. True binaries (zip/exe/pdf…)
      // are handed to the OS default application instead.
      const kind = getFileKind(name);
      if (kind === 'binary') {
        void window.api?.shell?.openExternal(`file:///${filePath.replace(/\\/g, '/')}`);
        return;
      }

      try {
        // Images/spreadsheets/word docs are loaded by the viewer itself (base64) —
        // don't read binary data through the utf-8 text channel.
        const content = isByteBackedKind(kind) ? '' : await window.api?.fs?.readFile(filePath);
        if (content === undefined) return;
        openFile({
          path: filePath,
          name,
          content,
          isDirty: false,
        });
      } catch (err) {
        console.error('Failed to read file:', err);
      }
    },
    [openFile, setActive]
  );

  const handleHeadingClick = useCallback(
    (pos: number) => {
      requestScrollToPos(pos);
    },
    [requestScrollToPos]
  );

  const handleOutlineReorder = useCallback(
    (fromPos: number, toPos: number, place: 'before' | 'after') => {
      requestSectionMove(fromPos, toPos, place);
    },
    [requestSectionMove]
  );

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-3 h-8 border-b border-jb-border bg-jb-bg-dark flex-shrink-0">
        <span className="text-2xs font-semibold uppercase tracking-wider text-jb-text-dim">
          {titles[activeView]}
        </span>
        <button
          onClick={onCollapse}
          title="Collapse panel (Ctrl+B)"
          className="p-0.5 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors"
        >
          <PanelLeftClose size={13} />
        </button>
      </div>

      {/* Content — the Git panel manages its own scrolling */}
      <div
        className={`flex-1 min-h-0 ${
          activeView === 'git' ? 'overflow-hidden' : 'overflow-y-auto'
        }`}
      >
        {activeView === 'files' && (
          <div className="min-h-full flex flex-col">
            {repoPath ? (
              <div className="flex-1 flex flex-col">
                {/* Sticky toolbar — stays visible however long the tree gets.
                    Right-click = context menu for the workspace ROOT (new
                    file/folder at top level works even with a long tree). */}
                <div
                  className="sticky top-0 z-10 bg-jb-bg-dark flex items-center gap-1 text-xs text-jb-text-dim mb-1 px-2 py-1 border-b border-jb-border flex-shrink-0"
                  title={repoPath}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setRootMenu((prev) => ({
                      x: e.clientX,
                      y: e.clientY,
                      nonce: (prev?.nonce ?? 0) + 1,
                    }));
                  }}
                >
                  <span className="font-medium text-jb-text truncate">{repoName}</span>
                  {isRepo && (
                    <span className="text-jb-accent text-2xs">[git]</span>
                  )}
                  <span className="flex-1" />
                  <button
                    onClick={() => requestFold('expand')}
                    title="Expand all folders"
                    className="p-0.5 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors flex-shrink-0"
                  >
                    <ChevronsUpDown size={13} />
                  </button>
                  <button
                    onClick={() => requestFold('collapse')}
                    title="Collapse all folders"
                    className="p-0.5 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors flex-shrink-0"
                  >
                    <ChevronsDownUp size={13} />
                  </button>
                  <button
                    onClick={handleLocateActiveFile}
                    disabled={!activePath}
                    title="Locate current file in tree"
                    className="p-0.5 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors disabled:opacity-30 disabled:pointer-events-none flex-shrink-0"
                  >
                    <Crosshair size={13} />
                  </button>
                </div>
                <FileTree
                  root={fileTree}
                  onFileClick={handleFileClick}
                  loading={isLoading}
                  activePath={activePath}
                  reveal={reveal}
                  fold={fold}
                  rootMenu={rootMenu}
                />
              </div>
            ) : (
              <div className="space-y-1 p-3">
                <p className="text-xs text-jb-text-dim">
                  Open a folder to browse files
                </p>
                <button
                  onClick={handleOpenFolder}
                  className="flex items-center gap-1 text-xs text-jb-accent hover:text-jb-accent-hover underline"
                >
                  <FolderOpen size={12} />
                  Open Folder...
                </button>

                {recents.length > 0 && (
                  <div className="pt-3">
                    <p className="flex items-center gap-1 text-2xs font-semibold uppercase tracking-wider text-jb-text-dim mb-1">
                      <Clock size={10} />
                      Recent
                    </p>
                    <div className="space-y-0.5 -mx-1">
                      {recents.map((p) => {
                        const name = p.split(/[/\\]/).pop() || p;
                        return (
                          <div
                            key={p}
                            className="group flex items-center gap-1 rounded px-1 py-0.5 hover:bg-jb-bg-light"
                          >
                            <button
                              onClick={() => handleOpenRecent(p)}
                              className="flex-1 min-w-0 text-left"
                              title={p}
                            >
                              <span className="block text-xs text-jb-text truncate">
                                {name}
                              </span>
                              <span className="block text-2xs text-jb-text-dim truncate">
                                {p}
                              </span>
                            </button>
                            <button
                              onClick={() => handleRemoveRecent(p)}
                              className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-jb-text-dim hover:text-jb-red flex-shrink-0"
                              title="Remove from list"
                            >
                              <X size={10} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeView === 'search' && (
          <GlobalSearch rootPath={repoPath} tree={fileTree} onOpenFile={handleFileClick} />
        )}

        {activeView === 'outline' && (
          <div>
            {repoPath ? (
              <OutlineView
                headings={headings}
                onHeadingClick={handleHeadingClick}
                onReorder={handleOutlineReorder}
              />
            ) : (
              <p className="text-xs text-jb-text-dim p-3">Open a folder first</p>
            )}
          </div>
        )}

        {activeView === 'git' && (
          <div className="h-full">
            {/* Full Git panel (branches, changes, log, stash, commit box) */}
            <GitPanel />
          </div>
        )}
      </div>
    </div>
  );
}
