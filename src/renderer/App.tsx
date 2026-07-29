import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Toaster, toast } from 'sonner';
import TitleBar from './components/layout/TitleBar';
import SideBar from './components/layout/SideBar';
import LeftDock from './components/layout/LeftDock';
import EditorPane from './components/layout/EditorPane';
import StatusBar from './components/layout/StatusBar';
import { CommandPalette } from './components/search/CommandPalette';
import { RecentFilesPopup } from './components/search/RecentFilesPopup';
import { SettingsModal } from './components/settings/SettingsModal';
import { ShortcutsModal } from './components/settings/ShortcutsModal';
import { ImageManagerModal } from './components/file/ImageManagerModal';
import { FormatToolsModal, FORMAT_TOOLS_EVENT } from './components/tools/FormatToolsModal';
import { useEditorStore, closeFileWithConfirm } from './stores/editorStore';
import { openWorkspacePath } from './lib/workspaceActions';
import { useGitStore } from './stores/gitStore';
import { useWorkspaceStore } from './stores/workspaceStore';
import { useSettingsStore } from './stores/settingsStore';
import { addRecentWorkspace } from './lib/recentWorkspaces';
import { getFileKind, isByteBackedKind } from './lib/fileKind';
import { EXCEL_SAVE_EVENT } from './components/viewer/ExcelViewer';

export type LeftView = 'files' | 'search' | 'outline' | 'git';

