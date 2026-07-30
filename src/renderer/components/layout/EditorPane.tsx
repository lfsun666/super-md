import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  X,
  FileText,
  PenLine,
  Eye,
  Code2,
  Columns2,
  FileOutput,
  Table,
  Trash2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Crosshair,
  Keyboard,
  List,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Bold,
  Italic,
  Strikethrough,
  Code,
  Wand2,
  Copy,
  CopyPlus,
  Eraser,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  MilkdownEditor,
  type MilkdownEditorHandle,
  type HeadingItem,
  type TableAction,
  type InlineMark,
} from '../editor/MilkdownEditor';
import { SearchReplace } from '../search/SearchReplace';
import DiffViewer from '../git/DiffViewer';
import FileViewer from '../viewer/FileViewer';
import { getFileKind, isByteBackedKind } from '../../lib/fileKind';
import { FORMAT_TOOLS_EVENT } from '../tools/FormatToolsModal';
import { useEditorStore, closeFileWithConfirm } from '../../stores/editorStore';
import { useWorkspaceStore } from '../../stores/workspaceStore';
import { useGitStore } from '../../stores/gitStore';
import { useSettingsStore } from '../../stores/settingsStore';
import { exportTabAsHtml, exportTabAsPdf, exportTabAsMarkdown, exportTabAsWord, exportTabAsText, copyTabAsHtml, resolveRelative } from '../../lib/exportDoc';

interface MatchRange {
  from: number;
  to: number;
}

interface SearchOptions {
  caseSensitive: boolean;
  regex: boolean;
}

type ViewMode = 'wysiwyg' | 'preview' | 'source' | 'split';

/** A heading parsed straight from the markdown text (works in every view mode). */
interface ParsedHeading {
  level: number;
  text: string;
  /** 0-based line index in the source — used for textarea scrolling. */
  line: number;
}

/** Collect ATX headings (# … ######), skipping fenced code blocks. */
function parseMarkdownHeadings(md: string): ParsedHeading[] {
  const out: ParsedHeading[] = [];
  const lines = md.split('\n');
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = lines[i].match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (m) out.push({ level: m[1].length, text: m[2].trim(), line: i });
  }
  return out;
}

/** Swatches for the editor context menu "Text color" row. */
const FONT_COLORS = ['#e35b5b', '#e8944a', '#e5c07b', '#67b26f', '#4a9fe8', '#a86ee8', '#8a919c'];
/** Sizes (px) for the editor context menu "Font size" row. */
const FONT_SIZES = [12, 14, 18, 24, 32];
/** Inline-format buttons shown in the editor context menu. */
const FORMAT_ACTIONS: { mark: InlineMark; icon: React.ReactNode; title: string }[] = [
  { mark: 'strong', icon: <Bold size={13} />, title: 'Bold' },
  { mark: 'emphasis', icon: <Italic size={13} />, title: 'Italic' },
  { mark: 'strike', icon: <Strikethrough size={13} />, title: 'Strikethrough' },
  { mark: 'inlineCode', icon: <Code size={13} />, title: 'Inline code' },
];

const VIEW_MODES: { mode: ViewMode; icon: React.ReactNode; title: string }[] = [
  { mode: 'wysiwyg', icon: <PenLine size={13} />, title: 'WYSIWYG editing' },
  { mode: 'preview', icon: <Eye size={13} />, title: 'Read-only preview' },
  { mode: 'source', icon: <Code2 size={13} />, title: 'Markdown source' },
  { mode: 'split', icon: <Columns2 size={13} />, title: 'Source + preview split' },
];

