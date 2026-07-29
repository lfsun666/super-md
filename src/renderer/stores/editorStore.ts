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
  setCursorPos: (pos: { line: number; col: number }) => void;
  setSelectionText: (text: string) => void;
  setEditorHandle: (handle: MilkdownEditorHandle | null) => void;
}

export const useEditorStore = create<EditorState>((set) => ({
  openTabs: [],
  activePath: null,
  headings: [],
  pendingScrollPos: null,
  pendingSectionMove: null,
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
  setCursorPos: (pos) => set({ cursorPos: pos }),
  setSelectionText: (text) => set({ selectionText: text }),
  setEditorHandle: (handle) => set({ editorHandle: handle }),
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
