import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Search, CornerDownLeft } from 'lucide-react';
import { useTheme } from '../theme/ThemeProvider';
import { useWorkspaceStore } from '../../stores/workspaceStore';
import { useEditorStore } from '../../stores/editorStore';
import { useGitStore } from '../../stores/gitStore';
import { getFileKind, isByteBackedKind } from '../../lib/fileKind';
import { openWorkspacePath } from '../../lib/workspaceActions';

export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  onToggleSidebar?: () => void;
  onToggleGitPanel?: () => void;
  onNewFile?: () => void;
  onOpenRecentFiles?: () => void;
  onOpenSearchView?: () => void;
  onShowShortcuts?: () => void;
  onOpenImageManager?: () => void;
  onOpenFormatTools?: () => void;
}

interface Command {
  id: string;
  name: string;
  shortcut?: string;
  category: string;
  execute: () => void | Promise<void>;
}

/** Simple fuzzy match: returns true if all chars of `query` appear in `target` in order. */
function fuzzyMatch(query: string, target: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  let qi = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) qi++;
  }
  return qi === q.length;
}

/** Compute a match score for ranking (higher = better). */
function matchScore(query: string, target: string): number {
  if (!query) return 0;
  const t = target.toLowerCase();
  const q = query.toLowerCase();
  if (t.startsWith(q)) return 1000 - t.length;
  if (t.includes(q)) return 500 - t.indexOf(q);
  // Fuzzy match — lower score
  let qi = 0;
  let score = 0;
  let lastMatch = -1;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      score += lastMatch === ti - 1 ? 10 : 1;
      lastMatch = ti;
      qi++;
    }
  }
  return qi === q.length ? score : -1;
}