export default function EditorPane() {
  const openTabs = useEditorStore((s) => s.openTabs);
  const activePath = useEditorStore((s) => s.activePath);
  const pendingScrollPos = useEditorStore((s) => s.pendingScrollPos);
  const pendingSectionMove = useEditorStore((s) => s.pendingSectionMove);
  const setActive = useEditorStore((s) => s.setActive);
  const updateContent = useEditorStore((s) => s.updateContent);
  const markDirty = useEditorStore((s) => s.markDirty);
  const setHeadings = useEditorStore((s) => s.setHeadings);
  const setCursorPos = useEditorStore((s) => s.setCursorPos);
  const setSelectionText = useEditorStore((s) => s.setSelectionText);
  const clearScrollRequest = useEditorStore((s) => s.clearScrollRequest);
  const clearSectionMoveRequest = useEditorStore((s) => s.clearSectionMoveRequest);
  const { repoPath } = useWorkspaceStore();
  // Non-null while a Git diff should fill the editor area instead of the editor.
  const diffView = useGitStore((s) => s.diffView);

  // Navigating to any file (file tree, search, recent files…) dismisses the diff.
  useEffect(() => {
    if (useGitStore.getState().diffView) useGitStore.getState().closeDiff();
  }, [activePath]);

  const editorRef = useRef<MilkdownEditorHandle>(null);

  // View mode (persisted in settings)
  const [viewMode, setViewMode] = useState<ViewMode>('wysiwyg');
  useEffect(() => {
    window.api?.settings?.get('viewMode').then((m) => {
      if (m === 'wysiwyg' || m === 'preview' || m === 'source' || m === 'split') {
        setViewMode(m);
      }
    });
  }, []);
  const handleViewModeChange = useCallback((mode: ViewMode) => {
    setViewMode(mode);
    window.api?.settings?.set('viewMode', mode);
  }, []);

  // Focus / typewriter writing modes. NB: focus mode is session-only — it dims
  // everything except the active paragraph, which confuses users when it
  // silently comes back after a restart, so it is never restored from settings.
  const [focusMode, setFocusMode] = useState(false);
  const [typewriterMode, setTypewriterMode] = useState(false);
  useEffect(() => {
    window.api?.settings?.get('editorModes').then((m) => {
      if (m && typeof m === 'object') {
        const modes = m as Partial<{ focus: boolean; typewriter: boolean }>;
        if (typeof modes.typewriter === 'boolean') setTypewriterMode(modes.typewriter);
      }
    });
  }, []);
  const toggleFocusMode = useCallback(() => {
    setFocusMode((v) => !v);
  }, []);
  const toggleTypewriterMode = useCallback(() => {
    setTypewriterMode((v) => {
      window.api?.settings?.set('editorModes', { typewriter: !v });
      return !v;
    });
  }, []);
  // Hover magnifier — configured in Settings → Editor.
  const hoverZoom = useSettingsStore((s) => s.hoverZoom);

  // Search / replace state
  const [showSearch, setShowSearch] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  // In-editor table of contents — closed by default, toggled from the toolbar.
  const [tocOpen, setTocOpen] = useState(false);
  // True while the cursor sits inside a table (WYSIWYG mode) — shows the table toolbar.
  const [tableActive, setTableActive] = useState(false);
  const [tabMenu, setTabMenu] = useState<{ x: number; y: number; path: string } | null>(null);
  // Right-click menu inside the WYSIWYG editor (format / table / color / size).
  const [editorMenu, setEditorMenu] = useState<{ x: number; y: number } | null>(null);
  // Hovered cell in the M×N table grid picker (0 × 0 = nothing hovered).
  const [gridHover, setGridHover] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const tabStripRef = useRef<HTMLDivElement>(null);
  const selectionText = useEditorStore((s) => s.selectionText);
  const [matches, setMatches] = useState<MatchRange[]>([]);
  const [currentMatch, setCurrentMatch] = useState(0);
  const lastSearchRef = useRef<{ term: string; options: SearchOptions }>({
    term: '',
    options: { caseSensitive: false, regex: false },
  });

  const activeTab = openTabs.find((t) => t.path === activePath) || null;
  // Directory of the active file — used to resolve relative image paths.
  const activeDir = activeTab ? activeTab.path.replace(/[\\/][^\\/]*$/, '') : undefined;
  // Non-markdown tabs (html/json/csv/images/code…) render in FileViewer
  // and hide the markdown-only toolbar buttons.
  const isMarkdownTab = !activeTab || getFileKind(activeTab.name) === 'markdown';

  // Publish the live editor handle so app-level tools (Format Tools) can act
  // on the current selection. Re-runs whenever the editor may have remounted.
  useEffect(() => {
    useEditorStore.getState().setEditorHandle(editorRef.current);
    return () => useEditorStore.getState().setEditorHandle(null);
  }, [activePath, viewMode, diffView]);

  // ---- Table of contents data + navigation ----
  // Live ProseMirror headings (WYSIWYG/preview — have exact doc positions).
  const storeHeadings = useEditorStore((s) => s.headings);
  // Textarea headings for source/split mode (jump by line number).
  const sourceTextareaRef = useRef<HTMLTextAreaElement>(null);
  const parsedHeadings = useMemo<ParsedHeading[]>(
    () => (activeTab && isMarkdownTab ? parseMarkdownHeadings(activeTab.content) : []),
    [activeTab, isMarkdownTab]
  );
  const usesSourceToc = viewMode === 'source' || viewMode === 'split';
  const tocItems: { level: number; text: string; pos?: number; line?: number }[] =
    usesSourceToc ? parsedHeadings : (storeHeadings as HeadingItem[]);

  const handleTocJump = useCallback(
    (item: { pos?: number; line?: number }) => {
      if (item.pos != null) {
        editorRef.current?.scrollToPos(item.pos);
        return;
      }
      const ta = sourceTextareaRef.current;
      if (!ta || item.line == null) return;
      // Place the caret at the heading line and scroll it near the top.
      const offset = ta.value.split('\n').slice(0, item.line).join('\n').length + (item.line > 0 ? 1 : 0);
      ta.focus();
      ta.setSelectionRange(offset, offset);
      const lineHeight = parseFloat(getComputedStyle(ta).lineHeight) || 22;
      ta.scrollTop = Math.max(0, item.line * lineHeight - 40);
    },
    []
  );

  // ---- Save a pasted/dropped image next to the document and return its
  // relative markdown path (assets/pasted-*.png) ----
  const handlePasteImage = useCallback(async (file: File): Promise<string | null> => {
    const active = useEditorStore.getState().activePath;
    if (!active) return null;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      const base64 = btoa(binary);
      const dir = active.replace(/[\\/][^\\/]*$/, '');
      const ext = (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
      const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
      const fileName = `pasted-${stamp}.${ext}`;
      await window.api.fs.writeFileBase64(`${dir}\\assets\\${fileName}`, base64);
      toast.success('Image saved', { description: `assets/${fileName}` });
      return `assets/${fileName}`;
    } catch (err) {
      toast.error('Failed to save pasted image', {
        description: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }, []);

  // ---- Follow a clicked link: relative files → new tab, http(s) → browser ----
  const handleLinkClick = useCallback(async (href: string) => {
    if (/^(https?:|mailto:)/i.test(href)) {
      void window.api?.shell?.openExternal(href);
      return;
    }
    // In-page anchors and unsupported schemes are ignored for now.
    if (/^(#|data:|file:|\/\/)/i.test(href)) return;
    const state = useEditorStore.getState();
    const current = state.activePath;
    if (!current) return;
    const baseDir = current.replace(/[\\/][^\\/]*$/, '');
    const abs = resolveRelative(baseDir, href);
    const kind = getFileKind(abs);
    if (kind !== 'binary') {
      const existing = state.openTabs.find(
        (t) => t.path.toLowerCase() === abs.toLowerCase()
      );
      if (existing) {
        state.setActive(existing.path);
        return;
      }
      try {
        const content = isByteBackedKind(kind) ? '' : await window.api.fs.readFile(abs);
        state.openFile({
          path: abs,
          name: abs.split(/[\\/]/).pop() || abs,
          content,
          isDirty: false,
        });
      } catch {
        toast.error('Link target not found', { description: href });
      }
    } else {
      // Binary targets (archives, executables…): reveal in the file manager.
      try {
        await window.api.shell.showInFolder(abs);
      } catch {
        toast.error('Cannot open link', { description: href });
      }
    }
  }, []);

  // ---- Content change handler: persist to store + mark dirty ----
  const handleChange = useCallback(
    (content: string) => {
      if (!activePath) return;
      const tab = useEditorStore
        .getState()
        .openTabs.find((t) => t.path === activePath);
      // Skip if the content didn't actually change (e.g. echo on mount).
      if (tab && tab.content === content) return;
      updateContent(activePath, content);
      markDirty(activePath, true);
    },
    [activePath, updateContent, markDirty]
  );

  const handleHeadingsChange = useCallback(
    (h: HeadingItem[]) => {
      setHeadings(h);
    },
    [setHeadings]
  );

  const handleCursorChange = useCallback(
    (pos: { line: number; col: number }) => {
      setCursorPos(pos);
    },
    [setCursorPos]
  );

  // ---- Fulfil outline scroll requests ----
  useEffect(() => {
    if (pendingScrollPos == null) return;
    editorRef.current?.scrollToPos(pendingScrollPos);
    clearScrollRequest();
  }, [pendingScrollPos, clearScrollRequest]);

  // ---- Fulfil outline section-move requests (drag-and-drop reorder) ----
  useEffect(() => {
    if (!pendingSectionMove) return;
    editorRef.current?.moveSection(
      pendingSectionMove.fromPos,
      pendingSectionMove.toPos,
      pendingSectionMove.place
    );
    clearSectionMoveRequest();
  }, [pendingSectionMove, clearSectionMoveRequest]);

  // ---- Fulfil global-search "highlight this hit" requests ----
  // The tab may still be opening / the editor remounting, so retry briefly
  // until the match can actually be selected.
  const pendingSearchHighlight = useEditorStore((s) => s.pendingSearchHighlight);
  useEffect(() => {
    if (!pendingSearchHighlight) return;
    const req = pendingSearchHighlight;
    if (activePath !== req.path) return; // fires again once the tab is active
    let cancelled = false;
    let tries = 0;
    const clear = () => useEditorStore.getState().clearSearchHighlight();

    const attempt = () => {
      if (cancelled) return;
      tries++;
      if (viewMode === 'source' || viewMode === 'split') {
        // Select the Nth occurrence inside the raw markdown textarea.
        const ta = sourceTextareaRef.current;
        const tab = useEditorStore.getState().openTabs.find((t) => t.path === req.path);
        if (ta && tab) {
          const hay = req.caseSensitive ? tab.content : tab.content.toLowerCase();
          const needle = req.caseSensitive ? req.term : req.term.toLowerCase();
          let idx = -1;
          let from = 0;
          for (let n = 0; n <= req.index; n++) {
            const next = hay.indexOf(needle, from);
            if (next === -1) break;
            idx = next;
            from = next + Math.max(needle.length, 1);
          }
          if (idx >= 0) {
            ta.focus();
            ta.setSelectionRange(idx, idx + req.term.length);
            const line = tab.content.slice(0, idx).split('\n').length - 1;
            const lineHeight = parseFloat(getComputedStyle(ta).lineHeight) || 20;
            ta.scrollTop = Math.max(0, line * lineHeight - ta.clientHeight / 3);
            clear();
            return;
          }
        }
      } else {
        // WYSIWYG / preview: select the hit in the ProseMirror doc.
        const matches =
          editorRef.current?.findMatches(req.term, {
            caseSensitive: req.caseSensitive,
            regex: false,
          }) ?? [];
        if (matches.length > 0) {
          // Markup (e.g. link URLs) isn't part of the rendered text, so the
          // occurrence index may overshoot — clamp to the last match.
          const m = matches[Math.min(req.index, matches.length - 1)];
          editorRef.current?.selectRange(m.from, m.to);
          clear();
          return;
        }
      }
      if (tries < 25) setTimeout(attempt, 160);
      else clear();
    };
    attempt();
    return () => {
      cancelled = true;
    };
  }, [pendingSearchHighlight, activePath, viewMode]);

  // ---- Close tab (confirm when dirty; active re-selection handled by the store) ----
  const handleCloseTab = useCallback(
    (e: React.MouseEvent, path: string) => {
      e.stopPropagation();
      closeFileWithConfirm(path);
    },
    []
  );

  // ---- Tab context menu ----
  useEffect(() => {
    if (!tabMenu) return;
    const handler = () => setTabMenu(null);
    window.addEventListener('click', handler);
    return () => window.removeEventListener('click', handler);
  }, [tabMenu]);

  // ---- Wheel over the tab strip scrolls it horizontally ----
  useEffect(() => {
    const el = tabStripRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (delta === 0) return;
      e.preventDefault();
      el.scrollLeft += delta;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const handleTabContextMenu = useCallback((e: React.MouseEvent, path: string) => {
    e.preventDefault();
    e.stopPropagation();
    setTabMenu({ x: e.clientX, y: e.clientY, path });
  }, []);

  const handleCloseOthers = useCallback(async (keepPath: string) => {
    setTabMenu(null);
    const others = useEditorStore.getState().openTabs.filter((t) => t.path !== keepPath);
    for (const t of others) {
      await closeFileWithConfirm(t.path);
    }
    useEditorStore.getState().setActive(keepPath);
  }, []);

  const handleCloseAll = useCallback(async () => {
    setTabMenu(null);
    const tabs = [...useEditorStore.getState().openTabs];
    for (const t of tabs) {
      await closeFileWithConfirm(t.path);
    }
  }, []);

  const handleCloseLeft = useCallback(async (path: string) => {
    setTabMenu(null);
    const tabs = useEditorStore.getState().openTabs;
    const idx = tabs.findIndex((t) => t.path === path);
    if (idx <= 0) return;
    for (const t of tabs.slice(0, idx)) {
      await closeFileWithConfirm(t.path);
    }
    useEditorStore.getState().setActive(path);
  }, []);

  const handleCloseRight = useCallback(async (path: string) => {
    setTabMenu(null);
    const tabs = useEditorStore.getState().openTabs;
    const idx = tabs.findIndex((t) => t.path === path);
    if (idx < 0) return;
    for (const t of tabs.slice(idx + 1)) {
      await closeFileWithConfirm(t.path);
    }
    useEditorStore.getState().setActive(path);
  }, []);

  const handleCopyName = useCallback(async (path: string) => {
    setTabMenu(null);
    const name = path.split(/[\\/]/).pop() || path;
    try {
      await navigator.clipboard.writeText(name);
      toast.success('File name copied to clipboard');
    } catch {
      toast.error('Failed to copy file name');
    }
  }, []);

  const handleCopyPath = useCallback(async (path: string) => {
    setTabMenu(null);
    try {
      await navigator.clipboard.writeText(path);
      toast.success('Path copied to clipboard');
    } catch {
      toast.error('Failed to copy path');
    }
  }, []);

  const handleRevealInExplorer = useCallback((path: string) => {
    setTabMenu(null);
    window.api?.shell?.showInFolder(path);
  }, []);

  // ---- Ctrl+F to open search; Ctrl+/ to cycle view mode; Escape to close ----
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && !e.shiftKey && (e.key === 'f' || e.key === 'F')) {
        if (!useEditorStore.getState().activePath) return;
        e.preventDefault();
        setShowSearch(true);
      } else if (ctrl && e.key === '/') {
        // Cycle WYSIWYG → Preview → Source → Split
        if (!useEditorStore.getState().activePath) return;
        e.preventDefault();
        setViewMode((current) => {
          const idx = VIEW_MODES.findIndex((v) => v.mode === current);
          const next = VIEW_MODES[(idx + 1) % VIEW_MODES.length].mode;
          window.api?.settings?.set('viewMode', next);
          toast.info(`View mode: ${VIEW_MODES.find((v) => v.mode === next)?.title}`, {
            duration: 1500,
          });
          return next;
        });
      } else if (e.key === 'Escape' && showSearch) {
        setShowSearch(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [showSearch]);

  // ---- Reset search state when switching tabs ----
  useEffect(() => {
    setMatches([]);
    setCurrentMatch(0);
    setShowSearch(false);
    setTableActive(false);
    setEditorMenu(null);
  }, [activePath]);

  // ---- Editor context menu (WYSIWYG only) ----
  useEffect(() => {
    if (!editorMenu) return;
    const handler = () => setEditorMenu(null);
    window.addEventListener('click', handler);
    return () => window.removeEventListener('click', handler);
  }, [editorMenu]);

  const handleEditorContextMenu = useCallback(
    (e: React.MouseEvent) => {
      if (viewMode !== 'wysiwyg' || !isMarkdownTab || !activeTab || diffView) return;
      e.preventDefault();
      // Clamp so the menu never overflows the window.
      const x = Math.min(e.clientX, window.innerWidth - 240);
      const y = Math.min(e.clientY, window.innerHeight - 420);
      setGridHover({ r: 0, c: 0 });
      setEditorMenu({ x, y: Math.max(y, 8) });
    },
    [viewMode, isMarkdownTab, activeTab, diffView]
  );

  const handleFormatMark = useCallback((mark: InlineMark) => {
    setEditorMenu(null);
    editorRef.current?.toggleMark(mark);
  }, []);

  const handleInsertTableGrid = useCallback((rows: number, cols: number) => {
    setEditorMenu(null);
    editorRef.current?.insertTable(rows, cols);
  }, []);

  // Wraps the selection in <span style="…">…</span> (raw inline HTML — colors
  // and sizes show up in preview/export; the tags appear as dim chips while editing).
  const applyFontStyle = useCallback((style: string) => {
    setEditorMenu(null);
    editorRef.current?.wrapSelectionHtml(`<span style="${style}">`, '</span>');
  }, []);

  const handleTableAction = useCallback((action: TableAction) => {
    editorRef.current?.tableAction(action);
    if (action === 'copyTableMarkdown') toast.success('表格已复制为 Markdown');
  }, []);

  // ---- Search actions ----
  const handleFind = useCallback((term: string, options: SearchOptions) => {
    lastSearchRef.current = { term, options };
    const m = editorRef.current?.findMatches(term, options) ?? [];
    setMatches(m);
    setCurrentMatch(0);
    if (m.length > 0) {
      editorRef.current?.selectRange(m[0].from, m[0].to);
    }
  }, []);

  const handleNavigate = useCallback(
    (dir: 1 | -1) => {
      if (matches.length === 0) return;
      const next = (currentMatch + dir + matches.length) % matches.length;
      setCurrentMatch(next);
      editorRef.current?.selectRange(matches[next].from, matches[next].to);
    },
    [matches, currentMatch]
  );

  const handleReplace = useCallback(
    (term: string, replacement: string, all: boolean) => {
      if (matches.length === 0 || !editorRef.current) return;
      if (all) {
        // Replace from last to first so earlier positions stay valid.
        for (let i = matches.length - 1; i >= 0; i--) {
          editorRef.current.replaceRange(
            matches[i].from,
            matches[i].to,
            replacement
          );
        }
      } else {
        const m = matches[currentMatch];
        editorRef.current.replaceRange(m.from, m.to, replacement);
      }
      // Re-run the find to refresh matches after the replacements.
      const { term: t, options } = lastSearchRef.current;
      // Defer so the editor's onChange has propagated through the doc first.
      requestAnimationFrame(() => {
        const m = editorRef.current?.findMatches(t, options) ?? [];
        setMatches(m);
        setCurrentMatch(m.length > 0 ? 0 : 0);
        if (m.length > 0) {
          editorRef.current?.selectRange(m[0].from, m[0].to);
        }
      });
    },
    [matches, currentMatch]
  );

  const handleCloseSearch = useCallback(() => setShowSearch(false), []);

  const hasTabs = openTabs.length > 0;

  return (
    <div className="flex flex-col h-full">
      {/* Tab bar — tabs scroll in their own container so the export dropdown
          (absolutely positioned) is never clipped by overflow */}
      <div className="flex items-center h-8 border-b border-jb-border bg-jb-bg-dark flex-shrink-0">
        <div
          ref={tabStripRef}
          className="flex items-center h-full flex-1 min-w-0 px-1 overflow-x-auto tab-strip"
        >
        {openTabs.map((tab) => {
          const isActive = tab.path === activePath;
          return (
            <div
              key={tab.path}
              onClick={() => {
                // Clicking a tab always brings the editor back on top of a diff.
                if (useGitStore.getState().diffView) useGitStore.getState().closeDiff();
                setActive(tab.path);
              }}
              onContextMenu={(e) => handleTabContextMenu(e, tab.path)}
              title={tab.path}
              className={`group flex items-center gap-1.5 h-full pl-3 pr-2 cursor-pointer border-r border-jb-border text-xs whitespace-nowrap relative ${
                isActive
                  ? 'bg-jb-bg text-jb-text'
                  : 'text-jb-text-dim hover:bg-jb-bg/60'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 left-0 right-0 h-0.5 bg-jb-accent" />
              )}
              <FileText
                size={13}
                className={isActive ? 'text-jb-accent' : 'text-jb-text-dim'}
              />
              <span>{tab.name}</span>
              {tab.isDirty && (
                <span className="w-1.5 h-1.5 rounded-full bg-jb-accent inline-block ml-0.5" />
              )}
              <button
                onClick={(e) => handleCloseTab(e, tab.path)}
                className="ml-1 p-0.5 rounded hover:bg-jb-border text-jb-text-dim hover:text-jb-text"
                title="Close tab"
              >
                <X size={12} />
              </button>
            </div>
          );
        })}
        </div>
        {/* View mode switch — markdown tabs only */}
        {hasTabs && isMarkdownTab && (
          <div className="flex items-center gap-0.5 px-1 flex-shrink-0">
            {activeTab && viewMode === 'wysiwyg' && (
              <>
                <button
                  onClick={() => handleTableAction('insertTable')}
                  title="Insert 3×3 table"
                  className="p-1 rounded transition-colors text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light"
                >
                  <Table size={13} />
                </button>
                <button
                  onClick={toggleFocusMode}
                  title="Focus mode — dim everything except the current paragraph"
                  className={`p-1 rounded transition-colors ${
                    focusMode
                      ? 'bg-jb-accent/20 text-jb-accent'
                      : 'text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light'
                  }`}
                >
                  <Crosshair size={13} />
                </button>
                <button
                  onClick={toggleTypewriterMode}
                  title="Typewriter mode — keep the caret line vertically centered"
                  className={`p-1 rounded transition-colors ${
                    typewriterMode
                      ? 'bg-jb-accent/20 text-jb-accent'
                      : 'text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light'
                  }`}
                >
                  <Keyboard size={13} />
                </button>
                <div className="w-px h-3.5 bg-jb-border mx-0.5" />
              </>
            )}
            {activeTab && (
              <button
                onClick={() => setTocOpen((v) => !v)}
                title="Table of contents — headings in this document"
                className={`p-1 rounded transition-colors ${
                  tocOpen
                    ? 'bg-jb-accent/20 text-jb-accent'
                    : 'text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light'
                }`}
              >
                <List size={13} />
              </button>
            )}
            {VIEW_MODES.map(({ mode, icon, title }) => (
              <button
                key={mode}
                onClick={() => handleViewModeChange(mode)}
                title={title}
                className={`p-1 rounded transition-colors ${
                  viewMode === mode
                    ? 'bg-jb-accent/20 text-jb-accent'
                    : 'text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light'
                }`}
              >
                {icon}
              </button>
            ))}
          </div>
        )}
        {/* Export menu — markdown tabs only */}
        {activeTab && isMarkdownTab && (
          <div className="relative flex-shrink-0 pr-1">
            <button
              onClick={() => setShowExportMenu((v) => !v)}
              title="Export document"
              className={`p-1 rounded transition-colors ${
                showExportMenu
                  ? 'bg-jb-accent/20 text-jb-accent'
                  : 'text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light'
              }`}
            >
              <FileOutput size={13} />
            </button>
            {showExportMenu && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowExportMenu(false)}
                />
                <div className="jb-pop absolute right-0 top-7 z-50 w-52 bg-jb-bg-dark border border-jb-border rounded-md shadow-2xl py-1">
                  <div className="px-3 py-1 text-2xs font-semibold uppercase tracking-wider text-jb-text-dim">
                    Export — images included
                  </div>
                  <button
                    onClick={() => {
                      setShowExportMenu(false);
                      exportTabAsMarkdown(activeTab);
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg transition-colors"
                  >
                    Export as Markdown…
                    <span className="block text-2xs opacity-60">copies referenced images</span>
                  </button>
                  <button
                    onClick={() => {
                      setShowExportMenu(false);
                      exportTabAsHtml(activeTab);
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg transition-colors"
                  >
                    Export as HTML…
                    <span className="block text-2xs opacity-60">single file, images embedded</span>
                  </button>
                  <button
                    onClick={() => {
                      setShowExportMenu(false);
                      exportTabAsPdf(activeTab);
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg transition-colors"
                  >
                    Export as PDF…
                  </button>
                  <button
                    onClick={() => {
                      setShowExportMenu(false);
                      exportTabAsWord(activeTab);
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg transition-colors"
                  >
                    Export as Word…
                  </button>
                  <button
                    onClick={() => {
                      setShowExportMenu(false);
                      exportTabAsText(activeTab);
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg transition-colors"
                  >
                    Export as Plain Text…
                  </button>
                  <div className="my-1 border-t border-jb-border" />
                  <button
                    onClick={() => {
                      setShowExportMenu(false);
                      copyTabAsHtml(activeTab);
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs text-jb-text-dim hover:text-jb-text hover:bg-jb-bg transition-colors"
                  >
                    Copy as HTML
                    <span className="block text-2xs opacity-60">paste into Word / email</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Tab context menu */}
      {tabMenu && (
        <div
          className="jb-pop fixed z-50 min-w-[180px] bg-jb-bg-dark border border-jb-border rounded-md shadow-lg py-1 text-xs"
          style={{ left: tabMenu.x, top: tabMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => {
              setTabMenu(null);
              closeFileWithConfirm(tabMenu.path);
            }}
            className="block w-full text-left px-3 py-1.5 hover:bg-jb-bg text-jb-text transition-colors"
          >
            Close
          </button>
          <button
            onClick={() => handleCloseOthers(tabMenu.path)}
            className="block w-full text-left px-3 py-1.5 hover:bg-jb-bg text-jb-text transition-colors"
          >
            Close Others
          </button>
          <button
            onClick={() => handleCloseLeft(tabMenu.path)}
            className="block w-full text-left px-3 py-1.5 hover:bg-jb-bg text-jb-text transition-colors"
          >
            Close Tabs to the Left
          </button>
          <button
            onClick={() => handleCloseRight(tabMenu.path)}
            className="block w-full text-left px-3 py-1.5 hover:bg-jb-bg text-jb-text transition-colors"
          >
            Close Tabs to the Right
          </button>
          <button
            onClick={handleCloseAll}
            className="block w-full text-left px-3 py-1.5 hover:bg-jb-bg text-jb-text transition-colors"
          >
            Close All
          </button>
          <div className="my-1 border-t border-jb-border" />
          <button
            onClick={() => handleCopyPath(tabMenu.path)}
            className="block w-full text-left px-3 py-1.5 hover:bg-jb-bg text-jb-text transition-colors"
          >
            Copy Path
          </button>
          <button
            onClick={() => handleCopyName(tabMenu.path)}
            className="block w-full text-left px-3 py-1.5 hover:bg-jb-bg text-jb-text transition-colors"
          >
            Copy File Name
          </button>
          <button
            onClick={() => handleRevealInExplorer(tabMenu.path)}
            className="block w-full text-left px-3 py-1.5 hover:bg-jb-bg text-jb-text transition-colors"
          >
            Reveal in Explorer
          </button>
        </div>
      )}

      {/* Editor context menu — right-click in the WYSIWYG editor */}
      {editorMenu && (
        <div
          className="jb-pop fixed z-50 w-60 bg-jb-bg-dark border border-jb-border rounded-md shadow-2xl py-1 text-xs select-none"
          style={{ left: editorMenu.x, top: editorMenu.y }}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          {/* Inline formatting — acts on the current selection */}
          <div className="px-3 py-1 text-2xs font-semibold uppercase tracking-wider text-jb-text-dim">
            Format selection
          </div>
          <div className="flex items-center gap-1 px-3 pb-1">
            {FORMAT_ACTIONS.map(({ mark, icon, title }) => (
              <button
                key={mark}
                disabled={!selectionText}
                onClick={() => handleFormatMark(mark)}
                title={title}
                className="p-1.5 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light disabled:opacity-30 disabled:pointer-events-none transition-colors"
              >
                {icon}
              </button>
            ))}
          </div>
          <div className="px-3 py-1 text-2xs font-semibold uppercase tracking-wider text-jb-text-dim">
            Text color
          </div>
          <div className="flex items-center gap-1.5 px-3 pb-1.5">
            {FONT_COLORS.map((color) => (
              <button
                key={color}
                disabled={!selectionText}
                onClick={() => applyFontStyle(`color:${color}`)}
                title={color}
                className="w-4 h-4 rounded-full border border-jb-border hover:scale-125 disabled:opacity-30 disabled:pointer-events-none transition-transform"
                style={{ background: color }}
              />
            ))}
          </div>
          <div className="px-3 py-1 text-2xs font-semibold uppercase tracking-wider text-jb-text-dim">
            Font size
          </div>
          <div className="flex items-center gap-1 px-3 pb-1">
            {FONT_SIZES.map((s) => (
              <button
                key={s}
                disabled={!selectionText}
                onClick={() => applyFontStyle(`font-size:${s}px`)}
                title={`${s}px`}
                className="px-1.5 py-0.5 rounded tabular-nums text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light disabled:opacity-30 disabled:pointer-events-none transition-colors"
              >
                {s}
              </button>
            ))}
          </div>
          {!selectionText && (
            <div className="px-3 pb-1 text-2xs text-jb-text-dim opacity-60">
              Select some text first to format or colorize it.
            </div>
          )}
          <div className="my-1 border-t border-jb-border" />
          {/* M×N table grid picker (Word-style) */}
          <div className="px-3 py-1 text-2xs font-semibold uppercase tracking-wider text-jb-text-dim">
            Insert table{gridHover.r > 0 ? ` — ${gridHover.r} × ${gridHover.c}` : ''}
          </div>
          <div className="px-3 pb-2" onMouseLeave={() => setGridHover({ r: 0, c: 0 })}>
            {Array.from({ length: 6 }, (_, ri) => (
              <div key={ri} className="flex gap-0.5 mb-0.5">
                {Array.from({ length: 8 }, (_, ci) => {
                  const active = ri < gridHover.r && ci < gridHover.c;
                  return (
                    <button
                      key={ci}
                      onMouseEnter={() => setGridHover({ r: ri + 1, c: ci + 1 })}
                      onClick={() => handleInsertTableGrid(ri + 1, ci + 1)}
                      className={`w-4 h-4 rounded-sm border transition-colors ${
                        active
                          ? 'bg-jb-accent/40 border-jb-accent'
                          : 'bg-jb-bg border-jb-border hover:border-jb-accent'
                      }`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
          <div className="my-1 border-t border-jb-border" />
          {/* Table actions — shown while the caret sits inside a table */}
          {tableActive && (
            <>
              <div className="px-3 py-1 text-2xs font-semibold uppercase tracking-wider text-jb-text-dim flex items-center gap-1.5">
                <Table size={11} className="text-jb-accent" />Table
              </div>
              <div className="grid grid-cols-2 gap-x-1 px-3 pb-1">
                <button onClick={() => { setEditorMenu(null); handleTableAction('addRowAfter'); }} className="text-left px-2 py-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors">插入行 ↓</button>
                <button onClick={() => { setEditorMenu(null); handleTableAction('addColAfter'); }} className="text-left px-2 py-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors">插入列 →</button>
                <button onClick={() => { setEditorMenu(null); handleTableAction('duplicateRow'); }} className="text-left px-2 py-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors">复制当前行</button>
                <button onClick={() => { setEditorMenu(null); handleTableAction('clearCell'); }} className="text-left px-2 py-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors">清空单元格</button>
                <button onClick={() => { setEditorMenu(null); handleTableAction('deleteRow'); }} className="text-left px-2 py-1 rounded text-jb-text-dim hover:text-jb-red hover:bg-jb-bg-light transition-colors">删除当前行</button>
                <button onClick={() => { setEditorMenu(null); handleTableAction('deleteCol'); }} className="text-left px-2 py-1 rounded text-jb-text-dim hover:text-jb-red hover:bg-jb-bg-light transition-colors">删除当前列</button>
              </div>
              <button
                onClick={() => { setEditorMenu(null); handleTableAction('copyTableMarkdown'); }}
                className="flex items-center gap-2 w-full text-left px-3 py-1.5 hover:bg-jb-bg text-jb-text transition-colors"
              >
                <Copy size={12} className="text-jb-accent flex-shrink-0" />复制表格为 Markdown
              </button>
              <button
                onClick={() => { setEditorMenu(null); handleTableAction('deleteTable'); }}
                className="flex items-center gap-2 w-full text-left px-3 py-1.5 hover:bg-jb-bg text-jb-red transition-colors"
              >
                <Trash2 size={12} className="flex-shrink-0" />删除整个表格
              </button>
              <div className="my-1 border-t border-jb-border" />
            </>
          )}
          {/* Whole-document formatting toolbox */}
          <button
            onClick={() => {
              setEditorMenu(null);
              window.dispatchEvent(new CustomEvent(FORMAT_TOOLS_EVENT));
            }}
            className="flex items-center gap-2 w-full text-left px-3 py-1.5 hover:bg-jb-bg text-jb-text transition-colors"
          >
            <Wand2 size={12} className="text-jb-accent flex-shrink-0" />
            <span className="flex-1">格式化工具（拆行 / 排序 / 去重…）</span>
            <span className="text-2xs text-jb-text-dim">Alt+Shift+F</span>
          </button>
        </div>
      )}

      {/* Table toolbar — appears while the cursor is inside a table (WYSIWYG) */}
      {tableActive && viewMode === 'wysiwyg' && activeTab && (
        <div className="flex items-center gap-1 px-2 h-7 border-b border-jb-border bg-jb-bg-dark flex-shrink-0 text-2xs select-none overflow-x-auto">
          <Table size={12} className="text-jb-accent flex-shrink-0" />
          <span className="text-jb-text-dim mr-1 flex-shrink-0">Table</span>
          <button onClick={() => handleTableAction('addRowBefore')} title="Insert row above" className="px-1.5 py-0.5 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors flex-shrink-0">+Row ↑</button>
          <button onClick={() => handleTableAction('addRowAfter')} title="Insert row below" className="px-1.5 py-0.5 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors flex-shrink-0">+Row ↓</button>
          <button onClick={() => handleTableAction('addColBefore')} title="Insert column left" className="px-1.5 py-0.5 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors flex-shrink-0">+Col ←</button>
          <button onClick={() => handleTableAction('addColAfter')} title="Insert column right" className="px-1.5 py-0.5 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors flex-shrink-0">+Col →</button>
          <div className="w-px h-3.5 bg-jb-border mx-0.5 flex-shrink-0" />
          <button onClick={() => handleTableAction('moveRowUp')} title="Move row up" className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors flex-shrink-0"><ArrowUp size={12} /></button>
          <button onClick={() => handleTableAction('moveRowDown')} title="Move row down" className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors flex-shrink-0"><ArrowDown size={12} /></button>
          <button onClick={() => handleTableAction('moveColLeft')} title="Move column left" className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors flex-shrink-0"><ArrowLeft size={12} /></button>
          <button onClick={() => handleTableAction('moveColRight')} title="Move column right" className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors flex-shrink-0"><ArrowRight size={12} /></button>
          <div className="w-px h-3.5 bg-jb-border mx-0.5 flex-shrink-0" />
          <button onClick={() => handleTableAction('alignLeft')} title="Align column left" className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors flex-shrink-0"><AlignLeft size={12} /></button>
          <button onClick={() => handleTableAction('alignCenter')} title="Align column center" className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors flex-shrink-0"><AlignCenter size={12} /></button>
          <button onClick={() => handleTableAction('alignRight')} title="Align column right" className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors flex-shrink-0"><AlignRight size={12} /></button>
          <div className="w-px h-3.5 bg-jb-border mx-0.5 flex-shrink-0" />
          <button onClick={() => handleTableAction('deleteRow')} title="Delete current row" className="px-1.5 py-0.5 rounded text-jb-text-dim hover:text-jb-red hover:bg-jb-bg-light transition-colors flex-shrink-0">−Row</button>
          <button onClick={() => handleTableAction('deleteCol')} title="Delete current column" className="px-1.5 py-0.5 rounded text-jb-text-dim hover:text-jb-red hover:bg-jb-bg-light transition-colors flex-shrink-0">−Col</button>
          <div className="w-px h-3.5 bg-jb-border mx-0.5 flex-shrink-0" />
          <button onClick={() => handleTableAction('duplicateRow')} title="Duplicate current row" className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors flex-shrink-0"><CopyPlus size={12} /></button>
          <button onClick={() => handleTableAction('clearCell')} title="Clear current cell" className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors flex-shrink-0"><Eraser size={12} /></button>
          <button onClick={() => handleTableAction('copyTableMarkdown')} title="Copy table as Markdown" className="p-1 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors flex-shrink-0"><Copy size={12} /></button>
          <div className="flex-1" />
          <button onClick={() => handleTableAction('deleteTable')} title="Delete entire table" className="flex items-center gap-1 px-1.5 py-0.5 rounded text-jb-text-dim hover:text-jb-red hover:bg-jb-bg-light transition-colors flex-shrink-0">
            <Trash2 size={11} />Table
          </button>
        </div>
      )}

      {/* Search / replace bar */}
      {showSearch && hasTabs && (
        <SearchReplace
          onFind={handleFind}
          onReplace={handleReplace}
          onNavigate={handleNavigate}
          onClose={handleCloseSearch}
          matchCount={matches.length}
          currentMatch={currentMatch}
        />
      )}

      {/* Editor area */}
      <div className="relative flex-1 min-h-0 overflow-hidden" onContextMenu={handleEditorContextMenu}>
        {diffView ? (
          <DiffViewer />
        ) : activeTab ? (
          !isMarkdownTab ? (
            <FileViewer key={`viewer-${activeTab.path}`} tab={activeTab} />
          ) : viewMode === 'source' ? (
            <textarea
              key={`src-${activeTab.path}`}
              ref={sourceTextareaRef}
              className="w-full h-full resize-none border-0 outline-none bg-jb-bg text-jb-text p-4 font-code leading-relaxed"
              style={{ caretColor: 'var(--jb-accent)', fontSize: 'var(--jb-code-font-size, 13px)' }}
              value={activeTab.content}
              onChange={(e) => handleChange(e.target.value)}
              spellCheck={false}
            />
          ) : viewMode === 'split' ? (
            <div className="flex h-full">
              <textarea
                key={`split-src-${activeTab.path}`}
                ref={sourceTextareaRef}
                className="w-1/2 h-full resize-none border-0 outline-none bg-jb-bg text-jb-text p-4 font-code leading-relaxed border-r border-jb-border"
                style={{ caretColor: 'var(--jb-accent)', fontSize: 'var(--jb-code-font-size, 13px)' }}
                value={activeTab.content}
                onChange={(e) => handleChange(e.target.value)}
                spellCheck={false}
              />
              <div className="w-1/2 h-full overflow-y-auto">
                <MilkdownEditor
                  key={`split-preview-${activeTab.path}`}
                  value={activeTab.content}
                  onChange={() => {}}
                  readOnly
                  basePath={activeDir}
                  onLinkClick={handleLinkClick}
                  hoverZoom={hoverZoom}
                />
              </div>
            </div>
          ) : (
            <MilkdownEditor
              key={`${viewMode}-${activeTab.path}`}
              ref={editorRef}
              value={activeTab.content}
              onChange={handleChange}
              onHeadingsChange={handleHeadingsChange}
              onCursorChange={handleCursorChange}
              readOnly={viewMode === 'preview'}
              basePath={activeDir}
              onPasteImage={handlePasteImage}
              onLinkClick={handleLinkClick}
              onTableActiveChange={setTableActive}
              focusMode={focusMode}
              typewriterMode={typewriterMode}
              hoverZoom={hoverZoom}
              onSelectionChange={setSelectionText}
            />
          )
        ) : (
          <div className="flex-1 h-full flex items-center justify-center bg-jb-bg">
            <div className="text-center space-y-4 select-none">
              <FileText size={56} className="mx-auto text-jb-text-dim opacity-15" />
              <div className="text-jb-text-dim">
                <h1 className="text-lg font-semibold text-jb-text mb-1">Super MD</h1>
                {repoPath ? (
                  <p className="text-xs opacity-60">
                    Select a Markdown file from the Files panel to start editing.
                    Press Ctrl+F to search.
                  </p>
                ) : (
                  <p className="text-xs opacity-60">
                    Open a folder to get started — click the Files icon and select
                    Open Folder...
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Table of contents overlay — toggled from the toolbar, closed by default */}
        {tocOpen && activeTab && isMarkdownTab && !diffView && (
          <div className="absolute top-0 right-0 bottom-0 w-60 z-20 flex flex-col bg-jb-bg-dark/95 backdrop-blur-sm border-l border-jb-border shadow-2xl">
            <div className="flex items-center gap-1.5 px-3 h-8 border-b border-jb-border flex-shrink-0 select-none">
              <List size={12} className="text-jb-accent" />
              <span className="text-2xs font-semibold uppercase tracking-wider text-jb-text-dim">
                Contents
              </span>
              <span className="text-2xs text-jb-text-dim opacity-60">{tocItems.length}</span>
              <div className="flex-1" />
              <button
                onClick={() => setTocOpen(false)}
                title="Close table of contents"
                className="p-0.5 rounded text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light transition-colors"
              >
                <X size={12} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-1">
              {tocItems.length === 0 ? (
                <div className="px-3 py-2 text-2xs text-jb-text-dim opacity-60">
                  No headings in this document.
                </div>
              ) : (
                tocItems.map((h, i) => (
                  <button
                    key={`${i}-${h.text}`}
                    onClick={() => handleTocJump(h)}
                    title={h.text}
                    className={`block w-full text-left pr-2 py-1 text-xs truncate transition-colors text-jb-text-dim hover:text-jb-text hover:bg-jb-bg-light ${
                      h.level === 1 ? 'font-semibold text-jb-text' : ''
                    }`}
                    style={{ paddingLeft: 12 + (h.level - 1) * 12 }}
                  >
                    {h.text || <span className="opacity-40 italic">(empty)</span>}
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
