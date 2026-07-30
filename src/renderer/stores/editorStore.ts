import { create } from 'zustand';
import type { OpenFile } from '../../shared/types';
import type { HeadingItem, MilkdownEditorHandle } from '../components/editor/MilkdownEditor';

interface EditorState {
  openTabs: OpenFile[];
  activePath: string | null;
  headings: HeadingItem[];
  /** A position to scroll the editor to (set by outline clicks, consumed by EditorPane). */
  pendingScrollPos: number | null;
  /** A section move request (set by outline drag-and-drop, consumed by EditorPane). */
  pendingSectionMove: { fromPos: number; toPos: number; place: 'before' | 'after' } | null;
  /** A "highlight this search hit" request (set by GlobalSearch, consumed by EditorPane). */
  pendingSearchHighlight: {
    path: string;
    term: string;
    caseSensitive: boolean;
    /** Occurrence index of the hit within the file (0-based). */
    index: number;
    nonce: number;
  } | null;
  /** Current cursor position in the active editor. */
  cursorPos: { line: number; col: number };
  /** Plain text of the current editor selection ('' when collapsed). */
  selectionText: string;
  /** Live handle of the mounted WYSIWYG editor (null when not mounted). */
  editorHandle: MilkdownEditorHandle | null;
  setTabs: (tabs: OpenFile[]) => void;
  setActive: (path: string | null) => void;
  openFile: (file: OpenFile) => void;
  closeFile: (path: string) => void;
  updateContent: (path: string, content: string) => void;
  markDirty: (path: string, dirty: boolean) => void;
  setHeadings: (headings: HeadingItem[]) => void;
  requestScrollToPos: (pos: number) => void;
  clearScrollRequest: () => void;
  requestSectionMove: (fromPos: number, toPos: number, place: 'before' | 'after') => void;
  clearSectionMoveRequest: () => void;
  requestSearchHighlight: (path: string, term: string, caseSensitive: boolean, index: number) => void;
  clearSearchHighlight: () => void;
  setCursorPos: (pos: { line: number; col: number }) => void;
  setSelectionText: (text: string) => void;
  setEditorHandle: (handle: MilkdownEditorHandle | null) => void;
  /** Re-point open tabs after a file/folder was moved or renamed on disk. */
  remapPaths: (oldPath: string, newPath: string) => void;
}

export const useEditorStore = create<EditorState>((set) => ({
  openTabs: [],
  activePath: null,
  headings: [],
  pendingScrollPos: null,
  pendingSectionMove: null,
  pendingSearchHighlight: null,
  cursorPos: { line: 1, col: 1 },
  selectionText: '',
  editorHandle: null,
  setTabs: (tabs) => set({ openTabs: tabs }),
  setActive: (path) => set({ activePath: path }),
  openFile: (file) =>
    set((state) => {
      const exists = state.openTabs.find((t) => t.path === file.path);
      if (exists) {
        return { activePath: file.path };
      }
      return {
        openTabs: [...state.openTabs, file],
        activePath: file.path,
      };
    }),
  closeFile: (path) =>
    set((state) => {
      const tabs = state.openTabs.filter((t) => t.path !== path);
      const newActive =
        state.activePath === path
          ? tabs.length > 0
            ? tabs[tabs.length - 1].path
            : null
          : state.activePath;
      return { openTabs: tabs, activePath: newActive, headings: [] };
    }),
  updateContent: (path, content) =>
    set((state) => ({
      openTabs: state.openTabs.map((t) =>
        t.path === path ? { ...t, content } : t
      ),
    })),
  markDirty: (path, dirty) =>
    set((state) => ({
      openTabs: state.openTabs.map((t) => (t.path === path ? { ...t, isDirty: dirty } : t)),
    })),
  setHeadings: (headings) => set({ headings }),
  requestScrollToPos: (pos) => set({ pendingScrollPos: pos }),
  clearScrollRequest: () => set({ pendingScrollPos: null }),
  requestSectionMove: (fromPos, toPos, place) =>
    set({ pendingSectionMove: { fromPos, toPos, place } }),
  clearSectionMoveRequest: () => set({ pendingSectionMove: null }),
  requestSearchHighlight: (path, term, caseSensitive, index) =>
    set({ pendingSearchHighlight: { path, term, caseSensitive, index, nonce: Date.now() } }),
  clearSearchHighlight: () => set({ pendingSearchHighlight: null }),
  setCursorPos: (pos) => set({ cursorPos: pos }),
  setSelectionText: (text) => set({ selectionText: text }),
  setEditorHandle: (handle) => set({ editorHandle: handle }),
  remapPaths: (oldPath, newPath) =>
    set((state) => {
      // Exact match (the file itself) or anything inside a moved folder.
      const remap = (p: string): string => {
        if (p === oldPath) return newPath;
        if (p.startsWith(oldPath + '\\') || p.startsWith(oldPath + '/')) {
          return newPath + p.substring(oldPath.length);
        }
        return p;
      };
      const tabs = state.openTabs.map((t) => {
        const p = remap(t.path);
        if (p === t.path) return t;
        const name = p.split(/[\\/]/).pop() ?? t.name;
        return { ...t, path: p, name };
      });
      return {
        openTabs: tabs,
        activePath: state.activePath ? remap(state.activePath) : state.activePath,
      };
    }),
}));

/**
 * Close a tab, asking for confirmation first when it has unsaved changes.
 * Returns true if the tab was closed. Uses the native async confirm dialog
 * because window.confirm() breaks keyboard input on Windows.
 */
export async function closeFileWithConfirm(path: string): Promise<boolean> {
  const tab = useEditorStore.getState().openTabs.find((t) => t.path === path);
  if (!tab) return false;
  if (tab.isDirty) {
    const ok = await window.api.dialog.confirm({
      message: `"${tab.name}" has unsaved changes.`,
      detail: 'Close anyway and discard them?',
      confirmLabel: 'Discard & Close',
      danger: true,
    });
    if (!ok) return false;
  }
  useEditorStore.getState().closeFile(path);
  return true;
}