export function CommandPalette({
  isOpen,
  onClose,
  onOpenSettings,
  onToggleSidebar,
  onToggleGitPanel,
  onNewFile,
  onOpenRecentFiles,
  onOpenSearchView,
  onShowShortcuts,
  onOpenImageManager,
  onOpenFormatTools,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const { toggleTheme } = useTheme();
  const { repoPath } = useWorkspaceStore();
  const { refresh: refreshGit } = useGitStore();
  const activePath = useEditorStore((s) => s.activePath);
  const openTabs = useEditorStore((s) => s.openTabs);
  const openFile = useEditorStore((s) => s.openFile);
  const setActive = useEditorStore((s) => s.setActive);
  const markDirty = useEditorStore((s) => s.markDirty);
  const updateContent = useEditorStore((s) => s.updateContent);

  // ---- Command definitions ----
  const commands = useMemo<Command[]>(() => {
    const cmds: Command[] = [
      {
        id: 'open-folder',
        name: 'Open Folder',
        shortcut: 'Ctrl+K O',
        category: 'File',
        execute: async () => {
          const folderPath = await window.api?.dialog?.openFolder();
          if (!folderPath) return;
          await openWorkspacePath(folderPath);
        },
      },
      {
        id: 'open-file',
        name: 'Open File',
        shortcut: 'Ctrl+O',
        category: 'File',
        execute: async () => {
          const filePath = await window.api?.dialog?.openFile();
          if (!filePath) return;
          const name = filePath.split(/[/\\]/).pop() || filePath;
          // Check if already open
          const existing = useEditorStore.getState().openTabs.find((t) => t.path === filePath);
          if (existing) {
            setActive(filePath);
            return;
          }
          const kind = getFileKind(name);
          if (kind === 'binary') {
            void window.api?.shell?.openExternal(`file:///${filePath.replace(/\\/g, '/')}`);
            return;
          }
          try {
            const content = isByteBackedKind(kind) ? '' : await window.api?.fs?.readFile(filePath);
            if (content === undefined) return;
            openFile({ path: filePath, name, content, isDirty: false });
          } catch (err) {
            console.error('Failed to open file:', err);
          }
        },
      },
      {
        id: 'save-file',
        name: 'Save File',
        shortcut: 'Ctrl+S',
        category: 'File',
        execute: async () => {
          if (!activePath) return;
          const tab = useEditorStore.getState().openTabs.find((t) => t.path === activePath);
          if (!tab) return;
          try {
            await window.api?.fs?.writeFile(activePath, tab.content);
            markDirty(activePath, false);
          } catch (err) {
            console.error('Failed to save file:', err);
          }
        },
      },
      {
        id: 'new-file',
        name: 'New File',
        shortcut: 'Ctrl+N',
        category: 'File',
        execute: () => onNewFile?.(),
      },
      {
        id: 'recent-files',
        name: 'Recent Files',
        shortcut: 'Ctrl+E',
        category: 'File',
        execute: () => onOpenRecentFiles?.(),
      },
      {
        id: 'search-in-files',
        name: 'Search in Files',
        shortcut: 'Ctrl+Shift+F',
        category: 'File',
        execute: () => onOpenSearchView?.(),
      },
      {
        id: 'toggle-theme',
        name: 'Toggle Theme',
        category: 'View',
        execute: () => toggleTheme(),
      },
      {
        id: 'toggle-git-panel',
        name: 'Toggle Git Panel',
        category: 'View',
        execute: () => onToggleGitPanel?.(),
      },
      {
        id: 'toggle-sidebar',
        name: 'Toggle Sidebar',
        shortcut: 'Ctrl+B',
        category: 'View',
        execute: () => onToggleSidebar?.(),
      },
      {
        id: 'show-settings',
        name: 'Show Settings',
        shortcut: 'Ctrl+,',
        category: 'View',
        execute: () => onOpenSettings(),
      },
      {
        id: 'show-shortcuts',
        name: 'Keyboard Shortcuts',
        shortcut: 'F1',
        category: 'View',
        execute: () => onShowShortcuts?.(),
      },
      {
        id: 'image-manager',
        name: 'Manage Images (find unreferenced)',
        category: 'View',
        execute: () => onOpenImageManager?.(),
      },
      {
        id: 'format-tools',
        name: 'Format Tools (break lines, sort, dedupe…)',
        shortcut: 'Alt+Shift+F',
        category: 'Edit',
        execute: () => onOpenFormatTools?.(),
      },
      {
        id: 'git-stage-all',
        name: 'Git: Stage All',
        category: 'Git',
        execute: async () => {
          if (!repoPath) return;
          await window.api?.git?.stageAll(repoPath);
          await refreshGit();
        },
      },
      {
        id: 'git-commit',
        name: 'Git: Commit… (opens Git panel)',
        category: 'Git',
        execute: () => {
          // The inline commit box lives in the Git panel now —
          // window.prompt is not supported in Electron renderers.
          onToggleGitPanel?.();
        },
      },
      {
        id: 'git-push',
        name: 'Git: Push',
        category: 'Git',
        execute: async () => {
          if (!repoPath) return;
          await window.api?.git?.push(repoPath);
          await refreshGit();
        },
      },
      {
        id: 'git-pull',
        name: 'Git: Pull',
        category: 'Git',
        execute: async () => {
          if (!repoPath) return;
          await window.api?.git?.pull(repoPath);
          await refreshGit();
        },
      },
      {
        id: 'git-show-log',
        name: 'Git: Show Log',
        category: 'Git',
        execute: () => {
          // The log lives in the merged Git panel (left dock).
          onToggleGitPanel?.();
        },
      },
      {
        id: 'git-show-branches',
        name: 'Git: Show Branches',
        category: 'Git',
        execute: () => {
          // Branch management lives in the Git panel / title bar dropdown.
          onToggleGitPanel?.();
        },
      },
    ];
    return cmds;
  }, [
    activePath,
    repoPath,
    toggleTheme,
    onOpenSettings,
    onToggleSidebar,
    onToggleGitPanel,
    onNewFile,
    onOpenRecentFiles,
    onOpenSearchView,
    onShowShortcuts,
    onOpenImageManager,
    onOpenFormatTools,
    refreshGit,
    openFile,
    setActive,
    markDirty,
  ]);

  // ---- Filtered + sorted commands ----
  const filteredCommands = useMemo(() => {
    if (!query.trim()) return commands;
    const scored = commands
      .map((cmd) => ({ cmd, score: matchScore(query, cmd.name) }))
      .filter((x) => x.score >= 0)
      .sort((a, b) => b.score - a.score);
    return scored.map((x) => x.cmd);
  }, [query, commands]);

  // Reset state when palette opens
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      // Focus input after render
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isOpen]);

  // Reset selection when query changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  // Scroll selected item into view
  useEffect(() => {
    if (!listRef.current) return;
    const selected = listRef.current.children[selectedIndex] as HTMLElement;
    if (selected) {
      selected.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((i) => Math.min(i + 1, filteredCommands.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const cmd = filteredCommands[selectedIndex];
        if (cmd) {
          cmd.execute();
          onClose();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    },
    [filteredCommands, selectedIndex, onClose]
  );

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] bg-black/30"
      onClick={onClose}
    >
      <div
        className="flex flex-col bg-jb-bg-dark border border-jb-border rounded-lg shadow-2xl overflow-hidden"
        style={{ width: 560, maxHeight: '60vh' }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search input */}
        <div className="flex items-center gap-2 px-3 py-2.5 border-b border-jb-border">
          <Search size={14} className="text-jb-text-dim flex-shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command..."
            spellCheck={false}
            className="flex-1 bg-transparent border-0 outline-none text-sm text-jb-text"
            style={{ caretColor: 'var(--jb-accent)' }}
          />
          <kbd className="text-2xs text-jb-text-dim bg-jb-bg px-1.5 py-0.5 rounded border border-jb-border">
            Esc
          </kbd>
        </div>

        {/* Command list */}
        <div ref={listRef} className="flex-1 overflow-y-auto py-1">
          {filteredCommands.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-jb-text-dim">
              No matching commands
            </div>
          ) : (
            filteredCommands.map((cmd, index) => (
              <button
                key={cmd.id}
                onClick={() => {
                  cmd.execute();
                  onClose();
                }}
                onMouseEnter={() => setSelectedIndex(index)}
                className={`flex items-center justify-between w-full text-left px-3 py-2 text-xs transition-colors ${
                  index === selectedIndex
                    ? 'bg-jb-accent/15 text-jb-text'
                    : 'text-jb-text-dim hover:text-jb-text'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-2xs text-jb-text-dim uppercase tracking-wider flex-shrink-0 w-8">
                    {cmd.category}
                  </span>
                  <span className="truncate">{cmd.name}</span>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {cmd.shortcut && (
                    <kbd className="text-2xs text-jb-text-dim bg-jb-bg px-1.5 py-0.5 rounded border border-jb-border">
                      {cmd.shortcut}
                    </kbd>
                  )}
                  {index === selectedIndex && (
                    <CornerDownLeft size={12} className="text-jb-accent" />
                  )}
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export default CommandPalette;