export default function App() {
  const [leftView, setLeftView] = useState<LeftView>('files');
  const [leftWidth, setLeftWidth] = useState(280);
  const [isDraggingLeft, setIsDraggingLeft] = useState(false);
  const [sidebarVisible, setSidebarVisible] = useState(true);
  // Layout persistence: restore once on mount, then save on change (debounced).
  const layoutRestored = useRef(false);
  useEffect(() => {
    window.api?.settings?.get('layout').then((saved) => {
      if (saved && typeof saved === 'object') {
        const l = saved as Partial<{ leftView: LeftView; leftWidth: number; sidebarVisible: boolean }>;
        if (l.leftView && ['files', 'search', 'outline', 'git'].includes(l.leftView)) {
          setLeftView(l.leftView);
        }
        if (typeof l.leftWidth === 'number' && l.leftWidth >= 200 && l.leftWidth <= 520) {
          setLeftWidth(l.leftWidth);
        }
        if (typeof l.sidebarVisible === 'boolean') setSidebarVisible(l.sidebarVisible);
      }
      layoutRestored.current = true;
    });
  }, []);
  useEffect(() => {
    if (!layoutRestored.current) return;
    const timer = setTimeout(() => {
      window.api?.settings?.set('layout', { leftView, leftWidth, sidebarVisible });
    }, 400);
    return () => clearTimeout(timer);
  }, [leftView, leftWidth, sidebarVisible]);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [recentFilesOpen, setRecentFilesOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [imageManagerOpen, setImageManagerOpen] = useState(false);
  const [formatToolsOpen, setFormatToolsOpen] = useState(false);

  // Open Format Tools from anywhere (e.g. the editor's right-click menu).
  useEffect(() => {
    const handler = () => setFormatToolsOpen(true);
    window.addEventListener(FORMAT_TOOLS_EVENT, handler);
    return () => window.removeEventListener(FORMAT_TOOLS_EVENT, handler);
  }, []);

  // Store hooks for keyboard shortcut actions
  const activePath = useEditorStore((s) => s.activePath);
  const openTabs = useEditorStore((s) => s.openTabs);
  const markDirty = useEditorStore((s) => s.markDirty);
  const updateContent = useEditorStore((s) => s.updateContent);
  const refreshGit = useGitStore((s) => s.refresh);
  const repoPath = useWorkspaceStore((s) => s.repoPath);
  const loadSettings = useSettingsStore((s) => s.load);
  const theme = useSettingsStore((s) => s.theme);
  const autoSave = useSettingsStore((s) => s.autoSave);

  // Load settings on mount
  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  // Restore the last opened workspace on startup
  useEffect(() => {
    (async () => {
      try {
        if (useWorkspaceStore.getState().repoPath) return;
        const last = await window.api?.settings?.get('lastWorkspace');
        if (typeof last !== 'string' || !last) return;
        // Verify the folder still exists before restoring.
        const tree = await window.api?.fs?.readDirTree(last).catch(() => null);
        if (!tree) return;
        const name = last.split(/[/\\]/).pop() || last;
        const isGitRepo = (await window.api?.git?.isRepo(last)) ?? false;
        useWorkspaceStore.getState().setWorkspace(last, name, isGitRepo);
        addRecentWorkspace(last);
      } catch {
        // Last workspace is gone — start empty.
      }
    })();
  }, []);

  // ---- Restore the tabs from the previous session ----
  const sessionRestoredRef = useRef(false);
  useEffect(() => {
    (async () => {
      try {
        if (useEditorStore.getState().openTabs.length > 0) return;
        const saved = await window.api?.settings?.get('sessionTabs');
        if (!saved || typeof saved !== 'object') return;
        const { paths, active } = saved as { paths?: string[]; active?: string | null };
        if (!Array.isArray(paths) || paths.length === 0) return;
        for (const p of paths) {
          if (typeof p !== 'string') continue;
          try {
            // Byte-backed tabs (image/excel/word) load in their viewer; binaries never open.
            const kind = getFileKind(p);
            if (kind === 'binary') continue;
            const content = isByteBackedKind(kind) ? '' : await window.api.fs.readFile(p);
            const name = p.split(/[/\\]/).pop() || p;
            useEditorStore.getState().openFile({ path: p, name, content, isDirty: false });
          } catch {
            // File no longer exists — skip it.
          }
        }
        if (typeof active === 'string') {
          const has = useEditorStore.getState().openTabs.some((t) => t.path === active);
          if (has) useEditorStore.getState().setActive(active);
        }
      } catch {
        // Start with no tabs.
      } finally {
        sessionRestoredRef.current = true;
      }
    })();
  }, []);

  // ---- Persist the tab session (debounced) so it survives restarts ----
  useEffect(() => {
    // Don't overwrite the saved session with an empty list before the
    // restore above has finished.
    if (!sessionRestoredRef.current) return;
    const timer = window.setTimeout(() => {
      window.api?.settings?.set('sessionTabs', {
        paths: openTabs.map((t) => t.path),
        active: activePath,
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [openTabs, activePath]);

  // Refresh git status when workspace changes
  useEffect(() => {
    if (repoPath) {
      refreshGit();
    }
  }, [repoPath, refreshGit]);

  // ---- Watch the workspace folder for changes on disk ----
  useEffect(() => {
    if (!repoPath) return;
    window.api?.fs?.watchStart(repoPath).catch(() => {});
    return () => {
      window.api?.fs?.watchStop().catch(() => {});
    };
  }, [repoPath]);

  // ---- React to external file changes: reload clean tabs, warn on dirty ones ----
  useEffect(() => {
    if (!repoPath) return;
    const normalize = (p: string) => p.replace(/\//g, '\\').toLowerCase();
    let gitTimer: number | null = null;

    const unsub = window.api?.fs?.onChanged(async (event) => {
      // Debounced git refresh — external edits/checkouts change the status too.
      if (useWorkspaceStore.getState().isRepo) {
        if (gitTimer) window.clearTimeout(gitTimer);
        gitTimer = window.setTimeout(() => useGitStore.getState().refresh(), 600);
      }

      const tab = useEditorStore
        .getState()
        .openTabs.find((t) => normalize(t.path) === normalize(event.path));
      if (!tab) return;

      if (event.type === 'unlink') {
        toast.warning(`"${tab.name}" was deleted on disk`, {
          description: 'The tab keeps the last known content — save to restore the file.',
        });
        return;
      }
      if (event.type !== 'change') return;
      // Byte-backed tabs (image/excel/word) manage their own bytes; nothing to reload here.
      const tabKind = getFileKind(tab.name);
      if (isByteBackedKind(tabKind)) return;

      try {
        const fresh = await window.api.fs.readFile(tab.path);
        // Our own saves also fire watcher events — same content means nothing to do.
        if (fresh === tab.content) return;
        const applyReload = () => {
          useEditorStore.getState().updateContent(tab.path, fresh);
          useEditorStore.getState().markDirty(tab.path, false);
        };
        if (!tab.isDirty) {
          applyReload();
          toast.info(`"${tab.name}" reloaded from disk`);
        } else {
          toast.warning(`"${tab.name}" changed on disk`, {
            description: 'You have unsaved edits in this tab.',
            action: { label: 'Reload', onClick: applyReload },
            duration: 10000,
          });
        }
      } catch {
        // File may be mid-write or gone — a later event will catch up.
      }
    });

    return () => {
      unsub?.();
      if (gitTimer) window.clearTimeout(gitTimer);
    };
  }, [repoPath]);

  // ---- Window resize drag handlers ----
  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (isDraggingLeft) {
        const newWidth = Math.max(200, Math.min(520, e.clientX - 48));
        setLeftWidth(newWidth);
      }
    },
    [isDraggingLeft]
  );

  const handleMouseUp = useCallback(() => {
    setIsDraggingLeft(false);
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  }, []);

  useEffect(() => {
    if (isDraggingLeft) {
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingLeft, handleMouseMove, handleMouseUp]);

  // ---- Open a file by absolute path (activate if already open) ----
  const handleOpenPath = useCallback(async (filePath: string) => {
    const existing = useEditorStore.getState().openTabs.find((t) => t.path === filePath);
    if (existing) {
      useEditorStore.getState().setActive(filePath);
      return;
    }
    const kind = getFileKind(filePath);
    if (kind === 'binary') {
      void window.api?.shell?.openExternal(`file:///${filePath.replace(/\\/g, '/')}`);
      return;
    }
    try {
      const content = isByteBackedKind(kind) ? '' : await window.api.fs.readFile(filePath);
      const name = filePath.split(/[/\\]/).pop() || filePath;
      useEditorStore.getState().openFile({ path: filePath, name, content, isDirty: false });
    } catch {
      toast.error('Failed to open file', { description: filePath });
    }
  }, []);

  // ---- Create a new file in the workspace root (Ctrl+N) ----
  // window.prompt is not supported in Electron renderers, so we pick a free
  // "untitled-N.md" name automatically — rename later in the file manager.
  const handleNewFile = useCallback(async () => {
    const root = useWorkspaceStore.getState().repoPath;
    if (!root) {
      toast.info('Open a folder first to create a new file');
      return;
    }
    const exists = (p: string) =>
      window.api.fs
        .readFile(p)
        .then(() => true)
        .catch(() => false);
    let filePath = `${root}\\untitled.md`;
    for (let i = 2; await exists(filePath); i++) {
      filePath = `${root}\\untitled-${i}.md`;
    }
    try {
      await window.api.fs.writeFile(filePath, '');
      await handleOpenPath(filePath);
      toast.success('File created', {
        description: filePath.split(/[\\/]/).pop(),
      });
    } catch (err) {
      toast.error('Failed to create file', {
        description: err instanceof Error ? err.message : String(err),
      });
    }
  }, [handleOpenPath]);

  // ---- Track recently activated files (MRU list for Ctrl+E) ----
  useEffect(() => {
    if (!activePath) return;
    (async () => {
      try {
        const saved = await window.api?.settings?.get('recentFiles');
        const list = Array.isArray(saved)
          ? saved.filter((p): p is string => typeof p === 'string' && p !== activePath)
          : [];
        list.unshift(activePath);
        window.api?.settings?.set('recentFiles', list.slice(0, 30));
      } catch {
        // MRU tracking is best-effort.
      }
    })();
  }, [activePath]);

  // ---- Save active file ----
  const handleSaveFile = useCallback(async () => {
    if (!activePath) return;
    const tab = openTabs.find((t) => t.path === activePath);
    if (!tab) return;
    // Excel tabs are binary — the viewer owns the bytes and saves itself.
    const activeKind = getFileKind(tab.name);
    if (activeKind === 'excel') {
      window.dispatchEvent(new CustomEvent(EXCEL_SAVE_EVENT, { detail: tab.path }));
      return;
    }
    // Other byte-backed tabs (image/word preview) have no text to write —
    // writing tab.content ('') here would destroy the file.
    if (isByteBackedKind(activeKind)) return;
    try {
      await window.api?.fs?.writeFile(activePath, tab.content);
      markDirty(activePath, false);
    } catch (err) {
      console.error('Failed to save file:', err);
    }
  }, [activePath, openTabs, markDirty]);

  // ---- Open file dialog ----
  const handleOpenFile = useCallback(async () => {
    const filePath = await window.api?.dialog?.openFile();
    if (!filePath) return;
    await handleOpenPath(filePath);
  }, [handleOpenPath]);

  // ---- Auto save: write dirty tabs to disk after a short idle delay ----
  useEffect(() => {
    if (!autoSave) return;
    const dirtyTabs = openTabs.filter((t) => t.isDirty);
    if (dirtyTabs.length === 0) return;
    const timer = window.setTimeout(async () => {
      for (const tab of dirtyTabs) {
        // Excel auto-saves inside its viewer; other byte-backed tabs never have text to write.
        if (isByteBackedKind(getFileKind(tab.name))) continue;
        try {
          await window.api?.fs?.writeFile(tab.path, tab.content);
          // Only clear the dirty flag if the content is still what we saved.
          const current = useEditorStore
            .getState()
            .openTabs.find((t) => t.path === tab.path);
          if (current && current.content === tab.content) {
            markDirty(tab.path, false);
          }
        } catch (err) {
          console.error('Auto save failed:', err);
        }
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [autoSave, openTabs, markDirty]);

  // ---- Global keyboard shortcuts ----
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Something closer to the target already handled this key
      // (e.g. Ctrl+B = bold inside the Milkdown editor).
      if (e.defaultPrevented) return;
      const ctrl = e.ctrlKey || e.metaKey;

      // Ctrl+Shift+P → Command palette
      if (ctrl && e.shiftKey && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }

      // Ctrl+P → Command palette (alias)
      if (ctrl && !e.shiftKey && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }

      // Ctrl+S → Save active file
      if (ctrl && !e.shiftKey && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        handleSaveFile();
        return;
      }

      // Ctrl+O → Open file
      if (ctrl && !e.shiftKey && (e.key === 'o' || e.key === 'O')) {
        e.preventDefault();
        handleOpenFile();
        return;
      }

      // Ctrl+F → focus search (let EditorPane handle it, but also dispatch event)
      if (ctrl && !e.shiftKey && (e.key === 'f' || e.key === 'F')) {
        // EditorPane has its own Ctrl+F handler — no action needed here
        return;
      }

      // Ctrl+E → Recent files switcher
      if (ctrl && !e.shiftKey && (e.key === 'e' || e.key === 'E')) {
        e.preventDefault();
        setRecentFilesOpen((v) => !v);
        return;
      }

      // Ctrl+N → New file in workspace
      if (ctrl && !e.shiftKey && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        handleNewFile();
        return;
      }

      // Ctrl+Shift+F → Search in files (left dock)
      if (ctrl && e.shiftKey && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        setLeftView('search');
        setSidebarVisible(true);
        return;
      }

      // Ctrl+Shift+E → Files view
      if (ctrl && e.shiftKey && (e.key === 'e' || e.key === 'E')) {
        e.preventDefault();
        setLeftView('files');
        setSidebarVisible(true);
        return;
      }

      // Ctrl+Shift+G → Git view
      if (ctrl && e.shiftKey && (e.key === 'g' || e.key === 'G')) {
        e.preventDefault();
        setLeftView('git');
        setSidebarVisible(true);
        return;
      }

      // Ctrl+= / Ctrl+- / Ctrl+0 → font size zoom (persists via settings store)
      if (ctrl && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        const s = useSettingsStore.getState();
        s.setFontSize(Math.min(24, s.fontSize + 1));
        s.setCodeFontSize(Math.min(20, s.codeFontSize + 1));
        return;
      }
      if (ctrl && !e.shiftKey && e.key === '-') {
        e.preventDefault();
        const s = useSettingsStore.getState();
        s.setFontSize(Math.max(12, s.fontSize - 1));
        s.setCodeFontSize(Math.max(10, s.codeFontSize - 1));
        return;
      }
      if (ctrl && !e.shiftKey && e.key === '0') {
        e.preventDefault();
        const s = useSettingsStore.getState();
        s.setFontSize(14);
        s.setCodeFontSize(13);
        return;
      }

      // F1 → Keyboard shortcuts help
      if (e.key === 'F1') {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }

      // Alt+Shift+F → Format tools
      if (e.altKey && e.shiftKey && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        setFormatToolsOpen(true);
        return;
      }

      // Ctrl+Shift+B → Toggle Git view in the left panel
      if (ctrl && e.shiftKey && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        setLeftView('git');
        setSidebarVisible((v) => (leftViewRef.current === 'git' ? !v : true));
        return;
      }

      // Ctrl+B → Toggle sidebar
      if (ctrl && !e.shiftKey && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        setSidebarVisible((v) => !v);
        return;
      }

      // Ctrl+W → Close active tab (confirm when dirty)
      if (ctrl && !e.shiftKey && (e.key === 'w' || e.key === 'W')) {
        e.preventDefault();
        const active = useEditorStore.getState().activePath;
        if (active) closeFileWithConfirm(active);
        return;
      }

      // Ctrl+Tab / Ctrl+Shift+Tab → Cycle through tabs
      if (ctrl && e.key === 'Tab') {
        e.preventDefault();
        const { openTabs: tabs, activePath: active, setActive: activate } =
          useEditorStore.getState();
        if (tabs.length < 2) return;
        const idx = tabs.findIndex((t) => t.path === active);
        const next =
          (idx + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length;
        activate(tabs[next].path);
        return;
      }

      // Ctrl+, → Open settings
      if (ctrl && e.key === ',') {
        e.preventDefault();
        setSettingsOpen(true);
        return;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [handleSaveFile, handleOpenFile, handleNewFile]);

  // Latest left view for shortcut handlers registered once.
  const leftViewRef = useRef(leftView);
  useEffect(() => {
    leftViewRef.current = leftView;
  }, [leftView]);

  const handleToggleSidebar = useCallback(() => {
    setSidebarVisible((v) => !v);
  }, []);

  const handleToggleGitPanel = useCallback(() => {
    setLeftView('git');
    setSidebarVisible((v) => (leftViewRef.current === 'git' ? !v : true));
  }, []);

  return (
    <div className="flex flex-col h-screen bg-jb-bg text-jb-text overflow-hidden">
      {/* Custom title bar (frameless) */}
      <TitleBar
        onOpenFolder={async () => {
          const folderPath = await window.api?.dialog?.openFolder();
          if (folderPath) await openWorkspacePath(folderPath);
        }}
        onSave={handleSaveFile}
        onToggleSearch={() => {
          // Focus the editor search — if no file is open, show command palette
          if (!useEditorStore.getState().activePath) {
            setCommandPaletteOpen(true);
          }
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        sidebarVisible={sidebarVisible}
        onToggleLeftPanel={() => setSidebarVisible((v) => !v)}
        onToggleGitView={handleToggleGitPanel}
      />

      {/* Main content area */}
      <div className="flex flex-1 overflow-hidden">
        {/* Activity Bar (icon strip) — clicking the active view collapses the dock */}
        <SideBar
          activeView={leftView}
          panelVisible={sidebarVisible}
          onViewChange={(view) => {
            if (view === leftView && sidebarVisible) {
              setSidebarVisible(false);
            } else {
              setLeftView(view);
              setSidebarVisible(true);
            }
          }}
          onOpenSearch={() => setCommandPaletteOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        {/* Left Dock */}
        {sidebarVisible && (
          <>
            <div
              style={{ width: leftWidth }}
              className="flex-shrink-0 border-r border-jb-border"
            >
              <LeftDock
                activeView={leftView}
                onCollapse={() => setSidebarVisible(false)}
              />
            </div>

            {/* Left Splitter */}
            <div
              className="w-1 flex-shrink-0 bg-jb-border hover:bg-jb-accent cursor-col-resize transition-colors z-10"
              onMouseDown={() => setIsDraggingLeft(true)}
            />
          </>
        )}

        {/* Central Editor */}
        <div className="flex-1 min-w-0">
          <EditorPane />
        </div>
      </div>

      {/* Status Bar */}
      <StatusBar />

      {/* Command Palette */}
      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleSidebar={handleToggleSidebar}
        onToggleGitPanel={handleToggleGitPanel}
        onNewFile={handleNewFile}
        onOpenRecentFiles={() => setRecentFilesOpen(true)}
        onOpenSearchView={() => {
          setLeftView('search');
          setSidebarVisible(true);
        }}
        onShowShortcuts={() => setShortcutsOpen(true)}
        onOpenImageManager={() => setImageManagerOpen(true)}
        onOpenFormatTools={() => setFormatToolsOpen(true)}
      />

      {/* Recent Files switcher (Ctrl+E) */}
      <RecentFilesPopup
        isOpen={recentFilesOpen}
        onClose={() => setRecentFilesOpen(false)}
        onOpenFile={handleOpenPath}
      />

      {/* Settings Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />

      {/* Keyboard Shortcuts help (F1) */}
      <ShortcutsModal
        isOpen={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      {/* Workspace image manager */}
      <ImageManagerModal
        isOpen={imageManagerOpen}
        onClose={() => setImageManagerOpen(false)}
        rootPath={repoPath}
      />

      {/* Text formatting toolbox (Alt+Shift+F) */}
      <FormatToolsModal
        isOpen={formatToolsOpen}
        onClose={() => setFormatToolsOpen(false)}
      />

      {/* Toast notifications */}
      <Toaster
        theme={theme}
        position="bottom-right"
        richColors
        closeButton
        toastOptions={{ style: { fontSize: 12 } }}
      />
    </div>
  );
}
